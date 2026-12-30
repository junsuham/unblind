import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from '../src/app/api/bible-world/presence-count/route'
import { BibleWorldPresenceTabBadge } from '../src/app/components/BibleWorldPresence'
import { BibleWorldPresencePillView, BibleWorldPresenceHudBadgeView } from '../src/app/pray/BibleWorldPresencePill'
import { BibleWorldCharacterPicker } from '../src/app/pray/BibleWorldCharacterPicker'
import {
  BIBLE_WORLD_PRESENCE_BADGE_CAP,
  BIBLE_WORLD_PRESENCE_CACHE_CONTROL,
  BIBLE_WORLD_PRESENCE_ENDPOINT,
  BIBLE_WORLD_PRESENCE_POLL_MS,
  BIBLE_WORLD_PRESENCE_WINDOW_SECONDS,
  EMPTY_BIBLE_WORLD_PRESENCE,
  bibleWorldPresenceAriaLabel,
  bibleWorldPresenceBadgeText,
  bibleWorldPresenceHudAriaLabel,
  bibleWorldPresenceHudText,
  bibleWorldPresencePillText,
  createBibleWorldPresenceController,
  fetchBibleWorldPresenceCount,
  parseBibleWorldPresenceCount,
  type BibleWorldPresenceCount,
} from '../src/lib/bibleWorldPresence'
import { prayerRoomLiveVersion } from '../src/lib/prayerRoomLive'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

const { from, getUser } = vi.hoisted(() => ({ from: vi.fn(), getUser: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: { from } }))
vi.mock('@/lib/communityRequestUser', () => ({ getCommunityRequestUser: getUser }))

type CountResult = { count: number | null; error: unknown }

function countQuery(result: CountResult) {
  const query = {
    select: vi.fn(), eq: vi.fn(), gt: vi.fn(), not: vi.fn(), is: vi.fn(),
    then: (onFulfilled: (value: CountResult) => unknown, onRejected?: (reason: unknown) => unknown) =>
      Promise.resolve(result).then(onFulfilled, onRejected),
  }
  query.select.mockReturnValue(query)
  query.eq.mockReturnValue(query)
  query.gt.mockReturnValue(query)
  query.not.mockReturnValue(query)
  query.is.mockReturnValue(query)
  return query
}

const url = 'https://app.example/api/bible-world/presence-count'
const send = () => GET(new Request(url))

function mockCounts(chapel: CountResult, village: CountResult) {
  const chapelQuery = countQuery(chapel)
  const villageQuery = countQuery(village)
  from.mockReset()
  from.mockReturnValueOnce(chapelQuery).mockReturnValueOnce(villageQuery)
  return { chapelQuery, villageQuery }
}

