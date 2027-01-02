import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import sharp from 'sharp'
import { HomeAppDrawer, homeApps } from '../src/app/components/HomeAppDrawer'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ prefetch: vi.fn(), push: vi.fn() }),
}))

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

const expectedOrder = [
  ['manitto', '마니또 만들기', '/manitto/maker', '비공개 추첨 · 미션 체크'],
  ['gratitude', '감사일기 챌린지', '/gratitude', '하루 한 줄 · 익명 전달'],
  ['racing', '바이블레이싱', '/bible-racing', '실시간 썰매 레이스'],
  ['escape', '바이블 방탈출', '/escape', '3개 테마 · 단서 찾기'],
  ['mbti', '성경 MBTI', '/mbti', '나와 닮은 성경 인물'],
  ['recreation', '모임 KIT', '/recreation', '팀 편성 · 게임 · 점수판'],
  ['journey', '나의 신앙 여정', '/journey', '체크인 · 감사 · 기도 리듬'],
  ['shorts', '크리스천 쇼츠', '/shorts', '엄선한 3분 이하 영상'],
] as const

function renderDrawer() {
  return renderToStaticMarkup(createElement(HomeAppDrawer))
}

describe('home app thumbnail carousel', () => {
  it('renders the eight apps in the v4 order with bold title and one-line subtitle', () => {
    const html = renderDrawer()

    expect(homeApps.map(({ id }) => id)).toEqual(expectedOrder.map(([id]) => id))
    expect(homeApps).toHaveLength(8)
    expect(html).toContain('언블라인드 앱')
    expect(html).toContain('언블라인드 앱 8개 가로 스와이프')
    expect(read('../src/app/components/HomeAppDrawer.tsx')).toContain('언블라인드 앱 <span className={styles.gridCount}>8개</span>')

    let cursor = -1
    for (const [, title, , sub] of expectedOrder) {
      const titleIndex = html.indexOf(`<strong>${title}</strong>`)
      expect(titleIndex, `${title} should be rendered in order`).toBeGreaterThan(cursor)
      cursor = titleIndex
      expect(html).toContain(`<small>${sub}</small>`)
    }
  })

  it('keeps every existing shortcut link and its screen-reader description', () => {
    const html = renderDrawer()

    for (const [id, title, href, sub] of expectedOrder) {
      const descriptionId = `home-app-rail-${id}-help`
      expect(html).toContain(`id="${descriptionId}"`)
      expect(html).toMatch(new RegExp(`<a(?=[^>]*aria-label="${title}")(?=[^>]*href="${href}")`))
      expect(html).toMatch(new RegExp(`aria-describedby="${descriptionId}"`))
      expect(sub.length).toBeGreaterThan(2)
    }
  })

  it('renders the 4:5 thumbnail image for all eight cards, eager for the first three', () => {
    const html = renderDrawer()

    expectedOrder.forEach(([id], index) => {
      const file = new URL(`../public/app-thumbs/thumb-${id}.jpg`, import.meta.url)
      expect(existsSync(file), `thumb-${id}.jpg should exist`).toBe(true)
      expect(html).toContain(`src="/app-thumbs/thumb-${id}.jpg"`)
      expect(html).toContain('width="640" height="800"')
      expect(html).toContain('decoding="async"')
      expect(html).toMatch(
        new RegExp(`src="/app-thumbs/thumb-${id}\\.jpg"[^>]*loading="${index < 3 ? 'eager' : 'lazy'}"`)
      )
    })

    expect(html.match(/<img/g)).toHaveLength(8)
    expect(html).not.toContain('<picture')
  })

  it('adds the 바이블 방탈출 card beside 바이블레이싱, linking to /escape with its own 4:5 thumbnail', async () => {
    const html = renderDrawer()
    const escape = homeApps.find(({ id }) => id === 'escape')
    expect(escape).toMatchObject({
      title: '바이블 방탈출',
      sub: '3개 테마 · 단서 찾기',
      href: '/escape',
    })
    expect(html).toMatch(/<a(?=[^>]*aria-label="바이블 방탈출")(?=[^>]*href="\/escape")/)
    expect(html).toContain('src="/app-thumbs/thumb-escape.jpg"')
    const metadata = await sharp(readFileSync(new URL('../public/app-thumbs/thumb-escape.jpg', import.meta.url))).metadata()
    expect(metadata).toMatchObject({ format: 'jpeg', width: 640, height: 800 })
  })

  it('ships real 640×800 JPEG thumbnails without any baked-in text overlay asset', async () => {
    for (const [id] of expectedOrder) {
      const file = readFileSync(new URL(`../public/app-thumbs/thumb-${id}.jpg`, import.meta.url))
      const metadata = await sharp(file).metadata()
      expect(metadata).toMatchObject({ format: 'jpeg', width: 640, height: 800 })
      expect(file.byteLength).toBeLessThan(200_000)
    }
  })

  it('no longer shows the 오늘의 찬양 card — the character window wheel is its only entry', () => {
    const html = renderDrawer()
    const source = read('../src/app/components/HomeAppDrawer.tsx')

    expect(homeApps.map(({ id }) => id)).not.toContain('praise')
    expect(html).not.toContain('오늘의 찬양')
    expect(html).not.toContain('/app-thumbs/thumb-praise.jpg')
    expect(source).not.toContain('praisePlayerEvents')
    expect(source).not.toContain('OPEN_PRAISE_PLAYER_EVENT')
    expect(source).not.toContain('officialPraiseTracks')
    expect(source).not.toContain('aria-label="오늘의 찬양"')
    // The global player itself stays in the root layout and opens from the wheel icon.
    expect(read('../src/app/layout.tsx')).toContain('<GlobalPraisePlayer />')
    expect(read('../src/app/components/DailyFaithCheckIn.tsx')).toContain('OPEN_PRAISE_PLAYER_EVENT')
    expect(read('../src/app/page.tsx')).toContain('<HomeAppDrawer />')
  })

  it('restores the 마니또 만들기 card at /manitto/maker while keeping the weekly manitto app and status badge gone', () => {
    const html = renderDrawer()
    const source = read('../src/app/components/HomeAppDrawer.tsx')

    expect(homeApps[0]).toMatchObject({
      id: 'manitto',
      title: '마니또 만들기',
      sub: '비공개 추첨 · 미션 체크',
      href: '/manitto/maker',
    })
    expect(html).toContain('마니또 만들기')
    expect(html).toContain('/app-thumbs/thumb-manitto.jpg')
    expect(html).toMatch(/<a(?=[^>]*aria-label="마니또 만들기")(?=[^>]*href="\/manitto\/maker")/)
    // Weekly manitto stays removed: no badge fetch, no status pill, no /manitto or /api/manitto link.
    expect(html).not.toContain('진행 중')
    expect(html).not.toContain('대기 중')
    expect(html).not.toContain('주간 마니또')
    expect(source).not.toContain('/api/manitto')
    expect(source).not.toContain("href: '/manitto'")
    expect(source).not.toContain('needsManittoBadge')
    expect(source).not.toContain('homeManitto')
  })

  it('provides 전체 보기 grid dialog markup, Escape and backdrop close, and focus handling', () => {
    const html = renderDrawer()
    const source = read('../src/app/components/HomeAppDrawer.tsx')

    expect(html).toMatch(/<button[^>]*aria-haspopup="dialog"[^>]*aria-expanded="false"[^>]*aria-controls="home-app-grid-dialog"[^>]*>전체 보기/)
    expect(source).toContain('aria-modal="true"')
    expect(source).toContain("event.key === 'Escape'")
    expect(source).toContain('event.target === event.currentTarget')
    expect(source).toMatch(/>\s*닫기\s*</)
    expect(source).toContain('closeButtonRef.current?.focus()')
    expect(source).toContain("event.key !== 'Tab'")
    expect(source).toContain('previous.focus()')
    expect(source).not.toContain('window.alert')
    expect(source).not.toContain('alert(')
  })

  it('uses the horizontal scroll-snap carousel CSS with 160×200 cards and no page overflow', () => {
    const css = read('../src/app/components/HomeAppDrawer.module.css')
    const rail = css.match(/\.rail\s*\{([\s\S]*?)\}/)?.[1] ?? ''
    expect(rail).toContain('display: flex;')
    expect(rail).toContain('gap: 10px;')
    expect(rail).toContain('overflow-x: auto;')
    expect(rail).toContain('overflow-y: hidden;')
    expect(rail).toContain('scroll-snap-type: x mandatory;')
    expect(rail).toContain('-webkit-overflow-scrolling: touch;')
    expect(rail).toContain('min-width: 0;')
    expect(rail).toContain('scrollbar-width: none;')

    const card = css.match(/\.card\s*\{([\s\S]*?)\}/)?.[1] ?? ''
    expect(card).toContain('flex: 0 0 160px;')
    expect(card).toContain('width: 160px;')
    expect(card).toContain('aspect-ratio: 4 / 5;')
    expect(css).toMatch(/\.rail > li\s*\{[\s\S]*?scroll-snap-align: start;/)

    const railWrap = css.match(/\.railWrap\s*\{([\s\S]*?)\}/)?.[1] ?? ''
    expect(railWrap).toContain('min-width: 0;')
    expect(railWrap).toContain('margin-right: -16px;')

    expect(css).toContain('prefers-reduced-motion: reduce')
    expect(css).toMatch(/\.hit:focus-visible\s*\{[\s\S]*?outline:/)
    expect(css).toContain('object-fit: cover;')
    expect(css).toContain('linear-gradient(')
  })

  it('lays the 전체 보기 grid out in two columns, widening to four on wide screens', () => {
    const css = read('../src/app/components/HomeAppDrawer.module.css')
    const gridList = css.match(/\.gridList\s*\{([\s\S]*?)\}/)?.[1] ?? ''
    expect(gridList).toContain('grid-template-columns: repeat(2, minmax(0, 1fr));')
    expect(css).toMatch(/@media \(min-width: 720px\)\s*\{\s*\.gridList\s*\{\s*grid-template-columns: repeat\(4, minmax\(0, 1fr\)\);/)
  })

  it('places the apps carousel between the check-in card and today verse on the home page', () => {
    const home = read('../src/app/page.tsx')
    const checkin = home.indexOf('<DailyFaithCheckIn')
    const drawer = home.indexOf('<HomeAppDrawer')
    const verse = home.indexOf('<HomeBibleVerse')
    const builder = home.indexOf('<BuilderHomeSection')
    const feed = home.indexOf('aria-labelledby="home-feed-title"')

    expect(checkin).toBeGreaterThan(-1)
    expect(checkin).toBeLessThan(drawer)
    expect(drawer).toBeLessThan(verse)
    expect(verse).toBeLessThan(builder)
    expect(builder).toBeLessThan(feed)
  })

  it('keeps the legacy drawer mask used by the shared app tile components', () => {
    const mask = read('../public/icons/app-drawer-mask-v1.svg')
    expect(mask).toContain('viewBox="0 0 64 64"')
    expect(mask.length).toBeLessThan(500)
  })
})
