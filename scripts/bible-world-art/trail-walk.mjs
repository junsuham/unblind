import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium, devices, expect, webkit } from '@playwright/test'

// This runs through the loopback-only qa.mjs fixture. Advance the full walk
// with real tap events; never jump to an internal progress value or fake time.
export async function walkTrail({ engineName, openIsolatedPage, base, out, cli }) {
  const tag = cli.find(arg => arg.startsWith('--tag='))?.slice(6) ?? 'trail-walk'
  assert.match(tag, /^[a-z0-9-]+$/)
  const dir = join(out, 'playtest', tag)
  await mkdir(dir, { recursive: true })
  const isWebKit = engineName === 'webkit'
  const browser = await (isWebKit ? webkit : chromium).launch(isWebKit ? {} : {
    args: ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  })
  try {
    const device = { ...devices['iPhone 15'], viewport: { width: 390, height: 844 } }
    const { page, errors } = await openIsolatedPage(browser, { device })
    const character = cli.includes('--paul') ? 'paul' : 'mary'
    await page.goto(base + '/pray/golgotha?character=' + character, { waitUntil: 'domcontentloaded', timeout: 80_000 })
    await page.bringToFront()
    await page.addStyleTag({ content: 'nextjs-portal{ display:none }' })
    await expect(page.locator('[data-trail-mode]')).toHaveAttribute('data-trail-mode', '3d', { timeout: 30_000 })
    await expect(page.locator('[aria-label="언블라인드 시작 화면"]')).toBeHidden({ timeout: 8000 })
    const stops = ['길의 시작', '성문 앞', '사람들 사이로', '짐을 나눈 사람', '돌길 오르막', '골고다 정상']
    const capture = label => page.screenshot({ path: join(dir, [engineName, character, label].join('-') + '.png'), scale: 'css' })
    for (const [i, stop] of stops.entries()) {
      await expect(page.getByRole('heading', { name: stop, exact: true })).toBeVisible({ timeout: 60_000 })
      await expect(page.locator('[data-trail-avatar-preset]')).toHaveAttribute('data-trail-avatar-preset', character)
      await expect(page.locator('[data-trail-mode]')).toHaveAttribute('data-trail-mode', '3d')
      await page.waitForTimeout(750)
      await capture('stop-' + (i + 1))
      console.log('Reached', i + 1, stop)
      if (i === stops.length - 1) break
      await page.getByRole('button', { name: i === 0 ? '길 걷기' : '계속 걷기', exact: true }).tap()
      await expect(page.getByRole('button', { name: '잠시 멈추기' })).toBeVisible()
      await page.waitForTimeout(i < 2 ? 1200 : 3200)
      await capture('walk-' + (i + 1))
    }
    await page.getByRole('link', { name: '빈 무덤으로', exact: true }).tap()
    await expect(page.locator('[data-world-mode]')).toHaveAttribute('data-world-mode', '3d', { timeout: 30_000 })
    await expect(page).toHaveURL(base+'/pray?character='+character+'&from=tomb')
    await expect(page.locator('[data-site-action="tomb"]')).toBeVisible()
    await capture('tomb')
    await expect(page.locator('[data-world-avatar-preset]')).toHaveAttribute('data-world-avatar-preset', character)
    assert.deepEqual(errors, [])
    return { character, stops: stops.length, arrivedAtTomb: true }
  } finally { await browser.close() }
}
