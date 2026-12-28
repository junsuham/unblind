import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium, devices, expect, webkit } from '@playwright/test'

// Shoot the live WebGL canvas with the normal HUD and camera. The local
// fixture replaces only account and multiplayer services, never the scene.
export async function artPass({ engineName, openIsolatedPage, openVillage, base, out, cli }) {
  const tag = cli.find(v => v.startsWith('--tag='))?.slice(6) || engineName
  assert.match(tag, /^[\w-]+$/)
  const dir = join(out, 'direction', tag)
  await mkdir(dir, { recursive: true })
  const browser = engineName === 'webkit' ? await webkit.launch() :
    await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--enable-webgl'] })
  try {
    const names = cli.includes('--both') ? ['mary', 'paul'] : [cli.includes('--paul') ? 'paul' : 'mary']
    const viewport = cli.includes('--wide') ? { width: 844, height: 390 } : { width: 390, height: 844 }
    for (const character of names) {
      const open = () => openIsolatedPage(browser, {
        device: { ...devices['iPhone 15'], viewport }, solo: !cli.includes('--peers'),
      })
      let { page, errors, context } = await open()
      const capture = async (label, delay) => {
        await page.waitForTimeout(delay)
        await page.screenshot({ path: join(dir, character + '-' + label + '.png'), scale: 'css' })
        console.log('Captured', character, label)
      }
      const go = async route => {
        // Close each scene like a standalone app, not via hard navigation
        // while WebKit still has its keepalive presence request in flight.
        assert.deepEqual(errors, [])
        await context.close()
        ;({ page, errors, context } = await open())
        await page.goto(base + '/pray/' + route + '?character=' + character, { waitUntil: 'domcontentloaded', timeout: 80_000 })
        await page.bringToFront()
        await page.addStyleTag({ content: 'nextjs-portal{ display:none }' })
        await expect(page.locator('[aria-label="언블라인드 시작 화면"]')).toBeHidden({ timeout: 8000 })
      }
      if (!cli.includes('--indoors')) {
        const { world } = await openVillage(page, '/pray?character=' + character)
        await expect(world).toHaveAttribute('data-world-avatar-preset', character)
        await expect(page.locator('[data-bible-world-opening]')).toBeHidden({ timeout: 12000 })
        await capture('village', 950)
      }
      await go('chapel')
      const chapel = page.locator('[data-chapel-art]')
      await expect(chapel).toHaveAttribute('data-chapel-art', 'ready', { timeout: 30_000 })
      await expect(chapel).toHaveAttribute('data-chapel-avatar-preset', character)
      await capture('standing', 850)
      await page.getByRole('button', { name: '기도하기', exact: true }).tap()
      await expect(chapel).toHaveAttribute('data-chapel-pose', 'pray')
      await capture('church', 1500)
      await page.getByRole('button', { name: '기도 마치기' }).tap()
      await expect(chapel).toHaveAttribute('data-chapel-pose', 'stand')
      if (!cli.includes('--indoors')) {
        await go('golgotha')
        await expect(page.locator('[data-trail-mode]')).toHaveAttribute('data-trail-mode', '3d', { timeout: 30_000 })
        await expect(page.locator('[data-trail-avatar-preset]')).toHaveAttribute('data-trail-avatar-preset', character)
        await page.getByRole('button', { name: '길 걷기', exact: true }).tap()
        await expect(page.getByRole('button', { name: '잠시 멈추기' })).toBeVisible()
        await capture('golgotha', 1200)
        if (cli.includes('--street')) {
          await page.getByRole('button', { name: '계속 걷기', exact: true }).tap({ timeout: 45_000 })
          await capture('street', 1560)
        }
      }
      assert.deepEqual(errors, [])
      await context.close()
    }
    return { names, viewport, dir }
  } finally { await browser.close() }
}
