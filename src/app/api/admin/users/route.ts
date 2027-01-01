import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { listAllAuthUsers } from '@/lib/adminUsers'
import { isAdminRequest } from '@/lib/adminAuth'
import { getRequestUser } from '@/lib/requestUser'
import {
  canOverrideAgeUnverified,
  getProfileApprovalBlockReasons,
  isEligibleReferenceAge,
  MIN_PROFILE_AGE,
  PROFILE_APPROVAL_BLOCK_REASON_LABELS,
  type ProfileApprovalBlockReason,
} from '@/lib/profile'

type UserAction =
  | 'add'
  | 'block'
  | 'unblock'
  | 'reset_agreement'
  | 'remove'
  | 'update_memo'

const validActions: UserAction[] = [
  'add',
  'block',
  'unblock',
  'reset_agreement',
  'remove',
  'update_memo',
]

function normalizeEmail(value: unknown) {
  if (typeof value !== 'string') {
    return ''
  }

  return value
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .toLowerCase()
}

function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

function blockedApprovalMessage(reasons: ProfileApprovalBlockReason[]) {
  if (reasons.length === 1 && reasons[0] === 'AGE_UNVERIFIED') {
    return '연령이 확인되지 않은 계정입니다. 연령 미확인 예외 승인으로 사유를 남겨 승인해주세요.'
  }

  if (reasons.includes('UNDERAGE')) {
    return '20세 미만으로 확인된 계정은 승인하거나 예외 승인할 수 없습니다.'
  }

  const labels = reasons
    .map((reason) => PROFILE_APPROVAL_BLOCK_REASON_LABELS[reason])
    .join(', ')

  return `승인할 수 없습니다 (${labels}). 연령 확인, 교회 정보 동의와 가입 정보 입력이 완료된 사용자만 승인할 수 있습니다.`
}

const AGE_OVERRIDE_AUDIT_PREFIX = '[연령 미확인 예외 승인]'

