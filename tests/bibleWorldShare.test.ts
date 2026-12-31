import { existsSync, readFileSync, statSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { requireBetaUser } from '../src/lib/betaAuth'
import {
  BIBLE_WORLD_BRAND_WORDMARK_PATH,
  BIBLE_WORLD_HERO_IMAGE_PATH,
  BIBLE_WORLD_HERO_PORTRAIT_IMAGE_PATH,
  BIBLE_WORLD_OG_IMAGE_PATH,
  BIBLE_WORLD_OG_IMAGE_URL,
  BIBLE_WORLD_SHARE_DESCRIPTION,
  BIBLE_WORLD_SHARE_TITLE,
  BIBLE_WORLD_SHARE_URL,
  getBibleWorldSharePayload,
  getBibleWorldShareUrl,
} from '../src/lib/bibleWorldShare'
import {
  BIBLE_WORLD_PRAY_PATH,
  MISSION_ROOM_CREATION_PATH,
  getMissionRoomGatePath,
  getSafeWebAuthReturn,
} from '../src/lib/missionRoomReturn'
import BibleWorldSharePage, { metadata } from '../src/app/bible-world/page'
import { BibleWorldCharacterPicker } from '../src/app/pray/BibleWorldCharacterPicker'

const { getUser, from } = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn() }))

vi.mock('@/lib/supabaseServer', () => ({
  createServerSupabase: async () => ({ auth: { getUser }, from }),
}))
vi.mock('next/navigation', () => ({
  redirect: (location: string) => { throw new Error(location) },
}))

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

const verifiedUser = {
  id: 'guest',
  email: 'guest@example.com',
  app_metadata: { provider: 'google' },
}
const completedProfile = { completed_at: '2026-12-01', reference_age: 29, nickname: '청년' }
const approvedUser = { status: 'active', agreed_at: '2026-12-02' }

function setSession(profile: unknown, allowed: unknown) {
  getUser.mockResolvedValue({ data: { user: verifiedUser }, error: null })
  from.mockImplementation((table: string) => {
    const query = {
      select: () => query,
      eq: () => query,
      ilike: () => query,
      maybeSingle: async () => ({ data: table === 'user_profiles' ? profile : allowed }),
    }
    return query
  })
}

function jpegDimensions(path: string) {
  const buffer = readFileSync(path)
  expect(buffer[0]).toBe(0xff)
  expect(buffer[1]).toBe(0xd8)
  let offset = 2
  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1
      continue
    }
    const marker = buffer[offset + 1]
    if (marker >= 0xc0 && marker <= 0xc3) {
      return {
        height: buffer.readUInt16BE(offset + 5),
        width: buffer.readUInt16BE(offset + 7),
      }
    }
    offset += 2 + buffer.readUInt16BE(offset + 2)
  }
  return null
}

