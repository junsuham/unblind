import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { POST } from '../src/app/api/prayer-room/live/route'
import { PrayerRoomChat, usePrayerRoomLive } from '../src/app/components/PrayerRoomLive'
import { PrayerRoomScene } from '../src/app/pray/PrayerRoomScene'
import { worldViewer } from '../src/lib/worldViewer'
import { chapelSeats, encodeChapelPresence, sitInChapel, startChapel } from '../src/lib/prayerChapel'
import {
  latestPrayerRoomBubbles, parsePrayerRoomMessage, parsePrayerRoomPosition,
  parsePrayerRoomVisitId, prayerRoomChapelMaxZ, prayerRoomLiveVersion, prayerRoomMaxY,
} from '../src/lib/prayerRoomLive'

const { from, rpc, getUser, guard } = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  getUser: vi.fn(),
  guard: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: { from, rpc } }))
vi.mock('@/lib/communityRequestUser', () => ({ getCommunityRequestUser: getUser }))
vi.mock('@/lib/mutationGuard', () => ({ guardMutation: guard }))

const position = { x: 42.8, y: 1050.4, facing: 'left', avatarId: 'daniel' }
const visitId = 'b27ab3f0-16cf-4001-8095-c18dea820a20'
const userId = '00000000-0000-4000-8000-000000000001'

describe('prayer room exchange input', () => {
  it('uses safe rounded, in-bounds map coordinates and catalog sprites', () => {
    expect(parsePrayerRoomPosition(position)).toEqual({ ...position, x: 43, y: 1050 })
    expect(parsePrayerRoomPosition({ ...position, y: prayerRoomMaxY, isPraying: true })).toEqual({
      ...position, x: 43, y: 2240, isPraying: true,
    })
    expect(parsePrayerRoomPosition({ ...position, y: 1121 }, 1)).toBeNull()
    for (const unsafe of [{ x: -1 }, { y: 2241 }, { y: Infinity }, { facing: 'forward' }, { avatarId: '/image.webp' }, { isPraying: 'true' }]) {
      expect(parsePrayerRoomPosition({ ...position, ...unsafe })).toBeNull()
    }
  })
  it('validates optional chapel depth without altering hill coordinates', () => {
    expect(prayerRoomLiveVersion).toBe(3)
    expect(parsePrayerRoomPosition({ ...position, chapelZ: 0 })?.chapelZ).toBe(0)
    expect(parsePrayerRoomPosition({ ...position, chapelZ: 186.7 })?.chapelZ).toBe(187)
    expect(parsePrayerRoomPosition({ ...position, chapelZ: prayerRoomChapelMaxZ })?.chapelZ).toBe(360)
    expect(parsePrayerRoomPosition(position)).not.toHaveProperty('chapelZ')
    expect(parsePrayerRoomPosition({ ...position, chapelZ: 180 }, 2)).toBeNull()
    for (const chapelZ of [null, '140', NaN, Infinity, -.1, 360.1]) {
      expect(parsePrayerRoomPosition({ ...position, chapelZ })).toBeNull()
    }
  })
  it('only accepts an opaque per-visit UUID', () => {
    expect(parsePrayerRoomVisitId(visitId.toUpperCase())).toBe(visitId)
    expect(parsePrayerRoomVisitId(null)).toBeNull()
    expect(parsePrayerRoomVisitId('test')).toBeNull()
  })
  it('permits brief encouragement and rejects links, contact information and oversized input', () => {
    expect(parsePrayerRoomMessage(' 같이\n기도해요! 🙏 ')).toBe('같이 기도해요! 🙏')
    for (const unsafe of ['x'.repeat(161), 'https://example.com', 'example@local.test', '010-0000-0000', 'a\u0000b', ' ']) {
      expect(parsePrayerRoomMessage(unsafe)).toBeNull()
    }
  })
  it('checks contact solicitation and directed abuse without silencing requests for support', () => {
    for (const unsafe of [
      '０１０　１２３４　５６７８', '+82 10 1234 5678', '카 톡 알려 주세요', '오픈.채팅 방으로 와요',
      '인스타 아이디 알려줘', 'ＤＭ 보내줘', '연락처 좀 주세요', '제 계정은 @sample_user', 't.me/example',
      '너 좀 꺼져', '너는 죽어버려', '너 죽어!', '죽여 버릴 거야',
    ]) expect(parsePrayerRoomMessage(unsafe), unsafe).toBeNull()
    for (const safe of [
      '같이 기도해 주세요.', '죽고 싶을 만큼 힘들어요. 도와주세요.', '상처를 받아서 연락을 끊었어요.',
      '사도행전 9:26–30을 읽어 봤어요.', '받은 위로를 나누고 싶어요 🙏',
    ]) expect(parsePrayerRoomMessage(safe)).toBe(safe)
  })
  it('uses the latest message per server nickname and expires bubbles independently of the history', () => {
    const now = Date.parse('2026-11-25T10:00:00Z')
    const message = (id: string, nickname: string, age: number) => ({
      id, nickname, text: id, sentAt: new Date(now - age).toISOString(),
    })
    const latest = message('latest', '다니엘D', 100)
    const otherSpeaker = message('other', '다니엘A', 4500)
    const bubbles = latestPrayerRoomBubbles([
      latest, otherSpeaker, message('old', '다니엘D', 3000), message('stale', '루디아K', 10001),
    ], now)
    expect(bubbles.get('다니엘D')).toBe(latest)
    expect(bubbles.get('다니엘A')).toBe(otherSpeaker)
    expect(bubbles.has('루디아K')).toBe(false)
    expect(latestPrayerRoomBubbles([latest], now + 10_000).size).toBe(0)
  })
})

