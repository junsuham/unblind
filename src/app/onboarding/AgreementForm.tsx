'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { AGREEMENT_VERSION } from '@/lib/agreement'
import {
  AGREEMENT_CHECK_COUNT,
  AGREEMENT_CHECKS,
  isEveryAgreementChecked,
  toggleAgreementCheck,
  toggleEveryAgreement,
  type AgreementCheckId,
  type AgreementCheckState,
} from '@/lib/agreementChecks'
import type { MissionRoomReturn } from '@/lib/missionRoomReturn'
import { NoticeCard } from '@/app/components/ui/AppShell'
import { CheckCircle } from '@/app/components/ui/CheckCircle'

type AgreementFormProps = {
  alreadyAgreed?: boolean
  next?: MissionRoomReturn
}

function AgreementIcon({ name }: { name: string }) {
  const shared = {
    width: 16,
    height: 16,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  }

  if (name === 'person.crop.circle.badge.xmark') {
    return (
      <svg {...shared}>
        <circle cx="11" cy="8" r="3.5" />
        <path d="M4.5 19.5c.9-3.3 3.4-5 6.5-5 1 0 1.9.2 2.7.5" />
        <path d="m16.5 16.5 4 4m0-4-4 4" />
      </svg>
    )
  }

  if (name === 'heart.text.square') {
    return (
      <svg {...shared}>
        <path d="M12 20s-7.2-4.4-7.2-9.4A4 4 0 0 1 12 8.2a4 4 0 0 1 7.2 2.4C19.2 15.6 12 20 12 20Z" />
      </svg>
    )
  }

  if (name === 'rectangle.on.rectangle.slash') {
    return (
      <svg {...shared}>
        <rect x="6" y="7" width="13" height="11" rx="2.4" />
        <path d="M4 16V5.5h11" />
        <path d="m4.5 4.5 15 15" />
      </svg>
    )
  }

  if (name === 'exclamationmark.shield') {
    return (
      <svg {...shared}>
        <path d="M12 3.2 19 5.6v5.3c0 4.2-2.6 7.2-7 9.1-4.4-1.9-7-4.9-7-9.1V5.6l7-2.4Z" />
        <path d="M12 8v4.8" />
        <path d="M12 16.2v.2" />
      </svg>
    )
  }

  if (name === 'flag') {
    return (
      <svg {...shared}>
        <path d="M6.5 20V4.5" />
        <path d="M6.5 5.5h11l-1.8 3.8 1.8 3.8h-11" />
      </svg>
    )
  }

  return (
    <svg {...shared}>
      <rect x="5.5" y="10.5" width="13" height="9.5" rx="2.4" />
      <path d="M8.7 10.5V8.2a3.3 3.3 0 0 1 6.6 0v2.3" />
    </svg>
  )
}

