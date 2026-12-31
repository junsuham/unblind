import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { createServerSupabase } from '@/lib/supabaseServer'
import { getMissionRoomGatePath, getMissionRoomReturn } from '@/lib/missionRoomReturn'
import { getVerifiedSocialAge } from '@/lib/socialAge'
import { getProfileReferenceYear } from '@/lib/profile'
import ProfileSetupForm from './ProfileSetupForm'
import {
  AppShell,
  PageHeader,
} from '@/app/components/ui/AppShell'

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

  if (profile?.completed_at && profile.church_info_consent_at) {
    // Only return to the room if its existing age/profile gate can advance.
    if (!next || (profile.reference_age !== null && profile.reference_age >= 20 && profile.reference_age <= 59)) {
      redirect(next ?? '/')
    }
  }

  const verifiedAge = getVerifiedSocialAge(user)
  if (!verifiedAge) {
    redirect(getMissionRoomGatePath('/login', next, 'Google 계정의 연령 확인이 필요합니다. 다시 로그인해주세요.'))
  }

  return (
    <AppShell>
      <PageHeader
        eyebrow="첫 시작"
        title="가입 정보를 단계별로 확인해주세요"
        description="연령 확인과 별도 동의 후 출석 교회를 선택하면 운영자가 가입 요청을 확인합니다."
      />

      <ProfileSetupForm
        referenceAge={verifiedAge.referenceAge}
        referenceYear={getProfileReferenceYear()}
        next={next}
      />
    </AppShell>
  )
}
