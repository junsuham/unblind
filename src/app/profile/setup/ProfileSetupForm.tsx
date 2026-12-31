'use client'

import { FormEvent, useState } from 'react'
import { useRouter } from 'next/navigation'
import { occupationLabels, type Occupation } from '@/lib/profile'
import { getMissionRoomGatePath, type MissionRoomReturn } from '@/lib/missionRoomReturn'
import {
  CHURCH_REQUEST_QUERY_MAX,
  canAdvanceToOptionalStep,
  normalizeChurchRequestQuery,
  PROFILE_SETUP_STEPS,
} from '@/lib/profileSetupRules'
import { CheckCircle } from '@/app/components/ui/CheckCircle'

type ChurchResult = { id: string; name: string; address: string; roadAddress: string; phone: string; placeUrl: string }
type Props = { referenceAge: number; referenceYear: number; next?: MissionRoomReturn }
type RequestStatus = 'idle' | 'sending' | 'sent' | 'error'

const steps = [...PROFILE_SETUP_STEPS] as const
const cardClass =
  'ub-reading-surface rounded-[18px] px-3.5 py-3 text-[var(--ub-text-primary)]'
const inputClass =
  'min-h-[48px] w-full rounded-[15px] border border-[var(--ub-control-border)] bg-[var(--ub-surface-input)] px-3.5 text-[16px] font-semibold text-[var(--ub-text-primary)] outline-none placeholder:font-normal placeholder:text-[var(--ub-text-tertiary)] focus:border-[var(--ub-color-brand)]'

