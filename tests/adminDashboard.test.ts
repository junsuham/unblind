import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Filter = { op: string; col: string; value?: unknown }
type Query = { table: string; head: boolean; filters: Filter[] }
type Result = { count?: number | null; data?: unknown; error?: unknown }

const state = vi.hoisted(() => ({
  calls: [] as Query[],
  resolver: null as null | ((query: Query) => Result),
}))

const authUsers = [
  { email: 'admin@example.com' },
  { email: 'member1@example.com' },
  { email: 'member2@example.com' },
  { email: 'new1@example.com' },
  { email: 'new2@example.com' },
]

vi.mock('@/lib/adminAuth', () => ({ requireAdmin: async () => {} }))
vi.mock('@/lib/adminUsers', () => ({
  listAllAuthUsers: async () => ({ users: authUsers, error: null }),
}))

type Builder = {
  select: (cols: unknown, options?: { count?: string; head?: boolean }) => Builder
  eq: (col: string, value: unknown) => Builder
  not: (col: string, op: string, value: unknown) => Builder
  is: (col: string, value: unknown) => Builder
  gt: (col: string, value: unknown) => Builder
  gte: (col: string, value: unknown) => Builder
  lt: (col: string, value: unknown) => Builder
  maybeSingle: () => Promise<Result>
  then: (
    onFulfilled?: (value: Result) => unknown,
    onRejected?: (reason: unknown) => unknown,
  ) => Promise<unknown>
}

vi.mock('@/lib/supabaseAdmin', () => ({
  supabaseAdmin: {
    from(table: string) {
      const query: Query = { table, head: false, filters: [] }
      const resolve = () => {
        state.calls.push(query)
        if (!state.resolver) throw new Error(`no resolver for ${table}`)
        return state.resolver(query)
      }
      const builder: Builder = {
        select: (_cols, options) => {
          query.head = Boolean(options?.head)
          return builder
        },
        eq: (col, value) => {
          query.filters.push({ op: 'eq', col, value })
          return builder
        },
        not: (col, op, value) => {
          query.filters.push({ op: 'not', col, value })
          return builder
        },
        is: (col, value) => {
          query.filters.push({ op: 'is', col, value })
          return builder
        },
        gt: (col, value) => {
          query.filters.push({ op: 'gt', col, value })
          return builder
        },
        gte: (col, value) => {
          query.filters.push({ op: 'gte', col, value })
          return builder
        },
        lt: (col, value) => {
          query.filters.push({ op: 'lt', col, value })
          return builder
        },
        maybeSingle: () => Promise.resolve(resolve()),
        then: (onFulfilled, onRejected) => Promise.resolve(resolve()).then(onFulfilled, onRejected),
      }
      return builder
    },
  },
}))

import AdminDashboardPage from '../src/app/admin/page'

type Counts = {
  pendingReports: number
  staleReports: number
  openSupport: number
  visiblePosts: number
  hiddenPosts: number
  visibleComments: number
  hiddenComments: number
  activeUsers: number
  agreedUsers: number
  recentPosts: number
  recentComments: number
  recentReports: number
  activeTracks: number
  bannedWords: number
  manittoActive: boolean
  liveChapel: number
  liveVillage: number
  liveError?: boolean
  approvedEmails?: string[]
}

const baseCounts: Counts = {
  pendingReports: 3,
  staleReports: 1,
  openSupport: 2,
  visiblePosts: 42,
  hiddenPosts: 2,
  visibleComments: 120,
  hiddenComments: 3,
  activeUsers: 60,
  agreedUsers: 51,
  recentPosts: 5,
  recentComments: 11,
  recentReports: 2,
  activeTracks: 12,
  bannedWords: 27,
  manittoActive: true,
  liveChapel: 4,
  liveVillage: 7,
}

function hasFilter(query: Query, op: string, col: string, value?: unknown) {
  return query.filters.some(
    (filter) => filter.op === op && filter.col === col && (value === undefined || filter.value === value),
  )
}

