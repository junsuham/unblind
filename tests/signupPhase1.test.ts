import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AGREEMENT_CHECKS,
  AGREEMENT_CHECK_COUNT,
  isEveryAgreementChecked,
  toggleAgreementCheck,
  toggleEveryAgreement,
  type AgreementCheckState,
} from '../src/lib/agreementChecks'
import {
  buildChurchRequestMessage,
  canAdvanceToOptionalStep,
  CHURCH_REQUEST_QUERY_MAX,
  normalizeChurchRequestQuery,
  PROFILE_SETUP_STEPS,
} from '../src/lib/profileSetupRules'
import {
  PENDING_PREVIEW_BADGE,
  PENDING_PREVIEW_DISCLAIMER,
  PENDING_PREVIEW_PRAYERS,
} from '../src/lib/pendingPreview'
import { POST } from '../src/app/api/profile/church-request/route'

const { user, guard, from } = vi.hoisted(() => ({
  user: vi.fn(),
  guard: vi.fn(),
  from: vi.fn(),
}))
const insert = vi.fn()

vi.mock('server-only', () => ({}))
vi.mock('@/lib/requestUser', () => ({ getRequestUser: user }))
vi.mock('@/lib/mutationGuard', () => ({ guardMutation: guard }))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: { from } }))

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

const allOn: AgreementCheckState = Object.fromEntries(
  AGREEMENT_CHECKS.map((item) => [item.id, true]),
)

describe('onboarding — 전체 동의 (6항목) derived state', () => {
  it('keeps the six approved promise titles and descriptions verbatim', () => {
    expect(AGREEMENT_CHECK_COUNT).toBe(6)
    expect(AGREEMENT_CHECKS.map((item) => item.title)).toEqual([
      '개인 특정 금지',
      '정죄와 공격 금지',
      '캡처와 외부 공유 금지',
      '악용 금지',
      '위험한 내용 신고',
      '익명성 범위 이해',
    ])
    expect(AGREEMENT_CHECKS.map((item) => item.description)).toEqual([
      '이름, 사역팀, 직책, 연락처, 구체적인 날짜와 장소처럼 누군가를 특정할 수 있는 정보를 적지 않겠습니다.',
      '누군가를 정죄하거나 조롱하거나 공격하지 않고, 고민과 감정을 중심으로 나누겠습니다.',
      '이 공간의 글과 댓글을 캡처하거나 외부로 공유하지 않겠습니다.',
      '이단/사이비 포교, 금전 요구, 성적 접근, 혐오 표현을 하지 않겠습니다.',
      '위험한 글이나 누군가를 해칠 수 있는 내용을 보면 신고하고 운영자의 조치에 협조하겠습니다.',
      '다른 사용자에게는 익명이지만, 신고 처리와 안전한 운영을 위해 운영자가 최소한의 기록을 확인할 수 있음을 이해합니다.',
    ])
  })

  it('turns ON only when every single promise is checked', () => {
    expect(isEveryAgreementChecked({})).toBe(false)
    expect(isEveryAgreementChecked({ privacy: true, noAttack: true })).toBe(false)
    expect(isEveryAgreementChecked({ ...allOn, report: false })).toBe(false)
    expect(isEveryAgreementChecked(allOn)).toBe(true)
  })

  it('전체 동의 toggle checks all six, then clears all six', () => {
    const checked = toggleEveryAgreement({})
    expect(Object.keys(checked)).toHaveLength(6)
    expect(isEveryAgreementChecked(checked)).toBe(true)

    const cleared = toggleEveryAgreement(checked)
    expect(cleared).toEqual({})
    expect(isEveryAgreementChecked(cleared)).toBe(false)

    // From a partial selection, the master toggle still switches all six ON.
    expect(isEveryAgreementChecked(toggleEveryAgreement({ privacy: true }))).toBe(true)
  })

  it('unchecking one item turns 전체 동의 OFF automatically and re-checking restores it', () => {
    const before = toggleEveryAgreement({})
    const unchecked = toggleAgreementCheck(before, 'privacy')

    expect(isEveryAgreementChecked(unchecked)).toBe(false)
    expect(unchecked.privacy).toBe(false)
    expect(unchecked.report).toBe(true)
    // original state is not mutated
    expect(before.privacy).toBe(true)

    const rechecked = toggleAgreementCheck(unchecked, 'privacy')
    expect(isEveryAgreementChecked(rechecked)).toBe(true)

    // Toggling from the auto-OFF master state switches every item ON again.
    expect(isEveryAgreementChecked(toggleEveryAgreement(unchecked))).toBe(true)
  })
})

