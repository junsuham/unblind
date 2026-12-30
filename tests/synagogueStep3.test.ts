import { readFileSync, existsSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  EMPTY_SYNAGOGUE_OFFERINGS,
  SYNAGOGUE_DECOR_LAMP_SLOTS,
  SYNAGOGUE_INTENTION_LABELS,
  SYNAGOGUE_INTENTION_TAGS,
  SYNAGOGUE_LAMP_SLOT_COUNT,
  SYNAGOGUE_OFFERING_ENDPOINT,
  SYNAGOGUE_OFFERING_KINDS,
  SYNAGOGUE_OFFERING_LABELS,
  SYNAGOGUE_PREVIEW_BADGE,
  SYNAGOGUE_PREVIEW_LAMP_SLOT,
  SYNAGOGUE_PREVIEW_STONE_SLOT,
  SYNAGOGUE_SLOT_COUNT,
  SYNAGOGUE_STONE_SLOT_COUNT,
  applySynagoguePreview,
  buildSynagogueOfferingsPayload,
  isSynagogueSchemaPending,
  parseSynagogueOfferingRows,
  parseSynagogueOfferingsResponse,
  parseSynagoguePlaceCommand,
  resolveSynagogueSlots,
  summarizeSynagogueOfferings,
  type SynagogueOffering,
} from '../src/lib/synagogueOfferings'
import {
  canWalkChapelSegment,
  chapelPews,
  chapelSeatHeight,
  chapelSeats,
  planChapelWalk,
  sitInChapel,
  startChapel,
} from '../src/lib/prayerChapel'
import { synagogueRenderMetrics, synagogueSlotPositions } from '../src/app/pray/synagogueGeometry'
import { SynagogueOfferingSheet } from '../src/app/pray/SynagogueOfferingSheet'
import { worldViewer } from '../src/lib/worldViewer'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), rpc: vi.fn(), limit: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/communityRequestUser', () => ({ getCommunityRequestUser: mocks.getUser }))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: { rpc: mocks.rpc } }))
vi.mock('@/lib/rateLimit', () => ({ consumeRequestRateLimit: mocks.limit }))

const MIGRATION = '../supabase/migrations/20261229090000_synagogue_ritual_offerings.sql'
const BANNED_LAMP_WORDS = ['연등', '등불', '연꽃', '합장', '부처', '불교', '사찰', '목탁', '염주', '108배']

const iso = (offsetMs = 0) => new Date(Date.UTC(2026, 11, 29, 0, 0, 0) + offsetMs).toISOString()
const offering = (partial: Partial<SynagogueOffering> & Pick<SynagogueOffering, 'slotIndex' | 'kind'>): SynagogueOffering => ({
  intentionTag: null, isMine: false, createdAt: iso(), expiresAt: iso(86_400_000), ...partial,
})
const row = (partial: Record<string, unknown>) => ({
  slot_index: 0, kind: 'oil_lamp', intention_tag: null, is_mine: false,
  created_at: iso(), expires_at: iso(86_400_000), ...partial,
})

