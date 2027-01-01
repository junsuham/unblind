import { redirect } from 'next/navigation'
import type { User } from '@supabase/supabase-js'
import { createServerSupabase } from '@/lib/supabaseServer'
import { isEligibleReferenceAge } from '@/lib/profile'
import { getMissionRoomGatePath, type MissionRoomReturn } from '@/lib/missionRoomReturn'

type AllowedUser = {
  email: string
  status: 'active' | 'blocked'
  agreed_at: string | null
  agreed_version: string | null
}

type UserProfileGate = {
  completed_at: string
  reference_age: number | null
  nickname: string
}

type BetaSession = {
  supabase: Awaited<ReturnType<typeof createServerSupabase>>
  user: User
  allowedUser: AllowedUser
  profile: UserProfileGate
}

type AllowedGate =
  | { ok: true; session: BetaSession }
  | { ok: false; gate: '/login' | '/profile/setup' | '/pending'; error?: string }

/**
 * Shared membership check for both the gated redirect flow and guest entry.
 * Returns the gate instead of redirecting so callers can decide what a failed
 * check means (redirect for members-only pages, `null` for guest worlds).
 */
async function resolveAllowedSession(): Promise<AllowedGate> {
  const supabase = await createServerSupabase()

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (userError || !user) {
    return { ok: false, gate: '/login' }
  }

  if (!user.email) {
    return { ok: false, gate: '/login', error: 'Google 계정에서 이메일을 받지 못했습니다. Google 계정의 이메일 제공 동의를 확인해주세요.' }
  }

  if (user.app_metadata?.provider !== 'google') {
    return { ok: false, gate: '/login', error: '현재는 Google 계정으로만 이용할 수 있습니다. Google로 다시 로그인해주세요.' }
  }

  const [{ data: profile }, { data: allowedUser }] = await Promise.all([
    supabase
      .from('user_profiles')
      .select('completed_at, reference_age, nickname')
      .eq('user_id', user.id)
      .maybeSingle<UserProfileGate>(),
    supabase
      .from('allowed_users')
      .select('email, status, agreed_at, agreed_version')
      .ilike('email', user.email)
      .maybeSingle<AllowedUser>(),
  ])

  if (!profile?.completed_at || !isEligibleReferenceAge(profile.reference_age)) {
    return { ok: false, gate: '/profile/setup' }
  }

  if (!allowedUser || allowedUser.status !== 'active') {
    return { ok: false, gate: '/pending' }
  }

  return { ok: true, session: { supabase, user, allowedUser, profile } }
}

export async function requireAllowedUser(next?: MissionRoomReturn) {
  const result = await resolveAllowedSession()

  if (!result.ok) {
    redirect(getMissionRoomGatePath(result.gate, next, result.error))
  }

  return result.session
}

export async function requireBetaUser(next?: MissionRoomReturn) {
  const result = await requireAllowedUser(next)

  if (!result.allowedUser.agreed_at) {
    redirect(getMissionRoomGatePath('/onboarding', next))
  }

  return result
}

/**
 * Approved, onboarded member for pages that guests may also enter (바이블 월드).
 * Never redirects: signed-out visitors, members who have not finished approval,
 * and any auth/network failure all return `null` so the page can open in guest mode.
 * The failure is intentionally swallowed without logging because auth errors may
 * carry session or personal details.
 */
export async function getOptionalBetaUser(): Promise<BetaSession | null> {
  try {
    const result = await resolveAllowedSession()

    if (!result.ok || !result.session.allowedUser.agreed_at) {
      return null
    }

    return result.session
  } catch {
    return null
  }
}
