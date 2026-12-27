import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import type { NextRequest } from 'next/server'
import { isAdminUser } from '@/lib/adminRole'
import { getRequestUser } from '@/lib/requestUser'
import { isSafeMutationRequest, secretsEqual } from '@/lib/security'
import { createServerSupabase } from '@/lib/supabaseServer'

function hasAdminCookie(currentToken: string | undefined) {
  return secretsEqual(currentToken, process.env.ADMIN_SESSION_TOKEN)
}

export async function requireAdmin() {
  const cookieStore = await cookies()
  const currentToken = cookieStore.get('admin_session')?.value

  if (hasAdminCookie(currentToken)) return

  const supabase = await createServerSupabase()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (await isAdminUser(user)) return

  redirect('/admin/login')
}

/**
 * 현재 요청 사용자가 관리자인지 부작용 없이 확인한다.
 * 리다이렉트하지 않으며, 어떤 오류가 나도 false를 반환한다.
 */
export async function isCurrentUserAdmin(): Promise<boolean> {
  try {
    const cookieStore = await cookies()
    if (hasAdminCookie(cookieStore.get('admin_session')?.value)) return true

    const supabase = await createServerSupabase()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    return await isAdminUser(user)
  } catch {
    return false
  }
}

export async function isAdminRequest(request: NextRequest) {
  if (!isSafeMutationRequest(request)) return false
  if (hasAdminCookie(request.cookies.get('admin_session')?.value)) return true

  const user = await getRequestUser(request)
  return isAdminUser(user)
}
