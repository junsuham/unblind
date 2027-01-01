import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type ProfileRow = {
  user_id?: string
  email?: string
  completed_at?: string | null
  reference_age?: number | null
  birth_date?: string | null
  agreed_at?: string | null
  agreed_version?: string | null
  church_info_consent_at?: string | null
}

type RecordedQuery = {
  table: string
  op: 'select' | 'update' | 'upsert' | 'insert'
  payload?: unknown
  columns?: string
  filters: { op: string; col: string; value: unknown }[]
}

const state = vi.hoisted(() => ({
  calls: [] as RecordedQuery[],
  profiles: [] as ProfileRow[],
  allowedEmails: [] as string[],
  authUsers: [] as { email?: string }[],
  adminEmail: 'admin@example.com' as string | null,
  admin: true,
  authUpdateCalls: [] as { id: string; payload: unknown }[],
  authUpdateError: null as null | { message: string },
  profileUpdateError: null as null | { message: string },
}))

vi.mock('server-only', () => ({}))

vi.mock('@/lib/supabaseAdmin', () => {
  const resolveQuery = (q: RecordedQuery) => {
    if (q.table === 'user_profiles') {
      if (q.op === 'select') {
        const emailFilter = q.filters.find((f) => f.col === 'email')
        const userFilter = q.filters.find((f) => f.col === 'user_id')
        const row = userFilter
          ? state.profiles.find((p) => p.user_id === userFilter.value) ?? null
          : state.profiles.find(
              (p) =>
                p.email?.toLowerCase() ===
                String(emailFilter?.value ?? '').toLowerCase()
            ) ?? null
        return { data: row ? { ...row } : null, error: null }
      }
      if (q.op === 'update') {
        if (state.profileUpdateError) {
          return { data: null, error: state.profileUpdateError }
        }
        const userFilter = q.filters.find((f) => f.col === 'user_id')
        for (const profile of state.profiles) {
          if (profile.user_id === userFilter?.value) {
            Object.assign(profile, q.payload as object)
          }
        }
        return { data: null, error: null }
      }
    }

    if (q.table === 'allowed_users') {
      if (q.op === 'select') {
        return {
          data: state.allowedEmails.map((email) => ({ email })),
          error: null,
        }
      }
      return { data: null, error: null }
    }

    return { data: null, error: null }
  }

  const build = (table: string) => {
    const q: RecordedQuery = { table, op: 'select', filters: [] }
    const builder: Record<string, unknown> = {
      select: (columns?: string) => {
        q.columns = columns
        return builder
      },
      update: (payload: unknown) => {
        q.op = 'update'
        q.payload = payload
        return builder
      },
      upsert: (payload: unknown) => {
        q.op = 'upsert'
        q.payload = payload
        return builder
      },
      insert: (payload: unknown) => {
        q.op = 'insert'
        q.payload = payload
        return builder
      },
      eq: (col: string, value: unknown) => {
        q.filters.push({ op: 'eq', col, value })
        return builder
      },
      ilike: (col: string, value: unknown) => {
        q.filters.push({ op: 'ilike', col, value })
        return builder
      },
      returns: () => builder,
      maybeSingle: () => {
        state.calls.push(q)
        return Promise.resolve(resolveQuery(q))
      },
      then: (
        onFulfilled?: (value: unknown) => unknown,
        onRejected?: (reason: unknown) => unknown
      ) => {
        state.calls.push(q)
        return Promise.resolve(resolveQuery(q)).then(onFulfilled, onRejected)
      },
    }

    return builder
  }

  return {
    supabaseAdmin: {
      from: (table: string) => build(table),
      auth: {
        admin: {
          updateUserById: async (id: string, payload: unknown) => {
            state.authUpdateCalls.push({ id, payload })
            return { error: state.authUpdateError }
          },
        },
      },
    },
  }
})

