import { expect, test, type Page } from '@playwright/test'

async function remainingSeconds(page: Page) {
  const timer = await page.getByLabel('남은 시간', { exact: true }).innerText()
  const match = timer.trim().match(/^(\d+):(\d{2})$/)
  if (!match) throw new Error(`Unexpected timer display: ${timer}`)
  return Number(match[1]) * 60 + Number(match[2])
}

test.describe('공개 모임 KIT', () => {
  test.beforeEach(async ({ page }) => {
    // These tests exercise the tools, not telemetry attached to app visits.
    await page.route('**/api/telemetry', (route) => route.fulfill({ status: 204 }))
  })

  test('좁은 휴대폰 화면에서 로그인 없이 미션과 팀 편성을 사용한다', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 })
    const response = await page.goto('/kit')
    expect(response?.status()).toBe(200)
    await expect(page).toHaveURL(/\/kit$/)
    await expect(page.getByRole('heading', { name: '모임 KIT', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: '랜덤 미션 뽑기', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Google로 계속하기' })).toHaveCount(0)

    await page.getByRole('button', { name: '미션 뽑기', exact: true }).click()
    const result = page.getByTestId('kit-mission-result')
    await expect(result).toBeVisible()
    const firstMission = (await result.innerText()).trim()
    expect(firstMission.length).toBeGreaterThan(0)
    await page.getByRole('button', { name: '다른 미션 뽑기', exact: true }).click()
    await expect(result).not.toHaveText(firstMission)

    await expect(page.getByRole('heading', { name: '팀 편성', exact: true })).toBeVisible()
    const names = ['루디아', '아볼로', '마르다', '바나바']
    await page.getByLabel('참가자 이름', { exact: true }).fill(`${names[0]} ${names[1]},${names[2]}\n${names[3]}`)
    await page.getByRole('combobox', { name: '팀 개수', exact: true }).selectOption('2')
    await page.getByRole('button', { name: '팀 나누기', exact: true }).click()
    const teams = page.getByTestId('kit-team-results')
    await expect(teams).toContainText(/1팀/)
    await expect(teams).toContainText(/2팀/)
    const teamText = await teams.innerText()
    for (const name of names) {
      expect(teamText.split(name).length - 1, name).toBe(1)
    }
    await expect(page).toHaveURL(/\/kit$/)

    const width = await page.evaluate(() => [
      document.documentElement.scrollWidth,
      document.documentElement.clientWidth,
    ])
    expect(width[0]).toBeLessThanOrEqual(width[1] + 1)
  })

  test('로그인 없이 타이머를 작동하고 멈춘 시간은 유지된다', async ({ page }) => {
    await page.clock.install()
    await page.goto('/kit')
    await expect(page.getByRole('heading', { name: '타이머', exact: true })).toBeVisible()
    const preset = page.getByRole('button', { name: '30초', exact: true })
    await preset.click()
    expect(await remainingSeconds(page)).toBe(30)
    await page.getByRole('button', { name: '시작', exact: true }).click()
    await page.clock.runFor(2200)
    expect(await remainingSeconds(page)).toBeLessThan(30)
    await page.getByRole('button', { name: '일시정지', exact: true }).click()
    const paused = await remainingSeconds(page)
    expect(paused).toBeGreaterThan(0)
    await page.clock.fastForward(5000)
    expect(await remainingSeconds(page)).toBe(paused)
    await page.getByRole('button', { name: '초기화', exact: true }).click()
    expect(await remainingSeconds(page)).toBe(30)
    await page.getByRole('button', { name: '시작', exact: true }).click()
    await page.clock.fastForward(31_000)
    await expect(page.getByRole('status')).toHaveText('시간 종료')
    expect(await remainingSeconds(page)).toBe(0)
    await expect(page).toHaveURL(/\/kit$/)
  })

  test('게스트가 방 만들기를 선택할 때만 로그인으로 이동한다', async ({ page }) => {
    await page.goto('/kit')
    const room = page.getByRole('link', { name: '미션방 만들기', exact: true })
    await expect(room).toHaveAttribute('href', /^\/recreation\/mission(?:\?|$)/)
    await room.click()
    await expect(page).toHaveURL(/\/login(?:\?|$)/)
    await expect(page.getByRole('button', { name: 'Google로 계속하기' })).toBeVisible()
  })
})