function ChatExample() {
  return createElement(PrayerRoomChat, { live: usePrayerRoomLive(worldViewer(userId)) })
}

it('identifies the village composer and tells both spaces who can read messages', () => {
  function VillageChat() {
    return createElement(PrayerRoomChat, { live: usePrayerRoomLive(worldViewer(userId)), space: '마을' })
  }
  const village = renderToStaticMarkup(createElement(VillageChat))
  expect(village).toContain('aria-label="마을 채팅"')
  for (const html of [village, renderToStaticMarkup(createElement(ChatExample))]) {
    expect(html).toContain('마을과 교회에서 최근 15분 대화를 함께 봅니다.')
    expect(html).toContain('최근 15분 · 개인정보 입력 금지')
    expect(html).toContain('aria-label="채팅 보내기"')
  }
})

it('never renders a cached chat or a text input after the session expires', () => {
  const html = renderToStaticMarkup(createElement(PrayerRoomChat, { live: {
    status: 'unavailable', peers: [], updatePosition: vi.fn(), send: vi.fn(),
    messages: [{ id: 'fixture', nickname: '테스트닉네임', text: '이전 대화 내용', sentAt: new Date().toISOString() }],
  } }))
  expect(html).toContain('다시 로그인해 주세요.')
  expect(html).not.toMatch(/이전 대화 내용|테스트닉네임|<input|최근 대화/)
})

it('shows a blank live composer immediately and keeps accessible reporting and privacy guidance', () => {
  const html = renderToStaticMarkup(createElement(ChatExample))
  expect(html).toContain('교회 채팅')
  expect(html).toContain('닉네임과 캐릭터가 보여요')
  expect(html).toContain('보낼 채팅 메시지')
  expect(html).toContain('aria-label="채팅 보내기"')
  expect(html).toContain('aria-label="신고·문의"')
  expect(html).not.toContain('placeholder=')
  expect(html).not.toContain('혼자 하기')
})

it('starts the shared full-screen chapel with open chat, waiting for a real 3D frame before offering movement', () => {
  const html = renderToStaticMarkup(createElement(PrayerRoomScene, { character: 'paul', characterName: '다니엘D', viewer: worldViewer(userId) }))
  expect(html).toContain('기도하는 예배당 탐색')
  expect(html).toContain('data-prayer-room-viewport')
  expect(html).not.toMatch(/aria-label="이동 조이스틱"|aria-label="기도하기"/)
  expect(html).toContain('교회 채팅')
  expect(html).toContain('마을로 나가기')
  expect(html).toContain('href="/pray?character=paul&amp;from=chapel"')
  expect(html).not.toContain('골고다 언덕')
  expect(html).not.toMatch(/혼자 하기|함께 입장|ub-app-tabbar|ub-app-frame/)
  expect(html).toContain('data-renderer="loading"')
  expect(html).toContain('3D 교회 준비 중')
  expect(html).not.toContain('data-renderer="2d"')
  expect(html).not.toMatch(/prayer-room-reference|pew-pixel|bible-prayer-v1/)
  expect(html).not.toContain('aria-label="조작법"')
})

