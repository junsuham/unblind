import 'server-only'

import type { User } from '@supabase/supabase-js'
import {
  getMinimumAgeMessage,
  getProfileReferenceYear,
  getReferenceAge,
  isEligibleReferenceAge,
} from '@/lib/profile'
import { supabaseAdmin } from '@/lib/supabaseAdmin'

type SocialProvider = 'google'

type VerifiedAge = {
  birthDate: string
  referenceAge: number
  provider: SocialProvider
}

export class SocialAgeError extends Error {
  constructor(
    public code:
      | 'AGE_INFORMATION_REQUIRED'
      | 'AGE_RESTRICTED'
      | 'PROVIDER_MISMATCH'
      | 'PROVIDER_REQUEST_FAILED',
    message: string
  ) {
    super(message)
  }
}

function normalizeDate(
  year: number,
  month = 1,
  day = 1,
  referenceYear: number = getProfileReferenceYear()
) {
  const value = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  return getReferenceAge(value, referenceYear) === null ? null : value
}

async function getGoogleAge(
  providerToken: string,
  referenceYear: number = getProfileReferenceYear()
): Promise<VerifiedAge> {
  const response = await fetch(
    'https://people.googleapis.com/v1/people/me?personFields=birthdays',
    { headers: { Authorization: `Bearer ${providerToken}` }, cache: 'no-store' }
  )

  if (!response.ok) {
    throw new SocialAgeError(
      'PROVIDER_REQUEST_FAILED',
      'Google 계정의 생년월일을 확인하지 못했습니다. 생년월일 권한에 동의한 뒤 다시 로그인해주세요.'
    )
  }

  const data = await response.json()
  const birthdays = Array.isArray(data?.birthdays) ? data.birthdays : []
  const birthday =
    birthdays.find((item: { metadata?: { primary?: boolean }; date?: { year?: number } }) =>
      item?.metadata?.primary && Number(item?.date?.year) > 0
    ) ??
    birthdays.find((item: { date?: { year?: number } }) => Number(item?.date?.year) > 0)
  const date = birthday?.date
  const birthDate = normalizeDate(
    Number(date?.year),
    Number(date?.month) || 1,
    Number(date?.day) || 1,
    referenceYear
  )
  const referenceAge = birthDate ? getReferenceAge(birthDate, referenceYear) : null

  if (!birthDate || referenceAge === null) {
    throw new SocialAgeError(
      'AGE_INFORMATION_REQUIRED',
      'Google 계정에서 출생 연도를 제공하지 않아 가입할 수 없습니다. Google 계정의 생년월일 정보를 확인해주세요.'
    )
  }

  return { birthDate, referenceAge, provider: 'google' }
}

export function getVerifiedSocialAge(user: User) {
  const birthDate = user.app_metadata?.social_birth_date
  const referenceAge = Number(user.app_metadata?.social_reference_age)
  const provider = user.app_metadata?.social_age_provider

  if (
    typeof birthDate !== 'string' ||
    !Number.isInteger(referenceAge) ||
    provider !== 'google'
  ) {
    return null
  }

  return { birthDate, referenceAge, provider } as VerifiedAge
}

type VerifiedAgeInput = Pick<VerifiedAge, 'birthDate' | 'referenceAge'>

/**
 * Google 재로그인으로 검증된 연령을 이미 존재하는 user_profiles 행에 자동 backfill한다.
 * - reference_age 또는 birth_date가 비어(NULL/빈 문자열) 있을 때만 그 빈칸을 채운다.
 * - 기존 값(유효한 값이든 아니든)은 절대 덮어쓰지 않는다.
 * - 동기화 대상 나이가 20세 미만이거나 허용 범위를 벗어나면 아무것도 쓰지 않는다.
 * - user_profiles 행이 아직 없으면(첫 가입) 아무것도 하지 않는다.
 */
export async function backfillVerifiedSocialAge(
  userId: string,
  verified: VerifiedAgeInput
): Promise<boolean> {
  if (!isEligibleReferenceAge(verified.referenceAge)) {
    return false
  }

  const { data: profile, error: readError } = await supabaseAdmin
    .from('user_profiles')
    .select('reference_age, birth_date')
    .eq('user_id', userId)
    .maybeSingle<{ reference_age: number | null; birth_date: string | null }>()

  if (readError) throw readError
  if (!profile) return false

  const hasAge = typeof profile.reference_age === 'number'
  const hasBirthDate =
    typeof profile.birth_date === 'string' && profile.birth_date.trim() !== ''

  if (hasAge && hasBirthDate) return false

  const patch: { reference_age?: number; birth_date?: string; updated_at: string } = {
    updated_at: new Date().toISOString(),
  }

  if (!hasAge) patch.reference_age = verified.referenceAge
  if (!hasBirthDate) patch.birth_date = verified.birthDate

  const { error: updateError } = await supabaseAdmin
    .from('user_profiles')
    .update(patch)
    .eq('user_id', userId)

  if (updateError) throw updateError

  return true
}

export async function verifyAndStoreSocialAge(
  user: User,
  providerToken: string
) {
  const provider = user.app_metadata?.provider as SocialProvider | undefined

  if (provider !== 'google') {
    throw new SocialAgeError(
      'PROVIDER_MISMATCH',
      'Google 계정으로 다시 로그인해주세요.'
    )
  }

  const referenceYear = getProfileReferenceYear()
  const verified = await getGoogleAge(providerToken, referenceYear)

  if (!isEligibleReferenceAge(verified.referenceAge)) {
    throw new SocialAgeError(
      'AGE_RESTRICTED',
      getMinimumAgeMessage(referenceYear)
    )
  }

  const { error } = await supabaseAdmin.auth.admin.updateUserById(user.id, {
    app_metadata: {
      ...user.app_metadata,
      social_birth_date: verified.birthDate,
      social_reference_age: verified.referenceAge,
      social_age_provider: verified.provider,
      social_age_verified_at: new Date().toISOString(),
    },
  })

  if (error) throw error

  // 기존 가입자가 reference_age/birth_date 없이 완료한 경우 재로그인 시 채워
  // '/profile/setup' 게이트에 다시 갇히지 않게 한다. 실패해도 앱 메타데이터의
  // 검증 연령은 남아 있으므로 로그인 자체는 막지 않고 서버 로그만 남긴다.
  try {
    await backfillVerifiedSocialAge(user.id, verified)
  } catch (backfillError) {
    const message =
      backfillError instanceof Error
        ? backfillError.message
        : typeof (backfillError as { message?: unknown })?.message === 'string'
          ? (backfillError as { message: string }).message
          : backfillError
    console.error('Social age profile backfill failed:', message)
  }

  return verified
}
