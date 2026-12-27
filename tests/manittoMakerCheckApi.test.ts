import { beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from '../src/app/api/manitto/maker/[code]/check/route'

const { from, guardMutation } = vi.hoisted(() => ({ from: vi.fn(), guardMutation: vi.fn() }))

vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: { from } }))
vi.mock('@/lib/mutationGuard', () => ({ guardMutation }))

const roomId = '00000000-0000-4000-8000-000000000003'
const code = 'Ab3_fG4-xyz0'
const url = `https://app.example/api/manitto/maker/${code}/check`
const context = { params: Promise.resolve({ code }) }
const room = {
  id: roomId,
  code,
  title: '청년부 기도 마니또',
  note: '매주 수요일 모여요',
  status: 'drawn' as 'open' | 'drawn',
  drawn_at: '2026-11-25',
  expires_at: '2099-12-25',
}

const participantRows = [
  { id: 'p1', name: '민수', recipient_id: 'p2', completed_missions: ['word', 'pray', 'unknown', 'pray'] },
  { id: 'p2', name: '지영', recipient_id: 'p3', completed_missions: ['pray'] },
  { id: 'p3', name: '하늘', recipient_id: 'p4', completed_missions: [] },
  { id: 'p4', name: 'Grace Kim', recipient_id: 'p1', completed_missions: null },
]

function roomQuery(overrides: Partial<typeof room> = {}) {
  const query = {
    select: vi.fn(),
    eq: vi.fn(),
    gt: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue({ data: { ...room, ...overrides }, error: null }),
  }
  query.select.mockReturnValue(query)
  query.eq.mockReturnValue(query)
  query.gt.mockReturnValue(query)
  return query
}

function participantsQuery(result: { data: unknown; error: unknown }) {
  const query = {
    select: vi.fn(),
    eq: vi.fn(),
    limit: vi.fn(),
    returns: vi.fn().mockResolvedValue(result),
  }
  query.select.mockReturnValue(query)
  query.eq.mockReturnValue(query)
  query.limit.mockReturnValue(query)
  return query
}

function updateQuery(result: { data: unknown; error: unknown }) {
  const query = {
    update: vi.fn(),
    eq: vi.fn(),
    select: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue(result),
  }
  query.update.mockReturnValue(query)
  query.eq.mockReturnValue(query)
  query.select.mockReturnValue(query)
  return query
}

