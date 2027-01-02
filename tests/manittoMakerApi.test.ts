import { createHash } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GET, POST } from '../src/app/api/manitto/maker/[code]/route'
import { MANITTO_MAKER_TOKEN_HEADER, isManittoMakerToken } from '../src/lib/manittoMakerShared'

const { from, rpc, getUser, guardMutation } = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  getUser: vi.fn(),
  guardMutation: vi.fn(),
}))

vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: { from, rpc } }))
vi.mock('@/lib/communityRequestUser', () => ({ getCommunityRequestUser: getUser }))
vi.mock('@/lib/mutationGuard', () => ({ guardMutation }))

const organizer = '00000000-0000-4000-8000-000000000001'
const personId = '00000000-0000-4000-8000-000000000002'
const roomId = '00000000-0000-4000-8000-000000000003'
const code = 'Ab3_fG4-xyz0'
const invite = 'i'.repeat(43)
const guest = 'g'.repeat(43)
const url = `https://app.example/api/manitto/maker/${code}`
const context = { params: Promise.resolve({ code }) }
const sha256 = (token: string) => createHash('sha256').update(token).digest('hex')
const room = {
  id: roomId, host_user_id: organizer, host_name: '방장', code,
  title: '청년부 기도 마니또', note: '', capacity: 20, status: 'drawn', drawn_at: '2026-11-25',
  expires_at: '2099-12-25',
}

function roomQuery() {
  const query = { select: vi.fn(), eq: vi.fn(), gt: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: room, error: null }) }
  query.select.mockReturnValue(query)
  query.eq.mockReturnValue(query)
  query.gt.mockReturnValue(query)
  return query
}

function rosterQuery(result: Array<Record<string, unknown>> | { data: unknown; error: unknown }) {
  const query = {
    select: vi.fn(),
    eq: vi.fn(),
    order: vi.fn(),
    limit: vi.fn(),
    returns: vi.fn().mockResolvedValue(Array.isArray(result) ? { data: result, error: null } : result),
  }
  query.select.mockReturnValue(query)
  query.eq.mockReturnValue(query)
  query.order.mockReturnValue(query)
  query.limit.mockReturnValue(query)
  return query
}

function rosterParticipantsQuery(result: Array<Record<string, unknown>> | { data: unknown; error: unknown }) {
  const query = {
    select: vi.fn(),
    eq: vi.fn(),
    limit: vi.fn(),
    returns: vi.fn().mockResolvedValue(Array.isArray(result) ? { data: result, error: null } : result),
  }
  query.select.mockReturnValue(query)
  query.eq.mockReturnValue(query)
  query.limit.mockReturnValue(query)
  return query
}

function insertQuery(result: { data: unknown; error: unknown }) {
  const query = {
    insert: vi.fn(),
    select: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue(result),
  }
  query.insert.mockReturnValue(query)
  query.select.mockReturnValue(query)
  return query
}

function conditionalUpdateQuery(result: { data: unknown; error: unknown }) {
  const query = {
    update: vi.fn(),
    eq: vi.fn(),
    is: vi.fn(),
    select: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue(result),
  }
  query.update.mockReturnValue(query)
  query.eq.mockReturnValue(query)
  query.is.mockReturnValue(query)
  query.select.mockReturnValue(query)
  return query
}

function deleteQuery() {
  const secondEq = vi.fn().mockResolvedValue({ error: null })
  const firstEq = vi.fn().mockReturnValue({ eq: secondEq })
  const del = vi.fn().mockReturnValue({ eq: firstEq })
  return { delete: del, eq: firstEq, secondEq }
}

function participantQuery(result: { data: unknown; error: unknown }) {
  const query = {
    update: vi.fn(),
    select: vi.fn(),
    eq: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue(result),
  }
  query.update.mockReturnValue(query)
  query.select.mockReturnValue(query)
  query.eq.mockReturnValue(query)
  return query
}

