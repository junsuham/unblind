import Link from 'next/link'
import Image from 'next/image'
import type { Metadata } from 'next'
import { requireBetaUser } from '@/lib/betaAuth'
import {
  AppShell,
  BottomTabBar,
  NoticeCard,
} from '@/app/components/ui/AppShell'
import { SystemIcon } from '@/app/components/ui/SystemIcon'
import { Emoji3D } from '@/app/components/ui/Emoji3D'
import { UrgentPrayerBadge } from '@/app/components/UrgentPrayerBadge'
import { isUrgentPrayerPost, URGENT_PRAYER_TAG } from '@/lib/urgentPrayer'
import {
  formatRelativeTime,
  getAnonymousId,
  getBoardPresentation,
} from '@/lib/communityPresentation'
import { isPrayerStage, prayerStageLabels } from '@/lib/prayerJourney'
import { indexPostEngagement, type PostEngagement } from '@/lib/postEngagement'

export const dynamic = 'force-dynamic'

const boardNames: Record<string, string> = {
  prayer: '기도 요청',
  faith: '신앙 고민',
  daily: '일상 고민',
  church: '교회 생활',
  work: '일상 고민',
  relationship: '연애/결혼',
}

type BoardPageProps = {
  params: Promise<{
    board: string
  }>
  searchParams: Promise<{
    sort?: string
    page?: string
    stage?: string
  }>
}

type PrayerFilter = 'all' | 'urgent' | 'requested' | 'praying' | 'answered' | 'grateful'

const prayerFilters: Array<{ value: PrayerFilter; label: string }> = [
  { value: 'all', label: '전체' },
  { value: 'urgent', label: '긴급' },
  { value: 'requested', label: '기도 요청' },
  { value: 'praying', label: '함께 기도 중' },
  { value: 'answered', label: '응답 완료' },
  { value: 'grateful', label: '감사' },
]

const sortOptions = [
  { value: 'latest', label: '최신순' },
  { value: 'popular', label: '인기순' },
] as const

const readingAction = 'inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--ub-control-border)] bg-[var(--ub-surface-reading)] px-4 py-2 text-sm font-semibold text-[var(--ub-color-brand-label)] active:bg-[var(--ub-surface-pressed)]'

function isPrayerFilter(value: unknown): value is PrayerFilter {
  return prayerFilters.some((filter) => filter.value === value)
}

function getBoardHref(
  board: string,
  values: { sort: string; page?: number; stage?: PrayerFilter }
) {
  const query = new URLSearchParams({ sort: values.sort })
  if (values.page && values.page > 1) query.set('page', String(values.page))
  if (values.stage && values.stage !== 'all') query.set('stage', values.stage)
  return `/board/${board}?${query.toString()}`
}

type PostRow = {
  id: string
  author_user_id: string | null
  board: string
  title: string
  content: string
  created_at: string
  view_count: number
  tags: string[] | null
  prayer_stage: string | null
}

export async function generateMetadata({ params }: Pick<BoardPageProps, 'params'>): Promise<Metadata> {
  const { board } = await params
  const boardName = boardNames[board] ?? '게시판'
  return {
    title: `${boardName} | 언블라인드`,
    description: `${boardName} 이야기를 익명으로 안전하게 나누는 공간입니다.`,
  }
}

