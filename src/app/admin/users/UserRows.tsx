import {
  occupationLabels,
  PROFILE_APPROVAL_BLOCK_REASON_LABELS,
  type Occupation,
  type ProfileApprovalBlockReason,
} from '@/lib/profile'
import AdminUserActionButtons from './AdminUserActionButtons'
import { AdminListRow } from '../components/AdminIOS'
import { Emoji3D } from '@/app/components/ui/Emoji3D'

export type AccessStatus = 'pending' | 'active' | 'blocked'

export type ManagedUserRow = {
  email: string
  status: AccessStatus
  provider: string
  memo: string | null
  accessCreatedAt: string | null
  signedUpAt: string | null
  agreedAt: string | null
  lastSeenAt: string | null
  profileComplete: boolean
  nickname: string | null
  birthDate: string | null
  referenceAge: number | null
  churchName: string | null
  churchAddress: string | null
  churchDepartment: string | null
  churchInfoConsentAt: string | null
  occupation: Occupation | null
  blockReasons: ProfileApprovalBlockReason[]
  canOverrideAge: boolean
}

function formatDate(value: string | null) {
  if (!value) {
    return '-'
  }

  return new Date(value).toLocaleString('ko-KR')
}

export function UserRows({
  users,
  emptyTitle,
  emptyDescription,
}: {
  users: ManagedUserRow[]
  emptyTitle: string
  emptyDescription: string
}) {
  return (
    <>
      {users.map((user) => {
        const statusText =
          user.status === 'pending'
            ? '승인 대기'
            : user.status === 'active'
              ? '승인됨'
              : '차단됨'

        const statusClass =
          user.status === 'pending'
            ? 'bg-[var(--ub-warning-soft)] text-[var(--ub-warning-text)]'
            : user.status === 'active'
              ? 'bg-[var(--admin-success-soft)] text-[var(--admin-success)]'
              : 'bg-[var(--ub-danger-soft)] text-[var(--ub-danger-text)]'

        return (
          <AdminListRow
            key={user.email}
            title={user.email}
            subtitle={`${user.provider} · ${statusText}${user.nickname ? ` · ${user.nickname}` : ''}`}
            leading={
              user.status === 'pending'
                ? <Emoji3D name="hourglass" size={27} />
                : user.status === 'active'
                  ? <Emoji3D name="person" size={27} />
                  : <Emoji3D name="prohibited" size={27} />
            }
            trailing={
              <span
                className={`rounded-full px-3 py-1 ios-caption font-semibold ${statusClass}`}
              >
                {statusText}
              </span>
            }
          >
            <div className="rounded-[18px] bg-[var(--ub-surface-muted)] p-4 ios-secondary text-[var(--ub-text-secondary)]">
              {user.status === 'pending' && user.blockReasons.length > 0 && (
                <div
                  className="mb-2.5 flex flex-wrap items-center gap-1.5"
                  aria-label="승인 차단 사유"
                >
                  <span className="ios-caption font-semibold text-[var(--ub-text-tertiary)]">
                    승인 막힘
                  </span>
                  {user.blockReasons.map((reason) => (
                    <span
                      key={reason}
                      className="admin-dash-badge"
                      data-tone={reason === 'UNDERAGE' ? 'danger' : 'warning'}
                    >
                      {PROFILE_APPROVAL_BLOCK_REASON_LABELS[reason]}
                    </span>
                  ))}
                </div>
              )}

              <p>
                <span className="font-semibold text-[var(--ub-text-primary)]">
                  프로필:
                </span>{' '}
                {user.profileComplete ? '입력 완료' : '미입력'}
              </p>

              <p className="mt-1">
                <span className="font-semibold text-[var(--ub-text-primary)]">
                  앱 아이디:
                </span>{' '}
                {user.nickname || '-'}
              </p>

              <p className="mt-1">
                <span className="font-semibold text-[var(--ub-text-primary)]">
                  생년월일 / 기준 나이:
                </span>{' '}
                {user.birthDate || '-'} / {user.referenceAge ?? '-'}세
              </p>

              <p className="mt-1">
                <span className="font-semibold text-[var(--ub-text-primary)]">
                  출석 교회:
                </span>{' '}
                {user.churchName || '-'}
                {user.churchAddress ? ` · ${user.churchAddress}` : ''}
              </p>

              <p className="mt-1">
                <span className="font-semibold text-[var(--ub-text-primary)]">
                  하위 부서:
                </span>{' '}
                {user.churchDepartment || '-'}
              </p>

              <p className="mt-1">
                <span className="font-semibold text-[var(--ub-text-primary)]">
                  교회 정보 동의:
                </span>{' '}
                {formatDate(user.churchInfoConsentAt)}
              </p>

              <p className="mt-1">
                <span className="font-semibold text-[var(--ub-text-primary)]">
                  현재 상태:
                </span>{' '}
                {user.occupation ? occupationLabels[user.occupation] : '-'}
              </p>

              <p className="mt-1">
                <span className="font-semibold text-[var(--ub-text-primary)]">
                  소셜 가입:
                </span>{' '}
                {formatDate(user.signedUpAt)}
              </p>

              <p className="mt-1">
                <span className="font-semibold text-[var(--ub-text-primary)]">
                  승인 등록:
                </span>{' '}
                {formatDate(user.accessCreatedAt)}
              </p>

              <p className="mt-1">
                <span className="font-semibold text-[var(--ub-text-primary)]">
                  약속 동의:
                </span>{' '}
                {formatDate(user.agreedAt)}
              </p>

              <p className="mt-1">
                <span className="font-semibold text-[var(--ub-text-primary)]">
                  최근 활동:
                </span>{' '}
                {formatDate(user.lastSeenAt)}
              </p>

              <p className="mt-1">
                <span className="font-semibold text-[var(--ub-text-primary)]">
                  메모:
                </span>{' '}
                {user.memo || '-'}
              </p>
            </div>

            <AdminUserActionButtons
              email={user.email}
              status={user.status}
              memo={user.memo}
              profileComplete={user.profileComplete}
              blockReasons={user.blockReasons}
              canOverrideAge={user.canOverrideAge}
            />
          </AdminListRow>
        )
      })}

      {users.length === 0 && (
        <div className="px-5 py-10 text-center">
          <p className="ios-title text-[var(--ub-text-primary)]">
            {emptyTitle}
          </p>

          <p className="mt-2 ios-secondary">{emptyDescription}</p>
        </div>
      )}
    </>
  )
}
