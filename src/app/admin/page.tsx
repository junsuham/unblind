import Link from 'next/link'
import type { ReactNode } from 'react'
import { requireAdmin } from '@/lib/adminAuth'
import { listAllAuthUsers } from '@/lib/adminUsers'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import {
  BIBLE_WORLD_PRESENCE_WINDOW_SECONDS,
  presenceCountOrZero,
} from '@/lib/bibleWorldPresence'
import { prayerRoomLiveVersion } from '@/lib/prayerRoomLive'
import { AdminIcon, type AdminIconName } from './components/AdminIcon'
import { AdminPageShell } from './components/AdminIOS'
import { Emoji3D } from '@/app/components/ui/Emoji3D'

export const dynamic = 'force-dynamic'

type TileTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'

type PriorityItem = {
  href: string
  title: string
  subtitle: string
  icon: AdminIconName
  count: number
  tone: 'danger' | 'warning' | 'neutral'
  badge?: string
}

type BibleWorldLive = {
  total: number
  chapel: number
  village: number
}

const EMPTY_BIBLE_WORLD_LIVE: BibleWorldLive = { total: 0, chapel: 0, village: 0 }

function percentOf(part: number, total: number) {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) return 0
  return Math.max(0, Math.min(100, Math.round((part / total) * 100)))
}

/**
 * Live Bible World head-count for the dashboard, using the same 15-second
 * freshness window and world version as `/api/bible-world/presence-count`.
 * Only integer counts leave this function (head:true → Content-Range only);
 * any query failure falls back quietly to zero so the dashboard still renders.
 */
async function readBibleWorldLive(): Promise<BibleWorldLive> {
  const since = new Date(Date.now() - BIBLE_WORLD_PRESENCE_WINDOW_SECONDS * 1000).toISOString()
  const freshPresence = () =>
    supabaseAdmin
      .from('prayer_room_presence')
      .select('user_id', { count: 'exact', head: true })
      .eq('world_version', prayerRoomLiveVersion)
      .gt('last_seen', since)

  try {
    const [chapel, village] = await Promise.all([
      freshPresence().not('chapel_z', 'is', null),
      freshPresence().is('chapel_z', null),
    ])
    if (chapel.error || village.error) throw chapel.error ?? village.error
    const chapelCount = presenceCountOrZero(chapel.count)
    const villageCount = presenceCountOrZero(village.count)
    return { total: chapelCount + villageCount, chapel: chapelCount, village: villageCount }
  } catch {
    return EMPTY_BIBLE_WORLD_LIVE
  }
}

function SectionHeading({
  id,
  children,
  aside,
}: {
  id: string
  children: ReactNode
  aside?: ReactNode
}) {
  return (
    <div className="mb-2 flex items-center justify-between gap-3 px-1">
      <h2
        id={id}
        className="text-[13px] font-semibold uppercase leading-[18px] tracking-[0.04em] text-[var(--admin-text-tertiary)]"
      >
        {children}
      </h2>
      {aside}
    </div>
  )
}

function KpiTile({
  testId,
  href,
  tone = 'neutral',
  icon,
  label,
  children,
}: {
  testId: string
  href?: string
  tone?: TileTone
  icon: AdminIconName
  label: string
  children: ReactNode
}) {
  const content = (
    <>
      <span className="flex items-center justify-between gap-2">
        <span className="admin-dash-chip h-9 w-9">
          <AdminIcon name={icon} className="h-[19px] w-[19px]" />
        </span>
        <span className="text-[12px] font-semibold leading-[16px] text-[var(--admin-text-tertiary)]">
          {label}
        </span>
      </span>
      <span className="mt-3 block min-w-0 flex-1">{children}</span>
    </>
  )

  const className = 'admin-dash-tile flex min-h-[136px] min-w-0 flex-col p-4'

  if (href) {
    return (
      <Link
        href={href}
        className={className}
        data-tone={tone}
        data-kpi={testId}
      >
        {content}
      </Link>
    )
  }

  return (
    <div className={className} data-tone={tone} data-kpi={testId}>
      {content}
    </div>
  )
}

