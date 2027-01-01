import { requireAdmin } from '@/lib/adminAuth'
import { listAllAuthUsers } from '@/lib/adminUsers'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import {
  canOverrideAgeUnverified,
  getProfileApprovalBlockReasons,
  type Occupation,
} from '@/lib/profile'
import AddAllowedUserForm from './AddAllowedUserForm'
import {
  AdminHeader,
  AdminListGroup,
  AdminNotice,
  AdminPageShell,
  AdminStatCard,
  AdminStatGrid,
} from '../components/AdminIOS'
import { UserRows, type AccessStatus, type ManagedUserRow } from './UserRows'

export const dynamic = 'force-dynamic'

type AllowedUserRow = {
  email: string
  status: 'active' | 'blocked'
  memo: string | null
  created_at: string
  agreed_at: string | null
  agreed_version: string | null
  last_seen_at: string | null
}

type ProfileRow = {
  email: string
  nickname: string
  birth_date: string | null
  reference_age: number | null
  church_name: string
  church_address: string
  church_department: string | null
  church_info_consent_at: string | null
  occupation: Occupation
  completed_at: string | null
  agreed_at: string | null
  agreed_version: string | null
}

function formatProvider(provider: unknown, providers: unknown) {
  const values = Array.isArray(providers)
    ? providers.filter((value): value is string => typeof value === 'string')
    : typeof provider === 'string'
      ? [provider]
      : []

  if (values.includes('google')) {
    return 'Google'
  }

  if (values.includes('kakao')) {
    return 'Kakao'
  }

  return values[0] ?? '소셜 계정'
}

export default async function AdminUsersPage() {
  await requireAdmin()

  const [allowedResult, authResult, profileResult] = await Promise.all([
    supabaseAdmin
      .from('allowed_users')
      .select(
        'email, status, memo, created_at, agreed_at, agreed_version, last_seen_at'
      )
      .order('created_at', { ascending: false })
      .returns<AllowedUserRow[]>(),
    listAllAuthUsers(),
    supabaseAdmin
      .from('user_profiles')
      .select(
        'email, nickname, birth_date, reference_age, church_name, church_address, church_department, church_info_consent_at, occupation, completed_at, agreed_at, agreed_version'
      )
      .returns<ProfileRow[]>(),
  ])

  const allowedUsers = allowedResult.data ?? []
  const allowedByEmail = new Map(
    allowedUsers.map((user) => [user.email.toLowerCase(), user])
  )
  const authByEmail = new Map(
    authResult.users
      .filter((user) => !!user.email)
      .map((user) => [user.email!.toLowerCase(), user])
  )
  const profilesByEmail = new Map(
    (profileResult.data ?? []).map((profile) => [
      profile.email.toLowerCase(),
      profile,
    ])
  )
  const emails = new Set([
    ...allowedByEmail.keys(),
    ...authByEmail.keys(),
    ...profilesByEmail.keys(),
  ])

  const users: ManagedUserRow[] = Array.from(emails).map((email) => {
    const allowedUser = allowedByEmail.get(email)
    const authUser = authByEmail.get(email)
    const profile = profilesByEmail.get(email)

    return {
      email,
      status: allowedUser?.status ?? 'pending',
      provider: authUser
        ? formatProvider(
            authUser.app_metadata?.provider,
            authUser.app_metadata?.providers
          )
        : '사전 등록',
      memo: allowedUser?.memo ?? null,
      accessCreatedAt: allowedUser?.created_at ?? null,
      signedUpAt: authUser?.created_at ?? null,
      agreedAt: profile?.agreed_at ?? allowedUser?.agreed_at ?? null,
      lastSeenAt:
        allowedUser?.last_seen_at ?? authUser?.last_sign_in_at ?? null,
      profileComplete: !!profile?.completed_at,
      nickname: profile?.nickname ?? null,
      birthDate: profile?.birth_date ?? null,
      referenceAge: profile?.reference_age ?? null,
      churchName: profile?.church_name ?? null,
      churchAddress: profile?.church_address ?? null,
      churchDepartment: profile?.church_department ?? null,
      churchInfoConsentAt: profile?.church_info_consent_at ?? null,
      occupation: profile?.occupation ?? null,
      blockReasons: getProfileApprovalBlockReasons(profile ?? null),
      canOverrideAge: canOverrideAgeUnverified(profile ?? null),
    }
  })

  users.sort((left, right) => {
    const statusOrder: Record<AccessStatus, number> = {
      pending: 0,
      active: 1,
      blocked: 2,
    }
    const statusDifference =
      statusOrder[left.status] - statusOrder[right.status]

    if (statusDifference !== 0) {
      return statusDifference
    }

    return (
      Date.parse(right.signedUpAt ?? right.accessCreatedAt ?? '0') -
      Date.parse(left.signedUpAt ?? left.accessCreatedAt ?? '0')
    )
  })

  const pendingUsers = users.filter((user) => user.status === 'pending')
  const managedUsers = users.filter((user) => user.status !== 'pending')
  const activeCount = users.filter((user) => user.status === 'active').length
  const blockedCount = users.filter((user) => user.status === 'blocked').length
  const agreedCount = users.filter((user) => !!user.agreedAt).length
  const loadError =
    allowedResult.error ?? authResult.error ?? profileResult.error

  return (
    <AdminPageShell>
      <AdminHeader
        title="참여자 관리"
        description="Google로 가입한 계정을 확인하고 승인하거나 차단합니다."
      />

      <div className="mb-6">
        <AdminStatGrid>
          <AdminStatCard
            label="승인 대기"
            value={pendingUsers.length}
            tone="warning"
          />
          <AdminStatCard label="승인됨" value={activeCount} tone="success" />
          <AdminStatCard label="차단" value={blockedCount} tone="danger" />
          <AdminStatCard label="약속 동의" value={agreedCount} />
        </AdminStatGrid>
      </div>

      {loadError && (
        <div className="mb-6">
          <AdminNotice title="사용자 목록을 불러오지 못했습니다" tone="danger">
            <p>{loadError.message}</p>
          </AdminNotice>
        </div>
      )}

      <div className="mb-6">
        <AdminListGroup
          title={`승인 대기 ${pendingUsers.length}`}
          footer="프로필 입력과 교회 정보 동의가 끝난 가입자의 연령·현재 상태를 확인한 뒤 승인해주세요. 연령 미확인만 남은 계정은 사유를 남겨 예외 승인할 수 있습니다."
        >
          <UserRows
            users={pendingUsers}
            emptyTitle="승인을 기다리는 가입자가 없습니다"
            emptyDescription="새 Google 가입자가 생기면 이곳에 표시됩니다."
          />
        </AdminListGroup>
      </div>

      <div className="mb-6">
        <AddAllowedUserForm />
      </div>

      <AdminListGroup
        title={`승인·차단 사용자 ${managedUsers.length}`}
        footer="사용자 화면에서는 이메일이 공개되지 않습니다. 운영 목적에 한해 확인하세요."
      >
        <UserRows
          users={managedUsers}
          emptyTitle="아직 관리 중인 사용자가 없습니다"
          emptyDescription="가입자를 승인하면 이 목록으로 이동합니다."
        />
      </AdminListGroup>
    </AdminPageShell>
  )
}