vi.mock('@/lib/adminAuth', () => ({ isAdminRequest: async () => state.admin }))
vi.mock('@/lib/adminUsers', () => ({
  listAllAuthUsers: async () => ({ users: state.authUsers, error: null }),
}))
vi.mock('@/lib/requestUser', () => ({
  getRequestUser: async () =>
    state.adminEmail ? { id: 'admin-1', email: state.adminEmail } : null,
}))

import { POST } from '../src/app/api/admin/users/route'
import {
  backfillVerifiedSocialAge,
  verifyAndStoreSocialAge,
} from '../src/lib/socialAge'
import {
  canOverrideAgeUnverified,
  getMinimumAgeMessage,
  getProfileApprovalBlockReasons,
  getProfileReferenceYear,
  isEligibleReferenceAge,
  PROFILE_APPROVAL_BLOCK_REASON_LABELS,
} from '../src/lib/profile'

const baseProfile: ProfileRow = {
  user_id: 'target-user',
  email: 'target@example.com',
  completed_at: '2027-01-01T00:00:00.000Z',
  church_info_consent_at: '2027-01-01T00:00:00.000Z',
  agreed_at: '2027-01-01T00:00:00.000Z',
  agreed_version: 'beta-agreement-2026-07-07-v1',
  birth_date: '1990-05-18',
  reference_age: 37,
}

beforeEach(() => {
  state.calls.length = 0
  state.profiles.length = 0
  state.allowedEmails.length = 0
  state.authUsers.length = 0
  state.adminEmail = 'admin@example.com'
  state.admin = true
  state.authUpdateCalls.length = 0
  state.authUpdateError = null
  state.profileUpdateError = null
})

function adminPost(body: unknown) {
  const email = typeof (body as { email?: unknown })?.email === 'string'
    ? (body as { email: string }).email
    : ''
  return POST(
    new NextRequest('https://app.example/api/admin/users', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-unblind-target-email': email,
      },
      body: JSON.stringify(body),
    })
  )
}

function mutations() {
  return state.calls.filter(
    (call) =>
      call.table !== 'user_profiles' &&
      call.op !== 'select'
  )
}

function allowedWrites() {
  return state.calls.filter(
    (call) => call.table === 'allowed_users' && call.op !== 'select'
  )
}

function auditInserts() {
  return state.calls.filter(
    (call) => call.table === 'admin_user_actions' && call.op === 'insert'
  )
}