function mutation(body: Record<string, unknown>) {
  return new Request('https://app.example/api/prayer-room/live', {
    method: 'POST',
    headers: { Origin: 'https://app.example', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

describe('prayer live version compatibility', () => {
  beforeEach(() => {
    from.mockReset()
    rpc.mockReset().mockReturnValue({ returns: async () => ({ data: { peers: [], messages: [], chatSent: false }, error: null }) })
    getUser.mockReset().mockResolvedValue({ id: userId })
    guard.mockReset().mockResolvedValue(null)
  })

  it('does not open a session for a signed-out visitor or a rate-limited request', async () => {
    getUser.mockResolvedValueOnce(null)
    expect((await POST(mutation({ roomVersion: 2, visitId, position }))).status).toBe(401)
    guard.mockResolvedValueOnce(new Response('', { status: 429 }))
    expect((await POST(mutation({ roomVersion: 2, visitId, position }))).status).toBe(429)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('prevents a stale tab from polling, chatting, or removing the new account’s presence', async () => {
    for (const payload of [
      { roomVersion: 3, visitId, position },
      { roomVersion: 3, visitId, position, chat: '다른 계정으로 보내면 안 돼요.' },
      { roomVersion: 3, visitId, leave: true },
    ]) {
      const request = mutation(payload)
      request.headers.set('X-World-Viewer', worldViewer('old-member'))
      const result = await POST(request)
      expect(result.status).toBe(403)
      expect(await result.text()).not.toMatch(/old-member|다른 계정으로|peers|messages/)
    }
    expect(guard).not.toHaveBeenCalled()
    expect(rpc).not.toHaveBeenCalled()
    expect(from).not.toHaveBeenCalled()
    const current = mutation({ roomVersion: 3, visitId, position })
    current.headers.set('X-World-Viewer', worldViewer(userId))
    expect((await POST(current)).status).toBe(200)
    expect(rpc).toHaveBeenCalledWith('exchange_prayer_room_state_v3', expect.objectContaining({ p_user_id: userId }))
  })

  it('rejects unsafe chat at the server before every version of the database exchange', async () => {
    for (const payload of [
      { position, chat: '번호 좀 줘. ０１０ １２３４ ５６７８' },
      { roomVersion: 2, visitId, position, chat: '인스타 알려줘' },
      { roomVersion: 3, visitId, position, chat: '너는 죽어버려' },
    ]) {
      const response = await POST(mutation(payload))
      expect(response.status).toBe(400)
      expect(await response.text()).not.toContain(payload.chat)
    }
    expect(rpc).not.toHaveBeenCalled()
  })

  it('passes only validated v2 pose/coordinates and the server identity', async () => {
    const result = await POST(mutation({ roomVersion: 2, visitId, position: { ...position, y: 2230, isPraying: true }, userId: 'ignored' }))
    expect(result.status).toBe(200)
    expect(result.headers.get('Cache-Control')).toBe('private, no-store')
    expect(rpc).toHaveBeenCalledWith('exchange_prayer_room_state_v2', expect.objectContaining({
      p_user_id: userId, p_y: 2230, p_is_praying: true, p_visit_id: visitId,
    }))
  })

  it('passes bounded v3 coordinates and keeps the hill distinct from chapel depth zero', async () => {
    const chapel = await POST(mutation({ roomVersion: 3, visitId, position: { ...position, chapelZ: 0 }, userId: 'ignored' }))
    const hill = await POST(mutation({ roomVersion: 3, visitId, position }))
    expect(chapel.status).toBe(200)
    expect(chapel.headers.get('Cache-Control')).toBe('private, no-store')
    expect(hill.status).toBe(200)
    expect(rpc).toHaveBeenNthCalledWith(1, 'exchange_prayer_room_state_v3', expect.objectContaining({
      p_user_id: userId, p_x: 43, p_y: 1050, p_chapel_z: 0, p_visit_id: visitId,
    }))
    expect(rpc).toHaveBeenNthCalledWith(2, 'exchange_prayer_room_state_v3', expect.objectContaining({ p_chapel_z: null }))
  })

  it('carries a seated pose and normal chat through the existing v3 exchange', async () => {
    const seat = chapelSeats[10]
    const player = sitInChapel({ ...startChapel(), ...seat.approach }, seat.id, new Set())
    const packed = encodeChapelPresence(player)
    const chat = '함께 기도해요.'
    const response = await POST(mutation({ roomVersion: 3, visitId, chat, position: { ...packed, avatarId: 'john' } }))
    expect(response.status).toBe(200)
    expect(rpc).toHaveBeenCalledWith('exchange_prayer_room_state_v3', expect.objectContaining({
      p_x: Math.round(packed.x), p_chapel_z: Math.round(packed.chapelZ), p_y: 64 + seat.id, p_chat: chat,
    }))
  })

  it('rejects v3 requests without a visit, out-of-bounds depth and spoofed legacy chapel positions', async () => {
    expect((await POST(mutation({ roomVersion: 3, position }))).status).toBe(400)
    expect((await POST(mutation({ roomVersion: 3, visitId, position: { ...position, chapelZ: 361 } }))).status).toBe(400)
    expect((await POST(mutation({ roomVersion: 2, visitId, position: { ...position, chapelZ: 180 } }))).status).toBe(400)
    expect((await POST(mutation({ roomVersion: 4, visitId, position }))).status).toBe(400)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('keeps the original protocol working and rejects invalid v2 visits', async () => {
    expect((await POST(mutation({ roomVersion: 2, position }))).status).toBe(400)
    expect((await POST(mutation({ position: { ...position, y: 2000 } }))).status).toBe(400)
    expect((await POST(mutation({ position }))).status).toBe(200)
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('exchange_prayer_room_state', expect.not.objectContaining({ p_visit_id: expect.anything() }))
  })

  it('only removes presence for the signed-in member\'s matching visit', async () => {
    const query = { delete: vi.fn(), eq: vi.fn() }
    query.delete.mockReturnValue(query)
    query.eq.mockReturnValue(query)
    from.mockReturnValue(query)
    const result = await POST(mutation({ roomVersion: 2, visitId, leave: true, userId: 'ignored' }))
    expect(result.status).toBe(200)
    expect(from).toHaveBeenCalledWith('prayer_room_presence')
    expect(query.eq.mock.calls).toEqual([['user_id', userId], ['world_version', 2], ['visit_id', visitId]])
    expect(rpc).not.toHaveBeenCalled()
  })

  it('isolates v3 presence deletion from stale visits and leaves v1 compatible', async () => {
    const query = { delete: vi.fn(), eq: vi.fn() }
    query.delete.mockReturnValue(query)
    query.eq.mockReturnValue(query)
    from.mockReturnValue(query)
    expect((await POST(mutation({ roomVersion: 3, leave: true }))).status).toBe(400)
    expect((await POST(mutation({ roomVersion: 3, visitId, leave: true }))).status).toBe(200)
    expect(query.eq.mock.calls).toEqual([['user_id', userId], ['world_version', 3], ['visit_id', visitId]])
    query.eq.mockClear()
    expect((await POST(mutation({ leave: true }))).status).toBe(200)
    expect(query.eq.mock.calls).toEqual([['user_id', userId], ['world_version', 1]])
  })
})

it('keeps depth private to the current sub-world and delegates admission to the current database policy', () => {
  const migration = readFileSync(new URL('../supabase/migrations/20261212090000_prayer_room_chapel_v3.sql', import.meta.url), 'utf8')
  expect(migration).toContain('and (r.chapel_z is null) = (p_chapel_z is null)')
  expect(migration).toContain('r.chapel_z as "chapelZ"')
  expect(migration).toContain('public.community_member_is_eligible(p_user_id)')
  expect(migration).toContain('public.community_member_is_eligible(r.user_id)')
  expect(migration).not.toMatch(/reference_age|birth_date/)
  expect(migration).toContain('from public, anon, authenticated')
  expect(migration).toContain('to service_role;')
  expect(migration).toContain('(case when p_visit_id is null then 1 else 2 end)::smallint')
})