function QuickTile({
  href,
  icon,
  title,
  subtitle,
  badge,
}: {
  href: string
  icon: AdminIconName
  title: ReactNode
  subtitle: string
  badge?: ReactNode
}) {
  return (
    <Link
      href={href}
      className="admin-dash-tile flex min-h-[112px] min-w-0 flex-col justify-between gap-3 p-4"
      data-quick-tile={href}
    >
      <span className="flex min-w-0 items-center justify-between gap-2">
        <span className="admin-dash-chip h-9 w-9 shrink-0">
          <AdminIcon name={icon} className="h-[19px] w-[19px]" />
        </span>
        {badge}
      </span>
      <span className="block min-w-0">
        <span className="flex items-center gap-1.5 text-[16px] font-semibold leading-[21px] tracking-[-0.2px] text-[var(--admin-text)]">
          {title}
        </span>
        <span className="mt-0.5 block text-[12px] leading-[17px] text-[var(--admin-text-secondary)]">
          {subtitle}
        </span>
      </span>
    </Link>
  )
}

function ContentSummaryCard({
  testId,
  href,
  icon,
  title,
  visible,
  hidden,
  visibleRate,
  hiddenRate,
}: {
  testId: string
  href: string
  icon: AdminIconName
  title: string
  visible: number
  hidden: number
  visibleRate: number
  hiddenRate: number
}) {
  return (
    <Link
      href={href}
      className="admin-dash-tile flex min-w-0 flex-col gap-3 p-5"
      data-content-summary={testId}
    >
      <span className="flex items-center gap-3">
        <span className="admin-dash-chip h-10 w-10 shrink-0">
          <AdminIcon name={icon} className="h-[21px] w-[21px]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[17px] font-semibold leading-[22px] tracking-[-0.2px] text-[var(--admin-text)]">
            {title}
          </span>
          <span className="block text-[13px] leading-[18px] text-[var(--admin-text-secondary)]">
            노출 {visible}건 · 숨김 {hidden}건
          </span>
        </span>
        <span
          aria-hidden="true"
          className="shrink-0 text-[24px] leading-none text-[var(--admin-text-tertiary)]"
        >
          ›
        </span>
      </span>

      <span
        className="admin-dash-meter admin-dash-split"
        role="img"
        aria-label={`${title} 노출 ${visibleRate}% · 숨김 ${hiddenRate}%`}
      >
        <span
          data-segment="visible"
          style={{ width: `${visibleRate}%` }}
        />
        <span
          data-segment="hidden"
          style={{ width: `${hiddenRate}%` }}
        />
      </span>

      <span className="flex items-center justify-between text-[12px] font-semibold leading-[16px]">
        <span className="text-[var(--admin-success)]">노출 {visibleRate}%</span>
        <span className="text-[var(--admin-danger)]">숨김 {hiddenRate}%</span>
      </span>
    </Link>
  )
}

