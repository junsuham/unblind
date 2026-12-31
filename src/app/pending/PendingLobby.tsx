import Link from 'next/link'
import LogoutButton from '@/app/components/LogoutButton'
import {
  PENDING_PREVIEW_BADGE,
  PENDING_PREVIEW_DISCLAIMER,
  PENDING_PREVIEW_PRAYERS,
} from '@/lib/pendingPreview'

type PendingLobbyProps = {
  nickname: string
  email: string
  referenceAge: number | null
  referenceYear: number
  confirmHref: string
}

function RefreshIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 11a8 8 0 1 0-2.3 6.3" />
      <path d="M20 5v6h-6" />
    </svg>
  )
}

function BellIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="mt-0.5 shrink-0 text-[var(--ub-color-brand-label)]"
    >
      <path d="M6 9.5a6 6 0 1 1 12 0c0 4 1.6 5.4 2.2 6.1H3.8C4.4 14.9 6 13.5 6 9.5Z" />
      <path d="M9.8 18.6a2.3 2.3 0 0 0 4.4 0" />
    </svg>
  )
}

/**
 * Warm welcome lobby for accounts waiting on operator approval.
 * Every preview card is static (see `pendingPreview.ts`) — no posts, comments
 * or prayer rows are queried here, so nothing leaks to an unapproved account.
 */