export async function POST(request: NextRequest) {
  if (!(await isAdminRequest(request))) {
    return NextResponse.json(
      { error: '관리자 권한이 없습니다.' },
      { status: 401 }
    )
  }

  const body = await request.json().catch(() => null)

  const action = body?.action as UserAction | undefined
  const email =
    normalizeEmail(body?.email) ||
    normalizeEmail(request.headers.get('x-unblind-target-email'))
  const memo =
    typeof body?.memo === 'string' ? body.memo.trim() : null
  const overrideAgeUnverified =
    body?.overrideAgeUnverified === true || body?.allow_unverified_age === true
  let auditMemo: string | null = memo || null

  if (!action || !validActions.includes(action)) {
    return NextResponse.json(
      { error: '유효하지 않은 작업입니다.' },
      { status: 400 }
    )
  }

  if (!email || !isValidEmail(email)) {
    return NextResponse.json(
      { error: '선택한 사용자의 이메일을 확인할 수 없습니다. 화면을 새로고침한 뒤 다시 시도해주세요.' },
      { status: 400 }
    )
  }

  const { data: allowedRows, error: allowedLookupError } = await supabaseAdmin
    .from('allowed_users')
    .select('email')
    .returns<{ email: string }[]>()

  if (allowedLookupError) {
    return NextResponse.json(
      { error: allowedLookupError.message },
      { status: 500 }
    )
  }

  const storedEmail = allowedRows?.find(
    (row) => normalizeEmail(row.email) === email
  )?.email

  let actionError: { message: string } | null = null

  if (action === 'add') {
    const authResult = await listAllAuthUsers()
    const hasSignedUp = authResult.users.some(
      (user) => user.email?.toLowerCase() === email
    )
    let completedProfile: {
      completed_at: string | null
      reference_age: number | null
      agreed_at: string | null
      agreed_version: string | null
      church_info_consent_at: string | null
    } | null = null
    let ageOverrideApplied = false

    if (hasSignedUp) {
      const { data: profile } = await supabaseAdmin
        .from('user_profiles')
        .select('completed_at, reference_age, agreed_at, agreed_version, church_info_consent_at')
        .ilike('email', email)
        .maybeSingle<{
          completed_at: string | null
          reference_age: number | null
          agreed_at: string | null
          agreed_version: string | null
          church_info_consent_at: string | null
        }>()

      const blockReasons = getProfileApprovalBlockReasons(profile)

      if (overrideAgeUnverified) {
        if (blockReasons.length === 0) {
          return NextResponse.json(
            {
              code: 'OVERRIDE_NOT_APPLICABLE',
              error: '연령 확인이 완료된 계정은 예외 승인이 필요하지 않습니다.',
            },
            { status: 400 }
          )
        }

        // 20세 미만으로 확인된 계정과 다른 차단 사유가 남은 계정은 예외 승인 불가.
        if (!canOverrideAgeUnverified(profile)) {
          const isUnderage =
            typeof profile?.reference_age === 'number' &&
            profile.reference_age < MIN_PROFILE_AGE

          return NextResponse.json(
            {
              code: isUnderage
                ? 'UNDERAGE_OVERRIDE_FORBIDDEN'
                : 'OVERRIDE_NOT_ALLOWED',
              reasons: blockReasons,
              error: isUnderage
                ? '20세 미만으로 확인된 계정은 예외 승인할 수 없습니다.'
                : '연령 미확인만 막힌 계정만 예외 승인할 수 있습니다. 남은 차단 사유를 먼저 해결해주세요.',
            },
            { status: 400 }
          )
        }

        if (!memo) {
          return NextResponse.json(
            {
              code: 'OVERRIDE_MEMO_REQUIRED',
              reasons: blockReasons,
              error: '예외 승인 사유를 메모에 입력해주세요.',
            },
            { status: 400 }
          )
        }

        ageOverrideApplied = true
      } else if (blockReasons.length > 0) {
        return NextResponse.json(
          {
            code: 'APPROVAL_BLOCKED',
            reasons: blockReasons,
            error: blockedApprovalMessage(blockReasons),
          },
          { status: 400 }
        )
      }

      // 연령 미확인 외에는 이유가 없더라도 저장 전 허용 연령 범위를 한 번 더 확인한다.
      if (!isEligibleReferenceAge(profile?.reference_age ?? null) && !ageOverrideApplied) {
        return NextResponse.json(
          {
            code: 'APPROVAL_BLOCKED',
            reasons: ['AGE_UNVERIFIED'] as ProfileApprovalBlockReason[],
            error: blockedApprovalMessage(['AGE_UNVERIFIED']),
          },
          { status: 400 }
        )
      }

      completedProfile = profile
    } else if (overrideAgeUnverified) {
      return NextResponse.json(
        {
          code: 'OVERRIDE_NOT_APPLICABLE',
          error: '가입 전 계정은 연령 확인이 필요하지 않아 예외 승인할 수 없습니다.',
        },
        { status: 400 }
      )
    }

    const request = supabaseAdmin
      .from('allowed_users')

    const storedMemo = ageOverrideApplied
      ? `${AGE_OVERRIDE_AUDIT_PREFIX} ${memo}`
      : memo || null

    if (ageOverrideApplied) {
      auditMemo = storedMemo
    }

    const approvalValues = {
      status: 'active',
      memo: storedMemo,
      ...(completedProfile?.agreed_at
        ? {
            agreed_at: completedProfile.agreed_at,
            agreed_version: completedProfile.agreed_version,
          }
        : {}),
    }

    const { error } = storedEmail
      ? await request
          .update(approvalValues)
          .eq('email', storedEmail)
      : await request.upsert(
          {
            email,
            ...approvalValues,
          },
          {
            onConflict: 'email',
          }
        )

    actionError = error
  }

  if (action === 'block') {
    const request = supabaseAdmin
      .from('allowed_users')

    const { error } = storedEmail
      ? await request.update({ status: 'blocked' }).eq('email', storedEmail)
      : await request.upsert(
          {
            email,
            status: 'blocked',
          },
          {
            onConflict: 'email',
          }
        )

    actionError = error
  }

  if (action === 'unblock') {
    const request = supabaseAdmin
      .from('allowed_users')

    const { error } = storedEmail
      ? await request.update({ status: 'active' }).eq('email', storedEmail)
      : await request.upsert(
          {
            email,
            status: 'active',
          },
          {
            onConflict: 'email',
          }
        )

    actionError = error
  }

  if (action === 'reset_agreement') {
    if (!storedEmail) {
      return NextResponse.json(
        { error: '승인 목록에서 해당 사용자를 찾을 수 없습니다.' },
        { status: 404 }
      )
    }

    const { error } = await supabaseAdmin
      .from('allowed_users')
      .update({
        agreed_at: null,
        agreed_version: null,
      })
      .eq('email', storedEmail)

    const { error: profileAgreementError } = await supabaseAdmin
      .from('user_profiles')
      .update({
        agreed_at: null,
        agreed_version: null,
        updated_at: new Date().toISOString(),
      })
      .ilike('email', email)

    actionError = error ?? profileAgreementError
  }

  if (action === 'remove') {
    if (!storedEmail) {
      return NextResponse.json(
        { error: '이미 승인 목록에서 제거된 사용자입니다.' },
        { status: 404 }
      )
    }

    const { error } = await supabaseAdmin
      .from('allowed_users')
      .delete()
      .eq('email', storedEmail)

    actionError = error
  }

  if (action === 'update_memo') {
    if (!storedEmail) {
      return NextResponse.json(
        { error: '승인 목록에서 해당 사용자를 찾을 수 없습니다.' },
        { status: 404 }
      )
    }

    const { error } = await supabaseAdmin
      .from('allowed_users')
      .update({
        memo: memo || null,
      })
      .eq('email', storedEmail)

    actionError = error
  }

  if (actionError) {
    return NextResponse.json(
      { error: actionError.message },
      { status: 500 }
    )
  }

  const adminUser = await getRequestUser(request)

  // admin_user_actions.action_type CHECK 제약에는 예외 승인 전용 값이 없으므로
  // action_type은 'add'를 유지하고, memo에 예외 승인 사실과 사유를 남긴다.
  await supabaseAdmin.from('admin_user_actions').insert({
    action_type: action,
    email,
    memo: auditMemo,
    admin_email: adminUser?.email ?? null,
  })

  return NextResponse.json({ ok: true })
}
