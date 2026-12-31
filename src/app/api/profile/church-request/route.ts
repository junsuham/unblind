import { NextResponse } from 'next/server'
import { guardMutation } from '@/lib/mutationGuard'
import {
  buildChurchRequestMessage,
  normalizeChurchRequestQuery,
} from '@/lib/profileSetupRules'
import { getRequestUser } from '@/lib/requestUser'
import { supabaseAdmin } from '@/lib/supabaseAdmin'

/**
 * Signup UX Phase 1: a user who cannot find their church in map search asks the
 * operator to add it. Stored in the existing private `support_requests` table
 * (category `other`) — no schema change. The table revokes access from anon and
 * authenticated, so the service-role client is the only writer.
 */
export async function POST(request: Request) {
  const user = await getRequestUser(request)

  if (!user?.email) {
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 })
  }

  const blocked = await guardMutation(request, {
    bucket: 'church-request',
    identity: user.id,
    limit: 3,
    windowSeconds: 1800,
  })
  if (blocked) return blocked

  const body = await request.json().catch(() => null)
  const query = normalizeChurchRequestQuery(body?.query)

  if (!query) {
    return NextResponse.json(
      { error: '교회 이름과 지역을 2자 이상 50자 이하로 입력해주세요.' },
      { status: 400 },
    )
  }

  const { error } = await supabaseAdmin.from('support_requests').insert({
    user_id: user.id,
    email: user.email.toLowerCase(),
    category: 'other',
    message: buildChurchRequestMessage(query),
    source: 'web',
  })

  if (error) {
    console.error('Church request creation failed:', error.message)
    return NextResponse.json(
      { error: '요청을 접수하지 못했습니다. 잠시 후 다시 시도해주세요.' },
      { status: 500 },
    )
  }

  return NextResponse.json({ ok: true }, { status: 201 })
}