function installResolver(counts: Counts) {
  state.resolver = (query) => {
    const { table } = query
    if (table === 'reports') {
      if (hasFilter(query, 'gte', 'created_at')) return { count: counts.recentReports }
      if (hasFilter(query, 'lt', 'created_at')) return { count: counts.staleReports }
      return { count: counts.pendingReports }
    }
    if (table === 'support_requests') return { count: counts.openSupport }
    if (table === 'posts') {
      if (hasFilter(query, 'gte', 'created_at')) return { count: counts.recentPosts }
      if (hasFilter(query, 'eq', 'status', 'visible')) return { count: counts.visiblePosts }
      return { count: counts.hiddenPosts }
    }
    if (table === 'comments') {
      if (hasFilter(query, 'gte', 'created_at')) return { count: counts.recentComments }
      if (hasFilter(query, 'eq', 'status', 'visible')) return { count: counts.visibleComments }
      return { count: counts.hiddenComments }
    }
    if (table === 'allowed_users') {
      if (!query.head) {
        return {
          data: (counts.approvedEmails ?? ['admin@example.com', 'member1@example.com', 'member2@example.com']).map(
            (email) => ({ email }),
          ),
        }
      }
      if (hasFilter(query, 'not', 'agreed_at')) return { count: counts.agreedUsers }
      return { count: counts.activeUsers }
    }
    if (table === 'top100_tracks') return { count: counts.activeTracks }
    if (table === 'banned_words') return { count: counts.bannedWords }
    if (table === 'manitto_settings') return { data: { is_active: counts.manittoActive } }
    if (table === 'prayer_room_presence') {
      if (counts.liveError) return { count: null, error: { code: 'presence_unavailable' } }
      if (hasFilter(query, 'is', 'chapel_z', null)) return { count: counts.liveVillage }
      return { count: counts.liveChapel }
    }
    throw new Error(`unexpected table ${table}`)
  }
}

