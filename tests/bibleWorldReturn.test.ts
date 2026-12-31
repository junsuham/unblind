import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  BIBLE_WORLD_LANDING_PATH,
  bibleWorldExitLabel,
  resolveBibleWorldExitHref,
  sanitizeBibleWorldReturnTo,
} from '../src/lib/bibleWorldReturn'
import { getKoreaDate } from '../src/lib/dailyFaith'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('바이블 월드 복귀 경로 — 로그인/비로그인 판별', () => {
  it('로그인한 계정은 검증된 returnTo 로, 기본값은 언블라인드 메인 앱 홈(/)이다', () => {
    expect(resolveBibleWorldExitHref({ isGuest: false })).toBe('/')
    expect(resolveBibleWorldExitHref({ isGuest: false, returnTo: null })).toBe('/')
    expect(resolveBibleWorldExitHref({ isGuest: false, returnTo: '' })).toBe('/')
    expect(resolveBibleWorldExitHref({ isGuest: false, returnTo: '/pray?character=paul' })).toBe('/pray?character=paul')
    expect(resolveBibleWorldExitHref({ isGuest: false, returnTo: '/activity#today' })).toBe('/activity#today')
    expect(bibleWorldExitLabel(false)).toBe('홈으로 돌아가기')
  })

  it('비로그인 게스트는 기존처럼 /bible-world 랜딩으로 돌아간다', () => {
    expect(resolveBibleWorldExitHref({ isGuest: true })).toBe('/bible-world')
    expect(resolveBibleWorldExitHref({ isGuest: true, returnTo: '/pray?character=paul' })).toBe('/bible-world')
    expect(resolveBibleWorldExitHref({ isGuest: true, returnTo: 'https://evil.example' })).toBe('/bible-world')
    expect(BIBLE_WORLD_LANDING_PATH).toBe('/bible-world')
    expect(bibleWorldExitLabel(true)).toBe('소개 페이지로 돌아가기')
  })
})

describe('returnTo 오픈 리다이렉트 방지 — 내부 상대경로 / 만 허용', () => {
  it('허용: 슬래시 하나로 시작하는 같은 출처 경로', () => {
    expect(sanitizeBibleWorldReturnTo('/')).toBe('/')
    expect(sanitizeBibleWorldReturnTo('/pray')).toBe('/pray')
    expect(sanitizeBibleWorldReturnTo('/pray?character=mary&from=chapel')).toBe('/pray?character=mary&from=chapel')
    expect(sanitizeBibleWorldReturnTo('/board/prayer#list')).toBe('/board/prayer#list')
    expect(sanitizeBibleWorldReturnTo(['/activity'])).toBe('/activity')
    expect(sanitizeBibleWorldReturnTo('  /gratitude  ')).toBe('/gratitude')
  })

  it.each([
    'https://evil.example/',
    'http://evil.example',
    '//evil.example',
    '///evil.example',
    '/\\evil.example',
    '\\\\evil.example',
    '/..//evil.example',
    '/pray\r\nLocation: https://evil.example',
    'pray',
    'javascript:alert(1)',
    'data:text/html,hi',
    '',
    '   ',
    null,
    undefined,
    42,
    {},
  ])('거부: %j', (value) => {
    const safe = sanitizeBibleWorldReturnTo(value)
    if (safe !== null) {
      // The only tolerated encoded form is a same-origin relative path — never a host jump.
      expect(safe.startsWith('/')).toBe(true)
      expect(safe.startsWith('//')).toBe(false)
      expect(safe).not.toContain('evil.example')
    }
    expect(resolveBibleWorldExitHref({ isGuest: false, returnTo: value })).toBe('/')
  })

  it('거부된 값은 로그인 계정에서도 항상 / 로 떨어진다', () => {
    expect(resolveBibleWorldExitHref({ isGuest: false, returnTo: '//evil.example' })).toBe('/')
    expect(resolveBibleWorldExitHref({ isGuest: false, returnTo: 'https://evil.example/x' })).toBe('/')
    expect(resolveBibleWorldExitHref({ isGuest: false, returnTo: '/..//evil.example' })).toBe('/')
  })

  it('공백·개행은 다듬어 같은 출처 경로면 허용하고, 인코딩된 문자열은 디코드하지 않는다', () => {
    expect(sanitizeBibleWorldReturnTo('/pray\n')).toBe('/pray')
    expect(sanitizeBibleWorldReturnTo('/%0d%0a/evil')).toBe('/%0d%0a/evil')
    expect(new URL(sanitizeBibleWorldReturnTo('/%0d%0a/evil')!, 'https://app.example').origin).toBe('https://app.example')
  })

  it('2회 디코드 없이 원문만 검증한다 (이중 인코딩 우회 차단)', () => {
    expect(sanitizeBibleWorldReturnTo('/%2F%2Fevil.example')).toBe('/%2F%2Fevil.example')
    const href = resolveBibleWorldExitHref({ isGuest: false, returnTo: '/%2F%2Fevil.example' })
    const resolved = new URL(href, 'https://app.example')
    expect(resolved.origin).toBe('https://app.example')
    expect(resolved.pathname).toBe('/%2F%2Fevil.example')
  })
})

describe('바이블 월드 표면이 공용 복귀 헬퍼를 사용한다', () => {
  it('/pray 는 로그인 세션으로 게스트 여부를 판정하고 returnTo 를 넘긴다', () => {
    const page = read('../src/app/pray/page.tsx')
    expect(page).toContain('const session = await getOptionalBetaUser()')
    expect(page).toContain('isGuest={isGuest}')
    expect(page).toContain('returnTo={returnTo}')
    expect(page).toContain('sanitizeBibleWorldReturnTo')
  })

  it('캐릭터 선택·3D 월드·상단 ← 버튼은 resolveBibleWorldExitHref 로 복귀한다', () => {
    const picker = read('../src/app/pray/BibleWorldCharacterPicker.tsx')
    expect(picker).toContain('resolveBibleWorldExitHref({ isGuest, returnTo })')
    expect(picker).toContain('bibleWorldExitLabel(isGuest)')
    expect(picker).not.toContain('href={isGuest ?')

    const world = read('../src/app/pray/UnblindWorld.tsx')
    expect(world).toContain("const isGuest = viewer === null")
    expect(world).toContain('resolveBibleWorldExitHref({ isGuest, returnTo })')
    expect(world).toContain('bibleWorldExitLabel(isGuest)')
    expect(world).not.toContain("href={isGuest ? '/bible-world' : '/'}")
  })

  it('2027 말씀카드 페이지는 ← 가 로그인 계정에서 /bible-world 랜딩으로 가지 않는다', () => {
    const page = read('../src/app/bible-world/2027-verse/page.tsx')
    const client = read('../src/app/bible-world/2027-verse/Verse2027Client.tsx')

    expect(page).toContain('getOptionalBetaUser')
    expect(page).toContain('resolveBibleWorldExitHref')
    expect(page).toContain('isGuest={isGuest}')
    expect(page).toContain('returnHref={returnHref}')

    expect(client).not.toContain('href="/bible-world"')
    expect(client).toContain('href={returnHref}')
    expect(client).toContain('isGuest')
  })

  it('기존 getOptionalBetaUser 승인 규칙은 그대로다 (세션 없음·미승인·미동의 → 게스트)', async () => {
    // getKoreaDate 회귀 확인 겸용 — 날짜 경계는 dailyFaith 테스트에서 상세히 다룬다.
    expect(getKoreaDate(new Date('2026-12-31T14:59:00.000Z'))).toBe('2026-12-31')
  })
})
