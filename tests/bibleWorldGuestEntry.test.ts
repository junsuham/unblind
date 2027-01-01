import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getOptionalBetaUser, requireBetaUser } from '../src/lib/betaAuth'
import { BibleWorldCharacterPicker } from '../src/app/pray/BibleWorldCharacterPicker'
import { PrayerRoomChat, usePrayerRoomLive } from '../src/app/components/PrayerRoomLive'
import { EpisodeJournal } from '../src/app/pray/EpisodeJournal'
import { SynagogueOfferingSheet } from '../src/app/pray/SynagogueOfferingSheet'
import { EMPTY_SYNAGOGUE_OFFERINGS, SYNAGOGUE_PREVIEW_BADGE } from '../src/lib/synagogueOfferings'
import { BIBLE_WORLD_GUEST_NAME } from '../src/lib/bibleWorld'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

const { getUser, from, createServerSupabase, requireUser, guard, limit, rpc, adminFrom } = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  createServerSupabase: vi.fn(),
  requireUser: vi.fn(),
  guard: vi.fn(),
  limit: vi.fn(),
  rpc: vi.fn(),
  adminFrom: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('next/navigation', () => ({
  redirect: (location: string) => { throw new Error(location) },
}))
vi.mock('@/lib/supabaseServer', () => ({ createServerSupabase }))
vi.mock('@/lib/communityRequestUser', () => ({ getCommunityRequestUser: requireUser }))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: { from: adminFrom, rpc } }))
vi.mock('@/lib/mutationGuard', () => ({ guardMutation: guard }))
vi.mock('@/lib/rateLimit', () => ({ consumeRequestRateLimit: limit }))

const verifiedUser = {
  id: 'member-1',
  email: 'member@example.com',
  app_metadata: { provider: 'google' },
}
const completedProfile = { completed_at: '2026-12-01', reference_age: 29, nickname: '청년' }
const approvedUser = { email: 'member@example.com', status: 'active', agreed_at: '2026-12-02', agreed_version: 'v1' }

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

describe('getOptionalBetaUser — 게스트는 절대 redirect되지 않는다', () => {
  beforeEach(() => {
    createServerSupabase.mockReset().mockImplementation(async () => ({ auth: { getUser }, from }))
    getUser.mockReset()
    from.mockReset()
  })

  it('returns null for a signed-out visitor without redirecting', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null })
    await expect(getOptionalBetaUser()).resolves.toBeNull()
    expect(from).not.toHaveBeenCalled()
  })

  it('returns null for every incomplete membership state instead of bouncing to a gate', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { message: 'invalid session' } })
    await expect(getOptionalBetaUser()).resolves.toBeNull()

    getUser.mockResolvedValue({ data: { user: { ...verifiedUser, email: null } }, error: null })
    await expect(getOptionalBetaUser()).resolves.toBeNull()

    getUser.mockResolvedValue({ data: { user: { ...verifiedUser, app_metadata: { provider: 'kakao' } } }, error: null })
    await expect(getOptionalBetaUser()).resolves.toBeNull()

    setSession(null, approvedUser)
    await expect(getOptionalBetaUser()).resolves.toBeNull()

    for (const age of [19, 131]) {
      setSession({ ...completedProfile, reference_age: age }, approvedUser)
      await expect(getOptionalBetaUser(), `age ${age}`).resolves.toBeNull()
    }

    // 상한 59세 해제: 60세 이상 성인도 승인·동의를 마치면 입장할 수 있다.
    for (const age of [60, 75]) {
      setSession({ ...completedProfile, reference_age: age }, approvedUser)
      await expect(getOptionalBetaUser(), `age ${age}`).resolves.toMatchObject({ user: verifiedUser })
    }

    setSession(completedProfile, { ...approvedUser, status: 'blocked' })
    await expect(getOptionalBetaUser()).resolves.toBeNull()

    setSession(completedProfile, null)
    await expect(getOptionalBetaUser()).resolves.toBeNull()

    setSession(completedProfile, { ...approvedUser, agreed_at: null })
    await expect(getOptionalBetaUser()).resolves.toBeNull()
  })

  it('returns the approved, onboarded member exactly as requireBetaUser does', async () => {
    setSession({ ...completedProfile, reference_age: null }, approvedUser)
    await expect(getOptionalBetaUser()).resolves.toBeNull()

    setSession(completedProfile, approvedUser)
    const optional = await getOptionalBetaUser()
    expect(optional).toMatchObject({ user: verifiedUser, profile: completedProfile, allowedUser: approvedUser })
    expect(optional?.supabase).toBeTruthy()
    await expect(requireBetaUser('/pray')).resolves.toMatchObject({ user: verifiedUser })
  })

  it('swallows auth and network failures as a guest without throwing or logging secrets', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const consoleLog = vi.spyOn(console, 'log').mockImplementation(() => undefined)

    getUser.mockRejectedValue(new Error('fetch failed: token=secret-session-token'))
    await expect(getOptionalBetaUser()).resolves.toBeNull()

    createServerSupabase.mockRejectedValueOnce(new Error('cookie store unavailable'))
    await expect(getOptionalBetaUser()).resolves.toBeNull()

    expect(consoleError).not.toHaveBeenCalled()
    expect(consoleLog).not.toHaveBeenCalled()
  })

  it('keeps requireBetaUser redirecting guests and unapproved members for members-only pages', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null })
    await expect(requireBetaUser('/pray')).rejects.toThrow('/login?next=%2Fpray')
    await expect(requireBetaUser()).rejects.toThrow(/^\/login$/)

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