export default function AgreementForm({
  alreadyAgreed = false,
  next,
}: AgreementFormProps) {
  const router = useRouter()

  const [checkedItems, setCheckedItems] = useState<AgreementCheckState>(
    alreadyAgreed
      ? Object.fromEntries(AGREEMENT_CHECKS.map((item) => [item.id, true]))
      : {}
  )
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const allChecked = isEveryAgreementChecked(checkedItems)

  function toggleCheck(id: AgreementCheckId) {
    if (alreadyAgreed) {
      return
    }

    setCheckedItems((previous) => toggleAgreementCheck(previous, id))
    setErrorMessage('')
  }

  function toggleAll() {
    if (alreadyAgreed) {
      return
    }

    setCheckedItems((previous) => toggleEveryAgreement(previous))
    setErrorMessage('')
  }

  async function handleAgree() {
    setErrorMessage('')

    if (alreadyAgreed) {
      return
    }

    if (!allChecked) {
      setErrorMessage('모든 약속에 동의해야 입장할 수 있습니다.')
      return
    }

    setIsSubmitting(true)

    const { error } = await supabase.rpc('mark_beta_agreement', {
      p_agreement_version: AGREEMENT_VERSION,
    })

    setIsSubmitting(false)

    if (error) {
      setErrorMessage(error.message)
      return
    }

    router.push(next ?? '/')
    router.refresh()
  }

  return (
    <div className="space-y-2">
      {/* 전체 동의 (6항목) — derived from the six items below */}
      <button
        type="button"
        role="switch"
        aria-checked={allChecked}
        aria-label={`전체 동의 (${AGREEMENT_CHECK_COUNT}항목)`}
        disabled={alreadyAgreed}
        onClick={toggleAll}
        className="ub-liquid-card ub-glass-gold flex w-full items-center gap-3 rounded-[20px] px-3 py-2.5 text-left active:scale-[0.995] disabled:active:scale-100"
      >
        <span
          className={`flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full ring-4 ring-[var(--ub-surface-brand-soft)] transition-colors ${
            allChecked
              ? 'bg-[var(--ub-color-brand)] text-[var(--ub-color-brand-ink)]'
              : 'border-[1.5px] border-[var(--ub-control-border)] text-transparent'
          }`}
        >
          <svg width="16" height="16" viewBox="0 0 14 14" aria-hidden="true">
            <path
              d="M3 7.1 5.6 9.7 11 4.3"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>

        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-bold leading-[21px] tracking-[-0.025em] text-[var(--ub-text-primary)]">
            전체 동의{' '}
            <span className="text-[var(--ub-color-brand-label)]">({AGREEMENT_CHECK_COUNT}항목)</span>
          </span>
          <span className="mt-0.5 block text-[11px] leading-[15px] tracking-[-0.01em] text-[var(--ub-text-secondary)]">
            아래 여섯 가지 약속을 모두 확인했어요
          </span>
        </span>

        <span
          aria-hidden="true"
          className={`relative inline-flex h-7 w-[46px] shrink-0 items-center rounded-full border transition-colors ${
            allChecked
              ? 'border-transparent bg-[var(--ub-color-brand)]'
              : 'border-[var(--ub-control-border)] bg-[var(--ub-surface-pressed)]'
          }`}
        >
          <span
            className={`absolute left-[2.5px] top-[2px] h-[23px] w-[23px] rounded-full bg-[#FFFDF6] shadow-[0_2px_5px_rgba(0,0,0,0.28)] transition-transform ${
              allChecked ? 'translate-x-[18px]' : 'translate-x-0'
            }`}
          />
        </span>
      </button>

      <div className="ub-reading-surface overflow-hidden rounded-[20px] p-0">
        {AGREEMENT_CHECKS.map((item) => (
          <label
            key={item.id}
            className="flex cursor-pointer items-start gap-[9px] border-b border-[var(--ub-separator)] px-2.5 py-[7px] last:border-b-0 active:bg-[var(--ub-surface-pressed)]"
          >
            <span className="mt-px flex h-[27px] w-[27px] shrink-0 items-center justify-center rounded-[9px] border border-[var(--ub-glass-tile-selected-border)] bg-[var(--ub-surface-brand-soft)] text-[var(--ub-color-brand-label)]">
              <AgreementIcon name={item.icon} />
            </span>

            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-bold leading-[18px] tracking-[-0.02em] text-[var(--ub-text-primary)]">
                {item.title}
              </span>
              <span className="mt-px block text-[10.8px] leading-[14.6px] tracking-[-0.015em] text-[var(--ub-text-secondary)]">
                {item.description}
              </span>
            </span>

            <CheckCircle checked={!!checkedItems[item.id]} size="sm" className="mt-[3px]" />

            <input
              type="checkbox"
              checked={!!checkedItems[item.id]}
              onChange={() => toggleCheck(item.id)}
              disabled={alreadyAgreed}
              className="sr-only"
            />
          </label>
        ))}
      </div>

      {/* NoticeCard 내용을 하단 마이크로카피로 접어 넣음 */}
      <div className="space-y-1 px-1 pt-0.5 text-[10.3px] leading-[14.5px] tracking-[-0.01em] text-[var(--ub-text-on-brand-tertiary)]">
        <p>
          <strong className="font-semibold text-[var(--ub-text-on-brand-secondary)]">익명성 안내</strong> ·
          다른 사용자에게는 이름과 이메일이 공개되지 않습니다. 단, 신고 처리와 안전한 운영을
          위해 운영자는 필요한 범위에서 계정 정보와 작성 기록을 확인할 수 있습니다.
        </p>
        <p>
          <strong className="font-semibold text-[var(--ub-text-on-brand-secondary)]">베타 운영 안내</strong> ·
          이 공간은 청년회 내부 테스트 공간입니다. 운영 기준은 베타 기간 동안 조정될 수 있으며,
          위험한 글은 운영자가 숨김 또는 삭제 처리할 수 있습니다.
        </p>
      </div>

      {alreadyAgreed && (
        <p className="px-1 text-[11.5px] leading-[16px] text-[var(--ub-text-on-brand-tertiary)]">
          이미 여섯 가지 약속에 동의하셨어요. 언제든 다시 확인할 수 있습니다.
        </p>
      )}

      {errorMessage && (
        <NoticeCard title="입장할 수 없습니다" tone="danger">
          <p>{errorMessage}</p>
        </NoticeCard>
      )}

      {!alreadyAgreed && (
        <div className="sticky bottom-[calc(12px+env(safe-area-inset-bottom))] z-30 rounded-[24px] border border-[var(--ub-glass-border)] bg-[var(--ub-surface-glass)] p-3 shadow-[var(--ub-shadow-glass)] backdrop-blur-2xl">
          <button
            type="button"
            onClick={handleAgree}
            disabled={isSubmitting || !allChecked}
            className="flex min-h-[52px] w-full items-center justify-center rounded-[16px] bg-[var(--ub-color-brand)] px-5 text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ub-color-brand-ink)] shadow-sm active:scale-[0.99] disabled:opacity-40"
          >
            {isSubmitting ? '입장 준비 중…' : '약속에 동의하고 입장하기'}
          </button>
        </div>
      )}
    </div>
  )
}