function textOf(html: string) {
  return html
    .replace(/<!-- -->/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[^;]+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function slice(html: string, start: string, end: string) {
  const from = html.indexOf(start)
  expect(from, start).toBeGreaterThan(-1)
  const to = html.indexOf(end, from + start.length)
  return html.slice(from, to > -1 ? to : undefined)
}

const pageSource = readFileSync(new URL('../src/app/admin/page.tsx', import.meta.url), 'utf8')
const globalsCss = readFileSync(new URL('../src/app/globals.css', import.meta.url), 'utf8')

describe('/admin operations dashboard', () => {
  beforeEach(() => {
    state.calls = []
    installResolver(baseCounts)
  })

  it('renders the four KPI tiles from live data in a 2/4-column bento grid', async () => {
    const html = renderToStaticMarkup(await AdminDashboardPage())
    expect(html).toContain('data-admin-wide')
    expect(html).toContain('max-w-[960px]')
    expect(html).toContain('운영 대시보드')
    expect(html).toContain('마지막 새로고침')
    expect(html).toContain('data-admin-refreshed')
    expect(html).toContain('action="/admin/search"')
    expect(html).toMatch(/class="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4" data-admin-kpi-grid/)

    const kpi = textOf(slice(html, 'data-admin-kpi-grid', 'data-admin-priority'))
    // 처리 대기 = 신고 3 + 문의 2 + 가입 승인 2 (auth 사용자 5명 중 미승인 2명)
    expect(kpi).toContain('처리 대기 7 건')
    expect(kpi).toContain('신고 3 · 문의 2 · 승인 2')
    expect(kpi).toContain('24시간 초과 신고 1건')
    // 바이블 월드 실시간: 예배당 4 + 마을 7
    expect(kpi).toContain('바이블 월드 실시간 11 명')
    expect(kpi).toContain('예배당 4 · 마을 7')
    expect(kpi).toContain('최근 15초 접속 기준')
    // 활성 사용자 + 약속 동의율 프로그레스 바 (51/60 = 85%)
    expect(kpi).toContain('활성 사용자 60 명')
    expect(kpi).toContain('약속 동의 51명')
    expect(html).toContain('role="progressbar"')
    expect(html).toContain('aria-valuenow="85"')
    expect(html).toContain('style="width:85%"')
    // 최근 24시간: 새 글 5 / 새 댓글 11 / 새 신고 2
    expect(kpi).toContain('최근 24시간 5 새 글 11 새 댓글 2 새 신고')

    // Pending KPI links to the most urgent queue and carries a danger tone.
    expect(html).toContain('data-tone="danger" data-kpi="pending" href="/admin/reports"')
  })

  it('reads live presence with the same 15-second head-count query as the presence API', async () => {
    await AdminDashboardPage()
    const presenceCalls = state.calls.filter((call) => call.table === 'prayer_room_presence')
    expect(presenceCalls).toHaveLength(2)
    for (const call of presenceCalls) {
      expect(call.head).toBe(true)
      expect(hasFilter(call, 'eq', 'world_version', 3)).toBe(true)
      expect(hasFilter(call, 'gt', 'last_seen')).toBe(true)
    }
    expect(presenceCalls.some((call) => hasFilter(call, 'not', 'chapel_z', null))).toBe(true)
    expect(presenceCalls.some((call) => hasFilter(call, 'is', 'chapel_z', null))).toBe(true)
    expect(pageSource).toContain('prayerRoomLiveVersion')
    expect(pageSource).toContain('BIBLE_WORLD_PRESENCE_WINDOW_SECONDS')
  })

  it('shows priority cards with the 24h-overdue report badge and content meters', async () => {
    const html = renderToStaticMarkup(await AdminDashboardPage())
    expect(html).toContain('data-priority-item="신고 검토"')
    expect(html).toContain('data-priority-item="고객 문의"')
    expect(html).toContain('data-priority-item="가입 승인"')
    expect(html).toContain('data-priority-item="숨김 콘텐츠 점검"')
    expect(textOf(slice(html, 'data-priority-item="신고 검토"', 'data-priority-item="고객 문의"'))).toContain(
      '24시간 초과 1건',
    )
    expect(html).toMatch(/class="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4"/)

    // 게시글 42 노출 / 2 숨김 = 95% / 5%; 댓글 120 / 3 = 98% / 2%
    expect(html).toContain('aria-label="게시글 노출 95% · 숨김 5%"')
    expect(html).toContain('aria-label="댓글 노출 98% · 숨김 2%"')
    expect(html).toContain('data-content-summary="posts"')
    expect(html).toContain('data-content-summary="comments"')
    expect(html).toContain('href="/admin/posts"')
    expect(html).toContain('href="/admin/comments"')
    expect(html).toMatch(/data-segment="visible" style="width:95%"/)
    expect(html).toMatch(/data-segment="hidden" style="width:5%"/)
  })

  it('lists every quick management tile with its live badge (2/3-column grid)', async () => {
    const html = renderToStaticMarkup(await AdminDashboardPage())
    const quick = slice(html, 'id="admin-menu-heading"', '</main>')
    expect(html).toMatch(/class="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4"/)

    for (const href of [
      '/admin/support',
      '/admin/users',
      '/admin/analytics',
      '/admin/health',
      '/admin/actions',
      '/admin/safety',
      '/admin/top100',
      '/admin/manitto',
      '/admin/account',
    ]) {
      expect(html, href).toContain(`data-quick-tile="${href}"`)
    }
    expect(html.match(/data-quick-tile=/g)).toHaveLength(9)

    const quickText = textOf(quick)
    expect(quickText).toContain('문의 접수함')
    expect(quickText).toContain('미처리 2')
    expect(quickText).toContain('사용자·가입 승인')
    expect(quickText).toContain('승인 대기 2')
    expect(quickText).toContain('통계·추이')
    expect(quickText).toContain('앱 상태·오류')
    expect(quickText).toContain('운영 조치 이력')
    expect(quickText).toContain('자동 안전 필터')
    expect(quickText).toContain('활성 금칙어 27개')
    expect(quickText).toContain('작동 중')
    expect(quickText).toContain('오・찬・추')
    expect(quickText).toContain('활성 곡 12곡')
    expect(quickText).toContain('마니또')
    expect(quickText).toContain('ON')
    expect(quickText).toContain('계정·알림·차단')
  })

  it('shows a compact all-clear banner when nothing is waiting', async () => {
    installResolver({
      ...baseCounts,
      pendingReports: 0,
      staleReports: 0,
      openSupport: 0,
      hiddenPosts: 0,
      hiddenComments: 0,
      recentReports: 0,
      activeUsers: 0,
      agreedUsers: 0,
      recentPosts: 0,
      recentComments: 0,
      activeTracks: 0,
      bannedWords: 0,
      manittoActive: false,
      liveChapel: 0,
      liveVillage: 0,
      approvedEmails: authUsers.map((user) => user.email),
    })
    // No auth user is pending either: every auth email is already approved.
    const html = renderToStaticMarkup(await AdminDashboardPage())
    expect(html).toContain('data-admin-priority-empty')
    const empty = textOf(slice(html, 'data-admin-priority-empty', '</section>'))
    expect(empty).toContain('모두 확인했습니다')
    expect(empty).toContain('즉시 처리할 항목 없음')
    expect(html).not.toContain('data-priority-item=')
    // Zero totals stay calm: success tone, no progress divide-by-zero (NaN), OFF 마니또.
    expect(html).toContain('data-tone="success" data-kpi="pending"')
    expect(html).not.toContain('NaN')
    expect(html).toContain('aria-valuenow="0"')
    expect(textOf(html)).toContain('처리 대기 0 건')
    expect(textOf(html)).toContain('활성 사용자 0 명')
    expect(textOf(html)).toContain('OFF')
  })

  it('falls back quietly to zero when the presence query errors', async () => {
    installResolver({ ...baseCounts, liveError: true })
    const html = renderToStaticMarkup(await AdminDashboardPage())
    const kpi = textOf(slice(html, 'data-admin-kpi-grid', 'data-admin-priority'))
    expect(kpi).toContain('바이블 월드 실시간 0 명')
    expect(kpi).toContain('예배당 0 · 마을 0')
  })

  it('keeps sub-page width, admin tokens, and dark-mode variables intact', () => {
    const adminIOS = readFileSync(new URL('../src/app/admin/components/AdminIOS.tsx', import.meta.url), 'utf8')
    expect(adminIOS).toContain('wide = false')
    expect(adminIOS).toContain("wide ? 'max-w-[960px]' : 'max-w-[520px]'")
    expect(adminIOS).toContain('data-admin-wide')
    expect(readFileSync(new URL('../src/app/admin/layout.tsx', import.meta.url), 'utf8')).toContain(
      'admin-ios-topbar-inner',
    )
    // Top bar and tab bar widen only while the wide dashboard is mounted.
    expect(globalsCss).toMatch(
      /body:has\(\[data-admin-wide\]\) \.admin-ios-topbar-inner,\s*body:has\(\[data-admin-wide\]\) \.admin-ios-tabbar\s*\{\s*max-width:\s*960px;/,
    )
    // Dashboard tiles are token-driven so light and dark both follow --admin-*.
    expect(globalsCss).toMatch(/\.admin-dash-tile\s*\{[^}]*border: 1px solid var\(--admin-border\)/)
    expect(globalsCss).toMatch(/\.admin-dash-tile\[data-tone='danger'\]\s*\{[^}]*var\(--admin-danger\)/)
    const darkBlock = globalsCss.slice(globalsCss.indexOf('@media (prefers-color-scheme: dark) {\n  .admin-ios-root'))
    expect(darkBlock).toContain('.admin-dash-tile {\n    box-shadow: none;\n  }')

    // No hard-coded whites/blacks in the dashboard page: everything is an --admin-* token.
    expect(pageSource).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(pageSource).not.toContain('bg-white')
    expect(pageSource).not.toContain('text-black')
    expect(pageSource).not.toContain('text-stone')
  })
})