describe('바이블 월드 3개 입장 페이지 — 게스트 허용, 나머지 라우트는 그대로', () => {
  it('opens /pray, /pray/chapel and /pray/golgotha for guests with a fixed guest name and null viewer', () => {
    const worldPage = read('../src/app/pray/page.tsx')
    expect(worldPage).toContain("import { getOptionalBetaUser } from '@/lib/betaAuth'")
    expect(worldPage).not.toContain('requireBetaUser')
    expect(worldPage).toContain('const session = await getOptionalBetaUser()')
    expect(worldPage).toContain('isGuest={isGuest}')
    expect(worldPage).toContain('session ? worldViewer(session.user.id) : null')
    expect(worldPage).toContain('BIBLE_WORLD_GUEST_NAME')
    expect(BIBLE_WORLD_GUEST_NAME).toBe('나그네')

    const chapelPage = read('../src/app/pray/chapel/page.tsx')
    expect(chapelPage).toContain("import { getOptionalBetaUser } from '@/lib/betaAuth'")
    expect(chapelPage).not.toContain('requireBetaUser')
    expect(chapelPage).toContain('await getOptionalBetaUser()')
    expect(chapelPage).toContain('session ? worldViewer(session.user.id) : null')
    expect(chapelPage).toContain('BIBLE_WORLD_GUEST_NAME')

    const golgothaPage = read('../src/app/pray/golgotha/page.tsx')
    expect(golgothaPage).toContain("import { getOptionalBetaUser } from '@/lib/betaAuth'")
    expect(golgothaPage).not.toContain('requireBetaUser')
    expect(golgothaPage).toContain('await getOptionalBetaUser()')
  })

  it('keeps every other gated surface on requireBetaUser or requireAllowedUser', () => {
    for (const path of [
      '../src/app/page.tsx',
      '../src/app/notifications/page.tsx',
      '../src/app/settings/account/page.tsx',
      '../src/app/onboarding/page.tsx',
      '../src/app/activity/page.tsx',
      '../src/app/praise/page.tsx',
      '../src/app/gratitude/page.tsx',
      '../src/app/mbti/page.tsx',
      '../src/app/escape/page.tsx',
      '../src/app/admin/page.tsx',
    ]) {
      const source = read(path)
      expect(source, path).toMatch(/require(Beta|Allowed)User|requireAdmin|requireAdminUser|requireAdminSession/)
      expect(source, path).not.toContain('getOptionalBetaUser')
    }
  })
})