function StepProgress({ current }: { current: number }) {
  return (
    <nav aria-label="가입 단계" className="mb-3.5">
      <ol className="flex items-center gap-2">
        {steps.map((label, index) => {
          const number = index + 1
          const active = current === number
          const done = current > number
          return (
            <li key={label} className={`flex items-center gap-2 ${index < steps.length - 1 ? 'min-w-0 flex-1' : 'shrink-0'}`}>
              <span
                aria-current={active ? 'step' : undefined}
                className="flex shrink-0 items-center gap-1.5"
              >
                <span
                  className={`flex h-[22px] w-[22px] items-center justify-center rounded-full text-[11.5px] font-bold ${
                    active
                      ? 'bg-[var(--ub-color-brand)] text-[var(--ub-color-brand-ink)]'
                      : done
                        ? 'bg-[var(--ub-surface-brand-soft)] text-[var(--ub-color-brand-label)]'
                        : 'bg-[var(--ub-surface-muted)] text-[var(--ub-text-tertiary)]'
                  }`}
                >
                  {done ? '✓' : number}
                </span>
                <span
                  className={`text-[12px] font-semibold tracking-[-0.01em] ${
                    active ? 'text-[var(--ub-text-primary)]' : 'text-[var(--ub-text-tertiary)]'
                  }`}
                >
                  {label}
                </span>
              </span>
              {index < steps.length - 1 && (
                <span aria-hidden="true" className="h-px min-w-4 flex-1 bg-[var(--ub-separator)]" />
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

function SearchIcon() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ub-text-tertiary)]"
    >
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.2 4.2" />
    </svg>
  )
}

function LockIcon() {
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
      <rect x="5" y="10.5" width="14" height="10" rx="2.6" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </svg>
  )
}

function AgeCheckGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
      <circle cx="8" cy="8" r="7" fill="currentColor" />
      <path
        d="M4.6 8.2 7 10.6l4.4-5"
        stroke="var(--ub-color-brand-ink)"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export default function ProfileSetupForm({ referenceAge, referenceYear, next }: Props) {
  const router = useRouter()
  const [step, setStep] = useState(1)
  const [consented, setConsented] = useState(false)
  const [showConsentDetails, setShowConsentDetails] = useState(false)
  const [churchQuery, setChurchQuery] = useState('')
  const [churchResults, setChurchResults] = useState<ChurchResult[]>([])
  const [searchedQuery, setSearchedQuery] = useState('')
  const [selectedChurch, setSelectedChurch] = useState<ChurchResult | null>(null)
  const [requestOpen, setRequestOpen] = useState(false)
  const [requestQuery, setRequestQuery] = useState('')
  const [requestStatus, setRequestStatus] = useState<RequestStatus>('idle')
  const [requestMessage, setRequestMessage] = useState('')
  const [churchDepartment, setChurchDepartment] = useState('')
  const [occupation, setOccupation] = useState<Occupation | ''>('')
  const [isSearching, setIsSearching] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')

  const canContinue = canAdvanceToOptionalStep(selectedChurch?.id, consented)
  const noResults = searchedQuery !== '' && churchResults.length === 0 && !isSearching

  function go(nextStep: number) {
    setError('')
    setStep(nextStep)
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 })
  }

  async function searchForChurch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const query = churchQuery.trim()

    if (query.length < 2) {
      setError('교회 이름이나 지역을 2자 이상 입력해주세요.')
      return
    }

    setIsSearching(true)
    setError('')
    setSelectedChurch(null)
    setSearchedQuery('')

    try {
      const response = await fetch(`/api/churches/search?q=${encodeURIComponent(query)}`)
      const result = await response.json().catch(() => null)

      if (!response.ok) {
        setChurchResults([])
        setError(result?.error ?? '교회를 검색하지 못했습니다.')
        return
      }

      const churches: ChurchResult[] = Array.isArray(result?.churches) ? result.churches : []
      setChurchResults(churches)
      setSearchedQuery(query)

      if (!churches.length) {
        // No map match → open the inline direct-entry request with the typed query prefilled.
        setRequestOpen(true)
        setRequestQuery((previous) => normalizeChurchRequestQuery(previous) ?? query.slice(0, CHURCH_REQUEST_QUERY_MAX))
        setRequestStatus('idle')
        setRequestMessage('')
      }
    } catch {
      setChurchResults([])
      setError('교회를 검색하지 못했습니다. 잠시 후 다시 시도해주세요.')
    } finally {
      setIsSearching(false)
    }
  }

  function openChurchRequest() {
    setRequestOpen((previous) => !previous)
    setRequestMessage('')
    if (requestStatus === 'error') setRequestStatus('idle')
    if (!requestQuery && churchQuery.trim().length >= 2) {
      setRequestQuery(churchQuery.trim().slice(0, CHURCH_REQUEST_QUERY_MAX))
    }
  }

  async function submitChurchRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const query = normalizeChurchRequestQuery(requestQuery)

    if (!query) {
      setRequestStatus('error')
      setRequestMessage('교회 이름과 지역을 2자 이상 50자 이하로 입력해주세요.')
      return
    }

    setRequestStatus('sending')
    setRequestMessage('')

    try {
      const response = await fetch('/api/profile/church-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
      })
      const result = await response.json().catch(() => null)

      if (!response.ok) {
        setRequestStatus('error')
        setRequestMessage(result?.error ?? '요청을 접수하지 못했습니다. 잠시 후 다시 시도해주세요.')
        return
      }

      setRequestStatus('sent')
      setRequestMessage('요청이 접수됐어요. 운영자가 확인 후 직접 안내드려요.')
    } catch {
      setRequestStatus('error')
      setRequestMessage('요청을 접수하지 못했습니다. 잠시 후 다시 시도해주세요.')
    }
  }

  function goToOptionalStep() {
    if (!selectedChurch) {
      setError('검색 결과에서 출석 교회를 선택해주세요.')
      return
    }

    if (!consented) {
      setError('종교·교회 정보 수집 및 이용에 동의해주세요.')
      return
    }

    go(2)
  }

  async function submitProfile() {
    if (!consented || !selectedChurch) {
      setError('이전 단계의 필수 정보를 다시 확인해주세요.')
      return
    }

    if (!occupation) {
      setError('직업을 하나 골라주세요.')
      return
    }

    if (churchDepartment.trim().length > 80) {
      setError('하위 부서는 80자 이하로 입력해주세요.')
      return
    }

    setIsSubmitting(true)
    setError('')

    try {
      const response = await fetch('/api/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          churchPlaceId: selectedChurch.id,
          churchName: selectedChurch.name,
          churchAddress: selectedChurch.roadAddress || selectedChurch.address,
          churchDepartment: churchDepartment.trim(),
          occupation,
          churchInfoConsentAccepted: true,
        }),
      })
      const result = await response.json().catch(() => null)

      if (!response.ok) {
        setError(result?.error ?? '가입 요청을 저장하지 못했습니다.')
        return
      }

      router.push(getMissionRoomGatePath('/pending', next))
      router.refresh()
    } catch {
      setError('가입 요청을 저장하지 못했습니다. 잠시 후 다시 시도해주세요.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="space-y-1">
      <StepProgress current={step} />

      <header className="mb-3">
        <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ub-text-on-brand-accent)]">
          {step === 1 ? '첫 시작' : '선택 정보'}
        </p>
        <h1 className="ub-wrap-heading mt-1 text-[22px] font-bold leading-[1.25] tracking-[-0.035em] text-[var(--ub-text-on-brand-primary)]">
          {step === 1 ? '가입 정보를 확인해주세요' : '선택 정보를 더해주세요'}
        </h1>
        <p className="mt-1.5 text-[13px] leading-[19px] tracking-[-0.01em] text-[var(--ub-text-on-brand-secondary)]">
          {step === 1
            ? '연령 확인·동의·출석 교회만 고르면 1단계는 끝나요. 2단계에서 선택 정보를 더할 수 있어요.'
            : '하위 부서는 나중에 입력해도 돼요. 직업을 고르면 가입 승인을 요청할 수 있어요.'}
        </p>
      </header>

      {step === 1 && (
        <>
          {/* Verified age (dynamic KST reference year from PR #44) */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--ub-glass-tile-selected-border)] bg-[var(--ub-surface-brand-soft)] px-3 text-[12.5px] font-bold tracking-[-0.015em] text-[var(--ub-color-brand-label)]">
              <AgeCheckGlyph />
              {referenceYear}년도 기준 {referenceAge}세 확인됨
            </span>
            <span className="text-[11px] tracking-[-0.01em] text-[var(--ub-text-on-brand-tertiary)]">
              Google 계정 연령 확인 완료
            </span>
          </div>

          {/* Church search */}
          <div className="mt-3.5 flex items-center justify-between px-1">
            <span className="text-[12.5px] font-bold tracking-[-0.01em] text-[var(--ub-text-secondary)]">
              출석 교회
            </span>
            <span className="text-[11px] tracking-[-0.01em] text-[var(--ub-text-tertiary)]">
              지도에서 선택해요
            </span>
          </div>

          <form onSubmit={searchForChurch} className="mt-1.5 flex gap-2">
            <div className="relative min-w-0 flex-1">
              <SearchIcon />
              <input
                aria-label="출석 교회 검색"
                value={churchQuery}
                onChange={(event) => setChurchQuery(event.target.value)}
                placeholder="예: 홍대 새중앙교회"
                enterKeyHint="search"
                maxLength={50}
                className="h-12 w-full rounded-[15px] border border-[var(--ub-control-border)] bg-[var(--ub-surface-input)] pl-9 pr-3 text-[16px] font-semibold text-[var(--ub-text-primary)] outline-none placeholder:font-normal placeholder:text-[var(--ub-text-tertiary)] focus:border-[var(--ub-color-brand)]"
              />
            </div>
            <button
              type="submit"
              disabled={isSearching}
              className="h-12 shrink-0 rounded-[15px] border border-[var(--ub-glass-tile-selected-border)] bg-[var(--ub-surface-brand-soft)] px-4 text-[14px] font-bold text-[var(--ub-color-brand-label)] disabled:opacity-50"
            >
              {isSearching ? '검색 중' : '검색'}
            </button>
          </form>

          {churchResults.length > 0 && (
            <div className="ub-reading-surface mt-2 overflow-hidden rounded-[18px] p-0">
              {churchResults.map((church) => {
                const selected = selectedChurch?.id === church.id
                return (
                  <button
                    key={church.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setSelectedChurch(church)
                      setError('')
                    }}
                    className={`flex w-full items-center gap-2.5 border-b border-[var(--ub-separator)] px-3 py-2.5 text-left last:border-b-0 ${
                      selected ? 'bg-[var(--ub-surface-brand-soft)]' : ''
                    }`}
                  >
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block truncate text-[14px] font-bold tracking-[-0.02em] ${
                          selected
                            ? 'text-[var(--ub-color-brand-label)]'
                            : 'text-[var(--ub-text-primary)]'
                        }`}
                      >
                        {church.name}
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-[var(--ub-text-tertiary)]">
                        {church.roadAddress || church.address}
                      </span>
                    </span>
                    {selected && (
                      <span className="shrink-0 text-[10.5px] font-bold text-[var(--ub-color-brand-label)]">
                        선택됨
                      </span>
                    )}
                    <CheckCircle checked={selected} size="sm" />
                  </button>
                )
              })}
            </div>
          )}

          {noResults && (
            <p className="mt-2 px-1 text-[11.5px] leading-[16px] tracking-[-0.01em] text-[var(--ub-text-secondary)]">
              검색 결과가 없어요. 지역명과 교회 이름을 함께 입력해보세요 (예: 홍대 감리교회)
            </p>
          )}

          <div className="mt-1.5 flex items-center justify-between px-1 text-[12px] text-[var(--ub-text-tertiary)]">
            <span>찾는 교회가 없나요?</span>
            <button
              type="button"
              onClick={openChurchRequest}
              aria-expanded={requestOpen}
              aria-controls="church-request-panel"
              className="min-h-[32px] px-1 text-[12px] font-bold text-[var(--ub-color-brand-label)]"
            >
              직접 입력 요청 ›
            </button>
          </div>

          {requestOpen && (
            <section
              id="church-request-panel"
              className="mt-1 rounded-[18px] border border-[var(--ub-glass-tile-selected-border)] bg-[var(--ub-surface-input)] p-3.5"
            >
              <p className="text-[13px] font-bold tracking-[-0.02em] text-[var(--ub-text-primary)]">
                교회 직접 입력 요청
              </p>
              <p className="mt-1 text-[11.5px] leading-[16px] tracking-[-0.01em] text-[var(--ub-text-secondary)]">
                지도에 없는 교회라면 교회 이름과 지역을 알려주세요. 운영자가 확인 후 직접 안내드려요.
              </p>

              {requestStatus === 'sent' ? (
                <p
                  role="status"
                  className="mt-3 rounded-[12px] border border-[var(--ub-glass-tile-selected-border)] bg-[var(--ub-surface-brand-soft)] px-3 py-2.5 text-[12px] font-semibold leading-[17px] text-[var(--ub-color-brand-label)]"
                >
                  {requestMessage}
                </p>
              ) : (
                <form onSubmit={submitChurchRequest} className="mt-2.5 flex gap-2">
                  <input
                    aria-label="직접 입력할 교회 이름과 지역"
                    value={requestQuery}
                    onChange={(event) => setRequestQuery(event.target.value)}
                    maxLength={CHURCH_REQUEST_QUERY_MAX}
                    placeholder="예: 홍대 새중앙교회"
                    className="min-h-[44px] min-w-0 flex-1 rounded-[13px] border border-[var(--ub-control-border)] bg-[var(--ub-surface-card-strong)] px-3 text-[16px] text-[var(--ub-text-primary)] outline-none placeholder:font-normal placeholder:text-[var(--ub-text-tertiary)] focus:border-[var(--ub-color-brand)]"
                  />
                  <button
                    type="submit"
                    disabled={requestStatus === 'sending'}
                    className="min-h-[44px] shrink-0 rounded-[13px] bg-[var(--ub-color-brand)] px-3.5 text-[13px] font-bold text-[var(--ub-color-brand-ink)] disabled:opacity-50"
                  >
                    {requestStatus === 'sending' ? '요청 중' : '요청'}
                  </button>
                </form>
              )}

              {requestStatus === 'error' && requestMessage && (
                <p
                  role="alert"
                  className="mt-2 text-[11.5px] leading-[16px] text-[var(--ub-danger-text)]"
                >
                  {requestMessage}
                </p>
              )}
            </section>
          )}

          {/* Required church info consent */}
          <div className="mt-3 rounded-[16px] border border-[var(--ub-glass-border)] bg-[var(--ub-surface-input)] px-3 py-2.5">
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={consented}
                onChange={(event) => {
                  setConsented(event.target.checked)
                  setError('')
                }}
                className="sr-only"
              />
              <CheckCircle checked={consented} className="mt-px" />
              <span className="min-w-0 flex-1 text-[13px] font-bold leading-[18px] tracking-[-0.02em] text-[var(--ub-text-primary)]">
                종교·교회 정보 수집 및 이용에 동의합니다.{' '}
                <span className="text-[var(--ub-color-brand-label)]">(필수)</span>
              </span>
            </label>

            <button
              type="button"
              onClick={() => setShowConsentDetails((previous) => !previous)}
              aria-expanded={showConsentDetails}
              aria-controls="church-consent-details"
              className="ml-[34px] mt-0.5 min-h-[26px] text-[11px] font-semibold text-[var(--ub-text-tertiary)]"
            >
              수집 항목 · 이용 목적 · 보유 기간 보기 ›
            </button>

            {showConsentDetails && (
              <dl
                id="church-consent-details"
                className="mt-1.5 space-y-1 rounded-[12px] bg-[var(--ub-surface-muted)] px-3 py-2.5 text-[11.5px] leading-[17px] text-[var(--ub-text-secondary)]"
              >
                <div>
                  <dt className="inline font-bold text-[var(--ub-text-primary)]">수집 항목</dt>
                  <dd className="inline"> · 출석 교회, 교회 주소, 선택 입력한 하위 부서</dd>
                </div>
                <div>
                  <dt className="inline font-bold text-[var(--ub-text-primary)]">이용 목적</dt>
                  <dd className="inline"> · 가입 확인, 중복·사칭 방지, 운영자 승인</dd>
                </div>
                <div>
                  <dt className="inline font-bold text-[var(--ub-text-primary)]">보유 기간</dt>
                  <dd className="inline"> · 회원 탈퇴 또는 동의 철회 시까지</dd>
                </div>
              </dl>
            )}
          </div>

          {/* Privacy reassurance */}
          <p className="mt-2.5 flex items-start gap-2 px-1 text-[11px] leading-[16px] tracking-[-0.01em] text-[var(--ub-text-tertiary)]">
            <LockIcon />
            <span>
              <strong className="font-semibold text-[var(--ub-text-secondary)]">
                게시글·중보 화면에는 소속 교회와 계정이 절대 표시되지 않습니다
              </strong>{' '}
              (신고 접수 건에 한해 운영자 최소 확인)
            </span>
          </p>

          <div className="mt-2 flex items-center gap-2 px-1 text-[11px] leading-[16px] tracking-[-0.01em] text-[var(--ub-text-tertiary)]">
            <span
              aria-hidden="true"
              className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border border-[var(--ub-glass-border)] bg-[var(--ub-surface-muted)] text-[10px] font-bold text-[var(--ub-text-secondary)]"
            >
              2
            </span>
            <p>
              <strong className="font-semibold text-[var(--ub-text-secondary)]">다음 화면</strong>에서
              하위 부서·직업을 고를 수 있어요 <span>· 건너뛰어도 돼요</span>
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-2.5 rounded-[16px] border border-[var(--ub-danger-border)] bg-[var(--ub-danger-soft)] px-3.5 py-2.5 text-[12.5px] leading-[18px] text-[var(--ub-danger-text)]"
            >
              {error}
            </div>
          )}

          <div className="sticky bottom-[calc(12px+env(safe-area-inset-bottom))] z-30 mt-4 rounded-[24px] border border-[var(--ub-glass-border)] bg-[var(--ub-surface-glass)] p-3 shadow-[var(--ub-shadow-glass)] backdrop-blur-2xl">
            <button
              type="button"
              disabled={!canContinue}
              onClick={goToOptionalStep}
              className="flex min-h-[52px] w-full items-center justify-center gap-1.5 rounded-[16px] bg-[var(--ub-color-brand)] px-5 text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ub-color-brand-ink)] shadow-sm active:scale-[0.99] disabled:opacity-40"
            >
              다음 단계 <span aria-hidden="true">→</span>
            </button>
          </div>
        </>
      )}

      {step === 2 && selectedChurch && (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void submitProfile()
          }}
        >
          {/* Optional department */}
          <div className="flex items-center justify-between px-1">
            <label
              htmlFor="church-department"
              className="text-[12.5px] font-bold tracking-[-0.01em] text-[var(--ub-text-secondary)]"
            >
              하위 부서{' '}
              <span className="font-normal text-[var(--ub-text-tertiary)]">(선택)</span>
            </label>
            <span className="text-[11px] tracking-[-0.01em] text-[var(--ub-text-tertiary)]">
              나중에 입력해도 돼요
            </span>
          </div>
          <input
            id="church-department"
            value={churchDepartment}
            onChange={(event) => setChurchDepartment(event.target.value)}
            maxLength={80}
            placeholder="예: 청년부, 대학부, 다윗찬양팀"
            className={`mt-1.5 ${inputClass}`}
          />

          {/* Occupation — 1-tap, still required in Phase 1 because user_profiles.occupation is NOT NULL */}
          <fieldset className="mt-4">
            <legend className="flex w-full items-center justify-between px-1 text-[12.5px] font-bold tracking-[-0.01em] text-[var(--ub-text-secondary)]">
              <span>
                직업 <span className="font-normal text-[var(--ub-text-tertiary)]">(필수)</span>
              </span>
              <span className="text-[11px] font-normal tracking-[-0.01em] text-[var(--ub-text-tertiary)]">
                하나만 골라주세요
              </span>
            </legend>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {(Object.entries(occupationLabels) as [Occupation, string][]).map(([value, label]) => {
                const active = occupation === value
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setOccupation(value)
                      setError('')
                    }}
                    className={`flex min-h-[50px] items-center justify-center gap-1.5 rounded-[15px] border text-[15px] font-semibold transition-colors ${
                      active
                        ? 'border-[var(--ub-glass-tile-selected-border)] bg-[var(--ub-surface-brand-soft)] text-[var(--ub-color-brand-label)]'
                        : 'border-[var(--ub-control-border)] bg-[var(--ub-surface-input)] text-[var(--ub-text-secondary)]'
                    }`}
                  >
                    {active && (
                      <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                        <path
                          d="M3 7.1 5.6 9.7 11 4.3"
                          stroke="currentColor"
                          strokeWidth="2.1"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                    {label}
                  </button>
                )
              })}
            </div>
          </fieldset>

          {/* Compact summary (replaces old step 4) */}
          <section className={`mt-4 ${cardClass}`} aria-label="가입 정보 요약">
            <p className="text-[11px] font-bold uppercase tracking-[0.04em] text-[var(--ub-text-tertiary)]">
              가입 정보 요약
            </p>
            <dl className="mt-2.5 space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <dt className="shrink-0 text-[12px] text-[var(--ub-text-tertiary)]">연령</dt>
                <dd className="text-right text-[13px] font-semibold text-[var(--ub-text-primary)]">
                  {referenceYear}년도 기준 {referenceAge}세
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="shrink-0 text-[12px] text-[var(--ub-text-tertiary)]">출석 교회</dt>
                <dd className="min-w-0 text-right">
                  <span className="block text-[13px] font-semibold text-[var(--ub-text-primary)]">
                    {selectedChurch.name}
                  </span>
                  <span className="mt-0.5 block break-words text-[11px] text-[var(--ub-text-tertiary)]">
                    {selectedChurch.roadAddress || selectedChurch.address}
                  </span>
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="shrink-0 text-[12px] text-[var(--ub-text-tertiary)]">하위 부서</dt>
                <dd className="text-right text-[13px] font-semibold text-[var(--ub-text-primary)]">
                  {churchDepartment.trim() || '입력하지 않음'}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="shrink-0 text-[12px] text-[var(--ub-text-tertiary)]">직업</dt>
                <dd className="text-right text-[13px] font-semibold text-[var(--ub-text-primary)]">
                  {occupation ? occupationLabels[occupation] : '-'}
                </dd>
              </div>
            </dl>
            <p className="mt-3 text-[11.5px] leading-[17px] tracking-[-0.01em] text-[var(--ub-text-tertiary)]">
              가입 승인 요청 후 운영자가 교회 정보와 가입 조건을 확인해요. 승인되면 별도의 재가입
              없이 바로 이용할 수 있어요.
            </p>
          </section>

          {error && (
            <div
              role="alert"
              className="mt-2.5 rounded-[16px] border border-[var(--ub-danger-border)] bg-[var(--ub-danger-soft)] px-3.5 py-2.5 text-[12.5px] leading-[18px] text-[var(--ub-danger-text)]"
            >
              {error}
            </div>
          )}

          <div className="sticky bottom-[calc(12px+env(safe-area-inset-bottom))] z-30 mt-4 flex items-center gap-2 rounded-[24px] border border-[var(--ub-glass-border)] bg-[var(--ub-surface-glass)] p-3 shadow-[var(--ub-shadow-glass)] backdrop-blur-2xl">
            <button
              type="button"
              onClick={() => go(1)}
              className="min-h-[52px] shrink-0 rounded-[16px] border border-[var(--ub-glass-border)] bg-[var(--ub-surface-pressed)] px-4 text-[14px] font-semibold text-[var(--ub-text-secondary)]"
            >
              이전
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex min-h-[52px] flex-1 items-center justify-center rounded-[16px] bg-[var(--ub-color-brand)] px-4 text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ub-color-brand-ink)] shadow-sm active:scale-[0.99] disabled:opacity-50"
            >
              {isSubmitting ? '요청 중…' : '가입 승인 요청'}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
