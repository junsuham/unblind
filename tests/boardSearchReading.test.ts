import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import BoardPage from '@/app/board/[board]/page'
import SearchPage from '@/app/search/page'

const { requireBetaUser } = vi.hoisted(() => ({ requireBetaUser: vi.fn() }))

vi.mock('@/lib/betaAuth', () => ({ requireBetaUser }))
vi.mock('@/app/components/ui/AppShell', () => ({
  AppShell: ({ children }: { children: ReactNode }) => createElement('main', null, children),
  BottomTabBar: () => null,
  NoticeCard: ({ title, children }: { title: string; children: ReactNode }) => (
    createElement('div', null, createElement('p', null, title), children)
  ),
}))

function mockPosts(data: unknown[], error: Error | null = null) {
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    or: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    range: vi.fn().mockReturnThis(),
    returns: vi.fn().mockResolvedValue({ data, error, count: data.length }),
  }
  requireBetaUser.mockResolvedValue({
    user: { id: 'example-user' },
    supabase: {
      from: vi.fn((table) => table === 'posts' ? query : { select: () => ({ eq: async () => ({ data: [] }) }) }),
    },
  })
  return query
}

describe('board and search states', () => {
  it('preserves popular sorting while providing a reset for an empty prayer filter', async () => {
    const query = mockPosts([])
    const html = renderToStaticMarkup(await BoardPage({
      params: Promise.resolve({ board: 'prayer' }),
      searchParams: Promise.resolve({ sort: 'popular', stage: 'answered' }),
    }))

    expect(query.order).toHaveBeenCalledWith('view_count', { ascending: false })
    expect(query.eq).toHaveBeenCalledWith('prayer_stage', 'answered')
    expect(html).toMatch(/<h2[^>]*>인기 글<\/h2>/)
    expect(html.match(/aria-current="page"/g)).toHaveLength(2)
    expect(html).toContain('선택한 조건에 맞는 글이 없어요')
    expect(html).toMatch(/<a(?=[^>]*href="\/board\/prayer\?sort=popular")[^>]*>전체 글 보기<\/a>/)
  })

  it('keeps a named search field and retries with the original query instead of showing an empty result on failure', async () => {
    mockPosts([], new Error('Temporary lookup failure'))
    const html = renderToStaticMarkup(await SearchPage({ searchParams: Promise.resolve({ q: '감사' }) }))

    expect(html).toContain('<label for="post-search-query"')
    expect(html).toMatch(/<input(?=[^>]*id="post-search-query")(?=[^>]*type="search")/)
    expect(html).toMatch(/<input(?=[^>]*type="hidden")(?=[^>]*name="q")(?=[^>]*value="감사")/)
    expect(html).toContain('다시 검색')
    expect(html).not.toContain('검색어와 일치하는 글이 없어요')
  })

  it('returns all title text in search rows and keeps the result window capped at 50', async () => {
    const longTitle = '오늘 하루를 지나오면서 함께 기도하고 나누고 싶었던 이야기'.repeat(4)
    const query = mockPosts([{
      id: 'reading-example', board: 'faith', title: longTitle,
      content: '내용 미리보기', created_at: '2026-11-20T10:00:00.000Z', tags: [],
    }])
    const html = renderToStaticMarkup(await SearchPage({ searchParams: Promise.resolve({ q: '기도' }) }))

    expect(query.limit).toHaveBeenCalledWith(50)
    expect(html).toMatch(new RegExp(`<h3[^>]*overflow-wrap:anywhere[^>]*>${longTitle}</h3>`))
    expect(html).toContain('href="/post/reading-example"')
    expect(html).toContain('검색어 지우기')
  })
})