describe('게스트 UI — 401 API 없이 자연스럽게 로그인으로 안내', () => {
  it('picker shows a guest back link to /bible-world, the live presence pill and one small login link', () => {
    const guest = renderToStaticMarkup(createElement(BibleWorldCharacterPicker, { isGuest: true }))
    expect(guest).toContain('data-world-guest')
    expect(guest).toContain('href="/bible-world"')
    expect(guest).toContain('aria-label="소개 페이지로 돌아가기"')
    expect(guest).toContain('href="/login?next=/pray"')
    expect(guest).toContain('캐릭터 선택')
    expect(guest).not.toContain('aria-label="홈으로 돌아가기"')
    // 2026-12-30 policy: guests see the same numbers-only presence pill (0 included).
    expect(guest).toContain('data-bible-world-presence-pill')
    expect(guest).toContain('지금 0명 함께 있어요')

    const member = renderToStaticMarkup(createElement(BibleWorldCharacterPicker))
    expect(member).toContain('aria-label="홈으로 돌아가기"')
    expect(member).toContain('href="/"')
    expect(member).not.toContain('href="/login?next=/pray"')
    expect(member).not.toContain('data-world-guest')
    expect(member).toContain('data-bible-world-presence-pill')

    const picker = read('../src/app/pray/BibleWorldCharacterPicker.tsx')
    expect(picker).toContain('<BibleWorldPresencePill />')
    expect(picker).not.toContain('{!isGuest && <BibleWorldPresencePill />}')
  })

  it('renders a collapsed quiet-seat bar and a guest login prompt when expanded, with no composer', () => {
    function GuestChat({ collapsed }: { collapsed: boolean }) {
      return createElement(PrayerRoomChat, { live: usePrayerRoomLive(null), space: '마을', defaultCollapsed: collapsed })
    }
    const collapsed = renderToStaticMarkup(createElement(GuestChat, { collapsed: true }))
    expect(collapsed).toContain('조용히 머무는 중')
    expect(collapsed).toContain('채팅 열기')
    expect(collapsed).not.toContain('로그인하면 함께 나눌 수 있어요')

    const expanded = renderToStaticMarkup(createElement(GuestChat, { collapsed: false }))
    expect(expanded).toContain('data-chat-guest')
    expect(expanded).toContain('로그인하면 함께 나눌 수 있어요')
    expect(expanded).toContain('href="/login?next=/pray"')
    expect(expanded).not.toMatch(/<input|<form|보낼 채팅 메시지|채팅 보내기/)
  })

  it('never calls the live or safety APIs when viewer is null', () => {
    const live = read('../src/app/components/PrayerRoomLive.tsx')
    expect(live).toContain('export function usePrayerRoomLive(viewer: string | null): LiveRoom')
    expect(live).toContain('if (!viewer || !active.current || !position.current')
    expect(live).toContain('if (!viewer) throw new Error')
    expect(live).toContain('if (!viewer || !visitId) return')
    expect(live).toContain('  useEffect(() => {\n    if (!viewer) return')
    expect(live).toContain('guest: true')
  })

  it('opens the episode journal as a guest with a login prompt and skips the episode API', () => {
    const html = renderToStaticMarkup(createElement(EpisodeJournal, {
      viewer: null,
      active: false,
      flat: false,
      onPause: vi.fn(),
      go: vi.fn(),
      returnHome: vi.fn(),
      inspect: vi.fn(),
      onPreferences: vi.fn(),
    }))
    expect(html).toContain('로그인하면 나의 묵상 기록이 저장돼요')
    expect(html).toContain('href="/login?next=/pray"')
    expect(html).not.toContain('기록 다시 불러오기')
    expect(html).not.toContain('여정 시작')

    const journal = read('../src/app/pray/EpisodeJournal.tsx')
    expect(journal).toContain('viewer: string | null')
    expect(journal).toContain('if (!viewer || pending.current) return')
    expect(journal).toContain('if (!guest) void sync()')
  })

  it('lets guests try lamps and stones locally in the synagogue sheet and points saving to login', () => {
    const noop = () => undefined
    const guest = renderToStaticMarkup(createElement(SynagogueOfferingSheet, {
      open: true, guest: true, payload: EMPTY_SYNAGOGUE_OFFERINGS, busy: null, error: '',
      onClose: noop, onPlace: noop, onPreviewToggle: noop,
    }))
    expect(guest).toContain('data-offering-guest')
    expect(guest).toContain('내 등잔·기념돌을 저장하려면 로그인이 필요해요')
    expect(guest).toContain('href="/login?next=/pray"')
    expect(guest).toContain('로그인하고 저장')
    expect(guest).toContain('올리브유 등잔 켜기')
    expect(guest).toContain('에벤에셀 기념돌 놓기')
    expect(guest).not.toContain(SYNAGOGUE_PREVIEW_BADGE)

    const member = renderToStaticMarkup(createElement(SynagogueOfferingSheet, {
      open: true, payload: EMPTY_SYNAGOGUE_OFFERINGS, busy: null, error: '',
      onClose: noop, onPlace: noop, onPreviewToggle: noop,
    }))
    expect(member).toContain(SYNAGOGUE_PREVIEW_BADGE)
    expect(member).not.toContain('data-offering-guest')

    const hook = read('../src/app/pray/useSynagogueOfferings.ts')
    expect(hook).toContain('if (!viewer) return\n    const controller')
    expect(hook).toContain("if (!viewer) return 'failed'")
  })

  it('sends guest home links to /bible-world instead of the login-gated home and passes the guest flag through', () => {
    const world = read('../src/app/pray/UnblindWorld.tsx')
    expect(world).toContain('viewer: string | null')
    expect(world).toContain("const isGuest = viewer === null")
    expect(world).toContain('resolveBibleWorldExitHref({ isGuest, returnTo })')
    expect(world).toContain('href={exitHref} aria-label={bibleWorldExitLabel(isGuest)}')

    const scene = read('../src/app/pray/PrayerRoomScene.tsx')
    expect(scene).toContain('viewer: string | null')
    expect(scene).toContain('guest={viewer === null}')
  })
})

