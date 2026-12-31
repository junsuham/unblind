import Link from 'next/link'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { createServerSupabase } from '@/lib/supabaseServer'
import { getMissionRoomGatePath, getMissionRoomReturn } from '@/lib/missionRoomReturn'
import { getProfileReferenceYear } from '@/lib/profile'
import LogoutButton from '@/app/components/LogoutButton'
import PendingLobby from './PendingLobby'
import {
  AppShell,
  GlassCard,
  NoticeCard,
  PageHeader,
} from '@/app/components/ui/AppShell'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: '가입 상태 | 언블라인드',
  description: '언블라인드 가입 승인 상태를 확인합니다.',
}

export default async function PendingPage({ searchParams }: PageProps<'/pending'>) {
  const next = getMissionRoomReturn((await searchParams).next)
  const supabase = await createServerSupabase()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect(getMissionRoomGatePath('/login', next))
  }

  const { data: profile } = await supabase
    .from('user_profiles')
    .select('completed_at, nickname, church_info_consent_at, reference_age')
    .eq('user_id', user.id)
    .maybeSingle<{
      completed_at: string | null
      nickname: string
      church_info_consent_at: string | null
      reference_age: number | null
    }>()

  if (!profile?.completed_at || !profile.church_info_consent_at) {
    redirect(getMissionRoomGatePath('/profile/setup', next))
  }

  const { data: accessRecord } = user?.email
    ? await supabase
        .from('allowed_users')
        .select('status')
        .ilike('email', user.email)
        .maybeSingle<{ status: 'active' | 'blocked' }>()
    : { data: null }

  // Already approved: the normal gate decides between onboarding and home.
  if (accessRecord?.status === 'active') {
    redirect('/')
  }

  const isBlocked = accessRecord?.status === 'blocked'

  if (isBlocked) {
    return (
      <AppShell>
        <PageHeader
          eyebrow="언블라인드 Beta"
          title="이용 제한"
          description="현재 이 계정의 이용이 제한되어 있습니다. 청년회 운영자에게 문의해주세요."
        />

        <GlassCard>
          <p className="text-[13px] font-semibold uppercase tracking-[0.04em] text-[var(--ub-text-tertiary)]">
            현재 로그인한 이메일
          </p>

          <p className="mt-2 break-all text-[17px] leading-[24px] text-[var(--ub-text-primary)]">
            {user?.email ?? '이메일을 확인할 수 없습니다'}
          </p>

          <p className="mt-3 text-[15px] leading-[21px] text-[var(--ub-text-secondary)]">
            앱 아이디: <span className="font-semibold text-[var(--ub-text-primary)]">{profile.nickname}</span>
          </p>

          <p className="mt-3 text-[15px] leading-[21px] text-[var(--ub-text-secondary)]">
            차단 해제 후 다시 승인 상태를 확인해주세요.
          </p>
        </GlassCard>

        <div className="mt-5">
          <NoticeCard title="이용 제한 안내" tone="warning">
            <p>
              운영 기준에 따라 이용이 제한된 계정입니다. 제한 사유와 해제 여부는 운영자에게 문의해주세요.
            </p>
          </NoticeCard>
        </div>

        <div className="mt-6 flex gap-3">
          <Link
            href={next ?? '/'}
            className="flex min-h-[52px] flex-1 items-center justify-center rounded-[16px] bg-[var(--ub-surface-pressed)] px-4 text-[17px] font-semibold text-[var(--ub-color-brand)] active:scale-[0.99]"
          >
            승인 상태 확인
          </Link>

          <LogoutButton />
        </div>
      </AppShell>
    )
  }

  return (
    <AppShell>
      <PendingLobby
        nickname={profile.nickname}
        email={user.email ?? '이메일을 확인할 수 없습니다'}
        referenceAge={typeof profile.reference_age === 'number' ? profile.reference_age : null}
        referenceYear={getProfileReferenceYear()}
        confirmHref={next ?? '/'}
      />
    </AppShell>
  )
}