describe('adult-only age policy (20+, no 59 upper limit)', () => {
  it('accepts adults 20 and older, including 60+, and rejects 19 and under', () => {
    for (const age of [20, 25, 59, 60, 70, 100, 130]) {
      expect(isEligibleReferenceAge(age), `age ${age}`).toBe(true)
    }
    for (const age of [19, 18, 0, -1, 131]) {
      expect(isEligibleReferenceAge(age), `age ${age}`).toBe(false)
    }
    expect(isEligibleReferenceAge(null)).toBe(false)
    expect(isEligibleReferenceAge(undefined)).toBe(false)
    expect(isEligibleReferenceAge(Number.NaN)).toBe(false)
    expect(isEligibleReferenceAge(20.5)).toBe(false)
  })

  it('uses the adult-only signup message', () => {
    expect(getMinimumAgeMessage(2027)).toBe('2027년도 기준 20세 이상만 가입할 수 있습니다.')
    expect(getMinimumAgeMessage(2027)).not.toContain('59')
  })

  it('classifies approval block reasons with specific codes', () => {
    expect(getProfileApprovalBlockReasons(null)).toEqual([
      'PROFILE_INCOMPLETE',
      'CHURCH_CONSENT_MISSING',
      'AGE_UNVERIFIED',
    ])
    expect(
      getProfileApprovalBlockReasons({ ...baseProfile, reference_age: null })
    ).toEqual(['AGE_UNVERIFIED'])
    expect(
      getProfileApprovalBlockReasons({ ...baseProfile, reference_age: 19 })
    ).toEqual(['UNDERAGE'])
    expect(
      getProfileApprovalBlockReasons({ ...baseProfile, reference_age: 60 })
    ).toEqual([])
    expect(
      getProfileApprovalBlockReasons({
        ...baseProfile,
        completed_at: null,
        church_info_consent_at: null,
        reference_age: null,
      })
    ).toEqual(['PROFILE_INCOMPLETE', 'CHURCH_CONSENT_MISSING', 'AGE_UNVERIFIED'])
    expect(PROFILE_APPROVAL_BLOCK_REASON_LABELS).toMatchObject({
      PROFILE_INCOMPLETE: '프로필 미입력',
      CHURCH_CONSENT_MISSING: '교회 정보 동의 없음',
      AGE_UNVERIFIED: '연령 미확인',
      UNDERAGE: '20세 미만',
    })
  })

  it('allows the age-unverified override only when a NULL age is the sole blocker', () => {
    expect(
      canOverrideAgeUnverified({ ...baseProfile, reference_age: null })
    ).toBe(true)
    expect(
      canOverrideAgeUnverified({ ...baseProfile, reference_age: 19 })
    ).toBe(false)
    expect(
      canOverrideAgeUnverified({ ...baseProfile, reference_age: 60 })
    ).toBe(false)
    expect(
      canOverrideAgeUnverified({
        ...baseProfile,
        completed_at: null,
        reference_age: null,
      })
    ).toBe(false)
    expect(
      canOverrideAgeUnverified({
        ...baseProfile,
        church_info_consent_at: null,
        reference_age: null,
      })
    ).toBe(false)
    expect(
      canOverrideAgeUnverified({ ...baseProfile, reference_age: 500 })
    ).toBe(false)
    expect(canOverrideAgeUnverified(null)).toBe(false)
  })
})

describe('Google re-login backfills user_profiles reference_age / birth_date', () => {
  it('fills NULL reference_age and birth_date without touching other fields', async () => {
    state.profiles.push({
      user_id: 'user-1',
      email: 'user@example.com',
      reference_age: null,
      birth_date: null,
      completed_at: '2026-12-01T00:00:00.000Z',
      church_info_consent_at: '2026-12-01T00:00:00.000Z',
    })

    const updated = await backfillVerifiedSocialAge('user-1', {
      birthDate: '1990-05-18',
      referenceAge: 37,
    })

    expect(updated).toBe(true)
    expect(state.profiles[0]).toMatchObject({
      reference_age: 37,
      birth_date: '1990-05-18',
      completed_at: '2026-12-01T00:00:00.000Z',
    })
    const update = state.calls.find(
      (call) => call.table === 'user_profiles' && call.op === 'update'
    )
    expect(update?.payload).toMatchObject({
      reference_age: 37,
      birth_date: '1990-05-18',
    })
    expect(update?.filters).toEqual([
      { op: 'eq', col: 'user_id', value: 'user-1' },
    ])
  })

  it('never overwrites an existing valid reference_age or birth_date', async () => {
    state.profiles.push({
      user_id: 'user-1',
      reference_age: 29,
      birth_date: '1997-03-02',
    })

    await expect(
      backfillVerifiedSocialAge('user-1', {
        birthDate: '1990-05-18',
        referenceAge: 37,
      })
    ).resolves.toBe(false)

    expect(state.profiles[0]).toMatchObject({
      reference_age: 29,
      birth_date: '1997-03-02',
    })
    expect(
      state.calls.some(
        (call) => call.table === 'user_profiles' && call.op === 'update'
      )
    ).toBe(false)
  })

  it('fills only the missing field when one of them already exists', async () => {
    state.profiles.push({
      user_id: 'user-1',
      reference_age: 29,
      birth_date: null,
    })

    await expect(
      backfillVerifiedSocialAge('user-1', {
        birthDate: '1997-03-02',
        referenceAge: 30,
      })
    ).resolves.toBe(true)

    const update = state.calls.find(
      (call) => call.table === 'user_profiles' && call.op === 'update'
    )
    expect(update?.payload).toMatchObject({ birth_date: '1997-03-02' })
    expect(update?.payload).not.toHaveProperty('reference_age')
  })

  it('refuses to sync when the verified age is under 20', async () => {
    state.profiles.push({
      user_id: 'user-1',
      reference_age: null,
      birth_date: null,
    })

    await expect(
      backfillVerifiedSocialAge('user-1', {
        birthDate: '2008-01-01',
        referenceAge: 19,
      })
    ).resolves.toBe(false)

    expect(state.profiles[0]).toMatchObject({
      reference_age: null,
      birth_date: null,
    })
    expect(mutations()).toHaveLength(0)
  })

  it('does nothing when no user_profiles row exists yet', async () => {
    await expect(
      backfillVerifiedSocialAge('user-1', {
        birthDate: '1990-05-18',
        referenceAge: 37,
      })
    ).resolves.toBe(false)
    expect(mutations()).toHaveLength(0)
  })
})

