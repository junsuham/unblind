import {
  MANITTO_MAKER_MAX_MEMBERS,
  computeMissionProgress,
  isManittoMakerCode,
  isManittoMakerMissionId,
  isManittoMakerName,
  manittoMakerMissions,
  normalizeManittoMakerName,
  sanitizeManittoMakerMissions,
} from '@/lib/manittoMakerShared'
import { guardMutation } from '@/lib/mutationGuard'
import { getRequestIdentity } from '@/lib/rateLimitKey'
import { isSafeMutationRequest } from '@/lib/security'
import { supabaseAdmin } from '@/lib/supabaseAdmin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const noStore = { 'Cache-Control': 'no-store' }

type RoomRow = {
  id: string
  code: string
  title: string
  note: string
  status: 'open' | 'drawn'
  drawn_at: string | null
  expires_at: string
}

type ParticipantRow = {
  id: string
  name: string
  recipient_id: string | null
  completed_missions?: unknown
}

type DbError = { code?: string | null; message?: string | null } | null | undefined

const notFoundNameMessage = '등록된 이름을 찾지 못했어요. 모임 명단에 적힌 이름을 정확히 입력해 주세요.'
const missionsUnavailableMessage = '미션 저장 DB 설정이 아직 적용되지 않았어요.'
const saveFailedMessage = '미션 달성 정보를 저장하지 못했어요. 잠시 뒤 다시 시도해주세요.'

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: noStore })
}

async function loadRoom(code: string) {
  if (!isManittoMakerCode(code)) return null
  const { data, error } = await supabaseAdmin.from('manitto_maker_rooms')
    .select('id, code, title, note, status, drawn_at, expires_at')
    .eq('code', code)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle<RoomRow>()
  return error ? null : data
}

// The mission column is added by a separate SQL migration. Until that SQL is
// applied PostgREST answers with 42703 (undefined column) or PGRST204 (column
// missing from the schema cache), so lookup keeps working and only mission
// saving reports that it is not ready yet.
function isMissingMissionsColumn(error: DbError) {
  if (!error) return false
  if (error.code === '42703' || error.code === 'PGRST204') return true
  const message = error.message ?? ''
  return /completed_missions/i.test(message) && /does not exist|schema cache|unknown column/i.test(message)
}

async function loadParticipants(roomId: string): Promise<
  { rows: ParticipantRow[]; missionsAvailable: boolean } | { error: true }
> {
  const withMissions = await supabaseAdmin.from('manitto_maker_participants')
    .select('id, name, recipient_id, completed_missions')
    .eq('room_id', roomId)
    .limit(MANITTO_MAKER_MAX_MEMBERS)
    .returns<ParticipantRow[]>()
  if (!withMissions.error) return { rows: withMissions.data ?? [], missionsAvailable: true }
  if (!isMissingMissionsColumn(withMissions.error)) return { error: true }

  const basic = await supabaseAdmin.from('manitto_maker_participants')
    .select('id, name, recipient_id')
    .eq('room_id', roomId)
    .limit(MANITTO_MAKER_MAX_MEMBERS)
    .returns<Omit<ParticipantRow, 'completed_missions'>[]>()
  if (basic.error) return { error: true }
  return {
    rows: (basic.data ?? []).map((row) => ({ ...row, completed_missions: [] })),
    missionsAvailable: false,
  }
}

// Matches inside JS instead of a SQL ILIKE filter so names containing SQL
// wildcard characters (%, _) only ever match literally.
function matchByName(rows: ParticipantRow[], name: string) {
  const target = normalizeManittoMakerName(name).toLowerCase()
  return rows.find((row) => normalizeManittoMakerName(row.name).toLowerCase() === target) ?? null
}

// Anonymous aggregate only: never exposes names or who is matched to whom.
function buildRoomStats(rows: ParticipantRow[], missionsAvailable: boolean) {
  const missionCount = manittoMakerMissions.length
  const participantCount = rows.length
  let activeCount = 0
  let totalChecks = 0
  for (const row of rows) {
    const count = missionsAvailable ? sanitizeManittoMakerMissions(row.completed_missions).length : 0
    if (count > 0) activeCount += 1
    totalChecks += count
  }
  const possibleChecks = participantCount * missionCount
  return {
    participantCount,
    activeCount,
    totalChecks,
    possibleChecks,
    averagePercent: possibleChecks > 0 ? Math.round((totalChecks / possibleChecks) * 100) : 0,
  }
}