describe('Bible World presence count API', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    from.mockReset()
    getUser.mockReset().mockResolvedValue({ id: 'member-a' })
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    errorSpy.mockRestore()
    vi.useRealTimers()
  })

  it('returns three integers only, counted with the same freshness window and world version as the v3 RPC', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-28T08:00:00.000Z'))
    const { chapelQuery, villageQuery } = mockCounts({ count: 2, error: null }, { count: 1, error: null })

    const response = await send()
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe(BIBLE_WORLD_PRESENCE_CACHE_CONTROL)
    expect(response.headers.get('Cache-Control')).toBe('private, max-age=15')
    const body = await response.json()
    expect(body).toEqual({ total: 3, chapel: 2, village: 1 })
    expect(Object.keys(body).sort()).toEqual(['chapel', 'total', 'village'])
    expect(Object.values(body).every((value) => Number.isSafeInteger(value))).toBe(true)
    // The response carries no identifier, nickname, coordinate or chat field.
    expect(JSON.stringify(body)).toBe('{"total":3,"chapel":2,"village":1}')

    expect(from).toHaveBeenCalledTimes(2)
    expect(from).toHaveBeenCalledWith('prayer_room_presence')
    // Both queries are HEAD requests that only ask for a count — no row is fetched.
    for (const query of [chapelQuery, villageQuery]) {
      expect(query.select).toHaveBeenCalledWith('user_id', { count: 'exact', head: true })
      expect(query.eq).toHaveBeenCalledWith('world_version', prayerRoomLiveVersion)
      expect(prayerRoomLiveVersion).toBe(3)
      // now - 15 s, the exact `last_seen > stamp - interval '15 seconds'` peer window.
      expect(query.gt).toHaveBeenCalledWith('last_seen', '2026-12-28T07:59:45.000Z')
      const selected = JSON.stringify(query.select.mock.calls)
      for (const forbidden of ['nickname', 'chat', 'avatar', 'facing', 'visit_id', 'chapel_z', ' x', ' y']) {
        expect(selected).not.toContain(forbidden)
      }
    }
    expect(chapelQuery.not).toHaveBeenCalledWith('chapel_z', 'is', null)
    expect(villageQuery.is).toHaveBeenCalledWith('chapel_z', null)
    expect(chapelQuery.is).not.toHaveBeenCalled()
    expect(villageQuery.not).not.toHaveBeenCalled()
  })

  it('keeps the 15-second window tied to the existing v3 presence SQL and the 30–45 s polling budget', () => {
    const migration = read('../supabase/migrations/20261217120000_world_chat_safety.sql')
    expect(BIBLE_WORLD_PRESENCE_WINDOW_SECONDS).toBe(15)
    expect(migration).toContain("r.last_seen > stamp - interval '15 seconds'")
    expect(migration).toContain('r.world_version = p_world_version')
    expect(BIBLE_WORLD_PRESENCE_POLL_MS).toBeGreaterThanOrEqual(30_000)
    expect(BIBLE_WORLD_PRESENCE_POLL_MS).toBeLessThanOrEqual(45_000)
    expect(BIBLE_WORLD_PRESENCE_CACHE_CONTROL).toBe('private, max-age=15')
  })

  it('serves signed-out guests the same three integers and never checks sign-in', async () => {
    getUser.mockResolvedValueOnce(null)
    mockCounts({ count: 4, error: null }, { count: 2, error: null })
    const response = await send()
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe(BIBLE_WORLD_PRESENCE_CACHE_CONTROL)
    const body = await response.json()
    expect(body).toEqual({ total: 6, chapel: 4, village: 2 })
    expect(Object.keys(body).sort()).toEqual(['chapel', 'total', 'village'])
    expect(JSON.stringify(body)).toBe('{"total":6,"chapel":4,"village":2}')
    // No auth lookup, and no identifier field can leak to an anonymous caller.
    expect(getUser).not.toHaveBeenCalled()
    const route = read('../src/app/api/bible-world/presence-count/route.ts')
    expect(route).not.toContain('getCommunityRequestUser')
    expect(route).not.toContain('401')
    expect(route).not.toContain("select('*')")
    expect(route).toContain("select('user_id', { count: 'exact', head: true })")
  })

  it('falls back to zero numbers (never an error body) for guests when the DB fails', async () => {
    getUser.mockResolvedValueOnce(null)
    from.mockReset()
    from.mockImplementationOnce(() => { throw new Error('network down') })
    const response = await send()
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
    expect(await response.json()).toEqual(EMPTY_BIBLE_WORLD_PRESENCE)
  })

  it('falls back to zero (hidden badges) on database errors, null counts and thrown failures', async () => {
    mockCounts({ count: null, error: { code: '57014' } }, { count: 4, error: null })
    let response = await send()
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
    expect(await response.json()).toEqual(EMPTY_BIBLE_WORLD_PRESENCE)

    mockCounts({ count: 5, error: null }, { count: null, error: { code: 'PGRST000' } })
    response = await send()
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ total: 0, chapel: 0, village: 0 })

    mockCounts({ count: null, error: null }, { count: null, error: null })
    response = await send()
    expect(await response.json()).toEqual({ total: 0, chapel: 0, village: 0 })

    from.mockReset()
    from.mockImplementationOnce(() => { throw new Error('network down') })
    response = await send()
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ total: 0, chapel: 0, village: 0 })
    expect(errorSpy).toHaveBeenCalled()
  })

  it('never returns a raw error message or row data when the DB fails', async () => {
    mockCounts({ count: null, error: { code: '42501', message: 'permission denied for table prayer_room_presence' } }, { count: null, error: null })
    const response = await send()
    const text = await response.text()
    expect(text).toBe(JSON.stringify(EMPTY_BIBLE_WORLD_PRESENCE))
    expect(text).not.toContain('permission')
    expect(text).not.toContain('prayer_room_presence')
  })
})