describe('verifyAndStoreSocialAge on Google re-login', () => {
  const refYear = getProfileReferenceYear()
  const adultBirthYear = refYear - 30

  function mockGoogleBirthday(year: number) {
    return vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        birthdays: [
          {
            metadata: { primary: true },
            date: { year, month: 5, day: 18 },
          },
        ],
      }),
    } as Response)
  }

  const googleUser = {
    id: 'user-1',
    app_metadata: { provider: 'google' },
  } as never

  it('stores the verified age in app_metadata and backfills a NULL profile row', async () => {
    mockGoogleBirthday(adultBirthYear)
    state.profiles.push({
      user_id: 'user-1',
      reference_age: null,
      birth_date: null,
    })

    const verified = await verifyAndStoreSocialAge(googleUser, 'provider-token')

    expect(verified.referenceAge).toBe(30)
    expect(verified.birthDate).toBe(`${adultBirthYear}-05-18`)
    expect(state.authUpdateCalls).toHaveLength(1)
    expect(state.authUpdateCalls[0].payload).toMatchObject({
      app_metadata: {
        provider: 'google',
        social_birth_date: `${adultBirthYear}-05-18`,
        social_reference_age: 30,
        social_age_provider: 'google',
      },
    })
    expect(state.profiles[0]).toMatchObject({
      reference_age: 30,
      birth_date: `${adultBirthYear}-05-18`,
    })
  })

  it('allows 60+ Google accounts now that the 59 upper limit is removed', async () => {
    mockGoogleBirthday(refYear - 65)
    state.profiles.push({
      user_id: 'user-1',
      reference_age: 60,
      birth_date: `${refYear - 65}-05-18`,
    })

    const verified = await verifyAndStoreSocialAge(googleUser, 'provider-token')

    expect(verified.referenceAge).toBe(65)
    expect(state.authUpdateCalls).toHaveLength(1)
  })

  it('rejects a 19-year-old with the 20+ message and writes nothing', async () => {
    mockGoogleBirthday(refYear - 19)
    state.profiles.push({
      user_id: 'user-1',
      reference_age: null,
      birth_date: null,
    })

    await expect(
      verifyAndStoreSocialAge(googleUser, 'provider-token')
    ).rejects.toMatchObject({
      code: 'AGE_RESTRICTED',
      message: getMinimumAgeMessage(refYear),
    })
    expect(state.authUpdateCalls).toHaveLength(0)
    expect(mutations()).toHaveLength(0)
  })

  it('still finishes login if the profile backfill fails and logs the failure', async () => {
    mockGoogleBirthday(adultBirthYear)
    state.profiles.push({
      user_id: 'user-1',
      reference_age: null,
      birth_date: null,
    })
    state.profileUpdateError = { message: 'temporary db error' }
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined)

    await expect(
      verifyAndStoreSocialAge(googleUser, 'provider-token')
    ).resolves.toMatchObject({ referenceAge: 30 })
    expect(consoleError).toHaveBeenCalledWith(
      'Social age profile backfill failed:',
      'temporary db error'
    )
  })
})

