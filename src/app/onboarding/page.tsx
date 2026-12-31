import type { Metadata } from 'next'
import { requireAllowedUser } from '@/lib/betaAuth'
import { getMissionRoomReturn } from '@/lib/missionRoomReturn'
import AgreementForm from './AgreementForm'
import { AppShell } from '@/app/components/ui/AppShell'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: '커뮤니티 약속 | 언블라인드',
  description: '안전한 익명 나눔을 위한 언블라인드 커뮤니티 약속입니다.',
}

export default async function OnboardingPage({ searchParams }: PageProps<'/onboarding'>) {
  const next = getMissionRoomReturn((await searchParams).next)
  const { user, allowedUser } = await requireAllowedUser(next)

  const alreadyAgreed = !!allowedUser.agreed_at

  return (
    <AppShell>
      <header className="mb-2">
        <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ub-text-on-brand-accent)]">
          {alreadyAgreed ? '언블라인드 Beta' : '언블라인드 Beta · 마지막 약속'}
        </p>
        <h1 className="ub-wrap-heading mt-1 text-[22px] font-bold leading-[1.2] tracking-[-0.035em] text-[var(--ub-text-on-brand-primary)]">
          {alreadyAgreed ? '커뮤니티 약속' : '들어가기 전 약속해주세요'}
        </h1>
        {!alreadyAgreed && (
          <p className="mt-1.5 text-[13px] leading-[19px] tracking-[-0.01em] text-[var(--ub-text-on-brand-secondary)]">
            익명 폭로 게시판이 아니라, 서로를 살리고 기도하기 위한 나눔 공간이에요.
          </p>
        )}
      </header>

      <p className="mb-2 break-all text-right text-[11px] leading-[15px] text-[var(--ub-text-on-brand-tertiary)]">
        현재 로그인 · <span className="text-[var(--ub-text-on-brand-secondary)]">{user.email}</span>
      </p>

      <AgreementForm alreadyAgreed={alreadyAgreed} next={next} />
    </AppShell>
  )
}