describe('signup Phase 1 — two-step setup rules', () => {
  it('compresses the 4-step flow into the 2-step stepper', () => {
    expect([...PROFILE_SETUP_STEPS]).toEqual(['정보 입력', '선택 정보'])
  })

  it('gates step 1 on both a selected church and the required consent', () => {
    expect(canAdvanceToOptionalStep(null, true)).toBe(false)
    expect(canAdvanceToOptionalStep('place-1', false)).toBe(false)
    expect(canAdvanceToOptionalStep(undefined, true)).toBe(false)
    expect(canAdvanceToOptionalStep('place-1', true)).toBe(true)
  })

  it('normalizes direct church-request queries to 2–50 chars', () => {
    expect(normalizeChurchRequestQuery('  홍대   새중앙교회\n')).toBe('홍대 새중앙교회')
    expect(normalizeChurchRequestQuery('가'.repeat(CHURCH_REQUEST_QUERY_MAX))).toHaveLength(50)
    expect(normalizeChurchRequestQuery('가'.repeat(CHURCH_REQUEST_QUERY_MAX + 1))).toBeNull()
    expect(normalizeChurchRequestQuery('가')).toBeNull()
    expect(normalizeChurchRequestQuery('  \n\t ')).toBeNull()
    expect(normalizeChurchRequestQuery(undefined)).toBeNull()
    expect(normalizeChurchRequestQuery(12345)).toBeNull()
    expect(normalizeChurchRequestQuery({ query: '홍대' })).toBeNull()
  })

  it('always builds a support_requests message inside the table CHECK bounds (20–2000)', () => {
    for (const query of ['홍대', '가'.repeat(CHURCH_REQUEST_QUERY_MAX)]) {
      const message = buildChurchRequestMessage(query)
      expect(message.length).toBeGreaterThanOrEqual(20)
      expect(message.length).toBeLessThanOrEqual(2000)
      expect(message).toContain(query)
      expect(message.startsWith('[교회 검색 직접입력 요청] 검색어: ')).toBe(true)
    }
  })
})

