import Link from 'next/link'
import { requireBetaUser } from '@/lib/betaAuth'
import {
  formatRelativeTime,
  getAnonymousId,
  getBoardPresentation,
} from '@/lib/communityPresentation'
import { AppShell, BottomTabBar, NoticeCard } from '@/app/components/ui/AppShell'
import { SystemIcon } from '@/app/components/ui/SystemIcon'
import { Emoji3D } from '@/app/components/ui/Emoji3D'
import { HomeAppDrawer } from '@/app/components/HomeAppDrawer'
import { HomeBibleVerse } from '@/app/components/HomeBibleVerse'
import { DailyFaithCheckIn } from '@/app/components/DailyFaithCheckIn'
import { BuilderHomeSection } from '@/app/components/builder/BuilderHomeSection'
import { UrgentPrayerBadge } from '@/app/components/UrgentPrayerBadge'
import { isUrgentPrayerPost } from '@/lib/urgentPrayer'
import { indexPostEngagement, type PostEngagement } from '@/lib/postEngagement'
import { generateBiblicalNickname } from '@/lib/profile'
import styles from './home.module.css'

export const dynamic = 'force-dynamic'

type HomePageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

type FeedPost = {
  id: string
  author_user_id: string | null
  board: string
  title: string
  content: string
  created_at: string
  view_count: number
  tags: string[] | null
}

type HomePraiseRow = {
  youtube_id: string
  title: string
  artist: string
}

const feedSortOptions = [
  { value: 'latest', label: '최신순' },
  { value: 'popular', label: '인기순' },
] as const

export default async function HomePage({ searchParams }: HomePageProps) {
  const { supabase, user, profile } = await requireBetaUser()
  const params = await searchParams
  const sort = params.sort === 'popular' ? 'popular' : 'latest'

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
      tags
    `)
    .eq('status', 'visible')

  postsQuery = sort === 'popular'
    ? postsQuery
        .order('view_count', { ascending: false })
        .order('created_at', { ascending: false })
    : postsQuery.order('created_at', { ascending: false })

  const [
    { data: posts, error },
    { data: blockedRows },
    { data: praiseTracks },
  ] = await Promise.all([
    postsQuery.limit(30).returns<FeedPost[]>(),
    supabase
      .from('user_blocks')
      .select('blocked_user_id')
      .eq('blocker_user_id', user.id),
    supabase
      .from('top100_tracks')
      .select('youtube_id, title, artist')
      .eq('is_active', true)
      .order('rank', { ascending: true })
      .limit(10)
      .returns<HomePraiseRow[]>(),
  ])

  const blockedIds = new Set(
    (blockedRows ?? []).map((item) => item.blocked_user_id)
  )
  const visiblePosts = (posts ?? []).filter(
    (post) => !post.author_user_id || !blockedIds.has(post.author_user_id)
  )
  const { data: engagementRows, error: engagementError } = visiblePosts.length
    ? await supabase.rpc('get_visible_post_engagement', {
        p_post_ids: visiblePosts.map((post) => post.id),
      }).returns<PostEngagement[]>()
    : { data: [] as PostEngagement[], error: null }
  const engagementByPost = indexPostEngagement(
    Array.isArray(engagementRows) ? engagementRows as PostEngagement[] : null
  )
  const praisePlaylist = (praiseTracks ?? []).map((track) => ({
    id: track.youtube_id,
    title: track.title,
    artist: track.artist,
  }))

  return (
    <AppShell bottomBar={<BottomTabBar active="home" />}>
      <h1 className="sr-only">언블라인드 홈</h1>
      <DailyFaithCheckIn
        storageScope={user.id}
        characterName={profile.nickname || generateBiblicalNickname(user.id)}
        praiseTracks={praisePlaylist}
      />

      <HomeAppDrawer tracks={praisePlaylist} />

      <HomeBibleVerse />

      <BuilderHomeSection searchParams={params} />

      <section
        aria-labelledby="home-feed-title"
        className={`ub-reading-surface rounded-[24px] ${styles.feed}`}
      >
        <header className={styles.feedHeader}>
          <h2 id="home-feed-title" className={styles.feedTitle}>게시글</h2>
          <nav aria-label="게시글 정렬" className={styles.feedSort}>
            {feedSortOptions.map(({ value, label }) => (
              <Link
                key={value}
                href={`/?sort=${value}`}
                aria-current={sort === value ? 'page' : undefined}
                className={styles.sortLink}
              >
                <span className={styles.sortCheck}>
                  {sort === value && <SystemIcon name="check" size={14} strokeWidth={2.5} />}
                </span>
                {label}
              </Link>
            ))}
          </nav>
        </header>

        {error && (
          <div className="p-4">
            <NoticeCard title="글을 불러오지 못했습니다" tone="danger">
              잠시 후 다시 확인해주세요.
            </NoticeCard>
          </div>
        )}

        {engagementError && (
          <div className="p-4">
            <NoticeCard title="반응 수를 불러오지 못했습니다" tone="danger">
              잠시 후 다시 확인해주세요.
            </NoticeCard>
          </div>
        )}

        {visiblePosts.length > 0 && (
          <ul role="list" className={styles.feedList}>
            {visiblePosts.map((post) => {
              const board = getBoardPresentation(post.board)
              const engagement = engagementByPost.get(post.id)
              const commentCount = engagement?.comment_count ?? 0
              const empathizeCount = engagement?.empathize_count ?? 0
              const preview = post.content.length > 130
                ? `${post.content.slice(0, 130)}…`
                : post.content
              const isUrgent = isUrgentPrayerPost(post.board, post.tags)

              return (
                <li key={post.id}>
                  <Link href={`/post/${post.id}`} className={styles.feedRow}>
                    <div className={styles.rowMeta}>
                      <span className={styles.boardName}>
                        <Emoji3D name={board.icon} size={18} />
                        {board.name}
                      </span>
                      <span aria-hidden="true">·</span>
                      <time dateTime={post.created_at}>{formatRelativeTime(post.created_at)}</time>
                      <span aria-hidden="true">·</span>
                      <span>{getAnonymousId(post.id, post.author_user_id)}</span>
                    </div>

                    <div className={styles.rowHeader}>
                      {isUrgent && <UrgentPrayerBadge compact />}
                      <h3 className={styles.rowTitle}>{post.title}</h3>
                    </div>
                    <p className={`line-clamp-3 ${styles.rowPreview}`}>{preview}</p>

                    <div className={styles.rowStats}>
                      <span>
                        <SystemIcon name="heart" size={17} />
                        <span className="sr-only">공감 </span>{empathizeCount}
                      </span>
                      <span>
                        <SystemIcon name="message" size={17} />
                        <span className="sr-only">댓글 </span>{commentCount}
                      </span>
                      <span>
                        <SystemIcon name="eye" size={17} />
                        <span className="sr-only">조회 </span>{(post.view_count ?? 0).toLocaleString('ko-KR')}
                      </span>
                    </div>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}

        {visiblePosts.length === 0 && !error && (
          <div className={styles.feedEmpty}>
            <span className={styles.emptyIcon} aria-hidden="true"><SystemIcon name="message" size={23} /></span>
            <p>아직 게시글이 없습니다</p>
            <Link href="/post/new" className={styles.emptyAction}>첫 이야기 남기기</Link>
          </div>
        )}
      </section>
    </AppShell>
  )
}
