import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium, devices, expect, webkit } from '@playwright/test'

const path = '/api/bible-world/episode'
const route = [['house', '231'], ['bethesda', '312'], ['temple', '132'], ['olives', '231']]
const readPosition = async world => (await world.getAttribute('data-world-position')).split(',').map(Number)

// A browser-level sample, not whole-process RAM, GPU frame time, or a production payload.
async function timing(page) {
  return page.evaluate(() => {
    const entries = [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')]
    const sum = key => entries.reduce((n, entry) => n + (entry[key] || 0), 0) || null
    return {
      navigationElapsedMs: Math.round(performance.now()),
      transferBytes: sum('transferSize'), encodedBodyBytes: sum('encodedBodySize'),
      resourcesWithTransferSize: entries.filter(entry => entry.transferSize > 0).length,
      resourceEntries: entries.length, jsHeapBytes: performance.memory?.usedJSHeapSize ?? null,
    }
  })
}

async function manualControls(page, world, mobile) {
  const start = await readPosition(world)
  const moved = () => expect.poll(async () => {
    const [x, z] = await readPosition(world)
    return Math.hypot(x - start[0], z - start[1])
  }, { timeout: 10_000 }).toBeGreaterThan(.55)
  if (mobile) {
    // Playwright WebKit supports native taps but no touchscreen swipes. The
    // joystick and camera are therefore explicitly tested with pointer drags.
    const box = await world.getByRole('button', { name: '이동 조이스틱' }).boundingBox()
    const x = box.x + box.width / 2
    await page.mouse.move(x, box.y + box.height / 2)
    await page.mouse.down()
    try {
      await page.mouse.move(x, box.y + box.height / 6, { steps: 4 })
      await moved()
    } finally { await page.mouse.up() }
  } else {
    await page.keyboard.down('ArrowUp')
    try { await moved() } finally { await page.keyboard.up('ArrowUp') }
  }
  const before = await world.getAttribute('data-world-camera')
  const { width, height } = page.viewportSize()
  await page.mouse.move(width * .62, height * .43)
  await page.mouse.down()
  try { await page.mouse.move(width * .37, height * .47, { steps: 8 }) }
  finally { await page.mouse.up() }
  await expect(world).not.toHaveAttribute('data-world-camera', before)
  return { start, end: await readPosition(world), cameraBefore: before, cameraAfter: await world.getAttribute('data-world-camera') }
}

export async function playEpisode({ engineName, openIsolatedPage, openVillage, base, out, cli, account = false }) {
  if (account) assert.match(base, /^http:\/\/localhost:\d+$/)
  else assert.equal(base, 'http://localhost:3148')
  assert.ok(['webkit', 'chromium'].includes(engineName))
  const mobile = engineName === 'webkit'
  const character = cli.includes('--mary') ? 'mary' : 'paul'
  const dir = join(out, '..', 'bible-world-qa-20261217', account ? 'account' : '', engineName)
  await mkdir(dir, { recursive: true })
  const device = mobile ? { ...devices['iPhone 15'], viewport: { width: 390, height: 844 } }
    : { viewport: { width: 1280, height: 800 } }
  const browser = mobile ? await webkit.launch()
    : await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--enable-webgl'] })
  const run = {
    engineName, browser: browser.version(), viewport: device.viewport, character, base,
    inputs: mobile ? 'WebKit emulation: touch taps, mouse drags' : 'ArrowUp, mouse drag, click',
    authentication: account ? 'Local Supabase Auth + PostgREST + PostgreSQL' : 'Fixture + PGlite',
    measurements: 'Local Next; Resource Timing per navigation, not cumulative. Null = unavailable.',
    started: new Date().toISOString(), pass: false, shots: [], visits: [], versions: [],
    consoleErrors: [], pageErrors: [], requests: [], failures: [], statusCounts: {},
  }
  const createPage = async session => {
    const client = await openIsolatedPage(browser, { solo: true, device, avatarId: character })
    const { page } = client
    page.setDefaultTimeout(15_000)
    page.on('console', m => {
      if (m.type() === 'error') run.consoleErrors.push({ session, text: m.text().slice(0, 350) })
    })
    page.on('pageerror', error => run.pageErrors.push({ session, message: error.message }))
    page.on('requestfailed', req => run.failures.push({
      session, path: new URL(req.url()).pathname, error: req.failure()?.errorText,
    }))
    page.on('response', response => {
      const key = response.status()
      run.statusCounts[key] = (run.statusCounts[key] ?? 0) + 1
      const url = new URL(response.url())
      if (url.pathname === path || key >= 400) {
        const req = response.request()
        run.requests.push({ session, method: req.method(), path: url.pathname, status: key })
      }
    })
    return client
  }
  const click = locator => mobile ? locator.tap() : locator.click()
  const entrance = '/pray?character=' + character
  const shot = async (page, name) => {
    const file = name + '.png'
    const pictures = page.locator('[data-art] img:visible')
    for (const img of await pictures.all()) {
      await expect(img.locator('..')).toHaveCSS('opacity', '1')
      assert.ok(await img.evaluate(el => el.naturalWidth >= 1200))
    }
    await page.screenshot({ path: join(dir, file), scale: 'css', timeout: 15_000 })
    run.shots.push(file)
  }
  const version = async (page, n) => {
    const journal = page.locator('[data-episode-journal]')
    await expect(journal).toBeVisible()
    await expect(journal).toHaveAttribute('data-version', String(n), { timeout: 25_000 })
    run.versions.push(n)
    if (n === 5) await expect(journal.locator('h2')).toContainText('여정 완료')
  }
  let active
  try {
    const first = await createPage('original')
    const { page, errors, context } = first
    active = page
    let injected = false
    await page.route(base + path, async interceptor => {
      const request = interceptor.request()
      const body = request.method() === 'POST' ? request.postDataJSON() : null
      if (!account && !injected && body?.action === 'house' && body.proof === '231') {
        injected = true
        return interceptor.fulfill({ status: 503, json: { error: '저장할 수 없어요. 다시 시도해 주세요.' } })
      }
      return interceptor.fallback()
    })
    const { world, gl } = await openVillage(page, entrance)
    run.gl = gl
    await expect(world).toHaveAttribute('data-world-avatar-preset', character)
    const open = page.locator('[data-episode-open]')
    const dialog = page.locator('[data-episode-journal]')
    const press = selector => click(dialog.locator(selector))
    const submit = () => press('[data-episode-submit]')
    const arrange = async order => {
      for (const piece of order) await press('[data-piece="' + piece + '"]')
    }
    await open.click({ trial: true })
    run.atControl = await timing(page)
    await shot(page, '00-start')
    run.movement = await manualControls(page, world, mobile)
    await shot(page, '01-manual-move')
    const sprint = world.getByRole('button', { name: '달리기', exact: true })
    const runFast = async () => {
      if (await sprint.getAttribute('aria-pressed') !== 'true') await click(sprint)
      await expect(sprint).toHaveAttribute('aria-pressed', 'true')
    }
    await runFast()
    await click(open)
    await version(page, 0)
    await shot(page, '02-journal')
    await click(dialog.getByRole('button', { name: /크게 보기/ }))
    await shot(page, '03-enlarged')
    await click(dialog.getByRole('button', { name: '큰 그림 닫기' }))
    await press('[data-episode-start]')
    await version(page, 1)
    const restore = async n => {
      await press('[data-episode-close]')
      await expect(dialog).toBeHidden()
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 80_000 })
      await openVillage(page)
      if (n !== 5) await runFast()
      await click(open)
      await version(page, n)
      await shot(page, 'restored-v' + n)
    }
    for (const [index, [site, order]] of route.entries()) {
      const begin = Date.now()
      await press('[data-episode-go="' + site + '"]')
      await expect(dialog).toBeHidden()
      await expect(open).toHaveAttribute('data-here', site, { timeout: 100_000 })
      await expect(page.locator('[aria-label="길 안내 중지"]')).toHaveCount(0, { timeout: 15_000 })
      await expect(world).toHaveAttribute('data-world-mode', '3d')
      run.visits.push({ site, walkMs: Date.now() - begin, position: await readPosition(world) })
      await shot(page, site + '-view')
      await click(open)
      await version(page, index + 1)
      await press('[data-investigate="' + site + '"]')
      if (site !== 'olives') {
        for (const i of [0,2,1]) {
          await press('[data-lens="' + i + '"]')
          await press('[data-discover]')
          await shot(page, site+'-detail-'+i)
        }
        await press('[data-assemble]')
      }
      await shot(page, site + '-task')
      if (!index) {
        await arrange('123')
        await submit()
        await expect(dialog.locator('[data-episode-error]')).toBeVisible()
        await version(page, 1)
        await shot(page, 'wrong-order')
        await press('[data-episode-reset]')
        await expect(dialog.locator('[data-episode-error]')).toBeHidden()
      }
      await arrange(order)
      if (site !== 'olives') {
        const pieces = dialog.locator('[data-reconstruction] [data-cut]')
        assert.deepEqual(await pieces.evaluateAll(items => items.map(el => el.dataset.cut)), ['0','1','2'])
      }
      await shot(page, site + '-assembled')
      if (!index && !account) {
        await submit()
        await expect(dialog.locator('[data-episode-error]')).toBeVisible()
        assert.ok(injected, 'the save must have reached the local 503 interceptor')
        await version(page, 1)
        await shot(page, 'save-failed')
      }
      await submit()
      await version(page, index + 2)
      await shot(page, site + '-saved')
      if (site !== 'olives') await press('[data-episode-list]')
      if (!index) await restore(2)
      console.log('Episode saved:', site, index + 2)
    }
    run.beforeReload = await timing(page)
    await restore(5)
    await expect(dialog.locator('button > [data-art=olives]')).toBeVisible()
    await click(dialog.locator('details summary').first())
    await shot(page, 'review-first')
    run.afterReload = await timing(page)
    assert.deepEqual(errors, [])
    await context.close()

    // Same database, new browser storage: no local progress or existing tab.
    const fresh = await createPage('clean-context')
    active = fresh.page
    await openVillage(fresh.page, entrance)
    await click(fresh.page.locator('[data-episode-open]'))
    await version(fresh.page, 5)
    await shot(fresh.page, 'clean-context-v5')
    assert.deepEqual(fresh.errors, [])
    await fresh.context.close()
    if (account) {
      const other = await openIsolatedPage(browser, { device, account: 'B' })
      active = other.page
      await openVillage(active, '/pray?character=mary')
      await click(active.locator('[data-episode-open]'))
      await version(active, 0)
      await expect(active.locator('[data-episode-start]')).toBeVisible()
      await shot(active, 'separate-account-v0')
      assert.deepEqual(other.errors, [])
      await other.context.close()
    }
    run.pass = true
    return { pass: true, dir, visits: run.visits, versions: run.versions, atControl: run.atControl }
  } catch (error) {
    run.error = String(error)
    if (active && !active.isClosed()) await shot(active, 'failure').catch(() => {})
    throw error
  } finally {
    run.finished = new Date().toISOString()
    await browser.close()
    await writeFile(join(dir, 'episode.json'), JSON.stringify(run, null, 2) + '\n')
  }
}