describe('Step 3 마이그레이션 정적 검증 — 회당 등잔·기념돌', () => {
  const sql = existsSync(new URL(MIGRATION, import.meta.url)) ? read(MIGRATION) : ''
  const projectionBlock = sql.match(/jsonb_build_object\(\s*('slot_index'[\s\S]*?)\n\s*\) order by/)?.[1] ?? ''

  it('creates the synagogue_offerings table with the exact allowlists and daily unique key', () => {
    expect(sql).toContain('create table public.synagogue_offerings')
    for (const column of ['id uuid primary key', 'user_id uuid not null references auth.users(id)', 'kind text not null', 'slot_index smallint not null', 'intention_tag text', 'lit_date date not null', 'created_at timestamptz', 'expires_at timestamptz not null']) {
      expect(sql).toContain(column)
    }
    expect(sql).toContain("kind in ('oil_lamp', 'memorial_stone')")
    expect(sql).toContain("intention_tag in ('peace', 'gratitude', 'family', 'guidance', 'healing', 'church')")
    expect(sql).toContain("slot_index between 0 and 11")
    expect(sql).toContain("slot_index between 12 and 23")
    expect(sql).toContain('unique (user_id, kind, lit_date)')
    expect(sql).toContain('on delete cascade')
  })

  it('enables RLS, locks the table to the service role and grants the RPCs only to service_role', () => {
    expect(sql).toContain('alter table public.synagogue_offerings enable row level security')
    expect(sql).toContain('revoke all on public.synagogue_offerings from public, anon, authenticated')
    expect(sql).toContain('grant select, insert, update, delete on public.synagogue_offerings to service_role')
    expect(sql).not.toMatch(/create policy[\s\S]*synagogue_offerings/i)
    const getFunction = sql.split('create function public.get_active_synagogue_offerings')[1] ?? ''
    const placeFunction = sql.split('create function public.place_synagogue_offering')[1] ?? ''
    for (const body of [getFunction, placeFunction]) {
      expect(body).toContain('security definer')
      expect(body).toContain('set search_path = public')
      expect(body).toContain('public.community_member_is_eligible(p_user_id)')
      expect(body).toContain("errcode = '42501'")
      expect(body).toContain('revoke all on function')
      expect(body).toContain('to service_role')
    }
    expect(getFunction).not.toMatch(/grant execute[^;]*to\s+(public|anon|authenticated)/)
    expect(placeFunction).not.toMatch(/grant execute[^;]*to\s+(public|anon|authenticated)/)
  })

  it('projects only { slot_index, kind, intention_tag, is_mine, created_at, expires_at } — zero PII', () => {
    expect(projectionBlock).not.toBe('')
    const keys = [...projectionBlock.matchAll(/'([a-z_]+)',/g)].map((match) => match[1])
    expect(keys).toEqual(['slot_index', 'kind', 'intention_tag', 'is_mine', 'created_at', 'expires_at'])
    for (const pii of ['email', 'nickname', 'real_name', 'full_name', 'phone', "'user_id'"]) {
      expect(projectionBlock.toLowerCase()).not.toContain(pii)
    }
    // The only user reference is the server-side ownership comparison.
    expect(projectionBlock).toContain("'is_mine', o.user_id = p_user_id")
    expect(sql).toContain('where o.expires_at > now()')
  })

  it('places one offering per KST day: lamp 24h, stone 7d, first free slot, idempotent retry', () => {
    expect(sql).toContain("(now() at time zone 'Asia/Seoul')::date")
    expect(sql).toContain("interval '24 hours'")
    expect(sql).toContain("interval '7 days'")
    expect(sql).toContain('pg_advisory_xact_lock')
    expect(sql).toContain('generate_series(room_first, room_last)')
    expect(sql).toContain("status := 'already_today'")
    expect(sql).toContain("'status', 'full'")
    expect(sql).toContain('expires_at > now()')
  })

  it('never uses Buddhist lamp wording and keeps the migration order sorted', () => {
    for (const banned of BANNED_LAMP_WORDS) expect(sql).not.toContain(banned)
    expect('20261229090000_synagogue_ritual_offerings.sql' > '20261227150000_manitto_maker_two_truths_one_lie.sql').toBe(true)
  })
})

