import { createHash, randomBytes, randomInt } from 'node:crypto'
import { getCommunityRequestUser } from '@/lib/communityRequestUser'
import {
  MANITTO_MAKER_MAX_MEMBERS,
  MANITTO_MAKER_MIN_MEMBERS,
  MANITTO_MAKER_TOKEN_HEADER,
  buildManittoMakerSubmissionStats,
  isManittoMakerCode,
  isManittoMakerName,
  isManittoMakerStoriesColumnMissing,
  isManittoMakerToken,
  normalizeManittoMakerName,
  parseManittoMakerStory,
  type ManittoMakerSubmissionStats,
} from '@/lib/manittoMakerShared'
import { guardMutation } from '@/lib/mutationGuard'
import { getRequestIdentity } from '@/lib/rateLimitKey'
import { isSafeMutationRequest } from '@/lib/security'
import { supabaseAdmin } from '@/lib/supabaseAdmin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const noStore = { 'Cache-Control': 'no-store' }
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

type RoomRow = {
  id: string
  code: string
  host_user_id: string
  host_name: string
  title: string
  note: string
  capacity: number
  status: 'open' | 'drawn'
  drawn_at: string | null
  expires_at: string
}

type HostParticipantRow = {
  id: string
  name: string
  invite_pending: boolean
  two_truths_one_lie?: unknown
  recipient_id?: string | null
}

// Only ever returned to the verified organizer of a drawn room when the host
// explicitly asks to reveal the gathering sheet (`?host=1&reveal=1`).
// The default host response never carries any of these fields.
type HostRevealPairing = {
  giverId: string
  giverName: string
  recipientId: string | null
  recipientName: string | null
  story: { truth1: string; truth2: string; lie: string } | null
}

type LateParticipantRow = {
  id: string
  name: string
  recipient_id: string | null
}

async function loadRoom(code: string) {
  if (!isManittoMakerCode(code)) return null
  const { data, error } = await supabaseAdmin.from('manitto_maker_rooms')
    .select('id, code, host_user_id, host_name, title, note, capacity, status, drawn_at, expires_at')
    .eq('code', code)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle<RoomRow>()
  return error ? null : data
}

// The default host roster never selects or returns recipient_id, and never
// returns the story text itself: the organizer only learns whether each
// participant has submitted, never who is matched to whom or what they wrote.
// Only when the verified organizer explicitly asks for the gathering sheet
// (reveal = true, drawn room) does the same loader also fetch recipient_id.
async function loadHostParticipants(roomId: string, includeRecipients = false): Promise<
  { rows: HostParticipantRow[]; storiesAvailable: boolean } | { error: true }
> {
  const withStories = await supabaseAdmin.from('manitto_maker_participants')
    .select(includeRecipients ? 'id, name, invite_pending, two_truths_one_lie, recipient_id' : 'id, name, invite_pending, two_truths_one_lie')
    .eq('room_id', roomId)
    .order('joined_at', { ascending: true })
    .limit(MANITTO_MAKER_MAX_MEMBERS)
    .returns<HostParticipantRow[]>()
  if (!withStories.error) return { rows: withStories.data ?? [], storiesAvailable: true }
  if (!isManittoMakerStoriesColumnMissing(withStories.error)) return { error: true }

  const basic = await supabaseAdmin.from('manitto_maker_participants')
    .select(includeRecipients ? 'id, name, invite_pending, recipient_id' : 'id, name, invite_pending')
    .eq('room_id', roomId)
    .order('joined_at', { ascending: true })
    .limit(MANITTO_MAKER_MAX_MEMBERS)
    .returns<Omit<HostParticipantRow, 'two_truths_one_lie'>[]>()
  if (basic.error) return { error: true }
  return {
    rows: (basic.data ?? []).map((row) => ({ ...row, two_truths_one_lie: null })),
    storiesAvailable: false,
  }
}

function buildHostRevealPairings(rows: readonly HostParticipantRow[], storiesAvailable: boolean): HostRevealPairing[] {
  const byId = new Map(rows.map((row) => [row.id, row]))
  return rows.map((participant) => {
    const recipient = participant.recipient_id ? byId.get(participant.recipient_id) ?? null : null
    const story = storiesAvailable ? parseManittoMakerStory(participant.two_truths_one_lie) : null
    return {
      giverId: participant.id,
      giverName: participant.name,
      recipientId: participant.recipient_id ?? null,
      recipientName: recipient?.name ?? null,
      story: story ? { truth1: story.truth1, truth2: story.truth2, lie: story.lie } : null,
    }
  })
}

function digestToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

export async function GET(request: Request, context: RouteContext<'/api/manitto/maker/[code]'>) {
  const { code } = await context.params
  const room = await loadRoom(code)
  if (!room) return Response.json({ error: '만료되었거나 존재하지 않는 마니또 모임입니다.' }, { status: 404, headers: noStore })

  const { count, error: countError } = await supabaseAdmin.from('manitto_maker_participants')
    .select('id', { head: true, count: 'exact' }).eq('room_id', room.id)
  if (countError) return Response.json({ error: '모임 정보를 불러오지 못했습니다.' }, { status: 503, headers: noStore })

  const result: {
    room: { code: string; title: string; note: string; capacity: number; status: 'open' | 'drawn'; drawnAt: string | null; expiresAt: string }
    participantCount: number
    isHost: boolean
    hostName?: string
    storiesAvailable?: boolean
    submissionStats?: ManittoMakerSubmissionStats
    participants?: {
      id: string
      name: string
      invitePending: boolean
      hasSubmittedStory: boolean
    }[]
    me?: { name: string; recipientName: string | null }
    tokenInvalid?: boolean
    revealPairings?: HostRevealPairing[]
  } = {
    room: { code: room.code, title: room.title, note: room.note, capacity: room.capacity, status: room.status, drawnAt: room.drawn_at, expiresAt: room.expires_at },
    participantCount: count ?? 0,
    isHost: false,
  }

  const token = request.headers.get(MANITTO_MAKER_TOKEN_HEADER)
  if (token) {
    if (!isManittoMakerToken(token)) result.tokenInvalid = true
    else {
      const { data: participant, error: participantError } = await supabaseAdmin.from('manitto_maker_participants')
        .select('name, recipient_id')
        .eq('room_id', room.id)
        .eq('invite_pending', false)
        .eq('token_hash', digestToken(token))
        .maybeSingle<{ name: string; recipient_id: string | null }>()
      if (participantError) return Response.json({ error: '개인 참여 정보를 잠시 불러올 수 없어요.' }, { status: 503, headers: noStore })
      if (!participant) result.tokenInvalid = true
      else {
        let recipientName: string | null = null
        if (room.status === 'drawn' && participant.recipient_id) {
          const { data: recipient, error: recipientError } = await supabaseAdmin.from('manitto_maker_participants')
            .select('name').eq('id', participant.recipient_id).eq('room_id', room.id)
            .maybeSingle<{ name: string }>()
          if (recipientError) return Response.json({ error: '개인 결과를 잠시 불러올 수 없어요.' }, { status: 503, headers: noStore })
          recipientName = recipient?.name ?? null
        }
        result.me = { name: participant.name, recipientName }
      }
    }
  }

  const searchParams = new URL(request.url).searchParams
  if (searchParams.get('host') === '1') {
    const user = await getCommunityRequestUser(request)
    if (user?.id === room.host_user_id) {
      result.isHost = true
      result.hostName = room.host_name
      // The reveal sheet is an explicit, separate request from the verified
      // organizer: `?host=1` alone stays redacted, and the reveal fields are
      // only gathered for a drawn room. Anyone else asking with `reveal=1`
      // falls through to the same public response as a plain `?host=1`.
      const reveal = searchParams.get('reveal') === '1' && room.status === 'drawn'
      const loaded = await loadHostParticipants(room.id, reveal)
      if ('error' in loaded) return Response.json({ error: '참가자 목록을 불러오지 못했습니다.' }, { status: 503, headers: noStore })
      const { rows, storiesAvailable } = loaded
      result.storiesAvailable = storiesAvailable
      result.submissionStats = buildManittoMakerSubmissionStats(rows, storiesAvailable)
      result.participants = rows.map((participant) => ({
        id: participant.id,
        name: participant.name,
        invitePending: participant.invite_pending,
        hasSubmittedStory: storiesAvailable && parseManittoMakerStory(participant.two_truths_one_lie) !== null,
      }))
      if (reveal) result.revealPairings = buildHostRevealPairings(rows, storiesAvailable)
    }
  }
  return Response.json(result, { headers: noStore })
}

