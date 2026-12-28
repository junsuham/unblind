import { getCommunityRequestUser } from '@/lib/communityRequestUser'
import { guardMutation } from '@/lib/mutationGuard'
import {
  parsePrayerRoomMessage, parsePrayerRoomPosition, parsePrayerRoomVisitId,
  prayerRoomLiveVersion, prayerRoomMessageHint, type PrayerRoomSnapshot,
} from '@/lib/prayerRoomLive'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { matchesWorldViewer } from '@/lib/worldViewer'

const headers = { 'Cache-Control': 'private, no-store' }

export async function POST(request: Request) {
  const user = await getCommunityRequestUser(request)
  if (!user) return Response.json({ error: '승인된 계정으로 로그인해주세요.' }, { status: 401, headers })
  if (!matchesWorldViewer(request, user.id)) {
    return Response.json({ error: '계정이 바뀌었어요. 월드를 다시 열어 주세요.' }, { status: 403, headers })
  }
  const blocked = await guardMutation(request, {
    bucket: 'prayer-room-live', identity: user.id, limit: 38, windowSeconds: 60,
  })
  if (blocked) return blocked

  const body = await request.json().catch(() => null)
  const requestedVersion: unknown = body?.roomVersion
  if (requestedVersion !== undefined && requestedVersion !== 2 && requestedVersion !== prayerRoomLiveVersion) {
    return Response.json({ error: '앱을 새로 열고 다시 시도해주세요.' }, { status: 400, headers })
  }
  const roomVersion = requestedVersion ?? 1
  const visitId = parsePrayerRoomVisitId(body?.visitId)
  if (roomVersion !== 1 && !visitId) {
    return Response.json({ error: '입장 정보를 확인할 수 없어요.' }, { status: 400, headers })
  }
  if (body?.leave === true) {
    const row = supabaseAdmin.from('prayer_room_presence').delete()
      .eq('user_id', user.id).eq('world_version', roomVersion)
    const { error } = await (visitId && roomVersion !== 1 ? row.eq('visit_id', visitId) : row)
    return Response.json({ ok: !error }, { status: error ? 503 : 200, headers })
  }
  const position = parsePrayerRoomPosition(body?.position, roomVersion)
  const hasChat = body?.chat !== undefined
  const chat = hasChat ? parsePrayerRoomMessage(body.chat) : null
  if (!position) {
    return Response.json({ error: '캐릭터 위치를 확인할 수 없어요.' }, { status: 400, headers })
  }
  if (hasChat && !chat) {
    return Response.json({ error: prayerRoomMessageHint }, { status: 400, headers })
  }
  const exchange = {
    p_user_id: user.id,
    p_x: position.x,
    p_y: position.y,
    p_facing: position.facing,
    p_avatar_id: position.avatarId,
    p_chat: chat,
  }
  const visitExchange = {
    ...exchange,
    p_visit_id: visitId,
    p_is_praying: position.isPraying ?? false,
  }
  const query = roomVersion === prayerRoomLiveVersion
    ? supabaseAdmin.rpc('exchange_prayer_room_state_v3', { ...visitExchange, p_chapel_z: position.chapelZ ?? null })
    : roomVersion === 2 ? supabaseAdmin.rpc('exchange_prayer_room_state_v2', visitExchange)
      : supabaseAdmin.rpc('exchange_prayer_room_state', exchange)
  const { data, error } = await query.returns<PrayerRoomSnapshot>()

  if (error || !data) {
    if (error?.code !== '42501') console.error('Prayer room live unavailable:', error?.code)
    return Response.json({ error: '서버에 연결할 수 없어요. 잠시 후 다시 시도해주세요.' }, {
      status: error?.code === '42501' ? 403 : 503, headers,
    })
  }
  return Response.json(data, { headers })
}