describe('보호 API는 비로그인 게스트에게 여전히 401을 반환한다', () => {
  beforeEach(() => {
    requireUser.mockReset().mockResolvedValue(null)
    guard.mockReset()
    limit.mockReset()
    rpc.mockReset()
    adminFrom.mockReset()
  })

  it('lets a guest read presence-count as numbers only, without checking sign-in', async () => {
    const presence = await import('../src/app/api/bible-world/presence-count/route')
    const presenceResponse = await presence.GET(new Request('https://app.example/api/bible-world/presence-count'))
    expect(presenceResponse.status).toBe(200)
    expect(requireUser).not.toHaveBeenCalled()
    const body = await presenceResponse.json()
    expect(Object.keys(body).sort()).toEqual(['chapel', 'total', 'village'])
    expect(Object.values(body).every((value) => Number.isSafeInteger(value))).toBe(true)
    expect(body).toEqual({ total: 0, chapel: 0, village: 0 })
  })

  it('synagogue-offerings, episode and prayer-room live/safety all reject guests before any DB work', async () => {
    const offerings = await import('../src/app/api/bible-world/synagogue-offerings/route')
    const episode = await import('../src/app/api/bible-world/episode/route')
    const live = await import('../src/app/api/prayer-room/live/route')
    const safety = await import('../src/app/api/prayer-room/safety/route')

    const offeringsResponse = await offerings.GET(new Request('https://app.example/api/bible-world/synagogue-offerings'))
    expect(offeringsResponse.status).toBe(401)

    const episodeRead = await episode.GET(new Request('https://app.example/api/bible-world/episode'))
    expect(episodeRead.status).toBe(401)
    const episodeWrite = await episode.POST(new Request('https://app.example/api/bible-world/episode', {
      method: 'POST', headers: { origin: 'https://app.example', 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'start', version: 0 }),
    }))
    expect(episodeWrite.status).toBe(401)

    const liveResponse = await live.POST(new Request('https://app.example/api/prayer-room/live', {
      method: 'POST', headers: { origin: 'https://app.example', 'content-type': 'application/json' },
      body: JSON.stringify({ roomVersion: 3, visitId: 'b27ab3f0-16cf-4001-8095-c18dea820a20', position: { x: 1, y: 1, facing: 'left', avatarId: 'paul', chapelZ: 0 } }),
    }))
    expect(liveResponse.status).toBe(401)
    expect(liveResponse.headers.get('cache-control')).toBe('private, no-store')

    const safetyResponse = await safety.POST(new Request('https://app.example/api/prayer-room/safety', {
      method: 'POST', headers: { origin: 'https://app.example', 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'list' }),
    }))
    expect(safetyResponse.status).toBe(401)

    expect(adminFrom).not.toHaveBeenCalled()
    expect(rpc).not.toHaveBeenCalled()
    expect(guard).not.toHaveBeenCalled()
  })
})
