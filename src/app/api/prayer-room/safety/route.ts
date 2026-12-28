import { getCommunityRequestUser } from '@/lib/communityRequestUser'
import { guardMutation } from '@/lib/mutationGuard'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { worldChatReasons, type WorldChatBlock } from '@/lib/worldChatSafety'
import { matchesWorldViewer } from '@/lib/worldViewer'

const headers = { 'Cache-Control': 'private, no-store' }
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const fail = (status: number, error: string) => Response.json({ error }, { status, headers })

export async function POST(request: Request) {
  const user = await getCommunityRequestUser(request)
  if (!user) return fail(401, '승인된 계정으로 로그인해 주세요.')
  // Unlike legacy live polling, this new endpoint always requires the tab's viewer tag.
  if (!request.headers.get('X-World-Viewer') || !matchesWorldViewer(request, user.id)) {
    return fail(403, '계정이 바뀌었어요. 월드를 다시 열어 주세요.')
  }

  const body = await request.json().catch(() => null)
  const action = body?.action
  const item = action === 'unblock' ? body.blockId : action === 'list' ? null : body?.messageId
  const reason = action === 'report' ? body.reason : null
  if (!['list', 'unblock', 'report', 'block'].includes(action)
    || (action !== 'list' && (typeof item !== 'string' || !uuid.test(item)))
    || (action === 'report' && (typeof reason !== 'string' || !Object.hasOwn(worldChatReasons, reason)))) {
    return fail(400, '메시지와 요청 내용을 다시 확인해 주세요.')
  }

  const blocked = await guardMutation(request, {
    bucket: action === 'report' ? 'report-create' : action === 'list' ? 'world-block-list' : 'user-block',
    identity: user.id, limit: action === 'report' ? 10 : 20, windowSeconds: action === 'report' ? 3600 : 60,
  })
  if (blocked) return blocked

  const { data, error } = await supabaseAdmin.rpc('world_chat_safety', {
    p_user_id: user.id, p_action: action, p_item_id: item, p_reason: reason,
  })
  if (error?.code === '42501') return fail(403, '지금은 이 요청을 처리할 수 없어요.')
  if (error?.code === 'P0002') return fail(404, '메시지가 만료되었거나 더 이상 볼 수 없어요.')
  if (error || data?.ok !== true || (action === 'list' && !Array.isArray(data.blocks))) {
    console.error('World chat safety unavailable:', error?.code)
    return fail(503, '처리하지 못했어요. 잠시 후 다시 시도해 주세요.')
  }
  if (action === 'list') {
    const blocks = (data.blocks as WorldChatBlock[])
      .map(({ blockId, nickname }) => ({ blockId, nickname }))
    return Response.json({ ok: true, blocks }, { headers })
  }
  return Response.json({ ok: true, duplicate: data.duplicate === true }, { headers })
}
