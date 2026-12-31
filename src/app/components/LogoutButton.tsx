'use client'

import { useRouter } from 'next/navigation'
import { signOutAndClearOfflineOutbox } from '@/lib/offlineOutboxClient'
import { SystemIcon } from '@/app/components/ui/SystemIcon'

type LogoutButtonProps = {
  compact?: boolean
  iconOnly?: boolean
  variant?: 'default' | 'ghost'
}

export default function LogoutButton({ compact = false, iconOnly = false, variant = 'default' }: LogoutButtonProps) {
  const router = useRouter()

  async function handleLogout() {
    await signOutAndClearOfflineOutbox()
    router.push('/login')
    router.refresh()
  }

  return (
    <button
      type="button"
      onClick={handleLogout}
      aria-label={iconOnly ? '로그아웃' : undefined}
      title={iconOnly ? '로그아웃' : undefined}
      className={
        iconOnly
          ? 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--ub-text-on-brand-accent)] transition-colors active:bg-[var(--ub-surface-pressed)]'
          : variant === 'ghost'
          ? 'min-h-[52px] shrink-0 rounded-[16px] px-4 text-[14px] font-semibold text-[var(--ub-text-secondary)] transition-colors active:bg-[var(--ub-surface-pressed)]'
          : compact
          ? 'min-h-11 rounded-full bg-[var(--ub-surface-glass)] px-4 text-[15px] font-semibold text-[var(--ub-text-on-brand-accent)] shadow-sm backdrop-blur-xl active:bg-[var(--ub-surface-pressed)]'
          : 'ub-button-primary flex min-h-[52px] w-full items-center justify-center rounded-[16px] px-4 text-[17px] font-semibold active:scale-[0.99]'
      }
    >
      {iconOnly ? <SystemIcon name="logout" size={21} /> : '로그아웃'}
    </button>
  )
}