describe('바이블 월드 public share URL helpers', () => {
  it('builds a clean canonical URL from any origin and strips transient parts', () => {
    expect(BIBLE_WORLD_SHARE_URL).toBe('https://unbd.vercel.app/bible-world')
    expect(getBibleWorldShareUrl()).toBe(BIBLE_WORLD_SHARE_URL)
    expect(getBibleWorldShareUrl(null)).toBe(BIBLE_WORLD_SHARE_URL)
    expect(getBibleWorldShareUrl('https://unbd.vercel.app')).toBe(BIBLE_WORLD_SHARE_URL)
    expect(getBibleWorldShareUrl('https://unbd.vercel.app/bible-world?utm_source=ig#story'))
      .toBe(BIBLE_WORLD_SHARE_URL)
    expect(getBibleWorldShareUrl('https://unblind-preview-abc123.vercel.app/pray?x=1'))
      .toBe(BIBLE_WORLD_SHARE_URL)
    expect(getBibleWorldShareUrl('http://localhost:3000/bible-world?utm=1'))
      .toBe('http://localhost:3000/bible-world')
    expect(getBibleWorldShareUrl('https://example.com/some/path?ref=yt'))
      .toBe('https://example.com/bible-world')
    expect(getBibleWorldShareUrl('http://unbd.vercel.app')).toBe(BIBLE_WORLD_SHARE_URL)
    expect(getBibleWorldShareUrl('http://example.com')).toBe(BIBLE_WORLD_SHARE_URL)
    expect(getBibleWorldShareUrl('javascript:alert(1)')).toBe(BIBLE_WORLD_SHARE_URL)
    expect(getBibleWorldShareUrl('not a url')).toBe(BIBLE_WORLD_SHARE_URL)
    expect(getBibleWorldShareUrl('')).toBe(BIBLE_WORLD_SHARE_URL)
  })

  it('builds a native share payload with the canonical URL', () => {
    expect(getBibleWorldSharePayload('https://unbd.vercel.app')).toEqual({
      title: BIBLE_WORLD_SHARE_TITLE,
      text: expect.stringContaining('바이블 월드'),
      url: BIBLE_WORLD_SHARE_URL,
    })
    expect(BIBLE_WORLD_SHARE_TITLE).toContain('바이블 월드')
    expect(BIBLE_WORLD_SHARE_TITLE).toContain('눈으로 직접 경험하는 성경')
  })

  it('ships clean, lightweight share artwork (no text baked into the scenes)', () => {
    const files: Array<[string, number, number]> = [
      ['../public/bible-world/share/synagogue-hero.jpg', 1200, 675],
      ['../public/bible-world/share/synagogue-lamps.jpg', 960, 540],
      ['../public/bible-world/share/og-bible-world.jpg', 1200, 630],
    ]
    for (const [file, width, height] of files) {
      const path = new URL(file, import.meta.url)
      const size = statSync(path).size
      expect(size, file).toBeGreaterThan(20_000)
      expect(size, file).toBeLessThanOrEqual(220_000)
      expect(jpegDimensions(path.pathname), file).toEqual({ width, height })
    }
    expect(BIBLE_WORLD_OG_IMAGE_PATH).toBe('/bible-world/share/og-bible-world.jpg')
    const ogSize = statSync(new URL('../public/bible-world/share/og-bible-world.jpg', import.meta.url)).size
    expect(ogSize).toBeLessThanOrEqual(160 * 1024)

    // Dedicated 9:16 portrait hero for phones: lightweight lossy WebP at 756×1344.
    expect(BIBLE_WORLD_HERO_PORTRAIT_IMAGE_PATH).toBe('/bible-world/share/synagogue-hero-vertical.webp')
    expect(BIBLE_WORLD_HERO_IMAGE_PATH).toBe('/bible-world/share/synagogue-hero.jpg')
    const portraitPath = new URL('../public/bible-world/share/synagogue-hero-vertical.webp', import.meta.url)
    const portrait = readFileSync(portraitPath)
    expect(portrait.subarray(0, 4).toString('ascii')).toBe('RIFF')
    expect(portrait.subarray(8, 12).toString('ascii')).toBe('WEBP')
    expect(portrait.subarray(12, 16).toString('ascii')).toBe('VP8 ')
    expect(portrait.readUInt16LE(26) & 0x3fff).toBe(756)
    expect(portrait.readUInt16LE(28) & 0x3fff).toBe(1344)
    expect(statSync(portraitPath).size).toBeLessThanOrEqual(220_000)

    // UNBLIND 2027 serif wordmark (transparent SVG outlines, Liberation Serif Regular +0.05em, 964×149, ivory #F5F5F7) ships with the app.
    expect(BIBLE_WORLD_BRAND_WORDMARK_PATH).toBe('/brand/unblind-wordmark-2027-light.svg')
    const wordmark = readFileSync(new URL('../public/brand/unblind-wordmark-2027-light.svg', import.meta.url), 'utf8')
    expect(wordmark).toContain('<svg')
    expect(wordmark).toContain('viewBox="0 0 964 149"')
    expect(wordmark).toContain('fill="#F5F5F7"')
    // Outlined paths only: no live text or font dependency, so every platform draws the same serif masthead.
    expect(wordmark).not.toContain('<text')
    expect(wordmark).not.toContain('font-family')
    const wordmarkDark = readFileSync(new URL('../public/brand/unblind-wordmark-2027-dark.svg', import.meta.url), 'utf8')
    expect(wordmarkDark).toContain('viewBox="0 0 964 149"')
    expect(wordmarkDark).toContain('fill="#0E121D"')
    expect(wordmarkDark).not.toContain('fill="#F5F5F7"')
  })
})

