import Link from 'next/link'
import type { Metadata } from 'next'
import { requireBetaUser } from '@/lib/betaAuth'
import { AppShell, BottomTabBar, NoticeCard } from '@/app/components/ui/AppShell'
import { SystemIcon } from '@/app/components/ui/SystemIcon'
import { Emoji3D } from '@/app/components/ui/Emoji3D'
import { formatRelativeTime, getBoardPresentation } from '@/lib/communityPresentation'
import { UrgentPrayerBadge } from '@/app/components/UrgentPrayerBadge'
import { isUrgentPrayerPost } from '@/lib/urgentPrayer'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: '검색 | 언블라인드',
  description: '언블라인드의 기도와 고민 게시글을 검색합니다.',
}

type SearchPageProps = { searchParams: Promise<{ q?: string | string[] }> }
type SearchPost = { id: string; board: string; title: string; content: string; created_at: string; tags: string[] | null }

const searchLimit = 50
const searchMaxLength = 60
const secondaryAction = 'inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--ub-control-border)] bg-[var(--ub-surface-reading)] px-4 py-2 text-sm font-semibold text-[var(--ub-color-brand-label)] active:bg-[var(--ub-surface-pressed)]'

export default async function SearchPage({ searchParams }: SearchPageProps) {
  const { supabase } = await requireBetaUser()
  const { q } = await searchParams
  const query = (typeof q === 'string' ? q : q?.[0] ?? '').trim().slice(0, searchMaxLength)
  let posts: SearchPost[] = []
  let searchFailed = false

  if (query) {
    const safeQuery = query.replace(/[,%()]/g, ' ')
    const { data, error } = await supabase
      .from('posts')
      .select('id, board, title, content, created_at, tags')
      .eq('status', 'visible')
      .or(`title.ilike.%${safeQuery}%,content.ilike.%${safeQuery}%`)
      .order('created_at', { ascending: false })
      .limit(searchLimit)
      .returns<SearchPost[]>()
    posts = data ?? []
    searchFailed = Boolean(error)
  }

  return (
    <AppShell topTitle="게시글 검색" showTopSearch={false} bottomBar={<BottomTabBar />}>
      <form action="/search" method="get" role="search" aria-label="게시판 전체 검색" className="ub-reading-surface mb-5 rounded-[20px] p-4">
        <label htmlFor="post-search-query" className="mb-2 block text-sm font-semibold text-[var(--ub-text-primary)]">
          게시글 제목 또는 내용
        </label>
        <div className="flex flex-wrap gap-2">
          <div className="ub-liquid-inset ub-search-control flex min-h-12 min-w-[min(100%,9rem)] flex-1 items-center gap-2 rounded-xl px-3 text-[var(--ub-text-primary)]">
            <SystemIcon name="search" size={18} className="shrink-0 text-[var(--ub-text-secondary)]" />
            <input
              id="post-search-query"
              name="q"
              type="search"
              enterKeyHint="search"
              maxLength={searchMaxLength}
              defaultValue={query}
              aria-describedby="post-search-scope"
              placeholder="예: 감사, 관계"
              className="ub-search-input min-w-0 flex-1 bg-transparent py-2 text-base text-[var(--ub-text-primary)] outline-none placeholder:text-[var(--ub-text-secondary)]"
            />
          </div>
          <button type="submit" className="ml-auto min-h-12 shrink-0 rounded-xl bg-[var(--ub-color-brand-action)] px-4 py-2 text-base font-semibold text-white">검색</button>
        </div>
        <p id="post-search-scope" className="mt-2 text-xs leading-relaxed text-[var(--ub-text-secondary)]">전체 게시판에서 최근 글부터 최대 {searchLimit}개를 찾아요.</p>
        {query && <Link href="/search" className="mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-[var(--ub-text-on-brand-accent)]"><SystemIcon name="close" size={14} />검색어 지우기</Link>}
      </form>

      {searchFailed ? (
        <NoticeCard title="검색 결과를 불러오지 못했어요" tone="danger">
          <p role="alert">입력한 검색어는 그대로예요. 연결을 확인한 뒤 다시 시도해 주세요.</p>
          <form action="/search" method="get" className="mt-3">
            <input type="hidden" name="q" value={query} />
            <button type="submit" className={secondaryAction}>다시 검색</button>
          </form>
        </NoticeCard>
      ) : query && (
        <section aria-labelledby="post-search-results">
          <header className="mb-2 px-1">
            <h2 id="post-search-results" className="text-lg leading-snug font-bold text-[var(--ub-text-on-brand-primary)]">검색 결과</h2>
            <p className="mt-1 text-sm text-[var(--ub-text-on-brand-secondary)] [overflow-wrap:anywhere]">
              “{query}” <span aria-hidden>·</span> {posts.length === searchLimit ? `최근 ${searchLimit}개 표시` : `${posts.length}개`}
            </p>
          </header>
          {posts.length > 0 ? (
            <ul role="list" className="ub-reading-surface divide-y divide-[var(--ub-separator)] rounded-[20px]">
              {posts.map((post) => {
                const board = getBoardPresentation(post.board)
                const isUrgent = isUrgentPrayerPost(post.board, post.tags)
                return (
                  <li key={post.id} className="first:rounded-t-[20px] last:rounded-b-[20px]">
                    <Link href={`/post/${post.id}`} className="block rounded-[inherit] px-4 py-4 focus-visible:-outline-offset-2 active:bg-[var(--ub-surface-pressed)]">
                      <p className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-snug text-[var(--ub-text-secondary)]">
                        <Emoji3D name={board.icon} size={16} />
                        <span className="font-semibold">{board.name}</span>
                        <span aria-hidden>·</span>
                        <time dateTime={post.created_at}>{formatRelativeTime(post.created_at)}</time>
                      </p>
                      {isUrgent && <div className="mb-1.5"><UrgentPrayerBadge compact /></div>}
                      <h3 className="text-base leading-snug font-semibold text-[var(--ub-text-primary)] [overflow-wrap:anywhere]">{post.title}</h3>
                      <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-[var(--ub-text-secondary)] [overflow-wrap:anywhere]">{post.content}</p>
                    </Link>
                  </li>
                )
              })}
            </ul>
          ) : (
            <div className="ub-reading-surface rounded-[20px] px-5 py-8 text-center">
              <h3 className="text-base font-semibold text-[var(--ub-text-primary)]">검색어와 일치하는 글이 없어요</h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ub-text-secondary)]">오타가 없는지 확인하거나, 더 짧은 단어로 검색해 보세요.</p>
            </div>
          )}
        </section>
      )}
    </AppShell>
  )
}