describe('Step 3 공유 헬퍼 — allowlist·파싱·슬롯', () => {
  it('exposes exactly six intention tags with Korean labels and both offering kinds', () => {
    expect(SYNAGOGUE_OFFERING_KINDS).toEqual(['oil_lamp', 'memorial_stone'])
    expect(SYNAGOGUE_INTENTION_TAGS).toEqual(['peace', 'gratitude', 'family', 'guidance', 'healing', 'church'])
    expect(Object.values(SYNAGOGUE_INTENTION_LABELS)).toEqual(['평안', '감사', '가정', '인도', '회복', '교회'])
    expect(SYNAGOGUE_OFFERING_ENDPOINT).toBe('/api/bible-world/synagogue-offerings')
    expect(SYNAGOGUE_LAMP_SLOT_COUNT).toBe(12)
    expect(SYNAGOGUE_STONE_SLOT_COUNT).toBe(12)
    expect(SYNAGOGUE_SLOT_COUNT).toBe(24)
    expect(SYNAGOGUE_PREVIEW_BADGE).toBe('저장소 연결 전 · 이 화면 미리보기만 동작')
  })

  it('accepts only { kind, intention_tag } and rejects free text, ids and extra keys', () => {
    expect(parseSynagoguePlaceCommand({ kind: 'oil_lamp' })).toEqual({ kind: 'oil_lamp', intentionTag: null })
    expect(parseSynagoguePlaceCommand({ kind: 'memorial_stone', intention_tag: null })).toEqual({ kind: 'memorial_stone', intentionTag: null })
    expect(parseSynagoguePlaceCommand({ kind: 'oil_lamp', intention_tag: 'peace' })).toEqual({ kind: 'oil_lamp', intentionTag: 'peace' })
    for (const tag of SYNAGOGUE_INTENTION_TAGS) {
      expect(parseSynagoguePlaceCommand({ kind: 'oil_lamp', intention_tag: tag })?.intentionTag).toBe(tag)
    }
    for (const bad of [
      null, undefined, 'oil_lamp', [], {}, { kind: 'candle' }, { kind: 'oil_lamp', intention_tag: '평안하소서' },
      { kind: 'oil_lamp', intention_tag: 1 }, { kind: 'oil_lamp', prayer: '자유 텍스트' },
      { kind: 'oil_lamp', user_id: 'someone' }, { kind: 'oil_lamp', intention_tag: 'peace', nickname: 'x' },
      { kind: 'oil_lamp', intention_tag: ['peace'] }, { kind: 3 },
    ]) expect(parseSynagoguePlaceCommand(bad), JSON.stringify(bad)).toBeNull()
  })

  it('parses RPC rows strictly: slot range per kind, allowlisted tag, unexpired, unique slots', () => {
    const rows = [
      row({ slot_index: 0, kind: 'oil_lamp', intention_tag: 'peace', is_mine: true }),
      row({ slot_index: 11, kind: 'oil_lamp' }),
      row({ slot_index: 12, kind: 'memorial_stone', intention_tag: 'church' }),
      row({ slot_index: 23, kind: 'memorial_stone' }),
      row({ slot_index: 5, kind: 'memorial_stone' }), // stone outside 12..23
      row({ slot_index: 13, kind: 'oil_lamp' }), // lamp outside 0..11
      row({ slot_index: 2, kind: 'oil_lamp', intention_tag: 'free text' }),
      row({ slot_index: 2, kind: 'oil_lamp', intention_tag: null }), // duplicate slot 2 (valid, first wins below)
      row({ slot_index: 2, kind: 'oil_lamp', intention_tag: 'gratitude' }),
      row({ slot_index: 3, kind: 'oil_lamp', expires_at: iso(-1000) }), // expired
      row({ slot_index: 4, kind: 'candle' }),
      row({ slot_index: 4, kind: 'oil_lamp', created_at: 'not a date' }),
      null, 'x', [],
    ]
    const parsed = parseSynagogueOfferingRows(rows, Date.parse(iso()))
    expect(parsed.map((item) => `${item.kind}:${item.slotIndex}`)).toEqual([
      'oil_lamp:0', 'oil_lamp:2', 'oil_lamp:11', 'memorial_stone:12', 'memorial_stone:23',
    ])
    expect(parsed[0]).toMatchObject({ intentionTag: 'peace', isMine: true })
    expect(parsed.find((item) => item.slotIndex === 2)?.intentionTag).toBeNull()
    expect(parseSynagogueOfferingRows(null)).toEqual([])
  })

  it('summarizes counts and ownership and rebuilds payloads from scratch', () => {
    const list = [
      offering({ slotIndex: 0, kind: 'oil_lamp', isMine: true }),
      offering({ slotIndex: 3, kind: 'oil_lamp' }),
      offering({ slotIndex: 15, kind: 'memorial_stone' }),
    ]
    expect(summarizeSynagogueOfferings(list)).toEqual({ counts: { oil_lamp: 2, memorial_stone: 1 }, mine: { oil_lamp: true, memorial_stone: false } })
    expect(buildSynagogueOfferingsPayload(list, true)).toEqual({
      offerings: list, counts: { oil_lamp: 2, memorial_stone: 1 }, mine: { oil_lamp: true, memorial_stone: false }, dbReady: true,
    })
    // A forged counts/mine block is ignored: the server payload is re-derived from rows.
    const forged = parseSynagogueOfferingsResponse({
      offerings: [row({ slot_index: 1, kind: 'oil_lamp', is_mine: true })],
      counts: { oil_lamp: 999, memorial_stone: 999 }, mine: { oil_lamp: false, memorial_stone: true }, dbReady: true,
    }, Date.parse(iso()))
    expect(forged?.counts).toEqual({ oil_lamp: 1, memorial_stone: 0 })
    expect(forged?.mine).toEqual({ oil_lamp: true, memorial_stone: false })
    expect(parseSynagogueOfferingsResponse({ error: 'nope' })).toBeNull()
    expect(parseSynagogueOfferingsResponse(null)).toBeNull()
  })

  it('detects the pending migration error codes without treating a real outage as pending', () => {
    for (const error of [{ code: '42P01' }, { code: '42883' }, { code: 'PGRST202' }, { code: 'PGRST205' }, { message: 'Could not find the function public.get_active_synagogue_offerings' }]) {
      expect(isSynagogueSchemaPending(error)).toBe(true)
    }
    for (const error of [null, undefined, {}, { code: '23505' }, { code: '42501' }, new Error('timeout')]) {
      expect(isSynagogueSchemaPending(error)).toBe(false)
    }
  })

  it('resolves 24 physical slots: real offerings win, three gentle decor lamps fill empty lamp slots', () => {
    const empty = resolveSynagogueSlots([])
    expect(empty).toHaveLength(24)
    expect(empty.filter((slot) => slot.lit && slot.decor).map((slot) => slot.slotIndex)).toEqual([...SYNAGOGUE_DECOR_LAMP_SLOTS])
    expect(empty.filter((slot) => slot.kind === 'memorial_stone' && slot.lit)).toHaveLength(0)
    expect(SYNAGOGUE_DECOR_LAMP_SLOTS.length).toBeGreaterThanOrEqual(2)
    expect(SYNAGOGUE_DECOR_LAMP_SLOTS.length).toBeLessThanOrEqual(3)

    const occupied: SynagogueOffering[] = [
      offering({ slotIndex: 1, kind: 'oil_lamp', isMine: true, intentionTag: 'peace' }),
      offering({ slotIndex: 4, kind: 'oil_lamp' }),
      offering({ slotIndex: 12, kind: 'memorial_stone', intentionTag: 'church' }),
      offering({ slotIndex: 30, kind: 'memorial_stone' }), // invalid, ignored
    ]
    const slots = resolveSynagogueSlots(occupied)
    expect(slots[1]).toMatchObject({ lit: true, mine: true, decor: false, intentionTag: 'peace' })
    expect(slots[4]).toMatchObject({ lit: true, decor: false })
    expect(slots[6]).toMatchObject({ lit: true, decor: true }) // decor fills a free lamp slot
    expect(slots[9]).toMatchObject({ lit: true, decor: true })
    expect(slots.filter((slot) => slot.kind === 'oil_lamp' && slot.lit)).toHaveLength(4)
    expect(slots[12]).toMatchObject({ lit: true, mine: false, intentionTag: 'church' })
    expect(slots.filter((slot) => slot.lit).map((slot) => slot.slotIndex)).toEqual([1, 4, 6, 9, 12])
    // No slot is ever lit twice or duplicated.
    expect(new Set(slots.map((slot) => slot.slotIndex)).size).toBe(24)
  })

  it('merges the local preview only while the database is not ready', () => {
    const pending = { ...EMPTY_SYNAGOGUE_OFFERINGS, dbReady: false }
    const previewed = applySynagoguePreview(pending, { oil_lamp: true, memorial_stone: true }, new Date('2026-12-29T00:00:00Z'))
    expect(previewed.dbReady).toBe(false)
    expect(previewed.counts).toEqual({ oil_lamp: 1, memorial_stone: 1 })
    expect(previewed.mine).toEqual({ oil_lamp: true, memorial_stone: true })
    expect(previewed.offerings.map((item) => item.slotIndex).sort((a, b) => a - b)).toEqual([SYNAGOGUE_PREVIEW_LAMP_SLOT, SYNAGOGUE_PREVIEW_STONE_SLOT])
    expect(previewed.offerings.every((item) => item.isMine)).toBe(true)
    expect(applySynagoguePreview(pending, { oil_lamp: false, memorial_stone: false }).offerings).toEqual([])
    // Once the database is ready the preview is ignored.
    const ready = { ...EMPTY_SYNAGOGUE_OFFERINGS, dbReady: true }
    expect(applySynagoguePreview(ready, { oil_lamp: true, memorial_stone: true })).toEqual(ready)
  })
})

