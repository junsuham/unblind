import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { isAdminRequest } from '@/lib/adminAuth'
import { getRequestUser } from '@/lib/requestUser'

type ActionType = 'hide' | 'delete' | 'restore' | 'dismiss'
type TargetType = 'post' | 'comment' | 'world_chat'

const validActions: ActionType[] = ['hide', 'delete', 'restore', 'dismiss']
const validTargetTypes: TargetType[] = ['post', 'comment', 'world_chat']
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(request: NextRequest) {
  if (!(await isAdminRequest(request))) {
    return NextResponse.json(
      { error: '관리자 권한이 없습니다.' },
      { status: 401 }
    )
  }

  const body = await request.json().catch(() => null)

  const action = body?.action as ActionType | undefined
  const targetType = body?.targetType as TargetType | undefined
  const targetId = body?.targetId as string | undefined
  const reportId = body?.reportId as string | undefined
  const memo = typeof body?.memo === 'string' ? body.memo.trim().slice(0, 500) : null

  if (!action || !validActions.includes(action)) {
    return NextResponse.json(
      { error: '유효하지 않은 조치입니다.' },
      { status: 400 }
    )
  }

  if (!targetType || !validTargetTypes.includes(targetType)) {
    return NextResponse.json(
      { error: '유효하지 않은 대상 유형입니다.' },
      { status: 400 }
    )
  }

  if (typeof targetId !== 'string' || !uuidPattern.test(targetId)) {
    return NextResponse.json(
      { error: '대상 ID가 없습니다.' },
      { status: 400 }
    )
  }

  if (reportId && (typeof reportId !== 'string' || !uuidPattern.test(reportId))) {
    return NextResponse.json({ error: '신고 ID를 확인하지 못했습니다.' }, { status: 400 })
  }

  const isChat = targetType === 'world_chat'
  if (isChat && (!reportId || (action !== 'delete' && action !== 'dismiss'))) {
    return NextResponse.json({ error: '채팅 신고와 처리 방법을 확인해 주세요.' }, { status: 400 })
  }
  if (!isChat && (!memo || memo.length < 3)) {
    return NextResponse.json({ error: '조치 사유를 3자 이상 입력해주세요.' }, { status: 400 })
  }

  // The legacy board RPC updates by report id alone. Never allow a board
  // request to close a chat report or evade the matching evidence cleanup.
  if (reportId && !isChat) {
    const { data, error } = await supabaseAdmin.from('reports').select('id')
      .eq('id', reportId).eq('target_type', targetType).eq('target_id', targetId).maybeSingle()
    if (error || !data) {
      return NextResponse.json({ error: '신고 대상을 확인하지 못했습니다.' }, { status: error ? 503 : 400 })
    }
  }
  const adminUser = await getRequestUser(request)
  const { error } = await supabaseAdmin.rpc(isChat ? 'moderate_world_chat' : 'moderate_content', {
    p_action: action,
    ...(!isChat && { p_target_type: targetType }),
    p_target_id: targetId,
    p_report_id: reportId ?? null,
    // Chat evidence and private information must not leak to a reporter
    // through resolution_note or be copied into long-lived admin logs.
    p_memo: isChat
      ? action === 'delete' ? '신고 검토 후 채팅 삭제 조치를 했습니다.' : '운영정책 위반을 확인하지 못했습니다.'
      : memo,
    p_admin_email: adminUser?.email ?? 'admin-session',
  })

  if (error) {
    console.error('Atomic moderation failed:', error.code)
    return NextResponse.json({ error: '조치를 완료하지 못했습니다. 상태를 새로고침한 뒤 다시 시도해주세요.' }, { status: 500 })
  }

  return NextResponse.json({ ok: true })
}