describe('Bible World presence validation and formatting', () => {
  it('keeps only the three non-negative integers and drops any other field', () => {
    expect(parseBibleWorldPresenceCount({ total: 3, chapel: 2, village: 1, nickname: '누출', userId: 'u-1' }))
      .toEqual({ total: 3, chapel: 2, village: 1 })
    expect(Object.keys(parseBibleWorldPresenceCount({ total: 3, chapel: 2, village: 1, nickname: '누출' })!).sort())
      .toEqual(['chapel', 'total', 'village'])
    // An under-reported total never hides people who are counted in a room.
    expect(parseBibleWorldPresenceCount({ total: 1, chapel: 2, village: 1 }))
      .toEqual({ total: 3, chapel: 2, village: 1 })
    for (const invalid of [
      null, undefined, 'x', [], { total: 1, chapel: 1 },
      { total: -1, chapel: 0, village: 0 }, { total: 1.5, chapel: 1, village: 0 },
      { total: Number.NaN, chapel: 0, village: 0 }, { total: Infinity, chapel: 0, village: 0 },
      { total: '3', chapel: 2, village: 1 }, { total: 3, chapel: null, village: 1 },
    ]) {
      expect(parseBibleWorldPresenceCount(invalid)).toBeNull()
    }
  })

  it('shows nothing at zero, shows 1–9 plainly and caps at 9+', () => {
    expect(BIBLE_WORLD_PRESENCE_BADGE_CAP).toBe(9)
    expect(bibleWorldPresenceBadgeText(0)).toBeNull()
    expect(bibleWorldPresenceBadgeText(-3)).toBeNull()
    expect(bibleWorldPresenceBadgeText(Number.NaN)).toBeNull()
    expect(bibleWorldPresenceBadgeText(1)).toBe('1')
    expect(bibleWorldPresenceBadgeText(3)).toBe('3')
    expect(bibleWorldPresenceBadgeText(9)).toBe('9')
    expect(bibleWorldPresenceBadgeText(10)).toBe('9+')
    expect(bibleWorldPresenceBadgeText(120)).toBe('9+')
  })

  it('names only the rooms that have people and still answers cold at zero', () => {
    expect(bibleWorldPresencePillText({ chapel: 0, village: 0 })).toBe('지금 0명 함께 있어요')
    expect(bibleWorldPresencePillText({ chapel: 2, village: 1 })).toBe('지금 예배당 2명 · 마을 1명 함께 있어요')
    expect(bibleWorldPresencePillText({ chapel: 2, village: 0 })).toBe('지금 예배당 2명 함께 있어요')
    expect(bibleWorldPresencePillText({ chapel: 0, village: 3 })).toBe('지금 마을 3명 함께 있어요')
    expect(bibleWorldPresencePillText({ chapel: -1, village: 0 })).toBe('지금 0명 함께 있어요')
    expect(bibleWorldPresenceHudText(0)).toBe('지금 0명')
    expect(bibleWorldPresenceHudText(3)).toBe('지금 3명')
    expect(bibleWorldPresenceHudText(Number.NaN)).toBe('지금 0명')
    expect(bibleWorldPresenceHudAriaLabel(0)).toBe('지금 0명 접속 중')
    expect(bibleWorldPresenceHudAriaLabel(12)).toBe('지금 12명 접속 중')
  })

  it('describes the count for assistive tech only when someone is connected', () => {
    expect(bibleWorldPresenceAriaLabel(0)).toBeNull()
    expect(bibleWorldPresenceAriaLabel(3)).toBe('지금 3명 접속 중')
    expect(bibleWorldPresenceAriaLabel(12)).toBe('지금 12명 접속 중')
  })
})