export default function PendingLobby({
  nickname,
  email,
  referenceAge,
  referenceYear,
  confirmHref,
}: PendingLobbyProps) {
  return (
    <>
      <header className="mb-2">
        <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ub-text-on-brand-accent)]">
          언블라인드 Beta
        </p>
        <h1 className="ub-wrap-heading mt-1 text-[22px] font-bold leading-[1.2] tracking-[-0.035em] text-[var(--ub-text-on-brand-primary)]">
          승인을 기다리는 동안,
          <br />
          먼저 둘러보세요
        </h1>
      </header>

      {/* Status card */}
      <section className="ub-liquid-card rounded-[22px] px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--ub-color-brand)] shadow-[0_0_0_4px_var(--ub-surface-brand-soft),0_0_14px_var(--ub-surface-brand-soft)]"
          />
          <h2 className="text-[16px] font-bold tracking-[-0.025em] text-[var(--ub-text-primary)]">
            가입 승인 대기 중
          </h2>
          <span className="ml-auto inline-flex h-[26px] shrink-0 items-center rounded-full border border-[var(--ub-glass-tile-selected-border)] bg-[var(--ub-surface-brand-soft)] px-2.5 text-[11px] font-bold text-[var(--ub-color-brand-label)]">
            운영자 확인 중
          </span>
        </div>

        <p className="mt-1.5 text-[12.5px] leading-[18px] tracking-[-0.01em] text-[var(--ub-text-secondary)]">
          {referenceAge !== null
            ? `연령(${referenceYear}년도 기준 ${referenceAge}세)과 교회 정보가 접수됐어요.`
            : '연령과 교회 정보가 접수됐어요.'}{' '}
          운영자가 확인하고 승인하면{' '}
          <strong className="font-semibold text-[var(--ub-text-primary)]">
            별도 재가입 없이 바로 입장
          </strong>
          할 수 있어요.
        </p>

        <div className="mt-2 flex min-w-0 items-center gap-1.5 border-t border-[var(--ub-separator)] pt-1.5 text-[11.5px] text-[var(--ub-text-tertiary)]">
          <span className="shrink-0">
            앱 아이디{' '}
            <strong className="font-bold text-[var(--ub-text-primary)]">{nickname}</strong>
          </span>
          <span aria-hidden="true" className="h-2.5 w-px shrink-0 bg-[var(--ub-separator)]" />
          <span className="min-w-0 truncate">{email}</span>
        </div>
      </section>

      {/* Bible World — guest-safe pages (getOptionalBetaUser) */}
      <section className="ub-liquid-card ub-glass-gold mt-2 rounded-[22px] px-3 py-2.5">
        <Link
          href="/pray"
          className="flex items-center gap-3 rounded-[16px] active:opacity-90"
        >
          <span className="flex h-[52px] w-[52px] shrink-0 overflow-hidden rounded-[15px] border border-[var(--ub-glass-tile-selected-border)] bg-[var(--ub-surface-muted)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/icons/icon-192-v8.png"
              alt=""
              width={52}
              height={52}
              className="h-full w-full object-cover"
            />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[10px] font-bold tracking-[0.06em] text-[var(--ub-color-brand-label)]">
              승인 전에도 바로 체험
            </span>
            <span className="mt-0.5 block text-[15.5px] font-bold tracking-[-0.025em] text-[var(--ub-text-primary)]">
              바이블 월드 체험하기
            </span>
            <span className="mt-0.5 block text-[11.5px] leading-[16px] tracking-[-0.01em] text-[var(--ub-text-secondary)]">
              2027 말씀카드 뽑기 포함 · 로그인 없이 3D 성경 속을 걸어보세요
            </span>
          </span>
          <span
            aria-hidden="true"
            className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full bg-[var(--ub-color-brand)] text-[18px] font-bold text-[var(--ub-color-brand-ink)]"
          >
            →
          </span>
        </Link>

        <div className="mt-1 flex justify-end">
          <Link
            href="/bible-world/2027-verse"
            className="inline-flex min-h-[26px] items-center gap-1 rounded-full border border-[var(--ub-glass-tile-selected-border)] bg-[var(--ub-surface-brand-soft)] px-2.5 text-[10.5px] font-bold text-[var(--ub-color-brand-label)]"
          >
            2027 말씀카드 뽑기 ›
          </Link>
        </div>
      </section>

      {/* Static read-only sample prayers */}
      <div className="mb-1.5 mt-3 flex items-center justify-between px-1">
        <h2 className="text-[12px] font-bold tracking-[0.02em] text-[var(--ub-text-on-brand-secondary)]">
          미리 보는 익명 중보
        </h2>
        <span className="inline-flex h-[24px] items-center rounded-full border border-[var(--ub-glass-tile-selected-border)] bg-[var(--ub-surface-brand-soft)] px-2.5 text-[10.5px] font-bold text-[var(--ub-color-brand-label)]">
          {PENDING_PREVIEW_BADGE}
        </span>
      </div>

      <div className="space-y-1.5">
        {PENDING_PREVIEW_PRAYERS.map((prayer) => (
          <article key={prayer.id} className="ub-reading-surface rounded-[18px] px-3 py-1.5">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border border-[var(--ub-glass-tile-selected-border)] bg-[var(--ub-surface-brand-soft)] text-[10.5px] font-bold text-[var(--ub-color-brand-label)]"
              >
                {prayer.initial}
              </span>
              <span className="text-[11.5px] font-semibold text-[var(--ub-text-secondary)]">
                {prayer.nickname}
              </span>
              <span className="ml-auto text-[10.5px] text-[var(--ub-text-tertiary)]">
                {prayer.when}
              </span>
            </div>
            <h3 className="mt-1 text-[14px] font-bold tracking-[-0.02em] text-[var(--ub-text-primary)]">
              {prayer.title}
            </h3>
            <p className="mt-0.5 text-[12px] leading-[17px] tracking-[-0.01em] text-[var(--ub-text-secondary)]">
              {prayer.body}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10.5px] text-[var(--ub-text-tertiary)]">
              <span className="font-bold text-[var(--ub-color-brand-label)]">
                🙏 기도 {prayer.prayerCount}
              </span>
              <span>댓글 {prayer.commentCount}</span>
              <span className="ml-auto">{PENDING_PREVIEW_DISCLAIMER}</span>
            </div>
          </article>
        ))}
      </div>

      <p className="mt-1.5 flex items-start gap-2 px-1 text-[10.8px] leading-[15.5px] tracking-[-0.01em] text-[var(--ub-text-on-brand-tertiary)]">
        <BellIcon />
        <span>
          <strong className="font-semibold text-[var(--ub-text-on-brand-secondary)]">
            승인되면 이 화면에서 바로 입장돼요.
          </strong>{' '}
          앱을 닫았다 다시 열어도 같은 화면으로 안내돼요.{' '}
          <Link
            href="/install"
            aria-label="알림 받는 방법 보기"
            className="font-semibold text-[var(--ub-text-on-brand-accent)] underline underline-offset-2"
          >
            알림
          </Link>
          을 켜 두면 승인 소식을 더 빨리 받을 수 있어요.
        </span>
      </p>

      <div className="sticky bottom-[calc(12px+env(safe-area-inset-bottom))] z-30 mt-3 flex items-center gap-1.5 rounded-[24px] border border-[var(--ub-glass-border)] bg-[var(--ub-surface-glass)] p-2 shadow-[var(--ub-shadow-glass)] backdrop-blur-2xl">
        <Link
          href={confirmHref}
          className="flex min-h-[52px] flex-[2] items-center justify-center gap-1.5 rounded-[16px] border border-[var(--ub-glass-tile-selected-border)] bg-[var(--ub-surface-brand-soft)] px-4 text-[15px] font-semibold text-[var(--ub-color-brand-label)] active:scale-[0.99]"
        >
          <RefreshIcon />
          승인 상태 확인
        </Link>

        <LogoutButton variant="ghost" />
      </div>
    </>
  )
}
