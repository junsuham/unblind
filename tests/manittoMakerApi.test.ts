import { createHash } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GET, POST } from '../src/app/api/manitto/maker/[code]/route'
import { MANITTO_MAKER_TOKEN_HEADER, isManittoMakerToken } from '../src/lib/manittoMakerShared'

const { from, rpc, getUser } = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  getUser: vi.fn(),
}))

vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: { from, rpc } }))
vi.mock('@/lib/communityRequestUser', () => ({ getCommunityRequestUser: getUser }))
vi.mock('@/lib/mutationGuard', () => ({ guardMutation: vi.fn().mockResolvedValue(null) }))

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

function rosterQuery(rows: Array<Record<string, unknown>>) {
  const query = {
    select: vi.fn(),
    eq: vi.fn(),
    order: vi.fn(),
    limit: vi.fn(),
    returns: vi.fn().mockResolvedValue({ data: rows, error: null }),
  }
  query.select.mockReturnValue(query)
  query.eq.mockReturnValue(query)
  query.order.mockReturnValue(query)
  query.limit.mockReturnValue(query)
  return query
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
    from.mockReturnValueOnce(rosterQuery([{ id: personId, name: '룻', invite_pending: true }]))
    const response = await GET(new Request(`${url}?host=1`), context)
    const result = await response.json()
    expect(result).toMatchObject({ isHost: true, hostName: '방장' })
    expect(result.participants).toEqual([{ id: personId, name: '룻', invitePending: true }])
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
