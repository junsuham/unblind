import { redirect } from 'next/navigation'
import { createServerSupabase } from '@/lib/supabaseServer'
import { getMissionRoomGatePath, type MissionRoomReturn } from '@/lib/missionRoomReturn'

type AllowedUser = {
  email: string
  status: 'active' | 'blocked'
  agreed_at: string | null
  agreed_version: string | null
}

type UserProfileGate = {
  completed_at: string
  reference_age: number
  nickname: string
}

export async function requireAllowedUser(next?: MissionRoomReturn) {
  const supabase = await createServerSupabase()

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (userError || !user) {
    redirect(getMissionRoomGatePath('/login', next))
  }

  if (!user.email) {
    redirect(getMissionRoomGatePath('/login', next,
      'Google 계정에서 이메일을 받지 못했습니다. Google 계정의 이메일 제공 동의를 확인해주세요.'))
  }

  if (user.app_metadata?.provider !== 'google') {
    redirect(getMissionRoomGatePath('/login', next,
      '현재는 Google 계정으로만 이용할 수 있습니다. Google로 다시 로그인해주세요.'))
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

  if (
    !profile?.completed_at ||
    profile.reference_age < 20 ||
    profile.reference_age > 59
  ) {
    redirect(getMissionRoomGatePath('/profile/setup', next))
  }

  if (!allowedUser || allowedUser.status !== 'active') {
    redirect(getMissionRoomGatePath('/pending', next))
  }

  return {
    supabase,
    user,
    allowedUser,
    profile,
  }
}

export async function requireBetaUser(next?: MissionRoomReturn) {
  const result = await requireAllowedUser(next)

  if (!result.allowedUser.agreed_at) {
    redirect(getMissionRoomGatePath('/onboarding', next))
  }

  return result
}