describe('next=/pray sign-in return allowlist', () => {
  beforeEach(() => {
    getUser.mockReset()
    from.mockReset()
  })

  it('accepts /pray exactly and rejects look-alikes and open redirects', () => {
    expect(getSafeWebAuthReturn('/pray')).toBe('/pray')
    expect(getSafeWebAuthReturn(BIBLE_WORLD_PRAY_PATH)).toBe('/pray')
    expect(getSafeWebAuthReturn(MISSION_ROOM_CREATION_PATH)).toBe(MISSION_ROOM_CREATION_PATH)
    expect(getSafeWebAuthReturn('/admin')).toBe('/admin')

    for (const value of [
      '//evil.com',
      'https://evil.com/pray',
      '/pray/../admin',
      '/pray?x=1',
      '/pray/',
      '/pray/chapel',
      '/pray#top',
      '/Pray',
      ' /pray',
      ['/pray'],
    ]) {
      expect(getSafeWebAuthReturn(value), String(value)).toBe('/')
    }
  })

  it('keeps next=/pray in recoverable gate URLs', () => {
    expect(getMissionRoomGatePath('/login', '/pray')).toBe('/login?next=%2Fpray')
    const url = new URL(
      getMissionRoomGatePath('/onboarding', '/pray', '잠시 후 다시 시도해주세요.'),
      'https://unbd.vercel.app',
    )
    expect(url.pathname).toBe('/onboarding')
    expect(url.searchParams.get('next')).toBe('/pray')
    expect(url.searchParams.get('error')).toBe('잠시 후 다시 시도해주세요.')
  })

  it('sends a guest from /pray to login with next=/pray', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null })
    await expect(requireBetaUser('/pray')).rejects.toThrow('/login?next=%2Fpray')
    expect(from).not.toHaveBeenCalled()
  })

  it('preserves next=/pray across profile, approval and onboarding gates', async () => {
    setSession(null, approvedUser)
    await expect(requireBetaUser('/pray')).rejects.toThrow('/profile/setup?next=%2Fpray')
    setSession(completedProfile, { ...approvedUser, status: 'blocked' })
    await expect(requireBetaUser('/pray')).rejects.toThrow('/pending?next=%2Fpray')
    setSession(completedProfile, { ...approvedUser, agreed_at: null })
    await expect(requireBetaUser('/pray')).rejects.toThrow('/onboarding?next=%2Fpray')
    setSession(completedProfile, approvedUser)
    await expect(requireBetaUser('/pray')).resolves.toMatchObject({ user: verifiedUser })
  })
})

