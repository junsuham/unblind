import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

async function expectNoHorizontalOverflow(page: Page) {
  const dimensions = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth + 1)
}

async function expectAccessible(page: Page) {
  await expect(page.locator('.ub-launch-splash')).toHaveCount(0)
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    // Product requirement: the installed app deliberately keeps a fixed scale.
    .disableRules(['meta-viewport'])
    .analyze()
  expect(results.violations).toEqual([])
}

test.describe('상용화 필수 공개 화면', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      sessionStorage.setItem('unblind-launch-splash-seen', '1')
    })
  })

  test('로그인 화면은 정책과 접근 가능한 로그인 수단을 제공한다', async ({ page }) => {
    await page.goto('/login')

    await expect(
      page.getByRole('heading', { name: '기독교 익명 중보 커뮤니티' }),
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Google로 계속하기' }),
    ).toBeVisible()
    await expect(page.getByRole('link', { name: '이용약관' })).toBeVisible()
    await expect(
      page.getByRole('link', { name: '개인정보 처리방침' }),
    ).toBeVisible()
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
      'content',
      /maximum-scale=1.*user-scalable=no/,
    )
    await expectNoHorizontalOverflow(page)
    await expectAccessible(page)
  })

  test('고객지원에서 문의 접수와 정책 확인이 가능하다', async ({ page }) => {
    await page.goto('/support')

    await expect(
      page.getByRole('heading', { name: '언블라인드 고객지원' }),
    ).toBeVisible()
    await expect(page.getByLabel('답변받을 이메일')).toBeVisible()
    await expect(page.getByLabel('문의 유형')).toBeVisible()
    await expect(page.getByLabel('문의 내용')).toBeVisible()
    await expect(page.getByRole('button', { name: '문의 접수' })).toBeVisible()
    await expect(
      page.getByRole('link', { name: '개인정보처리방침' }),
    ).toBeVisible()
    await expectNoHorizontalOverflow(page)
    await expectAccessible(page)
  })

  test('개인정보처리방침은 문의와 보유 기간을 고지한다', async ({ page }) => {
    await page.goto('/policies/privacy')

    await expect(
      page.getByRole('heading', { name: '개인정보처리방침' }),
    ).toBeVisible()
    await expect(
      page.getByRole('heading', { name: '보유 기간' }),
    ).toBeVisible()
    await expect(
      page.getByRole('heading', { name: '문의와 권리 행사' }),
    ).toBeVisible()
    await expectNoHorizontalOverflow(page)
    await expectAccessible(page)
  })

  test('확대 및 동작 줄이기 환경에서도 주요 기능이 잘리지 않는다', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/support')
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })

    await expect(page.getByRole('button', { name: '문의 접수' })).toBeVisible()
    await expectNoHorizontalOverflow(page)
  })

  test('좁은 화면의 빠른 검색은 Esc로 닫고 입력과 포커스를 보존한다', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 })
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce', contrast: 'more' })
    await page.goto('/support')
    await expect(page.locator('.ub-launch-splash')).toHaveCount(0)
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })

    const open = page.getByRole('button', { name: '게시글 검색', exact: true })
    const close = page.getByRole('button', { name: '검색창 닫기', exact: true })
    const search = page.getByRole('search', { name: '빠른 게시글 검색' })
    const input = search.getByRole('searchbox', { name: '게시글 검색어' })
    await open.click()
    await expect(close).toHaveAttribute('aria-expanded', 'true')
    await expect(input).toBeFocused()
    await expect(search.getByRole('button', { name: '검색', exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: '언블라인드 홈으로 이동' })).toBeVisible()
    await input.fill('감사 일기')
    await expectNoHorizontalOverflow(page)
    await page.keyboard.press('Escape')
    await expect(search).toBeHidden()
    await expect(open).toBeFocused()
    await open.click()
    await expect(input).toHaveValue('감사 일기')
  })

  test('본문 바로가기가 공통 헤더의 탐색을 건너뛴다', async ({ page }) => {
    await page.goto('/support')
    await expect(page.locator('.ub-launch-splash')).toHaveCount(0)
    const skip = page.getByRole('link', { name: '본문 바로가기' })
    await skip.focus()
    await expect(skip).toBeInViewport()
    await page.keyboard.press('Enter')
    await expect(page.locator('#ub-main-content')).toBeFocused()
  })

  // v3 full liquid glass redesign (replaces the PR #2 flat opaque top bar).
  test('상단과 빠른 검색은 플로팅 리퀴드 글래스 캡슐로 표시된다', async ({ page }) => {
    await page.goto('/support')
    await expect(page.locator('.ub-launch-splash')).toHaveCount(0)
    const header = page.locator('.ub-logo-surface')
    await expect(header).toHaveCSS('border-radius', '999px')
    await page.getByRole('button', { name: '게시글 검색', exact: true }).click()
    const search = header.locator('.ub-search-control')

    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme })
      expect(await header.evaluate((el) => getComputedStyle(el).backdropFilter)).toContain('blur(24px)')
      await expect(search).toHaveClass(/rounded-full/)
      const searchRadius = await search.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius))
      expect(searchRadius).toBeGreaterThanOrEqual(23)
      expect(await search.evaluate((el) => getComputedStyle(el).backdropFilter)).toContain('blur(18px)')
    }
  })
})