describe('POST /api/admin/users — approval reasons and age-unverified override', () => {
  beforeEach(() => {
    state.authUsers = [{ email: 'target@example.com' }]
  })

  it('approves a 60-year-old adult normally without the removed 59 cap', async () => {
    state.profiles.push({ ...baseProfile, reference_age: 60 })

    const response = await adminPost({
      action: 'add',
      email: 'target@example.com',
      memo: '성인 확인',
    })
    const json = await response.json()

    expect(response.status).toBe(200)
    expect(json).toMatchObject({ ok: true })
    expect(allowedWrites()).toHaveLength(1)
    expect(allowedWrites()[0].payload).toMatchObject({
      status: 'active',
      memo: '성인 확인',
      agreed_at: baseProfile.agreed_at,
    })
    expect(auditInserts()).toHaveLength(1)
    expect(auditInserts()[0].payload).toMatchObject({
      action_type: 'add',
      email: 'target@example.com',
      memo: '성인 확인',
      admin_email: 'admin@example.com',
    })
  })

  it('approves AGE_UNVERIFIED with overrideAgeUnverified + memo and records the exception in the audit memo', async () => {
    state.profiles.push({
      ...baseProfile,
      reference_age: null,
      birth_date: null,
    })

    const response = await adminPost({
      action: 'add',
      email: 'target@example.com',
      memo: '오프라인에서 본인 확인 완료',
      overrideAgeUnverified: true,
    })
    const json = await response.json()

    expect(response.status).toBe(200)
    expect(json).toMatchObject({ ok: true })
    expect(allowedWrites()).toHaveLength(1)
    expect(allowedWrites()[0].payload).toMatchObject({
      status: 'active',
      memo: '[연령 미확인 예외 승인] 오프라인에서 본인 확인 완료',
    })
    expect(auditInserts()).toHaveLength(1)
    expect(auditInserts()[0].payload).toMatchObject({
      action_type: 'add',
      email: 'target@example.com',
      memo: '[연령 미확인 예외 승인] 오프라인에서 본인 확인 완료',
      admin_email: 'admin@example.com',
    })
  })

  it('accepts the allow_unverified_age alias for the override flag', async () => {
    state.profiles.push({ ...baseProfile, reference_age: null })

    const response = await adminPost({
      action: 'add',
      email: 'target@example.com',
      memo: '사역자 확인',
      allow_unverified_age: true,
    })

    expect(response.status).toBe(200)
    expect(auditInserts()[0].payload).toMatchObject({
      action_type: 'add',
      memo: '[연령 미확인 예외 승인] 사역자 확인',
    })
  })

  it('rejects the override when the memo is missing or blank', async () => {
    state.profiles.push({ ...baseProfile, reference_age: null })

    for (const memo of [undefined, '', '   ']) {
      const response = await adminPost({
        action: 'add',
        email: 'target@example.com',
        memo,
        overrideAgeUnverified: true,
      })
      const json = await response.json()

      expect(response.status, `memo ${JSON.stringify(memo)}`).toBe(400)
      expect(json.code).toBe('OVERRIDE_MEMO_REQUIRED')
      expect(json.error).toContain('사유')
    }

    expect(allowedWrites()).toHaveLength(0)
    expect(auditInserts()).toHaveLength(0)
  })

  it('never lets an underage (reference_age < 20) account through, even with override + memo', async () => {
    state.profiles.push({ ...baseProfile, reference_age: 19 })

    const overrideResponse = await adminPost({
      action: 'add',
      email: 'target@example.com',
      memo: '부모 동의 있음',
      overrideAgeUnverified: true,
    })
    const overrideJson = await overrideResponse.json()

    expect(overrideResponse.status).toBe(400)
    expect(overrideJson.code).toBe('UNDERAGE_OVERRIDE_FORBIDDEN')
    expect(overrideJson.reasons).toEqual(['UNDERAGE'])
    expect(overrideJson.error).toContain('20세 미만')

    const normalResponse = await adminPost({
      action: 'add',
      email: 'target@example.com',
      memo: '일반 승인 시도',
    })
    const normalJson = await normalResponse.json()

    expect(normalResponse.status).toBe(400)
    expect(normalJson.code).toBe('APPROVAL_BLOCKED')
    expect(normalJson.reasons).toEqual(['UNDERAGE'])

    expect(allowedWrites()).toHaveLength(0)
    expect(auditInserts()).toHaveLength(0)
  })

  it('rejects AGE_UNVERIFIED without the override flag and tells the admin to use exception approval', async () => {
    state.profiles.push({ ...baseProfile, reference_age: null })

    const response = await adminPost({
      action: 'add',
      email: 'target@example.com',
      memo: '메모만 있음',
    })
    const json = await response.json()

    expect(response.status).toBe(400)
    expect(json.code).toBe('APPROVAL_BLOCKED')
    expect(json.reasons).toEqual(['AGE_UNVERIFIED'])
    expect(json.error).toContain('예외 승인')
    expect(allowedWrites()).toHaveLength(0)
    expect(auditInserts()).toHaveLength(0)
  })

  it('does not allow the override while PROFILE_INCOMPLETE or CHURCH_CONSENT_MISSING remains', async () => {
    state.profiles.push({
      ...baseProfile,
      completed_at: null,
      reference_age: null,
    })

    const incompleteResponse = await adminPost({
      action: 'add',
      email: 'target@example.com',
      memo: '프로필 없음',
      overrideAgeUnverified: true,
    })
    const incompleteJson = await incompleteResponse.json()

    expect(incompleteResponse.status).toBe(400)
    expect(incompleteJson.code).toBe('OVERRIDE_NOT_ALLOWED')
    expect(incompleteJson.reasons).toEqual([
      'PROFILE_INCOMPLETE',
      'AGE_UNVERIFIED',
    ])

    state.profiles.length = 0
    state.profiles.push({
      ...baseProfile,
      church_info_consent_at: null,
      reference_age: null,
    })

    const consentResponse = await adminPost({
      action: 'add',
      email: 'target@example.com',
      memo: '동의 없음',
      overrideAgeUnverified: true,
    })
    const consentJson = await consentResponse.json()

    expect(consentResponse.status).toBe(400)
    expect(consentJson.code).toBe('OVERRIDE_NOT_ALLOWED')
    expect(consentJson.reasons).toEqual([
      'CHURCH_CONSENT_MISSING',
      'AGE_UNVERIFIED',
    ])

    expect(allowedWrites()).toHaveLength(0)
    expect(auditInserts()).toHaveLength(0)
  })

  it('rejects an override request for an account whose age is already verified', async () => {
    state.profiles.push({ ...baseProfile, reference_age: 29 })

    const response = await adminPost({
      action: 'add',
      email: 'target@example.com',
      memo: '필요 없음',
      overrideAgeUnverified: true,
    })
    const json = await response.json()

    expect(response.status).toBe(400)
    expect(json.code).toBe('OVERRIDE_NOT_APPLICABLE')
    expect(allowedWrites()).toHaveLength(0)
  })

  it('keeps pre-registering an email that has not signed up yet', async () => {
    state.authUsers = []

    const response = await adminPost({
      action: 'add',
      email: 'new@example.com',
      memo: '사전 등록',
    })

    expect(response.status).toBe(200)
    expect(allowedWrites()).toHaveLength(1)
    expect(allowedWrites()[0].payload).toMatchObject({
      email: 'new@example.com',
      status: 'active',
      memo: '사전 등록',
    })
    expect(auditInserts()).toHaveLength(1)
  })
})