function mutation(body: Record<string, unknown>) {
  return new Request(url, {
    method: 'POST',
    headers: { Origin: 'https://app.example', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

describe('prayer manitto private invitations', () => {
  beforeEach(() => {
    from.mockReset()
    rpc.mockReset().mockResolvedValue({ error: null })
    getUser.mockReset().mockResolvedValue(null)
    guardMutation.mockReset().mockResolvedValue(null)
    from.mockReturnValueOnce(roomQuery())
  })

  it('does not disclose a roster or match to a holder of the common link', async () => {
    from.mockReturnValueOnce({ select: () => ({ eq: async () => ({ count: 2, error: null }) }) })
    const response = await GET(new Request(`${url}?host=1`), context)
    const result = await response.json()
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(result).toMatchObject({ isHost: false, participantCount: 2 })
    expect(result).not.toHaveProperty('me')
    expect(result).not.toHaveProperty('hostName')
    expect(result).not.toHaveProperty('participants')
  })

  it('shows the organizer the roster but no credentials or assignments', async () => {
    getUser.mockResolvedValueOnce({ id: organizer })
    from.mockReturnValueOnce({ select: () => ({ eq: async () => ({ count: 2, error: null }) }) })
    from.mockReturnValueOnce(rosterQuery([{ id: personId, name: '룻', invite_pending: true, two_truths_one_lie: null }]))
    const response = await GET(new Request(`${url}?host=1`), context)
    const result = await response.json()
    expect(result).toMatchObject({ isHost: true, hostName: '방장' })
    expect(result.participants).toEqual([{ id: personId, name: '룻', invitePending: true, hasSubmittedStory: false }])
    expect(result.storiesAvailable).toBe(true)
    expect(result.submissionStats).toEqual({ participantCount: 1, submittedCount: 0, percent: 0 })
    expect(result).not.toHaveProperty('me')
  })

  it('does not use an unclaimed invitation as a private result token', async () => {
    from.mockReturnValueOnce({ select: () => ({ eq: async () => ({ count: 2, error: null }) }) })
    const eligibleQuery = {
      select: vi.fn(),
      eq: vi.fn(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    }
    eligibleQuery.select.mockReturnValue(eligibleQuery)
    eligibleQuery.eq.mockReturnValue(eligibleQuery)
    from.mockReturnValueOnce(eligibleQuery)
    const response = await GET(new Request(url, { headers: { [MANITTO_MAKER_TOKEN_HEADER]: invite } }), context)
    expect(eligibleQuery.eq).toHaveBeenCalledWith('invite_pending', false)
    expect(eligibleQuery.eq).toHaveBeenCalledWith('token_hash', sha256(invite))
    expect(await response.json()).toMatchObject({ tokenInvalid: true })
  })

  it('rotates an invitation to a new private credential without exposing either raw token to storage', async () => {
    const response = await POST(mutation({ action: 'claim', inviteToken: invite, guestToken: guest }), context)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true })
    expect(rpc).toHaveBeenCalledWith('claim_manitto_maker_invite', {
      p_room_id: roomId,
      p_invite_hash: sha256(invite),
      p_guest_hash: sha256(guest),
    })
  })

  it('does not let a visitor mint a replacement link for another participant', async () => {
    const response = await POST(mutation({ action: 'invite', participantId: personId }), context)
    expect(response.status).toBe(403)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('keeps the existing one-time invite action for pending participants', async () => {
    getUser.mockResolvedValueOnce({ id: organizer })
    const response = await POST(mutation({ action: 'invite', participantId: personId }), context)
    expect(response.status).toBe(200)
    const result = await response.json()
    expect(isManittoMakerToken(result.inviteToken)).toBe(true)
    expect(rpc).toHaveBeenCalledWith('manage_manitto_maker_roster', {
      p_room_id: roomId,
      p_host_user_id: organizer,
      p_action: 'invite',
      p_name: null,
      p_participant_id: personId,
      p_token_hash: sha256(result.inviteToken),
    })
  })

  it('refuses to reissue a link for a visitor or someone who is not the organizer', async () => {
    const anonymous = await POST(mutation({ action: 'reinvite', participantId: personId }), context)
    expect(anonymous.status).toBe(403)
    getUser.mockResolvedValueOnce({ id: '00000000-0000-4000-8000-000000000009' })
    from.mockReturnValueOnce(roomQuery())
    const stranger = await POST(mutation({ action: 'reinvite', participantId: personId }), context)
    expect(stranger.status).toBe(403)
    expect(from).toHaveBeenCalledTimes(2)
    expect(from.mock.results.every((call) => call.value.update === undefined)).toBe(true)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('reissues a one-time invite for a registered participant without touching or exposing the assignment', async () => {
    getUser.mockResolvedValueOnce({ id: organizer })
    const update = participantQuery({ data: { id: personId }, error: null })
    from.mockReturnValueOnce(update)
    const response = await POST(mutation({ action: 'reinvite', participantId: personId }), context)
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    const result = await response.json()
    expect(Object.keys(result).sort()).toEqual(['inviteToken', 'ok'])
    expect(result.ok).toBe(true)
    expect(isManittoMakerToken(result.inviteToken)).toBe(true)
    expect(update.update).toHaveBeenCalledWith({ token_hash: sha256(result.inviteToken), invite_pending: true })
    expect(update.update.mock.calls[0][0]).not.toHaveProperty('recipient_id')
    expect(update.eq).toHaveBeenCalledWith('room_id', roomId)
    expect(update.eq).toHaveBeenCalledWith('id', personId)
    expect(update.eq).toHaveBeenCalledWith('invite_pending', false)
    expect(update.select).toHaveBeenCalledWith('id')
    expect(JSON.stringify(update.select.mock.calls)).not.toContain('recipient')
    expect(rpc).not.toHaveBeenCalled()
  })

  it('also reissues before the draw while the roster is still open', async () => {
    getUser.mockResolvedValueOnce({ id: organizer })
    const originalStatus = room.status
    room.status = 'open'
    try {
      from.mockReturnValueOnce(participantQuery({ data: { id: personId }, error: null }))
      const response = await POST(mutation({ action: 'reinvite', participantId: personId }), context)
      expect(response.status).toBe(200)
      expect(isManittoMakerToken((await response.json()).inviteToken)).toBe(true)
    } finally {
      room.status = originalStatus
    }
  })

  it('rejects reissuing while an unclaimed invite is already pending', async () => {
    getUser.mockResolvedValueOnce({ id: organizer })
    from.mockReturnValueOnce(participantQuery({ data: null, error: null }))
    const lookup = participantQuery({ data: { id: personId, invite_pending: true }, error: null })
    from.mockReturnValueOnce(lookup)
    const response = await POST(mutation({ action: 'reinvite', participantId: personId }), context)
    expect(response.status).toBe(409)
    expect((await response.json()).error).toContain('개인 초대')
    expect(lookup.select).toHaveBeenCalledWith('id, invite_pending')
    expect(rpc).not.toHaveBeenCalled()
  })

  it('returns 404 when the participant is not in this room', async () => {
    getUser.mockResolvedValueOnce({ id: organizer })
    from.mockReturnValueOnce(participantQuery({ data: null, error: null }))
    from.mockReturnValueOnce(participantQuery({ data: null, error: null }))
    const response = await POST(mutation({ action: 'reinvite', participantId: personId }), context)
    expect(response.status).toBe(404)
    expect(await response.json()).not.toHaveProperty('inviteToken')
  })

  it('rejects a malformed participant id before touching participants', async () => {
    getUser.mockResolvedValueOnce({ id: organizer })
    const response = await POST(mutation({ action: 'reinvite', participantId: 'not-a-uuid' }), context)
    expect(response.status).toBe(400)
    expect(from).toHaveBeenCalledTimes(1)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('reports a database failure without issuing a token', async () => {
    getUser.mockResolvedValueOnce({ id: organizer })
    from.mockReturnValueOnce(participantQuery({ data: null, error: { message: 'database unavailable' } }))
    const response = await POST(mutation({ action: 'reinvite', participantId: personId }), context)
    expect(response.status).toBe(503)
    const result = await response.json()
    expect(result).not.toHaveProperty('inviteToken')
    expect(result).not.toHaveProperty('recipientName')
  })
})

describe('host room submission progress and late participant insertion', () => {
  const personB = '00000000-0000-4000-8000-000000000004'
  const personC = '00000000-0000-4000-8000-000000000005'
  const newId = '00000000-0000-4000-8000-000000000006'
  const drawnRows = [
    { id: personId, name: '민수', recipient_id: personB },
    { id: personB, name: '지영', recipient_id: personC },
    { id: personC, name: '하늘', recipient_id: personId },
  ]

  beforeEach(() => {
    from.mockReset()
    rpc.mockReset().mockResolvedValue({ error: null })
    getUser.mockReset().mockResolvedValue(null)
    guardMutation.mockReset().mockResolvedValue(null)
    from.mockReturnValueOnce(roomQuery())
  })

  it('returns host submission stats and per-participant submission flags without any assignment or story text', async () => {
    getUser.mockResolvedValueOnce({ id: organizer })
    from.mockReturnValueOnce({ select: () => ({ eq: async () => ({ count: 3, error: null }) }) })
    const roster = rosterQuery([
      { id: personId, name: '민수', invite_pending: false, two_truths_one_lie: { truth1: '비밀 진짜 하나', truth2: '비밀 진짜 둘', lie: '비밀 가짜', updatedAt: '2026-12-27T01:00:00.000Z' } },
      { id: personB, name: '지영', invite_pending: true, two_truths_one_lie: { truth1: '지영 진짜 하나', truth2: '지영 진짜 둘', lie: '지영 가짜' } },
      { id: personC, name: '하늘', invite_pending: true, two_truths_one_lie: null },
    ])
    from.mockReturnValueOnce(roster)
    const response = await GET(new Request(`${url}?host=1`), context)
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    const result = await response.json()
    expect(result.storiesAvailable).toBe(true)
    expect(result.submissionStats).toEqual({ participantCount: 3, submittedCount: 2, percent: 67 })
    expect(result.participants).toEqual([
      { id: personId, name: '민수', invitePending: false, hasSubmittedStory: true },
      { id: personB, name: '지영', invitePending: true, hasSubmittedStory: true },
      { id: personC, name: '하늘', invitePending: true, hasSubmittedStory: false },
    ])
    expect(roster.select).toHaveBeenCalledWith('id, name, invite_pending, two_truths_one_lie')
    expect(roster.select.mock.calls.join()).not.toContain('recipient')
    const serialized = JSON.stringify(result)
    expect(serialized).not.toContain('recipient')
    for (const forbidden of ['비밀 진짜', '비밀 가짜', '지영 진짜', '지영 가짜', 'truth1', 'truth2', '"lie"', 'isLie', 'lieIndex', 'completed_missions', 'missions']) {
      expect(serialized).not.toContain(forbidden)
    }
  })

  it.each(['42703', 'PGRST204'])('keeps the host room working when the story column is missing (%s)', async (errorCode) => {
    getUser.mockResolvedValueOnce({ id: organizer })
    from.mockReturnValueOnce({ select: () => ({ eq: async () => ({ count: 3, error: null }) }) })
    const withStories = rosterQuery({
      data: null,
      error: { code: errorCode, message: 'column manitto_maker_participants.two_truths_one_lie does not exist' },
    })
    const basic = rosterQuery({
      data: drawnRows.map(({ id, name }) => ({ id, name, invite_pending: false })),
      error: null,
    })
    from.mockReturnValueOnce(withStories)
    from.mockReturnValueOnce(basic)
    const response = await GET(new Request(`${url}?host=1`), context)
    expect(response.status).toBe(200)
    const result = await response.json()
    expect(result.storiesAvailable).toBe(false)
    expect(result.submissionStats).toEqual({ participantCount: 3, submittedCount: 0, percent: 0 })
    expect(result.participants[0]).toEqual({ id: personId, name: '민수', invitePending: false, hasSubmittedStory: false })
    expect(withStories.select).toHaveBeenCalledWith('id, name, invite_pending, two_truths_one_lie')
    expect(basic.select).toHaveBeenCalledWith('id, name, invite_pending')
    expect(basic.select.mock.calls.join()).not.toContain('two_truths_one_lie')
    expect(JSON.stringify(result)).not.toContain('recipient')
  })

  it('reports a host roster load failure without falling back to a wrong query', async () => {
    getUser.mockResolvedValueOnce({ id: organizer })
    from.mockReturnValueOnce({ select: () => ({ eq: async () => ({ count: 2, error: null }) }) })
    from.mockReturnValueOnce(rosterQuery({ data: null, error: { code: '500', message: 'database unavailable' } }))
    const response = await GET(new Request(`${url}?host=1`), context)
    expect(response.status).toBe(503)
    expect(from).toHaveBeenCalledTimes(3)
  })

  it('splices a late participant into one random existing edge without revealing who changed', async () => {
    getUser.mockResolvedValueOnce({ id: organizer })
    from.mockReturnValueOnce(rosterParticipantsQuery(drawnRows))
    from.mockReturnValueOnce(insertQuery({ data: { id: newId }, error: null }))
    const step2 = conditionalUpdateQuery({ data: { id: newId }, error: null })
    const step3 = conditionalUpdateQuery({ data: { id: newId }, error: null })
    from.mockReturnValueOnce(step2)
    from.mockReturnValueOnce(step3)

    const response = await POST(mutation({ action: 'add_late', name: '  지각이  ' }), context)
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    const result = await response.json()
    expect(Object.keys(result).sort()).toEqual(['inviteToken', 'ok'])
    expect(result.ok).toBe(true)
    expect(isManittoMakerToken(result.inviteToken)).toBe(true)

    expect(guardMutation).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ bucket: 'manitto-maker-manage' }),
    )
    expect(from.mock.results[1].value.select).toHaveBeenCalledWith('id, name, recipient_id')
    expect(from.mock.results[1].value.limit).toHaveBeenCalledWith(50)

    // Newcomer is inserted pending, with no recipient yet and a hashed invite token.
    const insert = from.mock.results[2].value
    expect(insert.insert).toHaveBeenCalledWith({
      room_id: roomId,
      name: '지각이',
      token_hash: sha256(result.inviteToken),
      invite_pending: true,
      recipient_id: null,
    })

    // Exactly one existing edge A -> B became A -> newcomer -> B.
    expect(step2.update).toHaveBeenCalledWith({ recipient_id: newId })
    expect(step2.eq).toHaveBeenCalledWith('room_id', roomId)
    const pickedA = step2.eq.mock.calls.find(([column]) => column === 'id')?.[1]
    const pickedB = step2.eq.mock.calls.find(([column]) => column === 'recipient_id')?.[1]
    const originalA = drawnRows.find((row) => row.id === pickedA)
    expect(originalA?.recipient_id).toBe(pickedB)
    expect(pickedA).not.toBe(newId)
    expect(pickedB).not.toBe(newId)
    expect(pickedA).not.toBe(pickedB)
    expect(step2.select).toHaveBeenCalledWith('id')

    expect(step3.update).toHaveBeenCalledWith({ recipient_id: pickedB })
    expect(step3.eq).toHaveBeenCalledWith('room_id', roomId)
    expect(step3.eq).toHaveBeenCalledWith('id', newId)
    expect(step3.is).toHaveBeenCalledWith('recipient_id', null)
    expect(step3.select).toHaveBeenCalledWith('id')

    // Resulting assignment graph is still one complete cycle with unique recipients.
    const recipients = new Map<string, string>()
    for (const row of drawnRows) recipients.set(row.id, row.id === pickedA ? newId : row.recipient_id!)
    recipients.set(newId, pickedB!)
    const ids = [...drawnRows.map((row) => row.id), newId]
    expect(recipients.size).toBe(ids.length)
    expect(new Set(recipients.values()).size).toBe(ids.length)
    expect([...recipients.values()].sort()).toEqual([...ids].sort())
    for (const [fromId, toId] of recipients) expect(fromId).not.toBe(toId)
    const visited: string[] = []
    let cursor = ids[0]
    for (let index = 0; index < ids.length; index += 1) {
      visited.push(cursor)
      cursor = recipients.get(cursor)!
    }
    expect(cursor).toBe(ids[0])
    expect(new Set(visited).size).toBe(ids.length)

    // Response never names any participant, assignee, or assignment column.
    const serialized = JSON.stringify(result)
    for (const forbidden of ['민수', '지영', '하늘', personId, personB, personC, 'recipient']) {
      expect(serialized).not.toContain(forbidden)
    }
  })

  it('rejects add_late for visitors and for non-host users', async () => {
    const anonymous = await POST(mutation({ action: 'add_late', name: '지각이' }), context)
    expect(anonymous.status).toBe(403)
    expect(from).toHaveBeenCalledTimes(1)

    getUser.mockResolvedValueOnce({ id: '00000000-0000-4000-8000-000000000009' })
    from.mockReturnValueOnce(roomQuery())
    const stranger = await POST(mutation({ action: 'add_late', name: '지각이' }), context)
    expect(stranger.status).toBe(403)
    expect(from).toHaveBeenCalledTimes(2)
    expect(from.mock.results.every((call) => call.value.insert === undefined)).toBe(true)
  })

  it('rejects add_late before the draw', async () => {
    getUser.mockResolvedValueOnce({ id: organizer })
    room.status = 'open'
    try {
      const response = await POST(mutation({ action: 'add_late', name: '지각이' }), context)
      expect(response.status).toBe(409)
      expect((await response.json()).error).toContain('추첨')
      expect(from).toHaveBeenCalledTimes(1)
    } finally {
      room.status = 'drawn'
    }
  })

  it('rejects an empty late participant name before loading the roster', async () => {
    getUser.mockResolvedValueOnce({ id: organizer })
    const response = await POST(mutation({ action: 'add_late', name: '   ' }), context)
    expect(response.status).toBe(400)
    expect(from).toHaveBeenCalledTimes(1)
    expect(from.mock.results.every((call) => call.value.insert === undefined)).toBe(true)
  })

  it('rejects a duplicate late participant name case-insensitively before inserting', async () => {
    getUser.mockResolvedValueOnce({ id: organizer })
    from.mockReturnValueOnce(rosterParticipantsQuery(drawnRows))
    const response = await POST(mutation({ action: 'add_late', name: ' 민수 ' }), context)
    expect(response.status).toBe(409)
    expect((await response.json()).error).toBe('같은 이름이 있어요. 구분할 수 있는 별명을 사용해주세요.')
    expect(from).toHaveBeenCalledTimes(2)
    expect(from.mock.results.every((call) => call.value.insert === undefined)).toBe(true)
  })

  it('rejects a late participant when the room is at capacity', async () => {
    getUser.mockResolvedValueOnce({ id: organizer })
    room.capacity = 3
    try {
      from.mockReturnValueOnce(rosterParticipantsQuery(drawnRows))
      const response = await POST(mutation({ action: 'add_late', name: '지각이' }), context)
      expect(response.status).toBe(409)
      expect((await response.json()).error).toContain('가득')
      expect(from.mock.results.every((call) => call.value.insert === undefined)).toBe(true)
    } finally {
      room.capacity = 20
    }
  })

  it('refuses to splice when the drawn room has no assignment edge', async () => {
    getUser.mockResolvedValueOnce({ id: organizer })
    from.mockReturnValueOnce(rosterParticipantsQuery([
      { id: personId, name: '민수', recipient_id: null },
      { id: personB, name: '지영', recipient_id: null },
    ]))
    const response = await POST(mutation({ action: 'add_late', name: '지각이' }), context)
    expect(response.status).toBe(409)
    expect(from.mock.results.every((call) => call.value.insert === undefined)).toBe(true)
  })

  it('maps a unique-name violation during insert to 409 without touching assignments', async () => {
    getUser.mockResolvedValueOnce({ id: organizer })
    from.mockReturnValueOnce(rosterParticipantsQuery(drawnRows))
    from.mockReturnValueOnce(insertQuery({ data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint' } }))
    const response = await POST(mutation({ action: 'add_late', name: '지각이' }), context)
    expect(response.status).toBe(409)
    expect((await response.json()).error).toBe('같은 이름이 있어요. 구분할 수 있는 별명을 사용해주세요.')
    expect(from).toHaveBeenCalledTimes(3)
    expect(from.mock.results.every((call) => call.value.update === undefined)).toBe(true)
  })

  it('deletes the newcomer and returns 503 when the first edge update errors', async () => {
    getUser.mockResolvedValueOnce({ id: organizer })
    from.mockReturnValueOnce(rosterParticipantsQuery(drawnRows))
    from.mockReturnValueOnce(insertQuery({ data: { id: newId }, error: null }))
    from.mockReturnValueOnce(conditionalUpdateQuery({ data: null, error: { message: 'database unavailable' } }))
    const cleanup = deleteQuery()
    from.mockReturnValueOnce(cleanup)
    const response = await POST(mutation({ action: 'add_late', name: '지각이' }), context)
    expect(response.status).toBe(503)
    expect(await response.json()).not.toHaveProperty('inviteToken')
    expect(from).toHaveBeenCalledTimes(5)
    expect(cleanup.delete).toHaveBeenCalledTimes(1)
    expect(cleanup.eq).toHaveBeenCalledWith('room_id', roomId)
    expect(cleanup.secondEq).toHaveBeenCalledWith('id', newId)
  })

  it('rolls back and returns 409 when the first edge update matches no row', async () => {
    getUser.mockResolvedValueOnce({ id: organizer })
    from.mockReturnValueOnce(rosterParticipantsQuery(drawnRows))
    from.mockReturnValueOnce(insertQuery({ data: { id: newId }, error: null }))
    from.mockReturnValueOnce(conditionalUpdateQuery({ data: null, error: null }))
    const cleanup = deleteQuery()
    from.mockReturnValueOnce(cleanup)
    const response = await POST(mutation({ action: 'add_late', name: '지각이' }), context)
    expect(response.status).toBe(409)
    expect(await response.json()).not.toHaveProperty('inviteToken')
    expect(from).toHaveBeenCalledTimes(5)
    expect(cleanup.delete).toHaveBeenCalledTimes(1)
    expect(cleanup.secondEq).toHaveBeenCalledWith('id', newId)
  })

  it('restores the original edge and removes the newcomer when the second update fails', async () => {
    getUser.mockResolvedValueOnce({ id: organizer })
    from.mockReturnValueOnce(rosterParticipantsQuery(drawnRows))
    from.mockReturnValueOnce(insertQuery({ data: { id: newId }, error: null }))
    const step2 = conditionalUpdateQuery({ data: { id: newId }, error: null })
    from.mockReturnValueOnce(step2)
    from.mockReturnValueOnce(conditionalUpdateQuery({ data: null, error: { message: 'database unavailable' } }))
    const compensate = conditionalUpdateQuery({ data: { id: personId }, error: null })
    from.mockReturnValueOnce(compensate)
    const cleanup = deleteQuery()
    from.mockReturnValueOnce(cleanup)

    const response = await POST(mutation({ action: 'add_late', name: '지각이' }), context)
    expect(response.status).toBe(503)
    expect(await response.json()).not.toHaveProperty('inviteToken')
    expect(from).toHaveBeenCalledTimes(7)

    const pickedA = step2.eq.mock.calls.find(([column]) => column === 'id')?.[1]
    const pickedB = step2.eq.mock.calls.find(([column]) => column === 'recipient_id')?.[1]
    expect(compensate.update).toHaveBeenCalledWith({ recipient_id: pickedB })
    expect(compensate.eq).toHaveBeenCalledWith('room_id', roomId)
    expect(compensate.eq).toHaveBeenCalledWith('id', pickedA)
    expect(compensate.eq).toHaveBeenCalledWith('recipient_id', newId)
    expect(cleanup.eq).toHaveBeenCalledWith('room_id', roomId)
    expect(cleanup.secondEq).toHaveBeenCalledWith('id', newId)
  })
})

describe('organizer reveal sheet for a drawn room', () => {
  const personB = '00000000-0000-4000-8000-000000000004'
  const personC = '00000000-0000-4000-8000-000000000005'
  const revealUrl = `${url}?host=1&reveal=1`
  const minsuStory = { truth1: '주일에 교회 끝나고 김밥을 말아요', truth2: '고등학교 때 노래 동아리였어요', lie: '혼자 밤길은 못 걸어요' }
  const jiyoungStory = { truth1: '고양이 두 마리와 살아요', truth2: '피아노를 10년 배웠어요', lie: '커피를 한 번도 안 마셔요' }
  const revealRows = [
    { id: personId, name: '민수', invite_pending: false, two_truths_one_lie: minsuStory, recipient_id: personB },
    { id: personB, name: '지영', invite_pending: false, two_truths_one_lie: jiyoungStory, recipient_id: personC },
    { id: personC, name: '하늘', invite_pending: false, two_truths_one_lie: null, recipient_id: personId },
  ]

  beforeEach(() => {
    from.mockReset()
    rpc.mockReset().mockResolvedValue({ error: null })
    getUser.mockReset().mockResolvedValue(null)
    guardMutation.mockReset().mockResolvedValue(null)
    from.mockReturnValueOnce(roomQuery())
  })

  it('keeps the default host response redacted even when the rows carry recipient_id and stories', async () => {
    getUser.mockResolvedValueOnce({ id: organizer })
    from.mockReturnValueOnce({ select: () => ({ eq: async () => ({ count: 3, error: null }) }) })
    const roster = rosterQuery(revealRows)
    from.mockReturnValueOnce(roster)
    const response = await GET(new Request(`${url}?host=1`), context)
    expect(response.status).toBe(200)
    const result = await response.json()
    expect(result).not.toHaveProperty('revealPairings')
    expect(roster.select).toHaveBeenCalledWith('id, name, invite_pending, two_truths_one_lie')
    expect(roster.select.mock.calls.join()).not.toContain('recipient')
    const serialized = JSON.stringify(result)
    expect(serialized).not.toContain('recipient')
    for (const forbidden of ['김밥', '노래 동아리', '밤길', '고양이', '피아노', '커피', 'truth1', 'truth2', '"lie"', 'revealPairings']) {
      expect(serialized).not.toContain(forbidden)
    }
  })

  it('never returns revealPairings to a visitor asking with reveal=1', async () => {
    from.mockReturnValueOnce({ select: () => ({ eq: async () => ({ count: 3, error: null }) }) })
    const response = await GET(new Request(revealUrl), context)
    expect(response.status).toBe(200)
    const result = await response.json()
    expect(result).toMatchObject({ isHost: false, participantCount: 3 })
    expect(result).not.toHaveProperty('revealPairings')
    expect(result).not.toHaveProperty('participants')
    expect(JSON.stringify(result)).not.toContain('김밥')
    // room + count only — the participants table is never queried for a non-host.
    expect(from).toHaveBeenCalledTimes(2)
  })

  it('never returns revealPairings to a signed-in user who is not the organizer', async () => {
    getUser.mockResolvedValueOnce({ id: '00000000-0000-4000-8000-000000000009' })
    from.mockReturnValueOnce({ select: () => ({ eq: async () => ({ count: 3, error: null }) }) })
    const response = await GET(new Request(revealUrl), context)
    expect(response.status).toBe(200)
    const result = await response.json()
    expect(result).toMatchObject({ isHost: false, participantCount: 3 })
    expect(result).not.toHaveProperty('revealPairings')
    expect(result).not.toHaveProperty('participants')
    expect(JSON.stringify(result)).not.toContain('김밥')
    expect(from).toHaveBeenCalledTimes(2)
  })

  it('gives the verified organizer every giver → recipient pairing with the truth/lie answer key', async () => {
    getUser.mockResolvedValueOnce({ id: organizer })
    from.mockReturnValueOnce({ select: () => ({ eq: async () => ({ count: 3, error: null }) }) })
    const roster = rosterQuery(revealRows)
    from.mockReturnValueOnce(roster)
    const response = await GET(new Request(revealUrl), context)
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    const result = await response.json()
    expect(result.isHost).toBe(true)
    expect(result.storiesAvailable).toBe(true)
    expect(result.submissionStats).toEqual({ participantCount: 3, submittedCount: 2, percent: 67 })
    expect(result.participants).toEqual([
      { id: personId, name: '민수', invitePending: false, hasSubmittedStory: true },
      { id: personB, name: '지영', invitePending: false, hasSubmittedStory: true },
      { id: personC, name: '하늘', invitePending: false, hasSubmittedStory: false },
    ])
    expect(roster.select).toHaveBeenCalledWith('id, name, invite_pending, two_truths_one_lie, recipient_id')
    expect(result.revealPairings).toEqual([
      { giverId: personId, giverName: '민수', recipientId: personB, recipientName: '지영', story: minsuStory },
      { giverId: personB, giverName: '지영', recipientId: personC, recipientName: '하늘', story: jiyoungStory },
      { giverId: personC, giverName: '하늘', recipientId: personId, recipientName: '민수', story: null },
    ])
  })

  it('does not build a reveal sheet before the draw even for the organizer', async () => {
    getUser.mockResolvedValueOnce({ id: organizer })
    const originalStatus = room.status
    room.status = 'open'
    try {
      from.mockReturnValueOnce({ select: () => ({ eq: async () => ({ count: 3, error: null }) }) })
      const roster = rosterQuery(revealRows.map(({ id, name, invite_pending, two_truths_one_lie }) => ({ id, name, invite_pending, two_truths_one_lie })))
      from.mockReturnValueOnce(roster)
      const response = await GET(new Request(revealUrl), context)
      expect(response.status).toBe(200)
      const result = await response.json()
      expect(result.isHost).toBe(true)
      expect(result).not.toHaveProperty('revealPairings')
      expect(roster.select).toHaveBeenCalledWith('id, name, invite_pending, two_truths_one_lie')
      expect(JSON.stringify(result)).not.toContain('김밥')
    } finally {
      room.status = originalStatus
    }
  })

  it('still reveals pairings with story null when the story column is missing (42703)', async () => {
    getUser.mockResolvedValueOnce({ id: organizer })
    from.mockReturnValueOnce({ select: () => ({ eq: async () => ({ count: 3, error: null }) }) })
    const withStories = rosterQuery({
      data: null,
      error: { code: '42703', message: 'column manitto_maker_participants.two_truths_one_lie does not exist' },
    })
    const basic = rosterQuery(revealRows.map(({ id, name, invite_pending, recipient_id }) => ({ id, name, invite_pending, recipient_id })))
    from.mockReturnValueOnce(withStories)
    from.mockReturnValueOnce(basic)
    const response = await GET(new Request(revealUrl), context)
    expect(response.status).toBe(200)
    const result = await response.json()
    expect(result.storiesAvailable).toBe(false)
    expect(result.revealPairings).toEqual([
      { giverId: personId, giverName: '민수', recipientId: personB, recipientName: '지영', story: null },
      { giverId: personB, giverName: '지영', recipientId: personC, recipientName: '하늘', story: null },
      { giverId: personC, giverName: '하늘', recipientId: personId, recipientName: '민수', story: null },
    ])
    expect(withStories.select).toHaveBeenCalledWith('id, name, invite_pending, two_truths_one_lie, recipient_id')
    expect(basic.select).toHaveBeenCalledWith('id, name, invite_pending, recipient_id')
  })

  it('marks a participant without an assignment as unassigned instead of guessing', async () => {
    getUser.mockResolvedValueOnce({ id: organizer })
    from.mockReturnValueOnce({ select: () => ({ eq: async () => ({ count: 1, error: null }) }) })
    from.mockReturnValueOnce(rosterQuery([
      { id: personId, name: '민수', invite_pending: false, two_truths_one_lie: minsuStory, recipient_id: null },
    ]))
    const response = await GET(new Request(revealUrl), context)
    const result = await response.json()
    expect(result.revealPairings).toEqual([
      { giverId: personId, giverName: '민수', recipientId: null, recipientName: null, story: minsuStory },
    ])
  })

  it('reports a reveal load failure with 503 and no partial pairings', async () => {
    getUser.mockResolvedValueOnce({ id: organizer })
    from.mockReturnValueOnce({ select: () => ({ eq: async () => ({ count: 3, error: null }) }) })
    from.mockReturnValueOnce(rosterQuery({ data: null, error: { code: '500', message: 'database unavailable' } }))
    const response = await GET(new Request(revealUrl), context)
    expect(response.status).toBe(503)
    const result = await response.json()
    expect(result).not.toHaveProperty('revealPairings')
    expect(JSON.stringify(result)).not.toContain('김밥')
  })
})