export async function POST(request: Request, context: RouteContext<'/api/manitto/maker/[code]/check'>) {
  if (!isSafeMutationRequest(request)) return json({ error: '요청 출처를 확인할 수 없습니다.' }, 403)
  const { code } = await context.params
  const room = await loadRoom(code)
  if (!room) return json({ error: '만료되었거나 존재하지 않는 마니또 모임입니다.' }, 404)

  const body = await request.json().catch(() => null)
  const action = body?.action
  if (action !== 'lookup' && action !== 'toggle') return json({ error: '지원하지 않는 요청입니다.' }, 400)

  // A whole gathering often checks in at once from the same Wi-Fi and device
  // user agent, so the per-room-per-identity limits leave room for a group.
  const blocked = await guardMutation(request, {
    bucket: `manitto-maker-check-${action}`,
    identity: `${room.id}:${getRequestIdentity(request)}`,
    limit: action === 'lookup' ? 120 : 240,
    windowSeconds: 60,
  })
  if (blocked) return blocked

  if (room.status !== 'drawn') {
    return json({ error: '아직 추첨 전이에요. 추첨이 끝나면 이름으로 마니또와 미션을 확인할 수 있어요.' }, 409)
  }

  const name = typeof body.name === 'string' ? normalizeManittoMakerName(body.name) : ''
  if (!isManittoMakerName(name)) return json({ error: '이름을 1~24자로 입력해주세요.' }, 400)

  if (action === 'toggle') {
    if (!isManittoMakerMissionId(body.missionId)) return json({ error: '확인할 미션을 찾지 못했어요.' }, 400)
    if (typeof body.completed !== 'boolean') return json({ error: '미션 상태를 다시 확인해주세요.' }, 400)
  }

  const loaded = await loadParticipants(room.id)
  if ('error' in loaded) return json({ error: '모임 정보를 잠시 불러오지 못했어요.' }, 503)
  const { rows, missionsAvailable } = loaded

  const participant = matchByName(rows, name)
  if (!participant) return json({ error: notFoundNameMessage }, 404)

  if (action === 'lookup') {
    const recipient = participant.recipient_id
      ? rows.find((row) => row.id === participant.recipient_id) ?? null
      : null
    const completedMissions = missionsAvailable ? sanitizeManittoMakerMissions(participant.completed_missions) : []
    return json({
      room: {
        code: room.code,
        title: room.title,
        note: room.note,
        status: room.status,
        drawnAt: room.drawn_at,
        expiresAt: room.expires_at,
      },
      participant: { id: participant.id, name: participant.name },
      recipientName: recipient?.name ?? null,
      missions: manittoMakerMissions.map((mission) => ({
        id: mission.id,
        title: mission.title,
        description: mission.description,
      })),
      completedMissions,
      myProgress: computeMissionProgress(completedMissions),
      roomStats: buildRoomStats(rows, missionsAvailable),
      missionsAvailable,
    })
  }

  if (!missionsAvailable) return json({ error: missionsUnavailableMessage }, 503)

  const missionId = body.missionId
  const current = sanitizeManittoMakerMissions(participant.completed_missions)
  const next = body.completed === true
    ? sanitizeManittoMakerMissions([...current, missionId])
    : current.filter((id) => id !== missionId)

  const { data: updated, error: updateError } = await supabaseAdmin.from('manitto_maker_participants')
    .update({ completed_missions: next })
    .eq('room_id', room.id)
    .eq('id', participant.id)
    .select('id, completed_missions')
    .maybeSingle<{ id: string; completed_missions: unknown }>()
  if (updateError) {
    return json({ error: isMissingMissionsColumn(updateError) ? missionsUnavailableMessage : saveFailedMessage }, 503)
  }
  if (!updated) return json({ error: saveFailedMessage }, 503)

  const completedMissions = sanitizeManittoMakerMissions(updated.completed_missions ?? next)
  const nextRows = rows.map((row) => (row.id === participant.id ? { ...row, completed_missions: completedMissions } : row))
  return json({
    completedMissions,
    myProgress: computeMissionProgress(completedMissions),
    roomStats: buildRoomStats(nextRows, true),
    missionsAvailable: true,
  })
}
