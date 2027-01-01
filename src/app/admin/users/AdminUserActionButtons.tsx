'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { ProfileApprovalBlockReason } from '@/lib/profile'

type UserAction =
  | 'add'
  | 'block'
  | 'unblock'
  | 'reset_agreement'
  | 'remove'
  | 'update_memo'

type AdminUserActionButtonsProps = {
  email: string
  status: 'pending' | 'active' | 'blocked'
  memo: string | null
  profileComplete: boolean
  blockReasons: ProfileApprovalBlockReason[]
  canOverrideAge: boolean
}

function normalizeActionEmail(value: string) {
  return value
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .toLowerCase()
}

export default function AdminUserActionButtons({
  email,
  status,
  memo,
  profileComplete,
  blockReasons,
  canOverrideAge,
}: AdminUserActionButtonsProps) {
  const router = useRouter()

  const [submittingAction, setSubmittingAction] = useState<UserAction | null>(
    null
  )
  const [overrideOpen, setOverrideOpen] = useState(false)
  const [overrideMemo, setOverrideMemo] = useState('')
  const [overrideError, setOverrideError] = useState('')
  const [submittingOverride, setSubmittingOverride] = useState(false)

  async function submitAgeOverride() {
    const targetEmail = normalizeActionEmail(email)

    if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      setOverrideError('선택한 사용자의 이메일을 확인할 수 없습니다. 화면을 새로고침한 뒤 다시 시도해주세요.')
      return
    }

    const trimmedMemo = overrideMemo.trim()

    if (!trimmedMemo) {
      setOverrideError('예외 승인 사유를 메모에 입력해주세요.')
      return
    }

    setSubmittingOverride(true)
    setOverrideError('')

    try {
      const response = await fetch('/api/admin/users', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Unblind-Target-Email': targetEmail,
        },
        body: JSON.stringify({
          action: 'add',
          email: targetEmail,
          memo: trimmedMemo,
          overrideAgeUnverified: true,
        }),
      })

      if (!response.ok) {
        const result = await response.json().catch(() => null)
        setOverrideError(result?.error ?? '예외 승인에 실패했습니다.')
        return
      }

      setOverrideOpen(false)
      setOverrideMemo('')
      router.refresh()
    } catch {
      setOverrideError('서버에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.')
    } finally {
      setSubmittingOverride(false)
    }
  }

  async function runAction(action: UserAction) {
    const targetEmail = normalizeActionEmail(email)

    if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      window.alert('선택한 사용자의 이메일을 확인할 수 없습니다. 화면을 새로고침한 뒤 다시 시도해주세요.')
      return
    }

    let nextMemo: string | null = memo

    const confirmMessage =
      action === 'add'
        ? `${email} 사용자의 가입을 승인할까요? 승인 후 바로 커뮤니티에 입장할 수 있습니다.`
        : action === 'block'
        ? `${email} 사용자를 차단할까요? 차단되면 로그인 후 입장할 수 없습니다.`
        : action === 'unblock'
          ? `${email} 사용자의 차단을 해제할까요?`
          : action === 'reset_agreement'
            ? `${email} 사용자의 커뮤니티 약속 동의를 초기화할까요? 다음 접속 시 다시 동의해야 합니다.`
            : action === 'remove'
              ? `${email} 사용자를 승인 목록에서 제거할까요? 이 작업은 되돌리려면 다시 추가해야 합니다.`
              : `${email} 사용자의 메모를 수정할까요?`

    if (action === 'update_memo') {
      const promptedMemo = window.prompt('새 메모를 입력하세요.', memo ?? '')

      if (promptedMemo === null) {
        return
      }

      nextMemo = promptedMemo
    } else if (!window.confirm(confirmMessage)) {
      return
    }

    setSubmittingAction(action)

    try {
      const response = await fetch('/api/admin/users', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Unblind-Target-Email': targetEmail,
        },
        body: JSON.stringify({
          action,
          email: targetEmail,
          memo: nextMemo,
        }),
      })

      if (!response.ok) {
        const result = await response.json().catch(() => null)
        window.alert(result?.error ?? '처리에 실패했습니다.')
        return
      }

      router.refresh()
    } catch {
      window.alert('서버에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.')
    } finally {
      setSubmittingAction(null)
    }
  }

  const baseButtonClass =
    'min-h-[46px] rounded-[14px] border px-3 text-[14px] font-bold active:scale-[0.99] disabled:opacity-45'
  const successButtonClass =
    'border-[var(--admin-success)]/30 bg-[var(--admin-success-soft)] text-[var(--admin-success)]'
  const dangerButtonClass =
    'border-[var(--admin-danger)]/30 bg-[var(--admin-danger-soft)] text-[var(--admin-danger)]'
  const accentButtonClass =
    'border-[var(--admin-accent)]/25 bg-[var(--admin-accent-soft)] text-[var(--admin-accent)]'

  if (status === 'pending') {
    const approvalBlocked = blockReasons.length > 0
    const ageOnlyBlocked =
      blockReasons.length === 1 &&
      blockReasons[0] === 'AGE_UNVERIFIED' &&
      canOverrideAge

    return (
      <div className="mt-4">
        <div className="grid grid-cols-2 gap-2">
          {ageOnlyBlocked ? (
            <button
              type="button"
              onClick={() => {
                setOverrideOpen(true)
                setOverrideError('')
              }}
              disabled={submittingAction !== null || submittingOverride}
              aria-expanded={overrideOpen}
              aria-haspopup="dialog"
              className={`${baseButtonClass} ${accentButtonClass}`}
            >
              예외 승인
            </button>
          ) : (
            <button
              type="button"
              onClick={() => runAction('add')}
              disabled={
                submittingAction !== null ||
                submittingOverride ||
                approvalBlocked ||
                !profileComplete
              }
              className={`${baseButtonClass} ${successButtonClass}`}
            >
              {submittingAction === 'add'
                ? '승인 중…'
                : approvalBlocked
                  ? '승인 불가'
                  : '가입 승인'}
            </button>
          )}

          <button
            type="button"
            onClick={() => runAction('block')}
            disabled={submittingAction !== null || submittingOverride}
            className={`${baseButtonClass} ${dangerButtonClass}`}
          >
            {submittingAction === 'block' ? '처리 중…' : '가입 차단'}
          </button>
        </div>

        {ageOnlyBlocked && overrideOpen && (
          <div
            role="dialog"
            aria-label="연령 미확인 예외 승인"
            className="mt-3 rounded-[16px] border border-[var(--admin-warning)]/40 bg-[var(--admin-warning-soft)] p-3.5"
          >
            <p className="ios-caption font-bold text-[var(--ub-text-primary)]">
              연령 미확인 예외 승인
            </p>

            <p className="mt-1 text-[12.5px] leading-[18px] text-[var(--ub-text-secondary)]">
              Google 연령 확인 기록이 없는 계정입니다. 확인한 사실과 승인 근거를 남겨주세요. 20세 미만으로 확인된 계정은 예외 승인할 수 없습니다.
            </p>

            <label className="mt-3 block ios-caption font-semibold text-[var(--ub-text-tertiary)]">
              예외 승인 사유 (필수)
              <textarea
                value={overrideMemo}
                onChange={(event) => setOverrideMemo(event.target.value)}
                rows={3}
                maxLength={300}
                placeholder="예: 오프라인에서 본인 확인 완료 (담당 사역자 확인)"
                className="mt-1.5 min-h-[84px] w-full resize-none rounded-[14px] border border-[var(--ub-control-border)] bg-[var(--ub-surface-input)] px-3 py-2.5 text-[16px] font-medium text-[var(--ub-text-primary)] outline-none placeholder:text-[var(--ub-text-tertiary)] focus:border-[var(--ub-color-brand)]"
              />
            </label>

            {overrideError && (
              <p
                role="alert"
                className="mt-2 rounded-[12px] bg-[var(--admin-danger-soft)] px-3 py-2 text-[12.5px] font-semibold leading-[18px] text-[var(--admin-danger)]"
              >
                {overrideError}
              </p>
            )}

            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setOverrideOpen(false)
                  setOverrideError('')
                }}
                disabled={submittingOverride}
                className={`${baseButtonClass} border-[var(--admin-border)] bg-[var(--admin-card)] text-[var(--admin-text-secondary)]`}
              >
                취소
              </button>

              <button
                type="button"
                onClick={submitAgeOverride}
                disabled={
                  submittingOverride || overrideMemo.trim().length === 0
                }
                className={`${baseButtonClass} border-[var(--admin-warning)]/40 bg-[var(--admin-warning-soft)] text-[var(--admin-text)]`}
              >
                {submittingOverride ? '승인 중…' : '예외 승인 확정'}
              </button>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="mt-4 grid grid-cols-2 gap-2">
      {status === 'active' ? (
        <button
          type="button"
          onClick={() => runAction('block')}
          disabled={submittingAction !== null}
          className={`${baseButtonClass} ${dangerButtonClass}`}
        >
          {submittingAction === 'block' ? '처리 중…' : '차단'}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => runAction('unblock')}
          disabled={submittingAction !== null}
          className={`${baseButtonClass} ${successButtonClass}`}
        >
          {submittingAction === 'unblock' ? '처리 중…' : '차단 해제'}
        </button>
      )}

      <button
        type="button"
        onClick={() => runAction('reset_agreement')}
        disabled={submittingAction !== null}
        className={`${baseButtonClass} ${accentButtonClass}`}
      >
        {submittingAction === 'reset_agreement' ? '처리 중…' : '동의 초기화'}
      </button>

      <button
        type="button"
        onClick={() => runAction('update_memo')}
        disabled={submittingAction !== null}
        className={`${baseButtonClass} ${accentButtonClass}`}
      >
        {submittingAction === 'update_memo' ? '처리 중…' : '메모 수정'}
      </button>

      <button
        type="button"
        onClick={() => runAction('remove')}
        disabled={submittingAction !== null}
        className={`${baseButtonClass} border-[var(--admin-danger)]/35 bg-[var(--admin-card-secondary)] text-[var(--admin-danger)]`}
      >
        {submittingAction === 'remove' ? '처리 중…' : '승인 목록 제거'}
      </button>
    </div>
  )
}