export default async function AdminDashboardPage() {
  await requireAdmin()

  const oneDayAgoDate = new Date()
  oneDayAgoDate.setDate(oneDayAgoDate.getDate() - 1)
  const oneDayAgo = oneDayAgoDate.toISOString()

  const [
    pendingReportsResult,
    staleReportsResult,
    openSupportResult,
    visiblePostsResult,
    hiddenPostsResult,
    visibleCommentsResult,
    hiddenCommentsResult,
    allowedUsersResult,
    agreedUsersResult,
    accessEmailsResult,
    authUsersResult,
    recentPostsResult,
    recentCommentsResult,
    recentReportsResult,
    activeTrackResult,
    bannedWordsResult,
    manittoResult,
    bibleWorldLive,
  ] = await Promise.all([
    supabaseAdmin
      .from('reports')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'pending'),
    supabaseAdmin
      .from('reports')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'pending')
      .lt('created_at', oneDayAgo),
    supabaseAdmin
      .from('support_requests')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'open'),
    supabaseAdmin
      .from('posts')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'visible'),
    supabaseAdmin
      .from('posts')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'hidden'),
    supabaseAdmin
      .from('comments')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'visible'),
    supabaseAdmin
      .from('comments')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'hidden'),
    supabaseAdmin
      .from('allowed_users')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'active'),
    supabaseAdmin
      .from('allowed_users')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'active')
      .not('agreed_at', 'is', null),
    supabaseAdmin.from('allowed_users').select('email'),
    listAllAuthUsers(),
    supabaseAdmin
      .from('posts')
      .select('*', { count: 'exact', head: true })
      .gte('created_at', oneDayAgo),
    supabaseAdmin
      .from('comments')
      .select('*', { count: 'exact', head: true })
      .gte('created_at', oneDayAgo),
    supabaseAdmin
      .from('reports')
      .select('*', { count: 'exact', head: true })
      .gte('created_at', oneDayAgo),
    supabaseAdmin
      .from('top100_tracks')
      .select('*', { count: 'exact', head: true })
      .eq('is_active', true),
    supabaseAdmin
      .from('banned_words')
      .select('*', { count: 'exact', head: true })
      .eq('is_active', true),
    supabaseAdmin
      .from('manitto_settings')
      .select('is_active')
      .eq('id', 1)
      .maybeSingle<{ is_active: boolean }>(),
    readBibleWorldLive(),
  ])

  const accessEmails = new Set(
    (accessEmailsResult.data ?? []).map((row) => row.email.toLowerCase())
  )
  const pendingSignupCount = authUsersResult.users.filter(
    (user) => user.email && !accessEmails.has(user.email.toLowerCase())
  ).length

  const pendingReportCount = pendingReportsResult.count ?? 0
  const staleReportCount = staleReportsResult.count ?? 0
  const openSupportCount = openSupportResult.count ?? 0
  const pendingTotal = pendingReportCount + openSupportCount + pendingSignupCount

  const activeUserCount = allowedUsersResult.count ?? 0
  const agreedUserCount = agreedUsersResult.count ?? 0
  const agreedRate = percentOf(agreedUserCount, activeUserCount)

  const visiblePostCount = visiblePostsResult.count ?? 0
  const hiddenPostCount = hiddenPostsResult.count ?? 0
  const postTotal = visiblePostCount + hiddenPostCount
  const visiblePostRate = percentOf(visiblePostCount, postTotal)
  const hiddenPostRate = postTotal > 0 ? 100 - visiblePostRate : 0

  const visibleCommentCount = visibleCommentsResult.count ?? 0
  const hiddenCommentCount = hiddenCommentsResult.count ?? 0
  const commentTotal = visibleCommentCount + hiddenCommentCount
  const visibleCommentRate = percentOf(visibleCommentCount, commentTotal)
  const hiddenCommentRate = commentTotal > 0 ? 100 - visibleCommentRate : 0

  const hiddenContentCount = hiddenPostCount + hiddenCommentCount
  const recentPostCount = recentPostsResult.count ?? 0
  const recentCommentCount = recentCommentsResult.count ?? 0
  const recentReportCount = recentReportsResult.count ?? 0

  const activeTrackCount = activeTrackResult.count ?? 0
  const bannedWordsCount = bannedWordsResult.count ?? 0
  const manittoActive = Boolean(manittoResult.data?.is_active)

  const priority: PriorityItem[] = []

  if (pendingReportCount > 0) {
    priority.push({
      href: '/admin/reports',
      title: '신고 검토',
      subtitle:
        staleReportCount > 0
          ? `24시간 넘은 신고 ${staleReportCount}건을 먼저 확인하세요.`
          : '새 신고 내용을 확인하고 처리 상태를 기록하세요.',
      icon: 'alert',
      count: pendingReportCount,
      tone: 'danger',
      badge:
        staleReportCount > 0 ? `24시간 초과 ${staleReportCount}건` : undefined,
    })
  }

  if (openSupportCount > 0) {
    priority.push({
      href: '/admin/support',
      title: '고객 문의',
      subtitle: '계정, 개인정보, 안전 문의를 확인하고 답변하세요.',
      icon: 'support',
      count: openSupportCount,
      tone: 'warning',
    })
  }

  if (pendingSignupCount > 0) {
    priority.push({
      href: '/admin/users',
      title: '가입 승인',
      subtitle: '가입 정보와 프로필을 확인한 뒤 승인하세요.',
      icon: 'users',
      count: pendingSignupCount,
      tone: 'warning',
    })
  }

  if (hiddenContentCount > 0) {
    priority.push({
      href: hiddenPostCount > 0 ? '/admin/posts' : '/admin/comments',
      title: '숨김 콘텐츠 점검',
      subtitle: `게시글 ${hiddenPostCount}건 · 댓글 ${hiddenCommentCount}건`,
      icon: 'shield',
      count: hiddenContentCount,
      tone: 'neutral',
    })
  }

  const pendingTone: TileTone =
    pendingTotal === 0
      ? 'success'
      : pendingReportCount > 0 || staleReportCount > 0
        ? 'danger'
        : 'warning'
  const pendingHref =
    pendingReportCount > 0
      ? '/admin/reports'
      : openSupportCount > 0
        ? '/admin/support'
        : pendingSignupCount > 0
          ? '/admin/users'
          : undefined

  const refreshedAt = new Date().toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul',
  })
  const refreshedIso = new Date().toISOString()

  return (
    <AdminPageShell wide>
      <header className="mb-6 mt-1 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold uppercase leading-[18px] tracking-[0.04em] text-[var(--admin-text-tertiary)]">
            관리자 센터
          </p>
          <h1 className="mt-0.5 text-[32px] font-bold leading-[38px] tracking-[-0.7px] text-[var(--admin-text)]">
            운영 대시보드
          </h1>
          <p
            className="mt-1.5 text-[13px] leading-[18px] text-[var(--admin-text-tertiary)]"
            data-admin-refreshed
          >
            마지막 새로고침{' '}
            <time dateTime={refreshedIso}>{refreshedAt}</time>
          </p>
        </div>

        <form
          action="/admin/search"
          role="search"
          className="w-full md:max-w-[360px]"
        >
          <label htmlFor="admin-dashboard-search" className="sr-only">
            관리자 통합 검색
          </label>
          <div className="admin-ios-card flex min-h-[48px] items-center gap-3 rounded-[16px] px-4">
            <AdminIcon
              name="search"
              className="h-5 w-5 shrink-0 text-[var(--admin-text-tertiary)]"
            />
            <input
              id="admin-dashboard-search"
              name="q"
              type="search"
              placeholder="사용자, 게시글, 댓글 검색"
              className="min-w-0 flex-1 bg-transparent text-[16px] text-[var(--admin-text)] outline-none placeholder:text-[var(--admin-text-tertiary)]"
            />
          </div>
        </form>
      </header>

      <section aria-label="핵심 지표" className="mb-7">
        <div
          className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4"
          data-admin-kpi-grid
        >
          <KpiTile
            testId="pending"
            icon="alert"
            label="처리 대기"
            tone={pendingTone}
            href={pendingHref}
          >
            <span className="flex items-baseline gap-1">
              <span className="text-[30px] font-bold leading-none tracking-[-0.4px] tabular-nums text-[var(--admin-text)]">
                {pendingTotal}
              </span>
              <span className="text-[13px] font-semibold text-[var(--admin-text-secondary)]">
                건
              </span>
            </span>
            <span className="mt-1.5 block text-[12px] font-medium leading-[17px] text-[var(--admin-text-secondary)]">
              신고 {pendingReportCount} · 문의 {openSupportCount} · 승인{' '}
              {pendingSignupCount}
            </span>
            {staleReportCount > 0 && (
              <span className="mt-1 block text-[11px] font-bold leading-[15px] text-[var(--admin-danger)]">
                24시간 초과 신고 {staleReportCount}건
              </span>
            )}
          </KpiTile>

          <KpiTile
            testId="bible-world-live"
            icon="activity"
            label="바이블 월드 실시간"
            tone={bibleWorldLive.total > 0 ? 'accent' : 'neutral'}
          >
            <span className="flex items-baseline gap-1">
              <span className="text-[30px] font-bold leading-none tracking-[-0.4px] tabular-nums text-[var(--admin-text)]">
                {bibleWorldLive.total}
              </span>
              <span className="text-[13px] font-semibold text-[var(--admin-text-secondary)]">
                명
              </span>
            </span>
            <span className="mt-1.5 block text-[12px] font-medium leading-[17px] text-[var(--admin-text-secondary)]">
              예배당 {bibleWorldLive.chapel} · 마을 {bibleWorldLive.village}
            </span>
            <span className="mt-1 block text-[11px] leading-[15px] text-[var(--admin-text-tertiary)]">
              최근 {BIBLE_WORLD_PRESENCE_WINDOW_SECONDS}초 접속 기준
            </span>
          </KpiTile>

          <KpiTile
            testId="active-users"
            icon="users"
            label="활성 사용자"
            href="/admin/users"
          >
            <span className="flex items-baseline gap-1">
              <span className="text-[30px] font-bold leading-none tracking-[-0.4px] tabular-nums text-[var(--admin-text)]">
                {activeUserCount}
              </span>
              <span className="text-[13px] font-semibold text-[var(--admin-text-secondary)]">
                명
              </span>
            </span>
            <span className="mt-2.5 flex items-center gap-2">
              <span
                className="admin-dash-meter flex-1"
                data-tone={agreedRate >= 80 ? 'success' : 'accent'}
                role="progressbar"
                aria-label="약속 동의율"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={agreedRate}
              >
                <span style={{ width: `${agreedRate}%` }} />
              </span>
              <span className="text-[12px] font-bold tabular-nums text-[var(--admin-text)]">
                {agreedRate}%
              </span>
            </span>
            <span className="mt-1.5 block text-[12px] font-medium leading-[17px] text-[var(--admin-text-secondary)]">
              약속 동의 {agreedUserCount}명
            </span>
          </KpiTile>

          <KpiTile
            testId="recent-24h"
            icon="clock"
            label="최근 24시간"
            tone={recentReportCount > 0 ? 'danger' : 'neutral'}
          >
            <span className="grid grid-cols-3 gap-1.5">
              <span className="block">
                <span className="block text-[20px] font-bold leading-[24px] tabular-nums text-[var(--admin-text)]">
                  {recentPostCount}
                </span>
                <span className="block text-[11px] font-medium leading-[15px] text-[var(--admin-text-secondary)]">
                  새 글
                </span>
              </span>
              <span className="block">
                <span className="block text-[20px] font-bold leading-[24px] tabular-nums text-[var(--admin-text)]">
                  {recentCommentCount}
                </span>
                <span className="block text-[11px] font-medium leading-[15px] text-[var(--admin-text-secondary)]">
                  새 댓글
                </span>
              </span>
              <span className="block">
                <span
                  className={`block text-[20px] font-bold leading-[24px] tabular-nums ${
                    recentReportCount > 0
                      ? 'text-[var(--admin-danger)]'
                      : 'text-[var(--admin-text)]'
                  }`}
                >
                  {recentReportCount}
                </span>
                <span className="block text-[11px] font-medium leading-[15px] text-[var(--admin-text-secondary)]">
                  새 신고
                </span>
              </span>
            </span>
          </KpiTile>
        </div>
      </section>

      <section
        aria-labelledby="admin-priority-heading"
        className="mb-7"
        data-admin-priority
      >
        <SectionHeading id="admin-priority-heading">
          우선 처리{priority.length > 0 ? ` ${pendingTotal}` : ''}
        </SectionHeading>

        {priority.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4">
            {priority.map((item) => (
              <Link
                key={item.title}
                href={item.href}
                className="admin-dash-tile flex min-w-0 items-center gap-3 p-4"
                data-tone={item.tone}
                data-priority-item={item.title}
              >
                <span className="admin-dash-chip h-11 w-11 shrink-0">
                  <AdminIcon name={item.icon} className="h-[22px] w-[22px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <strong className="text-[17px] font-semibold leading-[22px] tracking-[-0.2px] text-[var(--admin-text)]">
                      {item.title}
                    </strong>
                    {item.badge && (
                      <span className="admin-dash-badge" data-tone="danger">
                        {item.badge}
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-[14px] leading-[20px] text-[var(--admin-text-secondary)]">
                    {item.subtitle}
                  </span>
                </span>
                <span className="admin-dash-count shrink-0" data-tone={item.tone}>
                  {item.count}
                </span>
                <span
                  aria-hidden="true"
                  className="shrink-0 text-[24px] leading-none text-[var(--admin-text-tertiary)]"
                >
                  ›
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <div
            className="admin-dash-tile flex items-center gap-3 px-4 py-3"
            data-tone="success"
            data-admin-priority-empty
          >
            <span className="admin-dash-chip h-9 w-9 shrink-0">
              <AdminIcon name="check" className="h-5 w-5" />
            </span>
            <p className="min-w-0 text-[15px] leading-[21px] text-[var(--admin-text)]">
              <strong className="font-semibold">모두 확인했습니다</strong>
              <span className="text-[var(--admin-text-secondary)]">
                {' '}
                · 즉시 처리할 항목 없음
              </span>
            </p>
          </div>
        )}
      </section>

      <section aria-labelledby="admin-content-heading" className="mb-7">
        <SectionHeading id="admin-content-heading">
          콘텐츠 현황
        </SectionHeading>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4">
          <ContentSummaryCard
            testId="posts"
            href="/admin/posts"
            icon="post"
            title="게시글"
            visible={visiblePostCount}
            hidden={hiddenPostCount}
            visibleRate={visiblePostRate}
            hiddenRate={hiddenPostRate}
          />
          <ContentSummaryCard
            testId="comments"
            href="/admin/comments"
            icon="comment"
            title="댓글"
            visible={visibleCommentCount}
            hidden={hiddenCommentCount}
            visibleRate={visibleCommentRate}
            hiddenRate={hiddenCommentRate}
          />
        </div>
      </section>

      <section aria-labelledby="admin-menu-heading">
        <SectionHeading id="admin-menu-heading">
          빠른 관리 메뉴
        </SectionHeading>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
          <QuickTile
            href="/admin/support"
            icon="support"
            title="문의 접수함"
            subtitle={
              openSupportCount > 0
                ? `미처리 ${openSupportCount}건`
                : '미처리 없음'
            }
            badge={
              openSupportCount > 0 ? (
                <span className="admin-dash-badge" data-tone="warning">
                  미처리 {openSupportCount}
                </span>
              ) : undefined
            }
          />
          <QuickTile
            href="/admin/users"
            icon="users"
            title="사용자·가입 승인"
            subtitle={`활성 ${activeUserCount}명`}
            badge={
              pendingSignupCount > 0 ? (
                <span className="admin-dash-badge" data-tone="warning">
                  승인 대기 {pendingSignupCount}
                </span>
              ) : undefined
            }
          />
          <QuickTile
            href="/admin/analytics"
            icon="chart"
            title="통계·추이"
            subtitle="최근 14일 참여·글·댓글 흐름"
          />
          <QuickTile
            href="/admin/health"
            icon="activity"
            title="앱 상태·오류"
            subtitle="웹·앱 오류와 릴리스 상태"
          />
          <QuickTile
            href="/admin/actions"
            icon="check"
            title="운영 조치 이력"
            subtitle="사용자·콘텐츠에 적용한 조치"
          />
          <QuickTile
            href="/admin/safety"
            icon="shield"
            title="자동 안전 필터"
            subtitle={`활성 금칙어 ${bannedWordsCount}개`}
            badge={
              <span className="admin-dash-badge" data-tone="success">
                작동 중
              </span>
            }
          />
          <QuickTile
            href="/admin/top100"
            icon="music"
            title={
              <>
                <Emoji3D name="musicDisc" size={20} />
                오・찬・추
              </>
            }
            subtitle={`활성 곡 ${activeTrackCount}곡`}
          />
          <QuickTile
            href="/admin/manitto"
            icon="gift"
            title="마니또"
            subtitle={
              manittoActive ? '현재 참여 기간입니다.' : '현재 운영하지 않습니다.'
            }
            badge={
              <span
                className="admin-dash-badge"
                data-tone={manittoActive ? 'success' : 'neutral'}
              >
                {manittoActive ? 'ON' : 'OFF'}
              </span>
            }
          />
          <QuickTile
            href="/admin/account"
            icon="settings"
            title="계정·알림·차단"
            subtitle="계정 설정과 알림, 차단 목록"
          />
        </div>
      </section>
    </AdminPageShell>
  )
}
