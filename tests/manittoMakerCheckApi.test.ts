import { beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from '../src/app/api/manitto/maker/[code]/check/route'
import { buildAnonymousStoryCard } from '../src/lib/manittoMakerShared'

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

const minsuStory = {
  truth1: '주일에 김밥을 직접 말아요',
  truth2: '고등학교 때 보컬 동아리였다',
  lie: '겁이 많아서 혼자 밤길을 못 걸어요',
  updatedAt: '2026-12-27T01:00:00.000Z',
}
const jiyoungStory = {
  truth1: '아침마다 따뜻한 물을 한 잔 마셔요',
  truth2: '제주도에서 2년 살았어요',
  lie: '매운 음식을 하나도 못 먹어요',
  updatedAt: '2026-12-27T02:00:00.000Z',
}
const graceStory = {
  truth1: '피아노를 10년 배웠어요',
  truth2: '고양이 두 마리와 살아요',
  lie: '커피를 한 번도 마셔본 적 없어요',
  updatedAt: '2026-12-27T03:00:00.000Z',
}

const participantRows = [
  { id: 'p1', name: '민수', recipient_id: 'p2', two_truths_one_lie: minsuStory },
  { id: 'p2', name: '지영', recipient_id: 'p3', two_truths_one_lie: jiyoungStory },
  { id: 'p3', name: '하늘', recipient_id: 'p4', two_truths_one_lie: null },
  { id: 'p4', name: 'Grace Kim', recipient_id: 'p1', two_truths_one_lie: graceStory },
]

const rowsWithoutStories = participantRows.map(({ id, name, recipient_id }) => ({ id, name, recipient_id }))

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

// Mirrors the saved jsonb row back so the route returns exactly what it wrote.
function echoUpdateQuery() {
  const payloads: { two_truths_one_lie?: unknown }[] = []
  const query = {
    update: vi.fn((value: { two_truths_one_lie?: unknown }) => {
      payloads.push(value)
      return query
    }),
    eq: vi.fn(),
    select: vi.fn(),
    maybeSingle: vi.fn(async () => ({ data: { id: 'p1', two_truths_one_lie: payloads[0]?.two_truths_one_lie ?? null }, error: null })),
  }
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

const saveBody = { action: 'save_story', name: '민수', truth1: '  주일에 김밥을 직접 말아요 ', truth2: '고등학교 때 보컬 동아리였다', lie: '겁이 많아서 혼자 밤길을 못 걸어요' }

describe('prayer manitto lookup and 진짜 진짜 가짜 story saving', () => {
  beforeEach(() => {
    from.mockReset()
    guardMutation.mockReset().mockResolvedValue(null)
    from.mockReturnValueOnce(roomQuery())
  })

  it('refuses lookup and save_story before the draw', async () => {
    from.mockReset()
    from.mockReturnValueOnce(roomQuery({ status: 'open' }))
    const lookup = await POST(mutation({ action: 'lookup', name: '민수' }), context)
    expect(lookup.status).toBe(409)
    expect((await lookup.json()).error).toContain('추첨')

    from.mockReset()
    from.mockReturnValueOnce(roomQuery({ status: 'open' }))
    const save = await POST(mutation(saveBody), context)
    expect(save.status).toBe(409)
    expect((await save.json()).error).toContain('추첨')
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
    from.mockReturnValueOnce(participantsQuery({ data: participantRows.map((row) => ({ ...row, id: row.id, two_truths_one_lie: row.id === 'p1' ? null : row.two_truths_one_lie })), error: null }))
    from.mockReturnValueOnce(echoUpdateQuery())
    await POST(mutation(saveBody), context)
    expect(guardMutation).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ bucket: 'manitto-maker-check-save_story', windowSeconds: 60 }),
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

  it('no longer accepts the retired mission toggle action', async () => {
    const response = await POST(mutation({ action: 'toggle', name: '민수', missionId: 'pray', completed: true }), context)
    expect(response.status).toBe(400)
    expect((await response.json()).error).toBe('지원하지 않는 요청입니다.')
    expect(from).toHaveBeenCalledTimes(1)
  })

  it('looks up only the matched name and returns my story, my manitto story and submission stats', async () => {
    from.mockReturnValueOnce(participantsQuery({ data: participantRows, error: null }))
    const response = await POST(mutation({ action: 'lookup', name: '  민수  ' }), context)
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    const result = await response.json()

    expect(Object.keys(result).sort()).toEqual([
      'myManittoStory',
      'myStory',
      'participant',
      'recipientName',
      'room',
      'storiesAvailable',
      'submissionStats',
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
    // recipientName is who I take care of; myStory is what I wrote myself.
    expect(result.recipientName).toBe('지영')
    expect(result.myStory).toEqual(minsuStory)
    expect(result.submissionStats).toEqual({ participantCount: 4, submittedCount: 3, percent: 75 })
    expect(result.storiesAvailable).toBe(true)

    // The person whose recipient is me (p4 -> p1) wrote the card I read offline.
    const expectedCard = buildAnonymousStoryCard('p4', roomId, graceStory)
    expect(result.myManittoStory).toEqual(expectedCard)
    expect(Object.keys(result.myManittoStory)).toEqual(['statements'])
    expect(result.myManittoStory.statements).toHaveLength(3)
    expect([...result.myManittoStory.statements].sort()).toEqual([graceStory.truth1, graceStory.truth2, graceStory.lie].sort())

    // The anonymized card never says who wrote it or which sentence is the lie.
    const cardJson = JSON.stringify(result.myManittoStory)
    for (const forbidden of ['truth1', 'truth2', '"lie"', 'isLie', 'lieIndex', 'Grace', 'p4', roomId]) {
      expect(cardJson).not.toContain(forbidden)
    }

    // No other participant's name, no assignment ids, no matching table, no retired mission fields.
    const serialized = JSON.stringify(result)
    for (const forbidden of ['하늘', 'Grace', 'recipient_id', 'recipientId', 'completed_missions', '"missions"', 'missionsAvailable', 'completedMissions', 'myProgress', 'roomStats', 'isLie', 'lieIndex']) {
      expect(serialized).not.toContain(forbidden)
    }
    for (const forbiddenId of ['p2', 'p3', 'p4']) expect(serialized).not.toContain(forbiddenId)
    expect(from).toHaveBeenCalledTimes(2)
  })

  it('gives the participant a different anonymous card when the manitto changes', async () => {
    // 지영(p2) is taken care of by 민수(p1), so she receives 민수's shuffled story — not her own.
    from.mockReturnValueOnce(participantsQuery({ data: participantRows, error: null }))
    const response = await POST(mutation({ action: 'lookup', name: '지영' }), context)
    expect(response.status).toBe(200)
    const result = await response.json()
    expect(result.participant).toEqual({ id: 'p2', name: '지영' })
    expect(result.recipientName).toBe('하늘')
    expect(result.myStory).toEqual(jiyoungStory)
    expect(result.myManittoStory).toEqual(buildAnonymousStoryCard('p1', roomId, minsuStory))
    expect([...result.myManittoStory.statements].sort()).toEqual([minsuStory.truth1, minsuStory.truth2, minsuStory.lie].sort())
    expect(Object.keys(result.myManittoStory)).toEqual(['statements'])

    const cardJson = JSON.stringify(result.myManittoStory)
    for (const forbidden of ['truth1', 'truth2', '"lie"', 'isLie', 'lieIndex', '민수', 'p1', roomId]) {
      expect(cardJson).not.toContain(forbidden)
    }
    const serialized = JSON.stringify(result)
    expect(serialized).not.toContain('민수')
    expect(serialized).not.toContain('Grace')
    expect(serialized).not.toContain('p1')
    expect(serialized).not.toContain('"missions"')
    expect(serialized).not.toContain('completedMissions')
  })

  it('returns a null card when the manitto has not written a story yet', async () => {
    // Grace(p4) looks up: the manitto who picked p4 is 하늘(p3), who has no story yet.
    from.mockReturnValueOnce(participantsQuery({ data: participantRows, error: null }))
    const response = await POST(mutation({ action: 'lookup', name: '  grace   KIM ' }), context)
    expect(response.status).toBe(200)
    const result = await response.json()
    expect(result.participant).toEqual({ id: 'p4', name: 'Grace Kim' })
    expect(result.recipientName).toBe('민수')
    expect(result.myStory).toEqual(graceStory)
    expect(result.myManittoStory).toBeNull()
    expect(result.submissionStats).toEqual({ participantCount: 4, submittedCount: 3, percent: 75 })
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

  it.each([
    [{ ...saveBody, truth1: '' }, '진짜 이야기 1은 2~120자로 입력해 주세요.'],
    [{ ...saveBody, truth2: '이' }, '진짜 이야기 2는 2~120자로 입력해 주세요.'],
    [{ ...saveBody, lie: undefined }, '가짜 이야기 1을 입력해 주세요.'],
    [{ ...saveBody, lie: '가'.repeat(121) }, '가짜 이야기 1은 2~120자로 입력해 주세요.'],
    [{ ...saveBody, truth2: '  주일에   김밥을 직접 말아요 ' }, '세 이야기는 서로 다른 내용이어야 해요. 진짜 이야기 2개와 가짜 이야기 1개를 각각 다르게 써 주세요.'],
  ])('rejects an invalid story before loading participants (%#)', async (body, message) => {
    const response = await POST(mutation(body), context)
    expect(response.status).toBe(400)
    expect((await response.json()).error).toBe(message)
    expect(from).toHaveBeenCalledTimes(1)
  })

  it('rejects a story for a name that is not on the roster', async () => {
    from.mockReturnValueOnce(participantsQuery({ data: participantRows, error: null }))
    const response = await POST(mutation({ ...saveBody, name: '없는이름' }), context)
    expect(response.status).toBe(404)
    expect(from).toHaveBeenCalledTimes(2)
    expect(from.mock.results.every((call) => call.value.update === undefined)).toBe(true)
  })

  it('stores the normalized story on the participant row and returns my story plus updated stats', async () => {
    const rows = participantRows.map((row) => (row.id === 'p1' ? { ...row, two_truths_one_lie: null } : row))
    const update = echoUpdateQuery()
    from.mockReturnValueOnce(participantsQuery({ data: rows, error: null }))
    from.mockReturnValueOnce(update)
    const response = await POST(mutation({
      ...saveBody,
      truth1: '  주일에   김밥을\u0000 직접 말아요  ',
      truth2: ' 고등학교 때\t보컬 동아리였다 ',
      lie: '겁이 많아서 혼자 밤길을\u200B 못 걸어요',
    }), context)
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')

    expect(update.update).toHaveBeenCalledTimes(1)
    const payload = update.update.mock.calls[0][0] as { two_truths_one_lie: typeof minsuStory }
    expect(payload.two_truths_one_lie).toEqual({
      truth1: '주일에 김밥을 직접 말아요',
      truth2: '고등학교 때 보컬 동아리였다',
      lie: '겁이 많아서 혼자 밤길을 못 걸어요',
      updatedAt: expect.any(String),
    })
    expect(Number.isNaN(Date.parse(payload.two_truths_one_lie.updatedAt))).toBe(false)
    expect(update.eq).toHaveBeenCalledWith('room_id', roomId)
    expect(update.eq).toHaveBeenCalledWith('id', 'p1')
    expect(update.select).toHaveBeenCalledWith('id, two_truths_one_lie')

    const result = await response.json()
    expect(Object.keys(result).sort()).toEqual(['myStory', 'storiesAvailable', 'submissionStats'])
    expect(result.myStory).toEqual(payload.two_truths_one_lie)
    expect(result.storiesAvailable).toBe(true)
    // Before: 지영 + Grace = 2/4. After 민수 saves: 3/4.
    expect(result.submissionStats).toEqual({ participantCount: 4, submittedCount: 3, percent: 75 })
    expect(JSON.stringify(result)).not.toContain('recipient')
    expect(JSON.stringify(result)).not.toContain('지영')
  })

  it('lets a participant overwrite their own story and keeps the percentage capped', async () => {
    const update = echoUpdateQuery()
    from.mockReturnValueOnce(participantsQuery({ data: participantRows, error: null }))
    from.mockReturnValueOnce(update)
    const response = await POST(mutation({ ...saveBody, truth1: '새로운 진짜 이야기 하나', truth2: '새로운 진짜 이야기 둘', lie: '새로운 가짜 이야기' }), context)
    expect(response.status).toBe(200)
    const result = await response.json()
    expect(result.myStory).toMatchObject({ truth1: '새로운 진짜 이야기 하나', truth2: '새로운 진짜 이야기 둘', lie: '새로운 가짜 이야기' })
    expect(result.submissionStats).toEqual({ participantCount: 4, submittedCount: 3, percent: 75 })
  })

  it.each(['42703', 'PGRST204'])('keeps lookup working when the story column is missing (%s)', async (errorCode) => {
    const withStories = participantsQuery({
      data: null,
      error: { code: errorCode, message: "column manitto_maker_participants.two_truths_one_lie does not exist" },
    })
    const basic = participantsQuery({ data: rowsWithoutStories, error: null })
    from.mockReturnValueOnce(withStories)
    from.mockReturnValueOnce(basic)
    const response = await POST(mutation({ action: 'lookup', name: '민수' }), context)
    expect(response.status).toBe(200)
    const result = await response.json()
    expect(result.storiesAvailable).toBe(false)
    expect(result.recipientName).toBe('지영')
    expect(result.myStory).toBeNull()
    expect(result.myManittoStory).toBeNull()
    expect(result.submissionStats).toEqual({ participantCount: 4, submittedCount: 0, percent: 0 })
    expect(basic.select).toHaveBeenCalledWith('id, name, recipient_id')
    expect(JSON.stringify(basic.select.mock.calls)).not.toContain('two_truths_one_lie')
    expect(JSON.stringify(result)).not.toContain('truth1')
  })

  it('explains that story saving is not ready when the column is missing', async () => {
    const withStories = participantsQuery({
      data: null,
      error: { code: '42703', message: 'column manitto_maker_participants.two_truths_one_lie does not exist' },
    })
    const basic = participantsQuery({ data: rowsWithoutStories, error: null })
    from.mockReturnValueOnce(withStories)
    from.mockReturnValueOnce(basic)
    const response = await POST(mutation(saveBody), context)
    expect(response.status).toBe(503)
    expect((await response.json()).error).toBe('이야기 저장 DB 설정이 아직 적용되지 않았어요.')
    expect(from).toHaveBeenCalledTimes(3)
    expect(from.mock.results.every((call) => call.value.update === undefined)).toBe(true)
  })

  it.each(['42703', 'PGRST204'])('explains that story saving is not ready when the update hits a missing column (%s)', async (errorCode) => {
    const update = updateQuery({
      data: null,
      error: { code: errorCode, message: "Could not find the 'two_truths_one_lie' column of 'manitto_maker_participants' in the schema cache" },
    })
    from.mockReturnValueOnce(participantsQuery({ data: participantRows, error: null }))
    from.mockReturnValueOnce(update)
    const response = await POST(mutation(saveBody), context)
    expect(response.status).toBe(503)
    expect((await response.json()).error).toBe('이야기 저장 DB 설정이 아직 적용되지 않았어요.')
  })

  it('reports a generic save failure without returning a story', async () => {
    const update = updateQuery({ data: null, error: { code: '500', message: 'database unavailable' } })
    from.mockReturnValueOnce(participantsQuery({ data: participantRows, error: null }))
    from.mockReturnValueOnce(update)
    const response = await POST(mutation(saveBody), context)
    expect(response.status).toBe(503)
    const result = await response.json()
    expect(result.error).toBe('이야기를 저장하지 못했어요. 잠시 뒤 다시 시도해주세요.')
    expect(result).not.toHaveProperty('myStory')
    expect(result).not.toHaveProperty('submissionStats')
  })

  it('reports a failure when the update matches no row', async () => {
    const update = updateQuery({ data: null, error: null })
    from.mockReturnValueOnce(participantsQuery({ data: participantRows, error: null }))
    from.mockReturnValueOnce(update)
    const response = await POST(mutation(saveBody), context)
    expect(response.status).toBe(503)
    const result = await response.json()
    expect(result.error).toBe('이야기를 저장하지 못했어요. 잠시 뒤 다시 시도해주세요.')
    expect(result).not.toHaveProperty('myStory')
  })
})
