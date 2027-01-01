import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { createServerSupabase } from '@/lib/supabaseServer'
import { getMissionRoomGatePath, getMissionRoomReturn } from '@/lib/missionRoomReturn'
import { getVerifiedSocialAge } from '@/lib/socialAge'
import {
  getMinimumAgeMessage,
  getProfileReferenceYear,
  isEligibleReferenceAge,
} from '@/lib/profile'
import ProfileSetupForm from './ProfileSetupForm'
import { AppShell } from '@/app/components/ui/AppShell'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: '가입 정보 | 언블라인드',
  description: '안전한 커뮤니티 운영을 위해 필요한 가입 정보를 입력합니다.',
}

export default async function ProfileSetupPage({ searchParams }: PageProps<'/profile/setup'>) {
  const next = getMissionRoomReturn((await searchParams).next)
  const supabase = await createServerSupabase()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user?.email) {
    redirect(getMissionRoomGatePath('/login', next))
  }

  const { data: profile } = await supabase
    .from('user_profiles')
    .select('completed_at, church_info_consent_at, reference_age')
    .eq('user_id', user.id)
    .maybeSingle<{
      completed_at: string | null
      church_info_consent_at: string | null
      reference_age: number | null
    }>()

  // Only leave this page when the shared membership gate can actually pass.
  // A completed profile with a NULL/ineligible reference_age must stay here so
  // the user can re-verify instead of bouncing between '/' and '/profile/setup'.
  if (
    profile?.completed_at &&
    profile.church_info_consent_at &&
    isEligibleReferenceAge(profile.reference_age ?? null)
  ) {
    redirect(next ?? '/')
  }

  const verifiedAge = getVerifiedSocialAge(user)
  if (!verifiedAge) {
    redirect(getMissionRoomGatePath('/login', next, 'Google 계정의 연령 확인이 필요합니다. 다시 로그인해주세요.'))
  }

  if (!isEligibleReferenceAge(verifiedAge.referenceAge)) {
    redirect(getMissionRoomGatePath('/login', next, getMinimumAgeMessage()))
  }

  return (
    <AppShell>
      <ProfileSetupForm
        referenceAge={verifiedAge.referenceAge}
        referenceYear={getProfileReferenceYear()}
        next={next}
      />
    </AppShell>
  )
}
