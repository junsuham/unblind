// Run against account-qa.mjs --ui only. No URL or cookie is accepted on the command line.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { expect, webkit, devices } from '@playwright/test'
import { attachAccount } from './account-browser.mjs'
import { playEpisode } from './episode-play.mjs'

const root = process.argv[2]
const out = join(process.cwd(), 'output/bible-world-art')
const probe = await webkit.launch()
let base
try {
  const context = await probe.newContext()
  const { origin } = await attachAccount(context, root, 'A')
  assert.match(origin, /^http:\/\/localhost:\d+$/)
  base = origin
} finally { await probe.close() }

async function openIsolatedPage(browser, { device, account = 'A' }) {
  const context = await browser.newContext({ ...device, serviceWorkers: 'block' })
  const { origin } = await attachAccount(context, root, account)
  assert.equal(base, origin)
  await context.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin !== base) return route.abort('blockedbyclient')
    if (url.pathname === '/api/telemetry') return route.fulfill({ status: 204 })
    return route.continue()
  })
  // The immutable QA copy needs no dev hot-reload. Keep its socket open so
  // compiling the second page cannot force a reload during navigation.
  await context.routeWebSocket(/.*/, ws => {
    const url = new URL(ws.url())
    if (url.host !== new URL(base).host) return ws.close()
    if (url.pathname.includes('webpack-hmr')) return ws.onMessage(() => {})
    ws.connectToServer()
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.name))
  page.on('response', response => {
    const path = new URL(response.url()).pathname
    if (response.status() >= 400 && !(path === '/api/bible-world/episode' && response.status() === 422)) {
      errors.push([response.status(), path])
    }
  })
  return { page, context, errors }
}
async function openVillage(page, path) {
  if (path) await page.goto(base + path, { waitUntil: 'domcontentloaded', timeout: 80000 })
  await page.bringToFront()
  await page.addStyleTag({ content: 'nextjs-portal { display:none }' })
  const world = page.locator('[data-world-mode]')
  await expect(world).toHaveAttribute('data-world-mode','3d', { timeout: 30000 })
  await expect(page.locator('[data-bible-world-opening]')).toBeHidden()
  const gl = await world.locator('canvas').evaluate(canvas => {
    const ctx = canvas.getContext('webgl2')
    return { version: ctx?.getParameter(ctx.VERSION), width: canvas.width, height: canvas.height }
  })
  assert.match(gl.version || '', /WebGL 2/)
  return { world, gl }
}
const cli = process.argv.slice(3)
const engineName = cli.includes('--chromium') ? 'chromium' : 'webkit'
if (cli.includes('--chat')) await checkChat()
else console.log(await playEpisode({ engineName, openIsolatedPage, openVillage, base, out, cli, account: true }))

async function checkChat() {
  const dir = join(out, '..', 'bible-world-qa-20261217', 'account', 'chat')
  await mkdir(dir, { recursive: true })
  const browser = await webkit.launch()
  const device = { ...devices['iPhone 15'], viewport: { width: 390, height: 844 } }
  const a = await openIsolatedPage(browser, { device })
  const b = await openIsolatedPage(browser, { device, account: 'B' })
  const page = a.page
  const shot = name => page.screenshot({ path: join(dir, name + '.png'), scale: 'css' })
  const thread = p => p.getByRole('list', { name: '최근 대화' })
  const button = name => page.getByRole('button', { name, exact: true })
  const dialog = page.locator('dialog[open]')
  const suffix = String(Date.now()).slice(-4)
  const fromB = '함께 마을을 걸어요 ' + suffix
  const fromA = '반가워요 ' + suffix
  const send = async (p, message) => {
    await p.bringToFront()
    const input = p.getByRole('textbox', { name: '보낼 채팅 메시지' })
    await input.fill(message)
    await p.getByRole('button', { name: '채팅 보내기' }).tap()
    await expect(thread(p).getByText(message)).toBeVisible({ timeout: 12000 })
    await input.blur()
  }
  async function checkBlock(nickname) {
    await b.page.bringToFront()
    // Wait for a post-block snapshot, not just a brief absence before a poll.
    const refresh = b.page.waitForResponse(r => r.url() === base + '/api/prayer-room/live' && r.ok())
    await refresh
    await expect(thread(b.page).getByText(fromB)).toBeVisible()
    await expect(thread(b.page).getByText(fromA)).toHaveCount(0)
    await page.bringToFront()
    await page.goto(base + '/pray/chapel?character=paul', { waitUntil: 'domcontentloaded', timeout: 80000 })
    await page.addStyleTag({ content: 'nextjs-portal {display:none}' })
    await expect(thread(page).getByText(fromA)).toBeVisible({ timeout: 30000 })
    await expect(thread(page).getByText(fromB)).toHaveCount(0)
    await button('신고·문의').tap()
    await button('차단 목록').tap()
    await expect(dialog.getByText(nickname, { exact:true })).toBeVisible()
    await shot('03-church-block-list')
    await dialog.getByText(nickname, { exact:true }).tap()
    await button('차단 해제하기').tap()
    await expect(dialog.getByRole('status')).toContainText('해제했어요')
    await button('닫기').tap()
    await expect(thread(page).getByText(fromB)).toBeVisible({ timeout: 12000 })
    await shot('04-restored')
  }
  try {
    const chapel = await a.context.request.get(base + '/pray/chapel?character=paul')
    assert.equal(chapel.status(), 200)
    await chapel.dispose()
    await openVillage(b.page, '/pray?character=mary')
    await send(b.page, fromB)
    await openVillage(page, '/pray?character=paul')
    await expect(thread(page).getByText(fromB)).toBeVisible({ timeout: 12000 })
    await send(page, fromA)
    await expect(thread(page).getByRole('button').filter({ hasText: fromA })).toHaveCount(0)
    const target = thread(page).getByRole('button').filter({ hasText: fromB })
    const nickname = await target.locator('b').innerText()
    await target.tap()
    await button('메시지 신고').tap()
    await dialog.locator('select').selectOption('other')
    await shot('01-report')
    await button('신고 접수하기').tap()
    await expect(dialog.getByRole('status')).toContainText('접수했어요')
    await shot('02-accepted')
    await button('사용자 차단').tap()
    await button('차단하기').tap()
    await expect(dialog.getByRole('status')).toContainText('차단했어요')
    await button('닫기').tap()
    await expect(thread(page).getByText(fromB)).toHaveCount(0)
    await checkBlock(nickname)
    assert.deepEqual([...a.errors, ...b.errors], [])
    const result = { report: true, block: true, otherUserFiltered: true, restoredInChurch: true, unblock: true, errors: [] }
    await writeFile(join(dir, 'checks.json'), JSON.stringify(result, null, 2) + '\n')
    console.log(result)
  } catch (error) {
    await shot('failure').catch(() => {})
    console.error('Local response errors', a.errors, b.errors)
    throw error
  } finally { await browser.close() }
}