describe('Bible World presence polling', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('polls only while visible, skips while hidden, avoids overlap and stops cleanly', async () => {
    vi.useFakeTimers()
    const changes: BibleWorldPresenceCount[] = []
    let visible = true
    let resolveSecond: ((value: BibleWorldPresenceCount | null) => void) | null = null
    const fetchCount = vi.fn()
      .mockResolvedValueOnce({ total: 3, chapel: 2, village: 1 })
      .mockImplementationOnce(() => new Promise((resolve) => { resolveSecond = resolve }))
      .mockResolvedValueOnce({ total: 1, chapel: 0, village: 1 })

    const controller = createBibleWorldPresenceController({
      fetchCount,
      onChange: (next) => changes.push(next),
      isVisible: () => visible,
    })
    try {
      await controller.poll()
      expect(changes).toEqual([{ total: 3, chapel: 2, village: 1 }])

      // Hidden tab: interval ticks do nothing.
      visible = false
      await vi.advanceTimersByTimeAsync(BIBLE_WORLD_PRESENCE_POLL_MS * 2)
      expect(fetchCount).toHaveBeenCalledTimes(1)

      // Visible again: the next 40 s tick polls once, and an overlapping poll is skipped.
      visible = true
      await vi.advanceTimersByTimeAsync(BIBLE_WORLD_PRESENCE_POLL_MS)
      expect(fetchCount).toHaveBeenCalledTimes(2)
      await controller.poll()
      expect(fetchCount).toHaveBeenCalledTimes(2)
      resolveSecond!({ total: 5, chapel: 5, village: 0 })
      await Promise.resolve()
      await Promise.resolve()
      expect(changes).toEqual([
        { total: 3, chapel: 2, village: 1 },
        { total: 5, chapel: 5, village: 0 },
      ])

      await controller.poll()
      expect(changes[2]).toEqual({ total: 1, chapel: 0, village: 1 })

      // After stop(), interval ticks stop and a late resolution is ignored.
      controller.stop()
      await vi.advanceTimersByTimeAsync(BIBLE_WORLD_PRESENCE_POLL_MS * 3)
      expect(fetchCount).toHaveBeenCalledTimes(3)
      expect(changes).toHaveLength(3)
    } finally {
      controller.stop()
    }
  })

  it('settles on zero when the fetch fails or returns null', async () => {
    vi.useFakeTimers()
    const changes: BibleWorldPresenceCount[] = []
    const fetchCount = vi.fn()
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ total: 2, chapel: 0, village: 2 })
    const controller = createBibleWorldPresenceController({
      fetchCount,
      onChange: (next) => changes.push(next),
      isVisible: () => true,
      intervalMs: 40_000,
    })
    try {
      await controller.poll()
      await controller.poll()
      await controller.poll()
      expect(changes).toEqual([
        { total: 0, chapel: 0, village: 0 },
        { total: 0, chapel: 0, village: 0 },
        { total: 2, chapel: 0, village: 2 },
      ])
    } finally {
      controller.stop()
    }
  })

  it('does not poll before the first poll call even when the interval elapses', async () => {
    vi.useFakeTimers()
    const fetchCount = vi.fn().mockResolvedValue({ total: 1, chapel: 1, village: 0 })
    const controller = createBibleWorldPresenceController({
      fetchCount,
      onChange: () => undefined,
      isVisible: () => false,
      intervalMs: 40_000,
    })
    try {
      await vi.advanceTimersByTimeAsync(120_000)
      expect(fetchCount).not.toHaveBeenCalled()
    } finally {
      controller.stop()
    }
  })

  it('fetches the count endpoint without no-store so the 15 s private cache can absorb remounts', async () => {
    const fetcher = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ total: 3, chapel: 2, village: 1, nickname: '누출' }),
    })
    const parsed = await fetchBibleWorldPresenceCount(fetcher as unknown as typeof fetch)
    expect(parsed).toEqual({ total: 3, chapel: 2, village: 1 })
    expect(fetcher).toHaveBeenCalledTimes(1)
    const [target, init] = fetcher.mock.calls[0]
    expect(target).toBe(BIBLE_WORLD_PRESENCE_ENDPOINT)
    expect(target).toBe('/api/bible-world/presence-count')
    expect(init).not.toHaveProperty('cache')
    expect(init.signal).toBeInstanceOf(AbortSignal)

    for (const response of [
      { ok: false, status: 401, json: async () => ({ error: 'nope' }) },
      { ok: false, status: 503, json: async () => ({}) },
      { ok: true, json: async () => { throw new Error('bad json') } },
      { ok: true, json: async () => ({ total: 'many' }) },
    ]) {
      const fetcher2 = vi.fn().mockResolvedValue(response)
      await expect(fetchBibleWorldPresenceCount(fetcher2 as unknown as typeof fetch)).resolves.toBeNull()
    }
    const rejecting = vi.fn().mockRejectedValue(new Error('network'))
    await expect(fetchBibleWorldPresenceCount(rejecting as unknown as typeof fetch)).resolves.toBeNull()
  })
})