describe('/bible-world public share page', () => {
  it('exposes absolute OpenGraph, Twitter and canonical metadata', () => {
    const openGraph = metadata.openGraph as {
      url?: string
      title?: string
      description?: string
      images?: Array<{ url?: string; width?: number; height?: number }>
    }
    const twitter = metadata.twitter as {
      card?: string
      title?: string
      description?: string
      images?: string[]
    }
    expect(metadata.title).toBe('바이블 월드 — 눈으로 직접 경험하는 성경 | UNBLIND')
    expect(openGraph.title).toBe('눈으로 직접 경험하는 성경 · 바이블 월드')
    expect(metadata.alternates?.canonical).toBe(BIBLE_WORLD_SHARE_URL)
    expect(openGraph.url).toBe('https://unbd.vercel.app/bible-world')
    expect(openGraph.description).toBe(BIBLE_WORLD_SHARE_DESCRIPTION)
    expect(openGraph.description).toBe(
      '예루살렘 광장부터 기도하는 회당, 골고다 언덕까지. 말씀 속 공간을 직접 걸으며 보고, 잠시 머물러 기도하는 3D 성경 월드예요.',
    )
    expect(openGraph.images?.[0]).toMatchObject({
      url: BIBLE_WORLD_OG_IMAGE_URL,
      width: 1200,
      height: 630,
    })
    expect(openGraph.images?.[0].url).toBe('https://unbd.vercel.app/bible-world/share/og-bible-world.jpg')
    expect(twitter.card).toBe('summary_large_image')
    expect(twitter.images?.[0]).toBe(BIBLE_WORLD_OG_IMAGE_URL)
    expect(twitter.title).toBe(openGraph.title)
    // The repo keeps the app noindex by convention: /bible-world must not override global robots.
    expect('robots' in metadata).toBe(false)
  })

  it('renders a full-bleed Netflix-style hero with minimal copy and the /pray CTA', () => {
    const html = renderToStaticMarkup(createElement(BibleWorldSharePage))
    expect(html).toContain('data-bible-world-share')
    expect(html).toContain('data-bible-world-hero')
    // Landscape <img> stays the existing share hero; portrait phones swap to the dedicated 9:16 WebP.
    expect(html).toContain('/bible-world/share/synagogue-hero.jpg')
    expect(html).toContain('/bible-world/share/synagogue-hero-vertical.webp')
    expect(html).toMatch(/<picture>/)
    expect(html).toMatch(/<source[^>]*media="\(orientation: portrait\), \(max-width: 767px\)"/)
    expect(html).toMatch(/<source[^>]*type="image\/webp"/)
    expect(html).toMatch(/<source[^>]*width="756"[^>]*height="1344"/)
    // 2027 transparent SVG wordmark replaces the plain text brand label.
    expect(html).toContain('src="/brand/unblind-wordmark-2027-light.svg"')
    expect(html).toMatch(/<img[^>]*alt="UNBLIND"[^>]*data-bible-world-brand/)
    expect(html).not.toMatch(/>UNBLIND</)
    expect(html).toContain('바이블 월드')
    expect(html).toContain('눈으로 직접 경험하는 성경')
    expect(html).toContain('href="/pray"')
    expect(html).toMatch(/class="[^"]*cta[^"]*"[^>]*>입장하기</)
    expect(html).not.toContain('바이블 월드 들어가기')
    expect(html).toContain('로그인 없이 바로 입장')
    // The long subtitle, reassurance paragraph and 3-card preview section are gone.
    expect(html).not.toContain(BIBLE_WORLD_SHARE_DESCRIPTION)
    expect(html).not.toContain('예루살렘 광장부터 기도하는 회당')
    expect(html).not.toContain('예루살렘 · 회당 · 골고다')
    expect(html).not.toContain('조용한 동석')
    expect(html).not.toContain('오늘의 말씀 · 1세기 회당 리뉴얼')
    expect(html).not.toContain('시안 미리보기')
    expect(html).not.toContain('/bible-world/share/synagogue-lamps.jpg')
    expect(html).not.toContain('기록 저장·실시간 동행은 승인된 Google 계정으로 이용할 수 있어요.')
    expect(html).not.toContain('로그인 없이 바로 입장 · 저장과 채팅은 로그인 후')
    expect(html).not.toMatch(/\d+\s*명\s*(접속|함께)/)

    const css = read('../src/app/bible-world/bible-world.module.css')
    expect(css).toContain('min-height: 100dvh')
    expect(css).toContain('object-fit: cover')
    // Portrait phones: dedicated vertical crop anchored right/bottom so all three figures stay in frame
    expect(css).toMatch(/\.backdrop img\s*\{[^}]*object-position:\s*100%\s+48%/)
    // Desktop/landscape: wide hero centred at 40%
    expect(css).toMatch(
      /@media \(min-width: 768px\) and \(orientation: landscape\)\s*\{\s*\.backdrop img\s*\{[^}]*object-position:\s*center\s+40%/,
    )
    expect(css).not.toMatch(/object-position:\s*64%/)
    expect(css).toMatch(/\.brandLogo\s*\{[^}]*height:\s*24px/)
    expect(css).toMatch(/\.brandLogo\s*\{[^}]*filter:\s*drop-shadow\(0 1px 3px rgba\(0, 0, 0, 0\.85\)\) drop-shadow\(0 2px 10px rgba\(0, 0, 0, 0\.7\)\)/)
    expect(css).not.toContain('brightness(0) invert(0.97)')
    expect(css).toMatch(/@media \(min-width: 768px\)\s*\{\s*\.brandLogo\s*\{[^}]*height:\s*28px/)
    expect(css).not.toContain('.brand {')
    expect(css).toContain('.scrim')
    expect(css).toContain('overflow: hidden')
  })

  it('replaces the copy buttons with icon-only QR and share pictograms (no 링크 복사)', () => {
    const html = renderToStaticMarkup(createElement(BibleWorldSharePage))
    expect(html).toContain('data-bible-world-share-actions')
    expect(html).toContain('aria-label="QR 코드 열기"')
    expect(html).toContain('title="QR 코드"')
    expect(html).toContain('aria-label="공유하기"')
    expect(html).toContain('title="공유하기"')
    // Icon-only buttons: each toolbar button holds an SVG and no visible label text.
    expect(html).toMatch(/<button[^>]*aria-label="QR 코드 열기"[^>]*>\s*<svg/)
    expect(html).toMatch(/<button[^>]*aria-label="공유하기"[^>]*>\s*<svg/)
    const toolbar = html.match(/<div[^>]*data-bible-world-share-actions[\s\S]*?<\/div>/)?.[0] ?? ''
    const toolbarText = toolbar.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '').trim()
    expect(toolbarText).toBe('')
    expect(html).not.toContain('링크 복사')
    expect(html).not.toContain('QR 코드 보기')
    expect(html).not.toContain('QR 코드 접기')
    expect(html).toContain('role="status"')
    expect(html).toContain('aria-live="polite"')

    const actions = read('../src/app/bible-world/BibleWorldShareActions.tsx')
    expect(actions).not.toContain('copyTextToClipboard')
    expect(actions).toContain('shareBibleWorld(window.location.origin)')
    expect(actions).not.toContain('링크 복사')
    expect(actions).toContain('링크를 복사했어요')
  })

  it('opens a dark glass QR dialog with the canonical URL and the /install shortcut', () => {
    const actions = read('../src/app/bible-world/BibleWorldShareActions.tsx')
    expect(actions).toContain("import { InstallQrCode } from '@/app/install/InstallQrCode'")
    expect(actions).toContain('role="dialog"')
    expect(actions).toContain('aria-modal="true"')
    expect(actions).toContain('aria-labelledby="bible-world-qr-title"')
    expect(actions).toContain('aria-expanded={qrOpen}')
    expect(actions).toContain('aria-controls="bible-world-qr"')
    expect(actions).toContain('aria-label="QR 코드 닫기"')
    expect(actions).toContain("event.key === 'Escape'")
    expect(actions).toContain('InstallQrCode url={BIBLE_WORLD_SHARE_URL}')
    expect(actions).toContain('{BIBLE_WORLD_SHARE_URL}')
    expect(actions).toContain('href="/install"')
    expect(actions).toContain('홈 화면 앱으로 설치하기')
    expect(actions).toContain('onClick={closeQr}')
    expect(BIBLE_WORLD_SHARE_URL).toBe('https://unbd.vercel.app/bible-world')

    const css = read('../src/app/bible-world/bible-world.module.css')
    expect(css).toContain('.qrOverlay')
    expect(css).toContain('.qrDialog')
    expect(css).toMatch(/\.qrOverlay\s*\{[\s\S]*?position:\s*fixed/)
    expect(css).toMatch(/\.qrOverlay\s*\{[\s\S]*?backdrop-filter:\s*blur\(10px\)/)
  })

  it('bypasses the Supabase session in proxy.ts before updateSession', () => {
    const proxy = read('../src/proxy.ts')
    const bypass = proxy.indexOf("if (path === '/bible-world') return NextResponse.next()")
    expect(bypass).toBeGreaterThan(-1)
    expect(bypass).toBeLessThan(proxy.indexOf('return await updateSession(request)'))
    expect(read('../src/app/layout.tsx')).toContain('index: false')
  })

  it('puts the /pray character picker on the Jerusalem temple backdrop and removes every share control', () => {
    const picker = read('../src/app/pray/BibleWorldCharacterPicker.tsx')
    expect(picker).toContain("import { BibleWorldPresencePill } from './BibleWorldPresencePill'")
    expect(picker).toContain('<BibleWorldPresencePill />')
    expect(picker).not.toContain('BibleWorldSharePill')
    expect(picker).not.toContain('공유')
    // The share pill component and its stylesheet are gone from the repo.
    expect(existsSync(new URL('../src/app/pray/BibleWorldSharePill.tsx', import.meta.url))).toBe(false)
    expect(existsSync(new URL('../src/app/pray/BibleWorldSharePill.module.css', import.meta.url))).toBe(false)

    const html = renderToStaticMarkup(createElement(BibleWorldCharacterPicker))
    expect(html).toContain('data-picker-background')
    expect(html).toContain('/bible-world/journey-v2/temple.webp')
    expect(html).toContain('캐릭터 선택')
    expect(html).toContain('href="/pray?character=paul"')
    expect(html).toContain('href="/pray?character=mary"')
    expect(html).not.toContain('data-bible-world-share-pill')
    expect(html).not.toContain('링크 복사')
    expect(html).not.toContain('공유하기')
    expect(html).not.toContain('공유 페이지')
    // The live presence pill (2026-12-30: shown to guests too, 0 included) stays.
    expect(html).toContain('data-bible-world-presence-pill')
    expect(html).toContain('지금 0명 함께 있어요')

    const css = read('../src/app/pray/BibleWorldCharacterPicker.module.css')
    expect(css).toContain('object-fit: cover')
    expect(css).toMatch(/object-position:\s*center\s+45%/)
    expect(css).toContain('backdrop-filter: blur(10px)')
    expect(css).toContain('.scrim')
    expect(css).toContain('overflow-x: hidden')
  })
})

describe('바이블 월드 이미지 드래그·길게 누르기·선택 방지', () => {
  const renderedImages = (html: string) => html.match(/<img\b[^>]*>/g) ?? []

  it('marks every rendered image on /bible-world and the /pray picker as non-draggable', () => {
    const pages = [
      renderToStaticMarkup(createElement(BibleWorldSharePage)),
      renderToStaticMarkup(createElement(BibleWorldCharacterPicker)),
      renderToStaticMarkup(createElement(BibleWorldCharacterPicker, { isGuest: true })),
    ]
    for (const html of pages) {
      const images = renderedImages(html)
      expect(images.length).toBeGreaterThan(0)
      for (const img of images) {
        expect(img, img).toContain('draggable="false"')
      }
    }

    const pickerHtml = pages[1]
    // The card link still wraps the portrait; pointer-events:none on the image leaves the link tappable.
    expect(pickerHtml).toMatch(
      /<a[^>]*href="\/pray\?character=paul"[^>]*>[\s\S]*?<img[^>]*draggable="false"[^>]*data-character-portrait="paul"/,
    )
    expect(pickerHtml).toMatch(
      /<a[^>]*href="\/pray\?character=mary"[^>]*>[\s\S]*?<img[^>]*draggable="false"[^>]*data-character-portrait="mary"/,
    )
    expect(pickerHtml).toContain('data-picker-emblem')
    expect(pickerHtml).toContain('data-picker-background')
  })

  it('keeps draggable={false} on the entry splash, story card preview and journal art', () => {
    expect(read('../src/app/pray/BibleWorldEntry.tsx')).toMatch(/<img[^>]*draggable=\{false\}/)
    expect(read('../src/app/pray/BibleWorldScrollSheet.tsx')).toMatch(/<img[^>]*draggable=\{false\}/)
    expect(read('../src/app/pray/JournalArt.tsx')).toMatch(/<Image[^>]*draggable=\{false\}/)
  })

  it('guards every app image globally with select/drag/callout locks', () => {
    const globals = read('../src/app/globals.css')
    // Unlayered element rule, so it also beats Tailwind preflight in both themes.
    const imgRule = globals.match(/\nimg\s*\{[^}]*\}/)?.[0] ?? ''
    expect(imgRule).toContain('-webkit-user-drag: none')
    expect(imgRule).toContain('user-select: none')
    expect(imgRule).toContain('-webkit-user-select: none')
    expect(imgRule).toContain('-webkit-touch-callout: none')
    const utility = globals.match(/\.ub-no-drag-media\s*\{[^}]*\}/)?.[0] ?? ''
    expect(utility).toContain('-webkit-user-drag: none')
    expect(utility).toContain('-webkit-touch-callout: none')
    // The QR code is inline SVG and upload previews stay plain <img>; neither relies on dragging.
    expect(read('../src/app/install/InstallQrCode.tsx')).toContain('<svg')
  })

  it('locks the /bible-world hero, wordmark and picker artwork while keeping links tappable', () => {
    const shareCss = read('../src/app/bible-world/bible-world.module.css')
    expect(shareCss.match(/\.page\s*\{[^}]*\}/)?.[0] ?? '').toContain('user-select: none')
    expect(shareCss.match(/\.backdrop\s*\{[^}]*\}/)?.[0] ?? '').toContain('pointer-events: none')
    const backdropImg = shareCss.match(/\.backdrop img\s*\{[^}]*\}/)?.[0] ?? ''
    expect(backdropImg).toContain('pointer-events: none')
    expect(backdropImg).toContain('-webkit-user-drag: none')
    expect(backdropImg).toContain('-webkit-touch-callout: none')
    const brandLogo = shareCss.match(/\.brandLogo\s*\{[^}]*\}/)?.[0] ?? ''
    expect(brandLogo).toContain('pointer-events: none')
    expect(brandLogo).toContain('-webkit-user-drag: none')
    expect(brandLogo).toContain('user-select: none')

    const pickerCss = read('../src/app/pray/BibleWorldCharacterPicker.module.css')
    expect(pickerCss.match(/\.picker\s*\{[^}]*\}/)?.[0] ?? '').toContain('user-select: none')
    expect(pickerCss.match(/\.backdrop\s*\{[^}]*\}/)?.[0] ?? '').toContain('pointer-events: none')
    const pickerBackdropImg = pickerCss.match(/\.backdrop img\s*\{[^}]*\}/)?.[0] ?? ''
    expect(pickerBackdropImg).toContain('pointer-events: none')
    expect(pickerBackdropImg).toContain('-webkit-user-drag: none')
    const headerImg = pickerCss.match(/\.header img\s*\{[^}]*\}/)?.[0] ?? ''
    expect(headerImg).toContain('pointer-events: none')
    expect(headerImg).toContain('-webkit-touch-callout: none')
    const portraitImg = pickerCss.match(/\.portrait img\s*\{[^}]*\}/)?.[0] ?? ''
    expect(portraitImg).toContain('pointer-events: none')
    expect(portraitImg).toContain('-webkit-user-drag: none')
    expect(portraitImg).toContain('-webkit-touch-callout: none')
  })
})
