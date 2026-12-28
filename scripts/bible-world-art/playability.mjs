import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium, devices, expect, webkit } from '@playwright/test'

// Runs exclusively through qa.mjs's isolated local app and fake account.
// No camera/position injection: drive the same controls, read the actual HUD
// coordinates and cross the real in-app links rather than opening scene mocks.
export async function playability({ engineName, openIsolatedPage, openVillage, exerciseJoystick, out, cli }) {
  const character = cli.includes('--paul') ? 'paul' : 'mary'
  const dir = join(out, 'playtest', character === 'paul' ? 'controls-paul' : 'controls')
  await mkdir(dir, { recursive: true })
  const browser = await (engineName === 'webkit' ? webkit : chromium).launch(engineName === 'webkit' ? {} : {
    args: ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  })
  try {
    const device = { ...devices['iPhone 15'], viewport: { width: 390, height: 844 } }
    const client = await openIsolatedPage(browser, { device, avatarId: 'daniel' })
    const { page, errors } = client
    const shot = name => page.screenshot({ path: join(dir, engineName + '-' + name + '.png'), scale: 'css' })
    const button = name => page.getByRole('button', { name, exact: true })
    const exit = page.getByRole('link', { name: '마을로 나가기', exact: true })
    const { world } = await openVillage(page, '/pray?character=' + character)
    const chapel = page.locator('[data-prayer-room-viewport] [data-renderer]')
    const portals = world.getByRole('navigation', { name: '성전 앞 광장에서 갈 수 있는 곳' })
    const position = async node => {
      const value = await node.getAttribute(node === world ? 'data-world-position' : 'data-chapel-position')
      assert.match(value ?? '', /^-?[\d.]+,-?[\d.]+$/)
      return value.split(',').map(Number)
    }
    async function hold(node, key, goal, verifySolid = false) {
      await page.keyboard.down(key)
      try {
        await expect.poll(async () => goal(...await position(node)), {
          message: key + ' → ' + goal, timeout: 20_000, intervals: [25, 35, 45],
        }).toBe(true)
        const contact = await position(node)
        if (verifySolid) {
          // Keep applying input for multiple position-report intervals.
          await page.waitForTimeout(350)
          assert.deepEqual(await position(node), contact, 'player must stop at the solid surface')
        }
        return contact
      } finally { await page.keyboard.up(key) }
    }
    const verifyReturn = async () => {
      await exit.tap()
      await expect(page).toHaveURL(url => url.pathname === '/pray' && url.searchParams.get('character') === character && url.searchParams.get('from') === 'chapel', { timeout: 25_000 })
      await expect(world).toHaveAttribute('data-world-mode', '3d', { timeout: 25_000 })
      await expect(world).toHaveAttribute('data-world-avatar-preset', character)
      await expect(portals).toBeVisible()
    }

    const joystick = await exerciseJoystick(client, world, engineName)
    await button('달리기').tap()
    await expect(button('달리기')).toHaveAttribute('aria-pressed', 'true')
    await hold(world, 'ArrowUp', (_x, z) => z < -16.25)
    await expect(portals).toBeVisible()
    await shot('01-door')
    const door = await hold(world, 'ArrowUp', (_x, z) => z === -18.82, true)
    await portals.getByRole('link', { name: '교회' }).tap()
    await expect(page).toHaveURL(url => url.pathname === '/pray/chapel' && url.searchParams.get('character') === character, { timeout: 25_000 })
    await expect(chapel).toHaveAttribute('data-renderer', '3d', { timeout: 25_000 })
    await expect(chapel).toHaveAttribute('data-chapel-avatar-preset', character)
    const altar = await hold(chapel, 'ArrowUp', (_x, z) => z === -4.28, true)
    await shot('02-altar')
    await hold(chapel, 'ArrowDown', (_x, z) => z >= -1.67)
    await hold(chapel, 'ArrowRight', x => x > 1.88)
    await button('앉기').tap()
    await expect(chapel).toHaveAttribute('data-chapel-pose', 'sit')
    await page.waitForTimeout(650) // settle the pose transition
    const seat = await position(chapel)
    await shot('03-seated')
    await button('일어서기').tap()
    await expect(chapel).toHaveAttribute('data-chapel-pose', 'stand')
    await hold(chapel, 'ArrowLeft', x => x <= .2)
    await button('기도하기').tap()
    await expect(chapel).toHaveAttribute('data-chapel-pose', 'pray')
    await page.waitForTimeout(750)
    await shot('04-kneeling')
    await button('기도 마치기').tap()
    await expect(chapel).toHaveAttribute('data-chapel-pose', 'stand')
    await verifyReturn()
    await portals.getByRole('link', { name: '골고다' }).tap()
    await expect(page).toHaveURL(url => url.pathname === '/pray/golgotha' && url.searchParams.get('character') === character, { timeout: 25_000 })
    const trail = page.locator('[data-trail-mode]')
    await expect(trail).toHaveAttribute('data-trail-mode', '3d', { timeout: 25_000 })
    await expect(trail).toHaveAttribute('data-trail-avatar-preset', character)
    await button('길 걷기').tap()
    await expect(button('잠시 멈추기')).toBeVisible()
    await page.waitForTimeout(950)
    await button('잠시 멈추기').tap()
    await expect(button('걷기')).toBeVisible()
    await shot('05-paused')
    await button('걷기').tap()
    await expect(button('잠시 멈추기')).toBeVisible()
    await expect(page.getByRole('heading', { name: '성문 앞' })).toBeVisible({ timeout: 24_000 })
    await shot('06-gate')
    await verifyReturn()
    assert.deepEqual(errors, [])
    return { joystick, door, altar, seat, stoodAndPrayed: true, pausedAndReachedGate: true, returns: 2 }
  } finally { await browser.close() }
}