describe('Step 3 회당 좌석·충돌 호환성 (prayerChapel.ts)', () => {
  it('keeps all 12 seat anchors, chapelSeatHeight 0.475 and the pew/altar footprints unchanged', () => {
    expect(chapelSeatHeight).toBe(0.475)
    expect(chapelSeats).toHaveLength(12)
    expect(chapelSeats.every((seat) => seat.height === chapelSeatHeight)).toBe(true)
    expect(chapelPews).toEqual([
      { x: -3.25, z: -2.6 }, { x: 3.25, z: -2.6 }, { x: -3.25, z: -0.25 }, { x: 3.25, z: -0.25 }, { x: -3.25, z: 2.1 }, { x: 3.25, z: 2.1 },
    ])
    // The old communion table collision box: x∈[-1.28,1.28], front edge z = -4.552.
    expect(canWalkChapelSegment({ x: 0, z: -4.0 }, { x: 0, z: -5.2 })).toBe(false)
    expect(canWalkChapelSegment({ x: -1.2, z: -4.0 }, { x: -1.2, z: -5.2 })).toBe(false)
    expect(canWalkChapelSegment({ x: 0, z: 0.8 }, { x: 0, z: 4.4 })).toBe(true)
    expect(canWalkChapelSegment({ x: -1.5, z: 2.1 }, { x: -4.6, z: 2.1 })).toBe(false)
    // The start position is walkable and planned routes avoid the benches.
    const start = startChapel()
    expect(start).toMatchObject({ x: 0, z: 3.12, seatId: null })
    const route = planChapelWalk(start, { x: -2.63, z: 1.11 })
    expect(route.length).toBeGreaterThan(0)
    expect(route.at(-1)).toEqual({ x: -2.63, z: 1.11 })
    const seated = sitInChapel({ ...start, x: -2.63, z: 1.11 }, 10, new Set())
    expect(seated.seatId).toBe(10)
    expect(seated).toMatchObject({ x: -2.63, z: 1.995 })
  })

  it('keeps the procedural Bima inside the old altar footprint and the seat surface at 0.475', () => {
    const m = synagogueRenderMetrics
    expect(m.bima.halfWidth).toBe(1.28)
    expect(m.bima.frontZ).toBeCloseTo(-4.552, 3)
    expect(m.bima.centerZ).toBeGreaterThan(-5.05)
    expect(m.bima.centerZ).toBeLessThan(-4.95)
    // Seat slab 0.42 + 0.058 linen cushion = 0.478 ≈ chapelSeatHeight (0.475).
    expect(m.bench.seatSlabTopY + 0.058).toBeCloseTo(chapelSeatHeight, 2)
    expect(Math.abs(m.bench.cushionTopY - chapelSeatHeight)).toBeLessThanOrEqual(0.005)
    expect(m.bench.tier3TopY).toBeGreaterThan(m.bench.cushionTopY)
    // Benches stay inside the collision footprints: 2.9m wide, 0.96m deep.
    expect(m.bench.halfWidth * 2).toBeCloseTo(2.9, 5)
    expect(m.bench.tier3CenterZ + 0.08).toBeLessThanOrEqual(0.48 + 1e-9)
  })

  it('maps the 24 offering slots onto bench ledges: 12 lamps (0–11) + 12 stones (12–23), all inside footprints', () => {
    const spots = synagogueSlotPositions()
    expect(spots).toHaveLength(24)
    expect(new Set(spots.map((spot) => spot.slotIndex)).size).toBe(24)
    expect(spots.filter((spot) => spot.kind === 'oil_lamp').map((spot) => spot.slotIndex)).toEqual(Array.from({ length: 12 }, (_, i) => i))
    expect(spots.filter((spot) => spot.kind === 'memorial_stone').map((spot) => spot.slotIndex)).toEqual(Array.from({ length: 12 }, (_, i) => 12 + i))
    for (const spot of spots) {
      const pew = chapelPews.find(({ x, z }) => Math.abs(spot.x - x) <= 1.45 && spot.z >= z && spot.z <= z + 0.48 + 1e-9)
      expect(pew, `slot ${spot.slotIndex}`).toBeDefined()
      expect(spot.y).toBe(synagogueRenderMetrics.bench.tier3TopY)
    }
    // Every slot sits apart from the others; each bench carries 2 lamps + 2 stones interleaved.
    for (let i = 0; i < spots.length; i++) {
      for (let j = i + 1; j < spots.length; j++) {
        const a = spots[i], b = spots[j]
        if (Math.abs(a.z - b.z) < 0.1 && Math.sign(a.x) === Math.sign(b.x)) {
          expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.55)
        }
      }
    }
    for (const side of [-1, 1]) {
      const row2 = spots
        .filter((spot) => Math.abs(spot.z - (2.1 + synagogueRenderMetrics.bench.tier3CenterZ)) < 1e-6 && Math.sign(spot.x) === side)
        .sort((a, b) => a.x - b.x)
      expect(row2).toHaveLength(4)
      expect(row2.map((spot) => spot.kind)).toEqual(['oil_lamp', 'memorial_stone', 'oil_lamp', 'memorial_stone'])
    }
  })
})