describe('adult-only / override source and migration guards', () => {
  const read = (path: string) =>
    readFileSync(new URL(path, import.meta.url), 'utf8')

  it('removes the 59 cap from every app gate and avoids the profile-setup redirect loop', () => {
    const betaAuth = read('../src/lib/betaAuth.ts')
    const communityUser = read('../src/lib/communityRequestUser.ts')
    const profileSetupPage = read('../src/app/profile/setup/page.tsx')
    const adminRoute = read('../src/app/api/admin/users/route.ts')

    expect(betaAuth).not.toContain('> 59')
    expect(betaAuth).toContain('isEligibleReferenceAge(profile.reference_age)')
    expect(communityUser).not.toContain('> 59')
    expect(communityUser).toContain('isEligibleReferenceAge(profile.reference_age)')
    expect(profileSetupPage).not.toContain('<= 59')
    // A completed profile with NULL reference_age stays on /profile/setup and
    // re-verifies instead of redirecting to '/' forever.
    expect(profileSetupPage).toContain(
      'isEligibleReferenceAge(profile.reference_age ?? null)'
    )
    expect(adminRoute).not.toContain('> 59')
    expect(adminRoute).toContain('overrideAgeUnverified')
    expect(adminRoute).toContain('allow_unverified_age')
  })

  it('exposes a badge + inline exception-approval dialog without JS confirm/prompt for the override flow', () => {
    const adminPage = read('../src/app/admin/users/page.tsx')
    const userRows = read('../src/app/admin/users/UserRows.tsx')
    const buttons = read('../src/app/admin/users/AdminUserActionButtons.tsx')

    expect(adminPage).toContain('getProfileApprovalBlockReasons(profile ?? null)')
    expect(adminPage).toContain('canOverrideAgeUnverified(profile ?? null)')
    expect(userRows).toContain('PROFILE_APPROVAL_BLOCK_REASON_LABELS[reason]')
    expect(userRows).toContain('aria-label="승인 차단 사유"')
    expect(userRows).toContain('canOverrideAge={user.canOverrideAge}')

    expect(buttons).toContain('role="dialog"')
    expect(buttons).toContain('연령 미확인 예외 승인')
    expect(buttons).toContain('overrideAgeUnverified: true')
    expect(buttons).toContain('예외 승인')

    const overrideHandler = buttons.slice(
      buttons.indexOf('async function submitAgeOverride'),
      buttons.indexOf('async function runAction')
    )
    expect(overrideHandler.length).toBeGreaterThan(100)
    expect(overrideHandler).not.toMatch(/window\.(confirm|prompt|alert)/)
  })

  it('confirms the DB CHECK constraint and ships the function-only age-gate migration', () => {
    const userProfilesMigration = read(
      '../supabase/migrations/20260714062000_add_user_profiles.sql'
    )
    expect(userProfilesMigration).toContain(
      'reference_age integer not null check (reference_age between 0 and 130)'
    )
    expect(userProfilesMigration).not.toMatch(/reference_age[^\n]*<=\s*59/)

    const auditMigration = read(
      '../supabase/migrations/20261125070000_allow_church_dashboard_audit_actions.sql'
    )
    // The audit CHECK already allows 'add', so the override is recorded in memo.
    expect(auditMigration).toContain("'add'")

    const adultMigration = read(
      '../supabase/migrations/20270101090000_adult_only_age_gate.sql'
    )
    expect(adultMigration).toContain('reference_age >= 20')
    expect(adultMigration).toContain('reference_age < 20')
    expect(adultMigration).toContain('community_member_is_eligible')
    expect(adultMigration).toContain('set_church_dashboard_access_v2')
  })
})