export async function POST(request: Request, context: RouteContext<'/api/manitto/maker/[code]'>) {
  if (!isSafeMutationRequest(request)) return Response.json({ error: '요청 출처를 확인할 수 없습니다.' }, { status: 403, headers: noStore })
  const { code } = await context.params
  const room = await loadRoom(code)
  if (!room) return Response.json({ error: '만료되었거나 존재하지 않는 마니또 모임입니다.' }, { status: 404, headers: noStore })
  const body = await request.json().catch(() => null)

  if (body?.action === 'claim') {
    const blocked = await guardMutation(request, {
      bucket: 'manitto-maker-claim',
      identity: `${room.id}:${getRequestIdentity(request)}`,
      limit: 80,
      windowSeconds: 60 * 60,
    })
    if (blocked) return blocked
    if (!isManittoMakerToken(body.inviteToken) || !isManittoMakerToken(body.guestToken) || body.inviteToken === body.guestToken) {
      return Response.json({ error: '개인 초대 링크를 다시 확인해주세요.' }, { status: 400, headers: noStore })
    }
    const { error } = await supabaseAdmin.rpc('claim_manitto_maker_invite', {
      p_room_id: room.id,
      p_invite_hash: digestToken(body.inviteToken),
      p_guest_hash: digestToken(body.guestToken),
    })
    if (error) return Response.json({ error: '이미 사용했거나 만료된 개인 초대예요. 방장에게 확인해주세요.' }, { status: 409, headers: noStore })
    return Response.json({ ok: true }, { headers: noStore })
  }

  if (body?.action === 'join') {
    const blocked = await guardMutation(request, {
      bucket: 'manitto-maker-join',
      identity: `${room.id}:${getRequestIdentity(request)}`,
      limit: 80,
      windowSeconds: 60 * 60,
    })
    if (blocked) return blocked
    const name = typeof body?.name === 'string' ? normalizeManittoMakerName(body.name) : ''
    if (!isManittoMakerName(name)) return Response.json({ error: '사용할 이름을 1~24자로 입력해주세요.' }, { status: 400, headers: noStore })
    const token = randomBytes(32).toString('base64url')
    const { error } = await supabaseAdmin.rpc('join_manitto_maker_room', {
      p_code: code,
      p_name: name,
      p_token_hash: digestToken(token),
    })
    if (error?.code === '23505') return Response.json({ error: '이미 사용 중인 이름입니다. 진행자에게 확인해주세요.' }, { status: 409, headers: noStore })
    if (error) return Response.json({ error: '입장하지 못했습니다. 인원 또는 추첨 상태를 확인해주세요.' }, { status: 409, headers: noStore })
    return Response.json({ token }, { status: 201, headers: noStore })
  }

  if (['draw', 'remove', 'add', 'rename', 'invite', 'reinvite', 'add_late'].includes(body?.action)) {
    const user = await getCommunityRequestUser(request)
    if (!user || user.id !== room.host_user_id) return Response.json({ error: '진행자 권한이 필요합니다.' }, { status: 403, headers: noStore })
    const blocked = await guardMutation(request, { bucket: 'manitto-maker-manage', identity: user.id, limit: 70, windowSeconds: 60 })
    if (blocked) return blocked
    if (body.action === 'draw') {
      const { data, error } = await supabaseAdmin.rpc('draw_manitto_maker_room', { p_room_id: room.id, p_host_user_id: user.id })
      if (error) return Response.json({ error: `추첨하지 못했습니다. 참가자가 ${MANITTO_MAKER_MIN_MEMBERS}명 이상인지, 이미 추첨했는지 확인해주세요.` }, { status: 409, headers: noStore })
      return Response.json({ ok: true, participantCount: data }, { headers: noStore })
    }

    if (body.action === 'add_late') {
      // A latecomer joins after the draw by splicing one random existing edge
      // A -> B into A -> newcomer -> B. The cycle stays single and complete, the
      // unique recipient index stays satisfied, and the response never names A or B.
      if (room.status !== 'drawn') {
        return Response.json({ error: '추첨이 끝난 뒤에만 지각 참가자를 추가할 수 있어요.' }, { status: 409, headers: noStore })
      }
      const name = typeof body.name === 'string' ? normalizeManittoMakerName(body.name) : ''
      if (!isManittoMakerName(name)) {
        return Response.json({ error: '참가자 이름을 1~24자로 입력해주세요.' }, { status: 400, headers: noStore })
      }
      const { data: participants, error: rosterError } = await supabaseAdmin.from('manitto_maker_participants')
        .select('id, name, recipient_id')
        .eq('room_id', room.id)
        .limit(MANITTO_MAKER_MAX_MEMBERS)
        .returns<LateParticipantRow[]>()
      if (rosterError) return Response.json({ error: '명단을 불러오지 못했어요. 잠시 뒤 다시 시도해주세요.' }, { status: 503, headers: noStore })
      const rows = participants ?? []
      if (rows.length >= room.capacity) {
        return Response.json({ error: '모집 인원이 가득 차 지각 참가자를 추가할 수 없어요.' }, { status: 409, headers: noStore })
      }
      const nameKey = name.toLowerCase()
      if (rows.some((row) => normalizeManittoMakerName(row.name).toLowerCase() === nameKey)) {
        return Response.json({ error: '같은 이름이 있어요. 구분할 수 있는 별명을 사용해주세요.' }, { status: 409, headers: noStore })
      }
      const edges = rows.flatMap((a) => {
        const b = a.recipient_id ? rows.find((row) => row.id === a.recipient_id) : undefined
        return b && b.id !== a.id ? [{ a, b }] : []
      })
      if (edges.length === 0) {
        return Response.json({ error: '추첨 결과를 확인하지 못했어요. 명단을 새로고침해주세요.' }, { status: 409, headers: noStore })
      }
      const { a, b } = edges[randomInt(0, edges.length)]
      const inviteToken = randomBytes(32).toString('base64url')

      // Step 1: the newcomer starts with no recipient so it never touches the unique recipient index.
      const { data: inserted, error: insertError } = await supabaseAdmin.from('manitto_maker_participants')
        .insert({ room_id: room.id, name, token_hash: digestToken(inviteToken), invite_pending: true, recipient_id: null })
        .select('id')
        .maybeSingle<{ id: string }>()
      if (insertError?.code === '23505') {
        return Response.json({ error: '같은 이름이 있어요. 구분할 수 있는 별명을 사용해주세요.' }, { status: 409, headers: noStore })
      }
      if (insertError || !inserted) {
        return Response.json({ error: '지각 참가자를 추가하지 못했어요. 잠시 뒤 다시 시도해주세요.' }, { status: 503, headers: noStore })
      }
      const newId = inserted.id

      // Step 2: claim newId on A and free B in the same conditional update.
      const { data: rewired, error: rewireError } = await supabaseAdmin.from('manitto_maker_participants')
        .update({ recipient_id: newId })
        .eq('room_id', room.id)
        .eq('id', a.id)
        .eq('recipient_id', b.id)
        .select('id')
        .maybeSingle<{ id: string }>()
      if (rewireError || !rewired) {
        await supabaseAdmin.from('manitto_maker_participants').delete().eq('room_id', room.id).eq('id', newId)
        if (rewireError) return Response.json({ error: '지각 참가자를 추가하지 못했어요. 잠시 뒤 다시 시도해주세요.' }, { status: 503, headers: noStore })
        return Response.json({ error: '명단이 바뀌고 있어요. 명단을 새로고침한 뒤 다시 시도해주세요.' }, { status: 409, headers: noStore })
      }

      // Step 3: give the newcomer the freed edge to B.
      const { data: linked, error: linkError } = await supabaseAdmin.from('manitto_maker_participants')
        .update({ recipient_id: b.id })
        .eq('room_id', room.id)
        .eq('id', newId)
        .is('recipient_id', null)
        .select('id')
        .maybeSingle<{ id: string }>()
      if (linkError || !linked) {
        // Compensate: restore A -> B and remove the newcomer so the original cycle stands.
        await supabaseAdmin.from('manitto_maker_participants')
          .update({ recipient_id: b.id })
          .eq('room_id', room.id)
          .eq('id', a.id)
          .eq('recipient_id', newId)
        await supabaseAdmin.from('manitto_maker_participants').delete().eq('room_id', room.id).eq('id', newId)
        return Response.json({ error: '지각 참가자를 추가하지 못했어요. 잠시 뒤 다시 시도해주세요.' }, { status: 503, headers: noStore })
      }
      return Response.json({ ok: true, inviteToken }, { headers: noStore })
    }

    const participantId = typeof body.participantId === 'string' ? body.participantId : ''
    if (body.action !== 'add' && !uuidPattern.test(participantId)) return Response.json({ error: '참가자를 선택해주세요.' }, { status: 400, headers: noStore })
    if (body.action === 'remove') {
      const { error } = await supabaseAdmin.rpc('remove_manitto_maker_participant', {
        p_room_id: room.id,
        p_host_user_id: user.id,
        p_participant_id: participantId,
      })
      if (error) return Response.json({ error: '참가자를 제외하지 못했습니다. 추첨 상태를 확인해주세요.' }, { status: 409, headers: noStore })
      return Response.json({ ok: true }, { headers: noStore })
    }

    if (body.action === 'reinvite') {
      // Reissuing a personal link replaces only the participant's own credential
      // (one-time invite hash, pending again). The assignment is never read,
      // changed, or returned, so the organizer still cannot see any result.
      const inviteToken = randomBytes(32).toString('base64url')
      const { data: updated, error } = await supabaseAdmin.from('manitto_maker_participants')
        .update({ token_hash: digestToken(inviteToken), invite_pending: true })
        .eq('room_id', room.id)
        .eq('id', participantId)
        .eq('invite_pending', false)
        .select('id')
        .maybeSingle<{ id: string }>()
      if (error) return Response.json({ error: '링크를 재발급하지 못했어요. 잠시 뒤 다시 시도해주세요.' }, { status: 503, headers: noStore })
      if (!updated) {
        const { data: existing, error: existingError } = await supabaseAdmin.from('manitto_maker_participants')
          .select('id, invite_pending')
          .eq('room_id', room.id)
          .eq('id', participantId)
          .maybeSingle<{ id: string; invite_pending: boolean }>()
        if (existingError) return Response.json({ error: '참가자 정보를 확인하지 못했어요. 잠시 뒤 다시 시도해주세요.' }, { status: 503, headers: noStore })
        if (!existing) return Response.json({ error: '참가자를 찾을 수 없어요. 명단을 새로고침해주세요.' }, { status: 404, headers: noStore })
        if (existing.invite_pending) return Response.json({ error: '아직 개인 초대를 등록하지 않은 참가자예요. 개인 초대 버튼으로 링크를 확인해주세요.' }, { status: 409, headers: noStore })
        return Response.json({ error: '링크를 재발급하지 못했어요. 명단을 새로고침한 뒤 다시 시도해주세요.' }, { status: 409, headers: noStore })
      }
      return Response.json({ ok: true, inviteToken }, { headers: noStore })
    }

    const name = typeof body.name === 'string' ? normalizeManittoMakerName(body.name) : ''
    if (body.action !== 'invite' && !isManittoMakerName(name)) {
      return Response.json({ error: '참가자 이름을 1~24자로 입력해주세요.' }, { status: 400, headers: noStore })
    }

    // The add action's credential is never returned to the client. Organizer
    // chooses "개인 초대" explicitly at share-time and the previous link is replaced.
    const inviteToken = body.action !== 'rename' ? randomBytes(32).toString('base64url') : null
    const { error } = await supabaseAdmin.rpc('manage_manitto_maker_roster', {
      p_room_id: room.id,
      p_host_user_id: user.id,
      p_action: body.action,
      p_name: name || null,
      p_participant_id: participantId || null,
      p_token_hash: inviteToken ? digestToken(inviteToken) : null,
    })
    if (error?.code === '23505') return Response.json({ error: '같은 이름이 있어요. 구분할 수 있는 별명을 사용해주세요.' }, { status: 409, headers: noStore })
    if (error) return Response.json({ error: body.action === 'invite' ? '이미 등록된 참가자이거나 초대를 만들 수 없어요.' : '명단을 수정할 수 없어요. 모집 인원과 추첨 상태를 확인해주세요.' }, { status: 409, headers: noStore })
    return Response.json({ ok: true, ...(body.action === 'invite' ? { inviteToken } : {}) }, { headers: noStore })
  }

  return Response.json({ error: '지원하지 않는 요청입니다.' }, { status: 400, headers: noStore })
}