describe('Step 3 API 라우트 — /api/bible-world/synagogue-offerings', () => {
  let mod: typeof import('@/app/api/bible-world/synagogue-offerings/route')
  // The fixtures are pinned to 2026-12-29 (iso()); pin the clock for Date only so the
  // 24 h expiry they describe never turns into a time bomb after that day passes.
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-29T12:00:00.000Z'))
  })
  afterAll(() => {
    vi.useRealTimers()
  })
  const base = 'https://world.test'
  const url = base + SYNAGOGUE_OFFERING_ENDPOINT
  const viewer = worldViewer('member-a')
  const webHeaders = { origin: base, 'content-type': 'application/json', 'X-World-Viewer': viewer }
  const get = (headers: Record<string, string> = { 'X-World-Viewer': viewer }) => mod.GET(new Request(url, { headers }))
  const post = (body: unknown, headers: Record<string, string> = webHeaders) => mod.POST(new Request(url, {
    method: 'POST', headers, body: JSON.stringify(body),
  }))

  beforeEach(async () => {
    mod = await import('@/app/api/bible-world/synagogue-offerings/route')
    mocks.getUser.mockReset().mockResolvedValue({ id: 'member-a' })
    mocks.limit.mockReset().mockResolvedValue({ allowed: true, unavailable: false })
    mocks.rpc.mockReset().mockResolvedValue({ data: [row({ slot_index: 1, kind: 'oil_lamp', intention_tag: 'peace', is_mine: true })], error: null })
  })

  it('GET rejects guests and stale tabs, and returns the private no-store payload', async () => {
    expect(mocks.rpc).not.toHaveBeenCalled()
    mocks.getUser.mockResolvedValueOnce(null)
    const guest = await get()
    expect(guest.status).toBe(401)
    expect(guest.headers.get('cache-control')).toBe('private, no-store')
    expect(mocks.rpc).not.toHaveBeenCalled()

    mocks.getUser.mockResolvedValueOnce({ id: 'member-b' })
    const stale = await get({ 'X-World-Viewer': viewer })
    expect(stale.status).toBe(403)
    expect(mocks.rpc).not.toHaveBeenCalled()

    const response = await get()
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(mocks.rpc).toHaveBeenCalledWith('get_active_synagogue_offerings', { p_user_id: 'member-a' })
    const body = await response.json()
    expect(body).toEqual({
      offerings: [{ slotIndex: 1, kind: 'oil_lamp', intentionTag: 'peace', isMine: true, createdAt: iso(), expiresAt: iso(86_400_000) }],
      counts: { oil_lamp: 1, memorial_stone: 0 },
      mine: { oil_lamp: true, memorial_stone: false },
      dbReady: true,
    })
    for (const pii of ['user_id', 'email', 'nickname']) expect(JSON.stringify(body)).not.toContain(pii)
  })

  it('GET falls back gracefully to an empty dbReady:false payload while the migration is pending', async () => {
    for (const code of ['PGRST202', '42P01', '42883', 'PGRST205']) {
      mocks.rpc.mockResolvedValueOnce({ data: null, error: { code } })
      const response = await get()
      expect(response.status, code).toBe(200)
      expect(response.headers.get('cache-control')).toBe('private, no-store')
      expect(await response.json()).toEqual({ offerings: [], counts: { oil_lamp: 0, memorial_stone: 0 }, mine: { oil_lamp: false, memorial_stone: false }, dbReady: false })
    }
    // A real outage is still a quiet 503 with no-store, never a crash.
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: '57P01' } })
    const outage = await get()
    expect(outage.status).toBe(503)
    expect(outage.headers.get('cache-control')).toBe('private, no-store')
    expect(await outage.json()).toMatchObject({ dbReady: false, offerings: [] })
  })

  it('POST guards guests, stale tabs, origins and rate limits before any RPC', async () => {
    mocks.getUser.mockResolvedValueOnce(null)
    expect((await post({ kind: 'oil_lamp' })).status).toBe(401)
    mocks.getUser.mockResolvedValueOnce({ id: 'member-b' })
    expect((await post({ kind: 'oil_lamp' })).status).toBe(403)
    expect((await post({ kind: 'oil_lamp' }, { ...webHeaders, origin: 'https://other.test' })).status).toBe(403)
    mocks.limit.mockResolvedValueOnce({ allowed: false, unavailable: false, retryAfter: 17 })
    const limited = await post({ kind: 'oil_lamp' })
    expect(limited.status).toBe(429)
    expect(limited.headers.get('cache-control')).toBe('private, no-store')
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(mocks.limit).toHaveBeenCalledWith(expect.any(Request), expect.objectContaining({
      bucket: 'bible-world.synagogue-offerings', identity: 'member-a', limit: 12, windowSeconds: 60,
    }))
  })

  it('POST rejects every non-allowlisted body before the RPC', async () => {
    for (const bad of [
      { kind: 'candle' }, { kind: 'oil_lamp', intention_tag: '자유 기도 제목' }, { kind: 'oil_lamp', text: 'hi' },
      { kind: 'oil_lamp', user_id: 'member-b' }, [], 'oil_lamp', null,
    ]) {
      expect((await post(bad)).status, JSON.stringify(bad)).toBe(400)
    }
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('POST places an offering, is idempotent, and maps full / pending / denied outcomes', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { status: 'placed', offerings: [row({ slot_index: 4, kind: 'oil_lamp', intention_tag: 'gratitude', is_mine: true })] }, error: null })
    const placed = await post({ kind: 'oil_lamp', intention_tag: 'gratitude' })
    expect(placed.status).toBe(200)
    expect(placed.headers.get('cache-control')).toBe('private, no-store')
    expect(await placed.json()).toMatchObject({
      status: 'placed', dbReady: true, counts: { oil_lamp: 1, memorial_stone: 0 }, mine: { oil_lamp: true, memorial_stone: false },
    })
    expect(mocks.rpc).toHaveBeenLastCalledWith('place_synagogue_offering', { p_user_id: 'member-a', p_kind: 'oil_lamp', p_intention_tag: 'gratitude' })

    mocks.rpc.mockResolvedValueOnce({ data: { status: 'already_today', offerings: [row({ slot_index: 4, kind: 'oil_lamp', is_mine: true })] }, error: null })
    expect(await (await post({ kind: 'oil_lamp' })).json()).toMatchObject({ status: 'already_today' })

    mocks.rpc.mockResolvedValueOnce({ data: { status: 'full', offerings: [] }, error: null })
    const full = await post({ kind: 'memorial_stone' })
    expect(full.status).toBe(409)
    expect(await full.json()).toMatchObject({ code: 'slots_full', dbReady: true })

    for (const code of ['PGRST202', '42883', '42P01']) {
      mocks.rpc.mockResolvedValueOnce({ data: null, error: { code } })
      const pending = await post({ kind: 'oil_lamp' })
      expect(pending.status).toBe(503)
      expect(pending.headers.get('cache-control')).toBe('private, no-store')
      expect(await pending.json()).toMatchObject({ code: 'migration_pending', dbReady: false })
    }
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: '42501' } })
    expect((await post({ kind: 'oil_lamp' })).status).toBe(403)
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: '22023' } })
    expect((await post({ kind: 'oil_lamp' })).status).toBe(400)
  })
})

