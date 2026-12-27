import {
  MANITTO_MAKER_MAX_MEMBERS,
  buildAnonymousStoryCard,
  buildManittoMakerSubmissionStats,
  isManittoMakerCode,
  isManittoMakerName,
  isManittoMakerStoriesColumnMissing,
  normalizeManittoMakerName,
  normalizeTwoTruthsInput,
  parseManittoMakerStory,
  type ManittoMakerTwoTruths,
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
  two_truths_one_lie?: unknown
}

const notFoundNameMessage = '등록된 이름을 찾지 못했어요. 모임 명단에 적힌 이름을 정확히 입력해 주세요.'
const storiesUnavailableMessage = '이야기 저장 DB 설정이 아직 적용되지 않았어요.'
const saveFailedMessage = '이야기를 저장하지 못했어요. 잠시 뒤 다시 시도해주세요.'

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

// The story column is added by a separate SQL migration. Until that SQL is
// applied PostgREST answers with 42703 (undefined column) or PGRST204 (column
// missing from the schema cache), so lookup keeps working and only story
// saving reports that it is not ready yet.
async function loadParticipants(roomId: string): Promise<
  { rows: ParticipantRow[]; storiesAvailable: boolean } | { error: true }
> {
  const withStories = await supabaseAdmin.from('manitto_maker_participants')
    .select('id, name, recipient_id, two_truths_one_lie')
    .eq('room_id', roomId)
    .limit(MANITTO_MAKER_MAX_MEMBERS)
    .returns<ParticipantRow[]>()
  if (!withStories.error) return { rows: withStories.data ?? [], storiesAvailable: true }
  if (!isManittoMakerStoriesColumnMissing(withStories.error)) return { error: true }

  const basic = await supabaseAdmin.from('manitto_maker_participants')
    .select('id, name, recipient_id')
    .eq('room_id', roomId)
    .limit(MANITTO_MAKER_MAX_MEMBERS)
    .returns<Omit<ParticipantRow, 'two_truths_one_lie'>[]>()
  if (basic.error) return { error: true }
  return {
    rows: (basic.data ?? []).map((row) => ({ ...row, two_truths_one_lie: null })),
    storiesAvailable: false,
  }
}

// Matches inside JS instead of a SQL ILIKE filter so names containing SQL
// wildcard characters (%, _) only ever match literally.
function matchByName(rows: ParticipantRow[], name: string) {
  const target = normalizeManittoMakerName(name).toLowerCase()
  return rows.find((row) => normalizeManittoMakerName(row.name).toLowerCase() === target) ?? null
}

export async function POST(request: Request, context: RouteContext<'/api/manitto/maker/[code]/check'>) {
  if (!isSafeMutationRequest(request)) return json({ error: '요청 출처를 확인할 수 없습니다.' }, 403)
  const { code } = await context.params
  const room = await loadRoom(code)
  if (!room) return json({ error: '만료되었거나 존재하지 않는 마니또 모임입니다.' }, 404)

  const body = await request.json().catch(() => null)
  const action = body?.action
  if (action !== 'lookup' && action !== 'save_story') return json({ error: '지원하지 않는 요청입니다.' }, 400)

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
    return json({ error: '아직 추첨 전이에요. 추첨이 끝나면 이름으로 마니또와 진짜 진짜 가짜를 확인할 수 있어요.' }, 409)
  }

  const name = typeof body.name === 'string' ? normalizeManittoMakerName(body.name) : ''
  if (!isManittoMakerName(name)) return json({ error: '이름을 1~24자로 입력해주세요.' }, 400)

  let storyInput: { truth1: string; truth2: string; lie: string } | null = null
  if (action === 'save_story') {
    const normalized = normalizeTwoTruthsInput({ truth1: body.truth1, truth2: body.truth2, lie: body.lie })
    if (!normalized.ok) return json({ error: normalized.error }, 400)
    storyInput = normalized.value
  }

  const loaded = await loadParticipants(room.id)
  if ('error' in loaded) return json({ error: '모임 정보를 잠시 불러오지 못했어요.' }, 503)
  const { rows, storiesAvailable } = loaded

  const participant = matchByName(rows, name)
  if (!participant) return json({ error: notFoundNameMessage }, 404)

  if (action === 'lookup') {
    const recipient = participant.recipient_id
      ? rows.find((row) => row.id === participant.recipient_id) ?? null
      : null
    const myStory = storiesAvailable ? parseManittoMakerStory(participant.two_truths_one_lie) : null

    // The person I am the manitto of (A -> me) is the one whose story I later
    // read offline. Only their shuffled sentences leave the server: never their
    // name, id, or which sentence is the lie.
    const myManitto = rows.find((row) => row.recipient_id === participant.id) ?? null
    const myManittoSource = myManitto && storiesAvailable ? parseManittoMakerStory(myManitto.two_truths_one_lie) : null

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
      myStory,
      myManittoStory: myManitto && myManittoSource
        ? buildAnonymousStoryCard(myManitto.id, room.id, myManittoSource)
        : null,
      submissionStats: buildManittoMakerSubmissionStats(rows, storiesAvailable),
      storiesAvailable,
    })
  }

  if (!storiesAvailable) return json({ error: storiesUnavailableMessage }, 503)

  const stored: ManittoMakerTwoTruths = {
    truth1: storyInput!.truth1,
    truth2: storyInput!.truth2,
    lie: storyInput!.lie,
    updatedAt: new Date().toISOString(),
  }
  const { data: updated, error: updateError } = await supabaseAdmin.from('manitto_maker_participants')
    .update({ two_truths_one_lie: stored })
    .eq('room_id', room.id)
    .eq('id', participant.id)
    .select('id, two_truths_one_lie')
    .maybeSingle<{ id: string; two_truths_one_lie: unknown }>()
  if (updateError) {
    return json({ error: isManittoMakerStoriesColumnMissing(updateError) ? storiesUnavailableMessage : saveFailedMessage }, 503)
  }
  if (!updated) return json({ error: saveFailedMessage }, 503)

  const savedStory = parseManittoMakerStory(updated.two_truths_one_lie) ?? stored
  const nextRows = rows.map((row) => (row.id === participant.id ? { ...row, two_truths_one_lie: savedStory } : row))
  return json({
    myStory: savedStory,
    submissionStats: buildManittoMakerSubmissionStats(nextRows, true),
    storiesAvailable: true,
  })
}
