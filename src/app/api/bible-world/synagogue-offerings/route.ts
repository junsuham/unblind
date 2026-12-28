import { getCommunityRequestUser } from '@/lib/communityRequestUser'
import { guardMutation } from '@/lib/mutationGuard'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { matchesWorldViewer } from '@/lib/worldViewer'
import {
  EMPTY_SYNAGOGUE_OFFERINGS,
  buildSynagogueOfferingsPayload,
  isSynagogueSchemaPending,
  parseSynagogueOfferingRows,
  parseSynagoguePlaceCommand,
  type SynagogueOfferingsPayload,
} from '@/lib/synagogueOfferings'

const headers = { 'Cache-Control': 'private, no-store' }
const problem = (status: number, body: Record<string, unknown>) =>
  Response.json(body, { status, headers })

const pendingPayload = (): SynagogueOfferingsPayload => ({ ...EMPTY_SYNAGOGUE_OFFERINGS, dbReady: false })

function errorCode(error: unknown): string {
  return typeof error === 'object' && error && 'code' in error && typeof error.code === 'string'
    ? error.code
    : 'unknown'
}

/**
 * GET /api/bible-world/synagogue-offerings
 *
 * Returns only { offerings, counts, mine, dbReady }. Every offering row is the
 * minimal projection from get_active_synagogue_offerings() — slot, kind,
 * allowlisted intention tag, ownership flag and timestamps. No user id,
 * nickname or e-mail ever leaves the database.
 *
 * Until the Step 3 SQL migration is applied the RPC is missing (PGRST202 /
 * 42883 / 42P01). That is not an outage: the room still answers 200 with an
 * empty, dbReady:false payload so the 3D synagogue keeps its preview lamps.
 */
export async function GET(request: Request) {
  try {
    const user = await getCommunityRequestUser(request)
    if (!user) return problem(401, { error: '승인된 계정으로 로그인해 주세요.' })
    if (!matchesWorldViewer(request, user.id)) {
      return problem(403, { error: '계정이 바뀌었어요. 월드를 다시 열어 주세요.' })
    }

    const { data, error } = await supabaseAdmin.rpc('get_active_synagogue_offerings', {
      p_user_id: user.id,
    })
    if (error) {
      if (isSynagogueSchemaPending(error)) {
        return Response.json(pendingPayload(), { headers })
      }
      console.error('Synagogue offerings unavailable:', errorCode(error))
      return problem(503, { ...pendingPayload(), error: '등잔·돌 현황을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.' })
    }

    const offerings = parseSynagogueOfferingRows(data)
    return Response.json(buildSynagogueOfferingsPayload(offerings, true), { headers })
  } catch (error) {
    console.error('Synagogue offerings GET failed:', errorCode(error))
    return problem(503, { ...pendingPayload(), error: '등잔·돌 현황을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.' })
  }
}

/**
 * POST /api/bible-world/synagogue-offerings
 * Body: { kind: 'oil_lamp' | 'memorial_stone', intention_tag?: tag | null }
 *
 * The body is a strict allowlist: kind and one of six intention tags only.
 * Free-text prayer, nicknames or ids are rejected with 400 before any RPC.
 */
export async function POST(request: Request) {
  try {
    const user = await getCommunityRequestUser(request)
    if (!user) return problem(401, { error: '승인된 계정으로 로그인해 주세요.' })
    if (!matchesWorldViewer(request, user.id)) {
      return problem(403, { error: '계정이 바뀌었어요. 월드를 다시 열어 주세요.' })
    }

    const blocked = await guardMutation(request, {
      bucket: 'bible-world.synagogue-offerings', identity: user.id, limit: 12, windowSeconds: 60,
    })
    if (blocked) {
      blocked.headers.set('Cache-Control', 'private, no-store')
      return blocked
    }
    if (Number(request.headers.get('content-length')) > 512) {
      return problem(413, { error: '요청이 너무 큽니다.' })
    }

    const command = parseSynagoguePlaceCommand(await request.json().catch(() => null))
    if (!command) {
      return problem(400, { error: '등잔·돌 요청을 확인해 주세요.' })
    }

    const { data, error } = await supabaseAdmin.rpc('place_synagogue_offering', {
      p_user_id: user.id, p_kind: command.kind, p_intention_tag: command.intentionTag,
    })
    if (error) {
      if (isSynagogueSchemaPending(error)) {
        return problem(503, { code: 'migration_pending', ...pendingPayload(), error: '등잔·돌 저장소가 아직 연결되지 않았어요.' })
      }
      if (error.code === '42501') return problem(403, { error: '등잔·돌에 접근할 수 없어요.' })
      if (error.code === '22023') return problem(400, { error: '등잔·돌 요청을 확인해 주세요.' })
      console.error('Synagogue offering place failed:', errorCode(error))
      return problem(503, { ...pendingPayload(), error: '등잔·돌을 남기지 못했어요. 잠시 뒤 다시 시도해 주세요.' })
    }

    const status = data && typeof data === 'object' && data.status === 'already_today' ? 'already_today' : 'placed'
    const offerings = parseSynagogueOfferingRows(data && typeof data === 'object' ? data.offerings : null)
    if (data && typeof data === 'object' && data.status === 'full') {
      return problem(409, {
        code: 'slots_full',
        ...buildSynagogueOfferingsPayload(offerings, true),
        error: '자리가 가득 찼어요. 잠시 뒤 다시 시도해 주세요.',
      })
    }

    return Response.json({
      status,
      ...buildSynagogueOfferingsPayload(offerings, true),
    }, { headers })
  } catch (error) {
    console.error('Synagogue offerings POST failed:', errorCode(error))
    return problem(503, { ...pendingPayload(), error: '등잔·돌을 남기지 못했어요. 잠시 뒤 다시 시도해 주세요.' })
  }
}