describe('Step 3 UI — 등잔 · 돌 시트와 회당 화면 연동', () => {
  const noop = () => {}

  it('renders the minimal sheet with counts, six tag chips, two actions and the honest preview badge', () => {
    const html = renderToStaticMarkup(createElement(SynagogueOfferingSheet, {
      open: true, payload: EMPTY_SYNAGOGUE_OFFERINGS, busy: null, error: '', onClose: noop, onPlace: noop, onPreviewToggle: noop,
    }))
    expect(html).toContain('data-synagogue-offering-sheet')
    expect(html).toContain('올리브유 등잔 0 · 기념돌 0')
    for (const tag of Object.values(SYNAGOGUE_INTENTION_LABELS)) expect(html).toContain(tag)
    expect(html).toContain('올리브유 등잔 켜기')
    expect(html).toContain('24시간')
    expect(html).toContain('에벤에셀 기념돌 놓기')
    expect(html).toContain('7일')
    expect(html).toContain(SYNAGOGUE_PREVIEW_BADGE)
    expect(html).not.toContain('data-db-ready')
    // No free-text input for PII anywhere in the sheet.
    expect(html).not.toMatch(/<input|<textarea|contenteditable/)
  })

  it('shows done states and hides the preview badge once the database is ready', () => {
    const payload = buildSynagogueOfferingsPayload([
      offering({ slotIndex: 4, kind: 'oil_lamp', isMine: true, intentionTag: 'peace' }),
      offering({ slotIndex: 12, kind: 'memorial_stone' }),
    ], true)
    const html = renderToStaticMarkup(createElement(SynagogueOfferingSheet, {
      open: true, payload, busy: null, error: '', onClose: noop, onPlace: noop, onPreviewToggle: noop,
    }))
    expect(html).toContain('올리브유 등잔 1 · 기념돌 1')
    expect(html).toContain(SYNAGOGUE_OFFERING_LABELS.oil_lamp.done)
    expect(html).toContain('오늘 등잔 켜짐')
    expect(html).toContain('aria-hidden="true">✓</span>')
    expect(html).toContain('에벤에셀 기념돌 놓기') // stone not yet placed
    expect(html).toContain(SYNAGOGUE_OFFERING_LABELS.memorial_stone.action)
    expect(html).not.toContain(SYNAGOGUE_OFFERING_LABELS.memorial_stone.done)
    expect(html).not.toContain(SYNAGOGUE_PREVIEW_BADGE)
    expect(html).toContain('data-db-ready')
    // The placed lamp button is disabled; the unplaced stone button stays active.
    expect(html).toMatch(/data-kind="oil_lamp"[^>]*disabled/)
    expect(html).not.toMatch(/data-kind="memorial_stone"[^>]*disabled/)
    const closed = renderToStaticMarkup(createElement(SynagogueOfferingSheet, {
      open: false, payload, busy: null, error: '', onClose: noop, onPlace: noop, onPreviewToggle: noop,
    }))
    expect(closed).toBe('')
  })

  it('keeps WCAG AA-large+ (≥7:1) contrast for every sheet button and chip in light and dark', () => {
    const css = read('../src/app/pray/SynagogueOfferingSheet.module.css')
    const light = css.match(/\.sheet \{\n([\s\S]*?)\n\}/)?.[1] ?? ''
    const dark = css.match(/@media \(prefers-color-scheme: dark\) \{\n  \.sheet \{\n([\s\S]*?)\n  \}/)?.[1] ?? ''
    const token = (block: string, name: string) => block.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`))?.[1] ?? ''
    const luminance = (hex: string) => {
      const [r, g, b] = [1, 3, 5]
        .map((index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255)
        .map((channel) => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const contrast = (a: string, b: string) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
      return (hi + 0.05) / (lo + 0.05)
    }
    const pairs: [string, string][] = [
      ['--offering-button-bg', '--offering-button-ink'],
      ['--offering-done-bg', '--offering-done-ink'],
      ['--offering-chip-bg', '--offering-chip-ink'],
      ['--offering-chip-active-bg', '--offering-chip-active-ink'],
      ['--offering-badge-bg', '--offering-badge-ink'],
    ]
    for (const [scheme, block] of [['light', light], ['dark', dark]] as const) {
      for (const [bgName, inkName] of pairs) {
        const bg = token(block, bgName), ink = token(block, inkName)
        expect(bg, `${scheme} ${bgName}`).not.toBe('')
        expect(ink, `${scheme} ${inkName}`).not.toBe('')
        expect(contrast(ink, bg), `${scheme} ${inkName} on ${bgName}`).toBeGreaterThanOrEqual(7)
      }
    }
    // Pretendard Variable + the shared --ub-* liquid glass tokens.
    expect(css).toContain('font-family: var(--ub-font-system)')
    expect(css).toContain('var(--ub-surface-card-solid)')
    expect(css).toContain('var(--ub-liquid-fill-strong)')
    expect(css).toContain('var(--ub-glass-border)')
  })

  it('wires the reuse of the old collision/seat model, skips chapel.glb and keeps avatars intact', () => {
    const renderer = read('../src/app/pray/prayerChapelRenderer.ts')
    expect(renderer).toContain("from './synagogueGeometry'")
    expect(renderer).toContain('createSynagogueEnvironment')
    expect(renderer).not.toContain('loadChapelRoomArt')
    expect(renderer).not.toContain('chapel.glb')
    expect(renderer).toContain('bibleWorldRenderSize')
    expect(renderer).not.toContain('createWorldAvatar')
    expect(renderer).toContain('seatId !== null ? .14 : praying ? .35 : 0')
    expect(renderer).toContain('projectedTop.set(x, actorHeight, z).project(camera)')
    expect(renderer).toContain('(projectedTop.y - projectedGround.y) * height / 2')
    expect(renderer).toContain('createBibleWorldAvatarPool')
    expect(renderer).toContain('setOfferings(')
    // chapel.glb stays on disk for rollback, but the loader is no longer fetched.
    expect(existsSync(new URL('../public/bible-world/art-v1/chapel.glb', import.meta.url))).toBe(true)
    const assets = read('../src/app/pray/chapelArtAssets.ts')
    expect(assets).toContain('loadChapelRoomArt')
    expect(assets).toContain('paul-v1.glb')
    expect(assets).toContain('mary-pixel-v2.glb')
    const stage = read('../src/app/pray/PrayerChapelStage.tsx')
    expect(stage).toContain('offerings?: readonly SynagogueOffering[]')
    expect(stage).toContain('renderer.current.setOfferings(offeringsRef.current)')
  })

  it('builds the synagogue from procedural textures/meshes with the approved 1st-century elements', () => {
    const source = read('../src/app/pray/synagogueGeometry.ts')
    for (const feature of [
      'paintAshlar', 'paintMosaic', 'paintArkCurtain', 'paintParchment', 'paintTerracotta', 'paintWindowLattice',
      'archRingShape', 'createSynagogueEnvironment', 'setOfferings', 'dispose', 'paintLightShaft', 'paintSmoke',
    ]) expect(source, feature).toContain(feature)
    for (const banned of [...BANNED_LAMP_WORDS, 'recursive', 'stainedGlass', 'redCarpet']) {
      expect(source).not.toContain(banned)
    }
    expect(source).not.toMatch(/\.glb|GLTFLoader|fetch\(/)
    const scene = read('../src/app/pray/PrayerRoomScene.tsx')
    expect(scene).toContain('<SynagogueOfferingSheet')
    expect(scene).toContain('aria-label="등잔 · 돌"')
    expect(scene).toContain('offerings={offerings.payload.offerings}')
    expect(scene).toContain('기도하는 예배당 탐색') // existing test string stays compatible
    expect(scene).toContain('{!localReview && <button')
    expect(scene).toContain('<BibleWorldScrollSheet open={scrollOpen} space="chapel"')
    expect(scene).toContain('<PrayerRoomChat live={live} defaultCollapsed={!localReview} />')
    expect(scene).toContain('<h1 id="chapel-title">회당</h1>')
    const css = read('../src/app/pray/PrayerRoomScene.module.css')
    const button = css.match(/\.offeringButton \{([\s\S]*?)\n\}/)?.[1] ?? ''
    expect(button).toContain('min-height: 44px')
    expect(button).toContain('min-width: 44px')
    expect(css).toContain('.hudActions')
    // The desktop help pill moved below the title so it never covers the HUD buttons.
    expect(css).not.toMatch(/\.desktopHelp \{[^}]*inset: calc\(env\(safe-area-inset-top, 0px\) \+ 14px\) max\(14px/)
  })
})