function mutation(body: Record<string, unknown>) {
  return new Request(url, {
    method: 'POST',
    headers: { Origin: 'https://app.example', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

function rowsWithoutMissions() {
  return participantRows.map(({ id, name, recipient_id }) => ({ id, name, recipient_id }))
}

describe('prayer manitto name lookup and mission progress', () => {
  beforeEach(() => {
    from.mockReset()
    guardMutation.mockReset().mockResolvedValue(null)
    from.mockReturnValueOnce(roomQuery())
  })

  it('refuses lookup and toggle before the draw', async () => {
    from.mockReset()
    from.mockReturnValueOnce(roomQuery({ status: 'open' }))
    const lookup = await POST(mutation({ action: 'lookup', name: '민수' }), context)
    expect(lookup.status).toBe(409)
    expect((await lookup.json()).error).toContain('추첨')

    from.mockReset()
    from.mockReturnValueOnce(roomQuery({ status: 'open' }))
    const toggle = await POST(mutation({ action: 'toggle', name: '민수', missionId: 'pray', completed: true }), context)
    expect(toggle.status).toBe(409)
    expect(from).toHaveBeenCalledTimes(1)
  })

  it('uses a separate rate-limit bucket per action', async () => {
    from.mockReturnValueOnce(participantsQuery({ data: participantRows, error: null }))
    await POST(mutation({ action: 'lookup', name: '민수' }), context)
    expect(guardMutation).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ bucket: 'manitto-maker-check-lookup', windowSeconds: 60 }),
    )

    from.mockReturnValueOnce(roomQuery())
    from.mockReturnValueOnce(participantsQuery({ data: participantRows, error: null }))
    from.mockReturnValueOnce(updateQuery({ data: { id: 'p1', completed_missions: ['pray', 'word', 'thanks'] }, error: null }))
    await POST(mutation({ action: 'toggle', name: '민수', missionId: 'thanks', completed: true }), context)
    expect(guardMutation).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ bucket: 'manitto-maker-check-toggle', windowSeconds: 60 }),
    )
  })

  it('rejects requests without a same-origin header before reading the room', async () => {
    const response = await POST(new Request(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'lookup', name: '민수' }),
    }), context)
    expect(response.status).toBe(403)
    expect(from).not.toHaveBeenCalled()
  })

  it('looks up only the matched name and returns just their own recipient', async () => {
    from.mockReturnValueOnce(participantsQuery({ data: participantRows, error: null }))
    const response = await POST(mutation({ action: 'lookup', name: '  민수  ' }), context)
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    const result = await response.json()

    expect(Object.keys(result).sort()).toEqual([
      'completedMissions',
      'missions',
      'missionsAvailable',
      'myProgress',
      'participant',
      'recipientName',
      'room',
      'roomStats',
    ])
    expect(result.room).toEqual({
      code,
      title: room.title,
      note: room.note,
      status: 'drawn',
      drawnAt: room.drawn_at,
      expiresAt: room.expires_at,
    })
    expect(result.participant).toEqual({ id: 'p1', name: '민수' })
    expect(result.recipientName).toBe('지영')
    expect(result.missions.map((mission: { id: string }) => mission.id)).toEqual(['pray', 'word', 'serve', 'thanks'])
    expect(result.missions.map((mission: { category: string }) => mission.category)).toEqual(['online', 'online', 'offline', 'offline'])
    expect(result.missions.map((mission: { title: string }) => mission.title)).toEqual(['오늘의 중보', '말씀 필사하기', '조용한 섬김', '진짜 진짜 가짜'])
    expect(result.missions[0]).toMatchObject({ id: 'pray', category: 'online', title: '오늘의 중보' })
    expect(result.missions[3]).toMatchObject({ id: 'thanks', category: 'offline', title: '진짜 진짜 가짜' })
    expect(result.missions[3].description).toContain('진짜 이야기 2개')
    expect(result.missions[3].description).toContain('가짜 이야기 1개')
    // No leftover wording from the old missions and no extra keys leaked.
    expect(JSON.stringify(result.missions)).not.toContain('말씀 한 구절')
    expect(JSON.stringify(result.missions)).not.toContain('감사 한 줄')
    for (const mission of result.missions) {
      expect(Object.keys(mission).sort()).toEqual(['category', 'description', 'id', 'title'])
    }
    // Known ids only, deduplicated, in checklist order.
    expect(result.completedMissions).toEqual(['pray', 'word'])
    expect(result.myProgress).toEqual({ completed: 2, total: 4, percent: 50 })
    expect(result.roomStats).toEqual({
      participantCount: 4,
      activeCount: 2,
      totalChecks: 3,
      possibleChecks: 16,
      averagePercent: 19,
    })
    expect(result.missionsAvailable).toBe(true)

    // No other participant's name, no assignment ids, no full matching table.
    const serialized = JSON.stringify(result)
    expect(serialized).not.toContain('하늘')
    expect(serialized).not.toContain('Grace')
    expect(serialized).not.toContain('recipient_id')
    expect(serialized).not.toContain('recipientId')
    expect(serialized).not.toContain('p2')
    expect(serialized).not.toContain('p3')
    expect(serialized).not.toContain('p4')
    expect(from).toHaveBeenCalledTimes(2)
  })

  it('matches names case-insensitively and with collapsed spaces', async () => {
    from.mockReturnValueOnce(participantsQuery({ data: participantRows, error: null }))
    const response = await POST(mutation({ action: 'lookup', name: '  grace   KIM ' }), context)
    expect(response.status).toBe(200)
    const result = await response.json()
    expect(result.participant).toEqual({ id: 'p4', name: 'Grace Kim' })
    expect(result.recipientName).toBe('민수')
    expect(result.completedMissions).toEqual([])
    expect(result.myProgress).toEqual({ completed: 0, total: 4, percent: 0 })
  })

  it('does not treat SQL wildcard characters in the name as a match-all filter', async () => {
    from.mockReturnValueOnce(participantsQuery({ data: participantRows, error: null }))
    const percent = await POST(mutation({ action: 'lookup', name: '%' }), context)
    expect(percent.status).toBe(404)
    expect((await percent.json()).error).toBe('등록된 이름을 찾지 못했어요. 모임 명단에 적힌 이름을 정확히 입력해 주세요.')

    from.mockReturnValueOnce(roomQuery())
    from.mockReturnValueOnce(participantsQuery({ data: participantRows, error: null }))
    const underscore = await POST(mutation({ action: 'lookup', name: '민_' }), context)
    expect(underscore.status).toBe(404)

    from.mockReturnValueOnce(roomQuery())
    from.mockReturnValueOnce(participantsQuery({ data: participantRows, error: null }))
    const partial = await POST(mutation({ action: 'lookup', name: '민' }), context)
    expect(partial.status).toBe(404)
  })

  it('returns 404 for a name that is not on the roster', async () => {
    from.mockReturnValueOnce(participantsQuery({ data: participantRows, error: null }))
    const response = await POST(mutation({ action: 'lookup', name: '없는이름' }), context)
    expect(response.status).toBe(404)
    expect((await response.json()).error).toContain('등록된 이름을 찾지 못했어요')
  })

  it('rejects an unknown or empty name before loading participants', async () => {
    const empty = await POST(mutation({ action: 'lookup', name: '   ' }), context)
    expect(empty.status).toBe(400)
    expect(from).toHaveBeenCalledTimes(1)
  })

  it('adds a mission once and never duplicates an already completed mission', async () => {
    const update = updateQuery({ data: { id: 'p1', completed_missions: ['pray', 'word'] }, error: null })
    from.mockReturnValueOnce(participantsQuery({ data: participantRows, error: null }))
    from.mockReturnValueOnce(update)
    const response = await POST(mutation({ action: 'toggle', name: '민수', missionId: 'pray', completed: true }), context)
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(update.update).toHaveBeenCalledWith({ completed_missions: ['pray', 'word'] })
    expect(update.eq).toHaveBeenCalledWith('room_id', roomId)
    expect(update.eq).toHaveBeenCalledWith('id', 'p1')
    expect(update.select).toHaveBeenCalledWith('id, completed_missions')
    const result = await response.json()
    expect(result).toEqual({
      completedMissions: ['pray', 'word'],
      myProgress: { completed: 2, total: 4, percent: 50 },
      roomStats: { participantCount: 4, activeCount: 2, totalChecks: 3, possibleChecks: 16, averagePercent: 19 },
      missionsAvailable: true,
    })
    expect(JSON.stringify(result)).not.toContain('recipient')
  })

  it('stores a newly completed mission and recalculates progress and averages', async () => {
    const update = updateQuery({ data: { id: 'p1', completed_missions: ['word', 'serve', 'pray'] }, error: null })
    from.mockReturnValueOnce(participantsQuery({ data: participantRows, error: null }))
    from.mockReturnValueOnce(update)
    const response = await POST(mutation({ action: 'toggle', name: '민수', missionId: 'serve', completed: true }), context)
    expect(response.status).toBe(200)
    expect(update.update).toHaveBeenCalledWith({ completed_missions: ['pray', 'word', 'serve'] })
    const result = await response.json()
    expect(result.completedMissions).toEqual(['pray', 'word', 'serve'])
    expect(result.myProgress).toEqual({ completed: 3, total: 4, percent: 75 })
    expect(result.roomStats).toEqual({ participantCount: 4, activeCount: 2, totalChecks: 4, possibleChecks: 16, averagePercent: 25 })
    expect(result.missionsAvailable).toBe(true)
  })

  it('removes a mission when unchecked and updates the aggregate', async () => {
    const update = updateQuery({ data: { id: 'p1', completed_missions: ['word'] }, error: null })
    from.mockReturnValueOnce(participantsQuery({ data: participantRows, error: null }))
    from.mockReturnValueOnce(update)
    const response = await POST(mutation({ action: 'toggle', name: '민수', missionId: 'pray', completed: false }), context)
    expect(response.status).toBe(200)
    expect(update.update).toHaveBeenCalledWith({ completed_missions: ['word'] })
    const result = await response.json()
    expect(result.completedMissions).toEqual(['word'])
    expect(result.myProgress).toEqual({ completed: 1, total: 4, percent: 25 })
    expect(result.roomStats).toEqual({ participantCount: 4, activeCount: 2, totalChecks: 2, possibleChecks: 16, averagePercent: 13 })
  })

  it('rejects an unknown mission id before loading or updating participants', async () => {
    const response = await POST(mutation({ action: 'toggle', name: '민수', missionId: 'hack', completed: true }), context)
    expect(response.status).toBe(400)
    expect((await response.json()).error).toContain('미션')
    expect(from).toHaveBeenCalledTimes(1)
  })

  it('rejects a toggle for a name that is not on the roster', async () => {
    from.mockReturnValueOnce(participantsQuery({ data: participantRows, error: null }))
    const response = await POST(mutation({ action: 'toggle', name: '없는이름', missionId: 'pray', completed: true }), context)
    expect(response.status).toBe(404)
    expect(from).toHaveBeenCalledTimes(2)
  })

  it('reports a save failure without returning progress', async () => {
    const update = updateQuery({ data: null, error: { code: '500', message: 'database unavailable' } })
    from.mockReturnValueOnce(participantsQuery({ data: participantRows, error: null }))
    from.mockReturnValueOnce(update)
    const response = await POST(mutation({ action: 'toggle', name: '민수', missionId: 'thanks', completed: true }), context)
    expect(response.status).toBe(503)
    const result = await response.json()
    expect(result.error).toContain('저장하지 못했어요')
    expect(result).not.toHaveProperty('completedMissions')
    expect(result).not.toHaveProperty('roomStats')
  })

  it.each(['42703', 'PGRST204'])('keeps lookup working when the mission column is missing (%s)', async (errorCode) => {
    const withMissions = participantsQuery({
      data: null,
      error: { code: errorCode, message: "column manitto_maker_participants.completed_missions does not exist" },
    })
    const basic = participantsQuery({ data: rowsWithoutMissions(), error: null })
    from.mockReturnValueOnce(withMissions)
    from.mockReturnValueOnce(basic)
    const response = await POST(mutation({ action: 'lookup', name: '민수' }), context)
    expect(response.status).toBe(200)
    const result = await response.json()
    expect(result.missionsAvailable).toBe(false)
    expect(result.recipientName).toBe('지영')
    expect(result.completedMissions).toEqual([])
    expect(result.myProgress).toEqual({ completed: 0, total: 4, percent: 0 })
    expect(result.roomStats).toEqual({ participantCount: 4, activeCount: 0, totalChecks: 0, possibleChecks: 16, averagePercent: 0 })
    expect(basic.select).toHaveBeenCalledWith('id, name, recipient_id')
    expect(JSON.stringify(basic.select.mock.calls)).not.toContain('completed_missions')
  })

  it('explains that mission saving is not ready when the column is missing', async () => {
    const withMissions = participantsQuery({
      data: null,
      error: { code: '42703', message: 'column manitto_maker_participants.completed_missions does not exist' },
    })
    const basic = participantsQuery({ data: rowsWithoutMissions(), error: null })
    from.mockReturnValueOnce(withMissions)
    from.mockReturnValueOnce(basic)
    const response = await POST(mutation({ action: 'toggle', name: '민수', missionId: 'pray', completed: true }), context)
    expect(response.status).toBe(503)
    expect((await response.json()).error).toBe('미션 저장 DB 설정이 아직 적용되지 않았어요.')
    expect(from).toHaveBeenCalledTimes(3)
    expect(from.mock.results.every((call) => call.value.update === undefined)).toBe(true)
  })

  it('explains that mission saving is not ready when the update hits a missing column', async () => {
    const update = updateQuery({
      data: null,
      error: { code: 'PGRST204', message: "Could not find the 'completed_missions' column of 'manitto_maker_participants' in the schema cache" },
    })
    from.mockReturnValueOnce(participantsQuery({ data: participantRows, error: null }))
    from.mockReturnValueOnce(update)
    const response = await POST(mutation({ action: 'toggle', name: '민수', missionId: 'pray', completed: true }), context)
    expect(response.status).toBe(503)
    expect((await response.json()).error).toBe('미션 저장 DB 설정이 아직 적용되지 않았어요.')
  })
})