describe('/pending static preview', () => {
  it('serves 2–3 curated sample prayers with explicit read-only badges', () => {
    expect(PENDING_PREVIEW_PRAYERS.length).toBeGreaterThanOrEqual(2)
    expect(PENDING_PREVIEW_PRAYERS.length).toBeLessThanOrEqual(3)
    expect(PENDING_PREVIEW_BADGE).toBe('샘플 · 읽기 전용')
    expect(PENDING_PREVIEW_DISCLAIMER).toBe('예시 글 · 실제 사용자 글이 아니에요')

    const ids = new Set(PENDING_PREVIEW_PRAYERS.map((prayer) => prayer.id))
    expect(ids.size).toBe(PENDING_PREVIEW_PRAYERS.length)

    for (const prayer of PENDING_PREVIEW_PRAYERS) {
      expect(prayer.nickname.trim().length).toBeGreaterThan(0)
      expect(prayer.initial.trim().length).toBeGreaterThan(0)
      expect(prayer.when.trim().length).toBeGreaterThan(0)
      expect(prayer.title.trim().length).toBeGreaterThan(0)
      expect(prayer.body.trim().length).toBeGreaterThan(0)
      expect(Number.isInteger(prayer.prayerCount)).toBe(true)
      expect(Number.isInteger(prayer.commentCount)).toBe(true)
    }
  })

  it('contains no real personal data (email, phone, URL or handle patterns)', () => {
    const serialized = JSON.stringify(PENDING_PREVIEW_PRAYERS)
    expect(serialized).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/)
    expect(serialized).not.toMatch(/01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}/)
    expect(serialized).not.toMatch(/https?:\/\//)
    expect(serialized).not.toMatch(/@[A-Za-z0-9_]+\.[A-Za-z]{2,}/)
  })

  it('never queries posts / comments / prayer rows from /pending', () => {
    const pendingPage = read('../src/app/pending/page.tsx')
    const pendingLobby = read('../src/app/pending/PendingLobby.tsx')

    for (const source of [pendingPage, pendingLobby]) {
      expect(source).not.toMatch(/from\(['"](posts|comments|prayers|prayer_[a-z_]+)['"]\)/)
    }
    expect(pendingLobby).not.toContain('supabase')
    expect(pendingLobby).toContain('PENDING_PREVIEW_PRAYERS')
    expect(pendingLobby).toContain('PENDING_PREVIEW_BADGE')
    expect(pendingLobby).toContain('PENDING_PREVIEW_DISCLAIMER')
    expect(pendingLobby).toContain('href="/pray"')
    expect(pendingLobby).toContain('href="/bible-world/2027-verse"')
  })
})

const request = (body: unknown) =>
  new Request('https://app.example/api/profile/church-request', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

beforeEach(() => {
  vi.resetAllMocks()
  user.mockResolvedValue({ id: 'user-1', email: 'User@Example.COM' })
  guard.mockResolvedValue(null)
  from.mockReturnValue({ insert })
  insert.mockResolvedValue({ error: null })
})

describe('POST /api/profile/church-request', () => {
  it('requires a signed-in user with an email before touching rate limits or the table', async () => {
    user.mockResolvedValueOnce(null)
    expect((await POST(request({ query: '홍대 새중앙교회' }))).status).toBe(401)
    user.mockResolvedValueOnce({ id: 'user-1', email: null })
    expect((await POST(request({ query: '홍대 새중앙교회' }))).status).toBe(401)
    expect(guard).not.toHaveBeenCalled()
    expect(from).not.toHaveBeenCalled()
  })

  it('rate-limits by user id at 3 requests per 1800 seconds', async () => {
    await POST(request({ query: '홍대 새중앙교회' }))
    expect(guard).toHaveBeenCalledWith(expect.anything(), {
      bucket: 'church-request',
      identity: 'user-1',
      limit: 3,
      windowSeconds: 1800,
    })
  })

  it('passes through a blocked guard response without inserting', async () => {
    guard.mockResolvedValueOnce(Response.json({ error: '요청이 너무 빠릅니다.' }, { status: 429 }))
    expect((await POST(request({ query: '홍대 새중앙교회' }))).status).toBe(429)
    expect(from).not.toHaveBeenCalled()
  })

  it('rejects missing, too short, too long or non-string queries with 400', async () => {
    for (const body of [{}, { query: undefined }, { query: '' }, { query: '가' }, { query: '가'.repeat(51) }, { query: 123 }, { query: ['홍대'] }, null]) {
      expect((await POST(request(body))).status).toBe(400)
    }
    expect(from).not.toHaveBeenCalled()
  })

  it('inserts into support_requests with category other, source web, and a CHECK-safe message', async () => {
    const response = await POST(request({ query: '  홍대   새중앙교회 ' }))

    expect(response.status).toBe(201)
    expect(await response.json()).toEqual({ ok: true })
    expect(from).toHaveBeenCalledWith('support_requests')
    expect(insert).toHaveBeenCalledTimes(1)

    const payload = insert.mock.calls[0][0]
    expect(payload).toEqual({
      user_id: 'user-1',
      email: 'user@example.com',
      category: 'other',
      message: '[교회 검색 직접입력 요청] 검색어: 홍대 새중앙교회',
      source: 'web',
    })
    expect(payload.message.length).toBeGreaterThanOrEqual(20)
    expect(payload.message.length).toBeLessThanOrEqual(2000)
    expect(Object.keys(payload).sort()).toEqual(['category', 'email', 'message', 'source', 'user_id'])
  })

  it('returns a generic 500 when the insert fails and does not leak the database error', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    insert.mockResolvedValueOnce({ error: { message: 'duplicate key value violates constraint secret' } })

    const response = await POST(request({ query: '홍대 새중앙교회' }))

    expect(response.status).toBe(500)
    expect(await response.text()).not.toContain('secret')
    expect(errorSpy).toHaveBeenCalled()
  })
})

describe('signup Phase 1 source guards', () => {
  const agreementForm = read('../src/app/onboarding/AgreementForm.tsx')
  const onboardingPage = read('../src/app/onboarding/page.tsx')
  const profileForm = read('../src/app/profile/setup/ProfileSetupForm.tsx')
  const profilePage = read('../src/app/profile/setup/page.tsx')
  const pendingPage = read('../src/app/pending/page.tsx')
  const pendingLobby = read('../src/app/pending/PendingLobby.tsx')
  const agreement = read('../src/lib/agreement.ts')

  it('keeps the agreement versions and the mark_beta_agreement RPC untouched', () => {
    expect(agreement).toContain("AGREEMENT_VERSION = 'beta-agreement-2026-07-07-v1'")
    expect(agreement).toContain("CHURCH_INFO_CONSENT_VERSION = 'church-info-consent-2026-09-21-v1'")
    expect(agreementForm).toContain("supabase.rpc('mark_beta_agreement', {")
    expect(agreementForm).toContain('p_agreement_version: AGREEMENT_VERSION')
    expect(agreementForm).toContain("import { AGREEMENT_VERSION } from '@/lib/agreement'")
  })

  it('renders the 전체 동의 switch from derived state and keeps read-only after agreement', () => {
    expect(agreementForm).toContain('const allChecked = isEveryAgreementChecked(checkedItems)')
    expect(agreementForm).toContain('role="switch"')
    expect(agreementForm).toContain('aria-checked={allChecked}')
    expect(agreementForm).toContain('onClick={toggleAll}')
    expect(agreementForm).toContain('setCheckedItems((previous) => toggleEveryAgreement(previous))')
    expect(agreementForm).toContain('toggleAgreementCheck(previous, id)')
    expect(agreementForm).toContain('disabled={alreadyAgreed}')
    expect(agreementForm).toContain('전체 동의')
    expect(agreementForm).toContain('약속에 동의하고 입장하기')
    expect(agreementForm).toContain('AGREEMENT_CHECKS.map')
    expect(onboardingPage).toContain("requireAllowedUser(next)")
  })

  it('profile setup is the 2-step flow with the dynamic KST reference year chip', () => {
    expect(profileForm).toContain('PROFILE_SETUP_STEPS')
    expect(profileForm).toContain('{referenceYear}년도 기준 {referenceAge}세 확인됨')
    expect(profileForm).toContain('Google 계정 연령 확인 완료')
    expect(profileForm).toContain('다음 단계')
    expect(profileForm).toContain('가입 승인 요청')
    expect(profileForm).toContain('하위 부서')
    expect(profileForm).toContain('maxLength={80}')
    expect(profileForm).toContain('나중에 입력해도 돼요')
    expect(profileForm).toContain('종교·교회 정보 수집 및 이용에 동의합니다.')
    expect(profileForm).toContain('수집 항목 · 이용 목적 · 보유 기간 보기')
    expect(profileForm).toContain(
      '게시글·중보 화면에는 소속 교회와 계정이 절대 표시되지 않습니다',
    )
    expect(profileForm).toContain('(신고 접수 건에 한해 운영자 최소 확인)')
    expect(profileForm).toContain('/api/profile/church-request')
    expect(profileForm).toContain('getMissionRoomGatePath(\'/pending\', next)')
    expect(profilePage).toContain('getProfileReferenceYear()')
  })

  it('keeps the exact existing POST /api/profile payload and keeps occupation required in Phase 1', () => {
    expect(profileForm).toContain('churchInfoConsentAccepted: true')
    expect(profileForm).toContain('churchDepartment: churchDepartment.trim()')
    expect(profileForm).toContain('churchPlaceId: selectedChurch.id')
    expect(profileForm).toContain('churchName: selectedChurch.name')
    expect(profileForm).toContain('churchAddress: selectedChurch.roadAddress || selectedChurch.address')
    expect(profileForm).toContain('occupation,')
    expect(profileForm).toContain('if (!occupation)')
    expect(profileForm).not.toContain('type="date"')
  })

  it('does not ship Phase 2 invite-code UI, routes or admin screens in this PR', () => {
    for (const source of [profileForm, profilePage, pendingPage, pendingLobby, onboardingPage]) {
      expect(source).not.toContain('inviteCode')
      expect(source).not.toContain('초대코드')
      expect(source).not.toContain('/join')
      expect(source).not.toContain('/admin/invites')
    }
  })

  it('keeps the blocked screen intact and redirects active accounts away from /pending', () => {
    expect(pendingPage).toContain("if (accessRecord?.status === 'active')")
    expect(pendingPage).toContain("redirect('/')")
    expect(pendingPage).toContain('title="이용 제한"')
    expect(pendingPage).toContain('<NoticeCard title="이용 제한 안내" tone="warning">')
    expect(pendingPage).toContain('차단 해제 후 다시 승인 상태를 확인해주세요.')
    expect(pendingLobby).toContain('운영자 확인 중')
    expect(pendingLobby).toContain('가입 승인 대기 중')
    expect(pendingLobby).toContain('승인 상태 확인')
    expect(pendingLobby).toContain('LogoutButton')
  })

  it('uses theme tokens (no dark-only hardcoded text colors) so light and dark both stay legible', () => {
    for (const source of [agreementForm, profileForm, pendingLobby]) {
      expect(source).not.toMatch(/text-\[#(?:F5F5F7|fff|FFFFFF|9CA6BA|8C97AC)\]/)
      expect(source).not.toMatch(/\btext-white\b/)
      expect(source).toContain('var(--ub-text-primary)')
    }
  })
})