export default async function BoardPage({ params, searchParams }: BoardPageProps) {
  const { supabase, user } = await requireBetaUser()

  const { board } = await params
  const filters = await searchParams
  const sort = filters.sort === 'popular' ? 'popular' : 'latest'
  const prayerFilter: PrayerFilter =
    board === 'prayer' && isPrayerFilter(filters.stage) ? filters.stage : 'all'
  const requestedPage = Number(filters.page ?? '1')
  const page = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1
  const pageSize = 20
  const rangeStart = (page - 1) * pageSize
  const boardName = boardNames[board] ?? '게시판'

  let postsQuery = supabase
    .from('posts')
    .select(`
      id,
      author_user_id,
      board,
      title,
      content,
      created_at,
      view_count,
      tags,
      prayer_stage
    `, { count: 'exact' })
    .eq('board', board)
    .eq('status', 'visible')

  if (board === 'prayer' && prayerFilter === 'urgent') {
    postsQuery = postsQuery.contains('tags', [URGENT_PRAYER_TAG])
  } else if (board === 'prayer' && prayerFilter !== 'all') {
    postsQuery = postsQuery.eq('prayer_stage', prayerFilter)
  }

  postsQuery = sort === 'popular'
    ? postsQuery.order('view_count', { ascending: false }).order('created_at', { ascending: false })
    : postsQuery.order('created_at', { ascending: false })

  const [{ data: posts, error, count }, { data: blockedRows }] = await Promise.all([
    postsQuery.range(rangeStart, rangeStart + pageSize - 1).returns<PostRow[]>(),
    supabase.from('user_blocks').select('blocked_user_id').eq('blocker_user_id', user.id),
  ])
  const blockedIds = new Set((blockedRows ?? []).map((item) => item.blocked_user_id))
  const visiblePosts = (posts ?? []).filter((post) => !post.author_user_id || !blockedIds.has(post.author_user_id))
  const { data: engagementRows, error: engagementError } = visiblePosts.length
    ? await supabase.rpc('get_visible_post_engagement', {
        p_post_ids: visiblePosts.map((post) => post.id),
      }).returns<PostEngagement[]>()
    : { data: [] as PostEngagement[], error: null }
  const engagementByPost = indexPostEngagement(
    Array.isArray(engagementRows) ? engagementRows as PostEngagement[] : null
  )
  const hasNextPage = rangeStart + pageSize < (count ?? 0)
  const listTitle = sort === 'popular' ? '인기 글' : '최신 글'
  const canStartStory = page === 1 && prayerFilter === 'all' && (board === 'faith' || board === 'daily')
  const retryBoard = (
    <form action={`/board/${board}`} method="get" className="mt-3">
      <input type="hidden" name="sort" value={sort} />
      {page > 1 && <input type="hidden" name="page" value={page} />}
      {prayerFilter !== 'all' && <input type="hidden" name="stage" value={prayerFilter} />}
      <button type="submit" className={readingAction}>게시글 다시 불러오기</button>
    </form>
  )

  const activeTab =
    board === 'prayer' ||
    board === 'faith' ||
    board === 'daily'
      ? board
      : undefined

  return (
    <AppShell topTitle={boardName} bottomBar={<BottomTabBar active={activeTab} />}>
      {board === 'prayer' && (
        <Link
          href="/pray"
          className="ub-reading-surface mb-4 flex min-h-[106px] flex-wrap items-center gap-3 rounded-[18px] p-2.5 active:bg-[var(--ub-surface-pressed)]"
        >
          <span className="relative h-[86px] w-[72px] shrink-0 overflow-hidden rounded-[12px] bg-[#c49068]">
            <Image
              src="/prayer/golgotha-ascent-v1.webp"
              alt=""
              fill
              sizes="72px"
              className="object-cover object-top [image-rendering:pixelated]"
              unoptimized
            />
          </span>
          <span className="min-w-[min(100%,9.5rem)] flex-1">
            <strong className="block break-words text-base text-[var(--ub-text-primary)]">골고다 언덕</strong>
            <span className="mt-0.5 block break-words text-sm leading-snug text-[var(--ub-text-secondary)]">
              골고다 언덕을 올라 예배당에서 기도해요
            </span>
            <span className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-[var(--ub-color-brand-label)]">들어가기 <span aria-hidden>→</span></span>
          </span>
        </Link>
      )}

      <section aria-labelledby="board-posts-title">
        <header className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="board-posts-title" className="px-1 text-lg leading-snug font-bold text-[var(--ub-text-on-brand-primary)]">
            {listTitle}
          </h2>
          <nav aria-label="게시글 정렬" className="ub-liquid-inset flex max-w-full flex-wrap gap-1 rounded-[14px] p-1">
            {sortOptions.map(({ value, label }) => {
              const active = sort === value
              return (
                <Link
                  key={value}
                  href={getBoardHref(board, { sort: value, stage: prayerFilter })}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-11 items-center gap-1.5 rounded-[11px] px-3 py-1.5 text-sm font-semibold ${active ? 'bg-[var(--ub-color-brand-action)] text-[var(--ub-color-brand-ink)] shadow-sm' : 'text-[var(--ub-text-secondary)] active:bg-[var(--ub-surface-pressed)]'}`}
                >
                  {active && <SystemIcon name="check" size={15} className="shrink-0" />}
                  {label}
                </Link>
              )
            })}
          </nav>
        </header>

        {board === 'prayer' && (
          <nav
            aria-label="기도여정 필터"
            className="mb-4 flex flex-wrap gap-2"
          >
            {prayerFilters.map((filter) => {
              const active = prayerFilter === filter.value
              return (
                <Link
                  key={filter.value}
                  href={getBoardHref(board, { sort, stage: filter.value })}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex min-h-11 min-w-0 max-w-full items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold ${
                    active
                      ? 'bg-[var(--ub-color-brand-action)] text-[var(--ub-color-brand-ink)] shadow-sm'
                      : 'ub-liquid-inset text-[var(--ub-text-secondary)] active:bg-[var(--ub-surface-pressed)]'
                  }`}
                >
                  {active && <SystemIcon name="check" size={15} className="shrink-0" />}
                  <span className="min-w-0 [overflow-wrap:anywhere]">{filter.label}</span>
                </Link>
              )
            })}
          </nav>
        )}

        {error && (
          <div className="mb-5">
            <NoticeCard title="글을 불러오지 못했습니다" tone="danger">
              <p role="alert">연결 상태를 확인하고 다시 시도해 주세요.</p>
              {retryBoard}
            </NoticeCard>
          </div>
        )}

        {engagementError && (
          <div className="mb-5">
            <NoticeCard title="반응 수를 불러오지 못했습니다" tone="danger">
              <p>게시글은 볼 수 있어요. 좋아요·기도·댓글 수를 다시 불러올 수 있습니다.</p>
              {retryBoard}
            </NoticeCard>
          </div>
        )}

        {visiblePosts.length > 0 && (
          <ul role="list" className="ub-reading-surface divide-y divide-[var(--ub-separator)] rounded-[20px]">
            {visiblePosts.map((post) => {
              const postBoard = getBoardPresentation(post.board)
              const engagement = engagementByPost.get(post.id)
              const commentCount = engagement?.comment_count ?? 0
              const likeCount = engagement?.empathize_count ?? 0
              const prayCount = engagement?.pray_count ?? 0
              const preview =
                post.content.length > 100
                  ? `${post.content.slice(0, 100)}…`
                  : post.content
              const isUrgent = isUrgentPrayerPost(post.board, post.tags)

              return (
                <li key={post.id} className="first:rounded-t-[20px] last:rounded-b-[20px]">
                  <Link
                    href={`/post/${post.id}`}
                    className="block rounded-[inherit] px-4 py-4 focus-visible:-outline-offset-2 active:bg-[var(--ub-surface-pressed)]"
                  >
                    <div className="mb-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-snug text-[var(--ub-text-secondary)]">
                      <Emoji3D name={postBoard.icon} size={18} />
                      <span className="font-semibold">{postBoard.name}</span>
                      <span aria-hidden>·</span>
                      <time dateTime={post.created_at}>{formatRelativeTime(post.created_at)}</time>
                      <span className="min-w-0 [overflow-wrap:anywhere]">{getAnonymousId(post.id, post.author_user_id)}</span>
                      {post.board === 'prayer' && isPrayerStage(post.prayer_stage) && (
                        <span className="rounded-full bg-[var(--ub-surface-brand-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--ub-color-brand-label)]">
                          {prayerStageLabels[post.prayer_stage]}
                        </span>
                      )}
                    </div>
                    {isUrgent && <div className="mb-1.5"><UrgentPrayerBadge compact /></div>}
                    <h3 className="text-base leading-snug font-semibold text-[var(--ub-text-primary)] [overflow-wrap:anywhere]">{post.title}</h3>
                    <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-[var(--ub-text-secondary)] [overflow-wrap:anywhere]">
                      {preview}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--ub-text-secondary)] tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <SystemIcon name="eye" size={15} /><span className="sr-only">조회수 </span>{(post.view_count ?? 0).toLocaleString('ko-KR')}
                      </span>
                      {!engagementError && <>
                        <span className="inline-flex items-center gap-1">
                          <SystemIcon name="heart" size={14} /><span className="sr-only">좋아요 </span>{likeCount}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Emoji3D name="prayer" size={17} /><span className="sr-only">기도 </span>{prayCount}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <SystemIcon name="message" size={14} /><span className="sr-only">댓글 </span>{commentCount}
                        </span>
                      </>}
                    </div>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}

        {visiblePosts.length === 0 && !error && (
          <div className="ub-reading-surface rounded-[20px] px-5 py-8 text-center">
            <h3 className="text-base font-semibold text-[var(--ub-text-primary)]">
              {prayerFilter !== 'all'
                ? '선택한 조건에 맞는 글이 없어요'
                : page > 1 ? '이 페이지에 표시할 글이 없어요' : '아직 표시할 글이 없어요'}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[var(--ub-text-secondary)]">
              {page > 1 || prayerFilter !== 'all'
                ? '첫 페이지로 돌아가거나 다른 조건으로 글을 찾아보세요.'
                : canStartStory ? '첫 이야기를 익명으로 나눠보세요.' : '언블라인드에서 함께 나눌 이야기를 찾아보세요.'}
            </p>
            <Link
              href={page > 1 || prayerFilter !== 'all'
                ? getBoardHref(board, { sort, stage: 'all' })
                : canStartStory ? `/post/new?board=${board}` : '/'}
              className={`${readingAction} mt-4`}
            >
              {prayerFilter !== 'all' ? '전체 글 보기' : page > 1 ? '첫 페이지로' : canStartStory ? '첫 이야기 쓰기' : '홈 둘러보기'}
            </Link>
          </div>
        )}

        <p className="mt-3 px-1 text-xs leading-relaxed text-[var(--ub-text-on-brand-secondary)]">
          작성자 정보는 다른 사용자에게 공개되지 않습니다.
        </p>
      </section>

      {(page > 1 || hasNextPage) && (
        <nav aria-label="게시글 페이지" className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {page > 1 ? (
            <Link href={getBoardHref(board, { sort, page: page - 1, stage: prayerFilter })} className="ub-liquid-inset flex min-h-11 items-center justify-center rounded-[14px] px-3 text-[13px] font-semibold text-[var(--ub-text-primary)]">이전</Link>
          ) : <span />}
          <span className="px-2 text-xs font-semibold text-[var(--ub-text-on-brand-secondary)]">{page}페이지</span>
          {hasNextPage ? (
            <Link href={getBoardHref(board, { sort, page: page + 1, stage: prayerFilter })} className="ub-liquid-inset flex min-h-11 items-center justify-center rounded-[14px] px-3 text-[13px] font-semibold text-[var(--ub-text-primary)]">다음</Link>
          ) : <span />}
        </nav>
      )}
    </AppShell>
  )
}