describe('Bible World presence badge UI', () => {
  it('renders no tab badge at zero and a capped glowing badge at 1+', () => {
    expect(renderToStaticMarkup(createElement(BibleWorldPresenceTabBadge, { count: EMPTY_BIBLE_WORLD_PRESENCE }))).toBe('')

    const three = renderToStaticMarkup(createElement(BibleWorldPresenceTabBadge, {
      count: { total: 3, chapel: 2, village: 1 },
    }))
    expect(three).toContain('class="ub-tabbar-presence"')
    expect(three).toContain('data-bible-world-presence="3"')
    expect(three).toContain('data-count="3"')
    expect(three).toContain('class="ub-tabbar-presence-dot"')
    expect(three).toContain('class="ub-tabbar-presence-count">3<')
    expect(three).toContain('aria-hidden="true"')

    const many = renderToStaticMarkup(createElement(BibleWorldPresenceTabBadge, {
      count: { total: 12, chapel: 0, village: 12 },
    }))
    expect(many).toContain('data-count="9+"')
    expect(many).toContain('>9+<')
    expect(many).not.toContain('>12<')
  })

  it('renders the picker pill at zero too and the calm room line at 1+', () => {
    const empty = renderToStaticMarkup(createElement(BibleWorldPresencePillView, { count: EMPTY_BIBLE_WORLD_PRESENCE }))
    expect(empty).toContain('data-bible-world-presence-pill')
    expect(empty).toContain('data-total="0"')
    expect(empty).toContain('data-empty=""')
    expect(empty).toContain('지금 0명 함께 있어요')

    const pill = renderToStaticMarkup(createElement(BibleWorldPresencePillView, {
      count: { total: 3, chapel: 2, village: 1 },
    }))
    expect(pill).toContain('data-bible-world-presence-pill')
    expect(pill).toContain('data-total="3"')
    expect(pill).not.toContain('data-empty')
    expect(pill).toContain('지금 예배당 2명 · 마을 1명 함께 있어요')

    const villageOnly = renderToStaticMarkup(createElement(BibleWorldPresencePillView, {
      count: { total: 1, chapel: 0, village: 1 },
    }))
    expect(villageOnly).toContain('지금 마을 1명 함께 있어요')
    expect(villageOnly).not.toContain('예배당 0명')
  })

  it('renders the compact 3D HUD badge at zero and at 1+ with a screen-reader label', () => {
    const empty = renderToStaticMarkup(createElement(BibleWorldPresenceHudBadgeView, { count: EMPTY_BIBLE_WORLD_PRESENCE }))
    expect(empty).toContain('data-bible-world-presence-hud')
    expect(empty).toContain('data-total="0"')
    expect(empty).toContain('data-empty=""')
    expect(empty).toContain('지금 0명')
    expect(empty).toContain('지금 0명 접속 중')

    const three = renderToStaticMarkup(createElement(BibleWorldPresenceHudBadgeView, {
      count: { total: 3, chapel: 2, village: 1 },
    }))
    expect(three).toContain('data-total="3"')
    expect(three).not.toContain('data-empty')
    expect(three).toContain('지금 3명')
    expect(three).toContain('지금 3명 접속 중')
  })

  it('shows the presence pill in the server-rendered picker for guests and members alike', () => {
    const html = renderToStaticMarkup(createElement(BibleWorldCharacterPicker))
    expect(html).toContain('캐릭터 선택')
    expect(html).toContain('data-bible-world-presence-pill')
    expect(html).toContain('지금 0명 함께 있어요')

    const guestHtml = renderToStaticMarkup(createElement(BibleWorldCharacterPicker, { isGuest: true }))
    expect(guestHtml).toContain('data-bible-world-presence-pill')
    expect(guestHtml).toContain('지금 0명 함께 있어요')
  })

  it('places the live HUD badge inside all three 3D screens without blocking drag', () => {
    const world = read('../src/app/pray/UnblindWorld.tsx')
    expect(world).toContain("import { BibleWorldPresenceHudBadge } from './BibleWorldPresencePill'")
    expect(world).toContain('<BibleWorldPresenceHudBadge />')
    expect(world).toContain('<div className={styles.presenceDock}><BibleWorldPresenceHudBadge /></div>')
    const worldCss = read('../src/app/pray/UnblindWorld.module.css')
    expect(worldCss).toMatch(/\.presenceDock\s*\{[^}]*pointer-events:\s*none;/)
    expect(worldCss).toMatch(/\.status:not\(\[hidden\]\)\s*\{\s*display:\s*flex;\s*justify-content:\s*center;\s*\}/)

    const scene = read('../src/app/pray/PrayerRoomScene.tsx')
    expect(scene).toContain("import { BibleWorldPresenceHudBadge } from './BibleWorldPresencePill'")
    expect(scene).toContain('{!localReview && <div className={styles.presenceDock}><BibleWorldPresenceHudBadge /></div>}')
    const sceneCss = read('../src/app/pray/PrayerRoomScene.module.css')
    expect(sceneCss).toMatch(/\.presenceDock\s*\{[\s\S]*?pointer-events:\s*none;/)

    const trail = read('../src/app/pray/golgotha/GolgothaJourney.tsx')
    expect(trail).toContain("import { BibleWorldPresenceHudBadge } from '../BibleWorldPresencePill'")
    expect(trail).toContain('<BibleWorldPresenceHudBadge />')
    const trailCss = read('../src/app/pray/golgotha/GolgothaJourney.module.css')
    expect(trailCss).toMatch(/\.presence\s*\{[^}]*margin-left:\s*auto;/)

    const pillCss = read('../src/app/pray/BibleWorldPresencePill.module.css')
    const hudBadge = pillCss.match(/\.hudBadge\s*\{([\s\S]*?)\}/)?.[1] ?? ''
    expect(hudBadge).toContain('pointer-events: none;')
    expect(hudBadge).toContain('white-space: nowrap;')
    expect(pillCss).toContain('.hudBadge[data-empty] .dot')
  })

  it('wires the badge into the bottom tab bar and the pill into the picker', () => {
    const appShell = read('../src/app/components/ui/AppShell.tsx')
    expect(appShell).toContain("import { BibleWorldPresenceTabBadge } from '@/app/components/BibleWorldPresence'")
    expect(appShell).toContain("import { useBibleWorldPresence } from '@/app/components/useBibleWorldPresence'")
    expect(appShell).toContain('const bibleWorldPresence = useBibleWorldPresence()')
    expect(appShell).toContain("const presenceLabel = tab.key === 'prayer' ? bibleWorldPresenceAriaLabel(bibleWorldPresence.total) : null")
    expect(appShell).toContain("{tab.key === 'prayer' && <BibleWorldPresenceTabBadge count={bibleWorldPresence} />}")
    expect(appShell).toContain('`${tab.label} · ${presenceLabel}`')
    // Other tabs and the existing red new-activity dot stay untouched.
    expect(appShell).toContain("const hasNewActivity = (isBoard && newBoards.has(tab.key)) || (tab.key === 'notifications' && hasUnreadNotifications)")
    expect(appShell).toContain("{hasNewActivity && (")

    const picker = read('../src/app/pray/BibleWorldCharacterPicker.tsx')
    expect(picker).toContain("import { BibleWorldPresencePill } from './BibleWorldPresencePill'")
    expect(picker).toContain('<BibleWorldPresencePill />')
    expect(picker).not.toContain('{!isGuest && <BibleWorldPresencePill />}')

    const hook = read('../src/app/components/useBibleWorldPresence.ts')
    expect(hook).toContain("'use client'")
    expect(hook).toContain("isVisible: () => document.visibilityState === 'visible'")
    expect(hook).toContain("document.addEventListener('visibilitychange', poll)")
    expect(hook).toContain("window.addEventListener('pageshow', poll)")
    expect(hook).toContain('controller.stop()')
    expect(hook).toContain('createBibleWorldPresenceController')

    const badge = read('../src/app/components/BibleWorldPresence.tsx')
    expect(badge).toContain("'use client'")
    expect(badge).toContain('if (!text) return null')
  })

  it('styles the tab badge and pill with reduced-motion support and no horizontal overflow', () => {
    const globals = read('../src/app/globals.css')
    const badge = globals.match(/\.ub-tabbar-presence\s*\{([\s\S]*?)\}/)?.[1] ?? ''
    expect(badge).toContain('position: absolute;')
    expect(badge).toContain('left: calc(50% + 3px);')
    expect(badge).toContain('background: var(--ub-tabbar-presence-bg);')
    expect(badge).toContain('color: var(--ub-tabbar-presence-ink);')
    expect(badge).toContain('pointer-events: none;')
    const dot = globals.match(/\.ub-tabbar-presence-dot\s*\{([\s\S]*?)\}/)?.[1] ?? ''
    expect(dot).toContain('animation: ub-tabbar-presence-pulse 2.4s ease-out infinite;')
    expect(globals).toContain('@keyframes ub-tabbar-presence-pulse')
    expect(globals).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.ub-tabbar-presence-dot \{ animation: none; \}\s*\}/)
    expect(globals).toContain('--ub-tabbar-presence-bg: linear-gradient(135deg, #1b9e77 0%, #0e7559 100%);')
    expect(globals).toContain('--ub-tabbar-presence-bg: linear-gradient(135deg, #3acfa0 0%, #17906d 100%);')

    const pill = read('../src/app/pray/BibleWorldPresencePill.module.css')
    expect(pill).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.dot \{ animation: none; \}\s*\}/)
    expect(pill).toContain('max-width: 100%;')
    expect(pill).toContain('animation: pillPulse 2.4s ease-out infinite;')
  })

  it('does not force a new card into the home app drawer (which has no Bible World entry)', () => {
    const drawer = read('../src/app/components/HomeAppDrawer.tsx')
    expect(drawer).not.toContain('바이블 월드')
    expect(drawer).not.toContain('presence-count')
  })
})
