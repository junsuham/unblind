import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium, devices, expect, webkit } from '@playwright/test'

// Only intercept loopback. The existing sandbox keeps owning every other URL.
async function testChatSafety({ page, thread, snap, original, world }) {
  const base = new URL(page.url()).origin
  assert.equal(base, 'http://localhost:3148')
  const live = base + '/api/prayer-room/live'
  const safety = base + '/api/prayer-room/safety'
  const messageId = '76d52934-31c8-4ffe-93b6-76cb0bf8092d'
  const blocked = { blockId: 'block-fixture-handle', nickname: '요셉-B' }
  const other = { id: messageId, nickname: blocked.nickname, text: '마을과 교회에서 함께 나눠요.', mine: false }
  const own = { id: 'fixture-own', nickname: '마리아-A', text: original, mine: true }
  const dialog = page.getByRole('dialog')
  const flag = page.getByRole('button', { name: '신고·문의' })
  const direct = thread.getByRole('button', { name: /요셉-B.*신고·차단/ })
  const button = name => dialog.getByRole('button', { name, exact: true })
  let hidden = false, reports = 0, locked = false, expire = false, viewer = ''
  let held
  const requests = []
  const fixture = async route => {
    const request = route.request()
    const body = request.postDataJSON()
    if (body.leave || typeof body.chat === 'string') return route.fallback()
    viewer = request.headers()['x-world-viewer']
    const peers = hidden || body.position?.chapelZ == null ? [] : [{
      id: 'peer-key-must-not-be-displayed', nickname: blocked.nickname, avatarId: 'joseph',
      x: 92, chapelZ: 100, y: 66, facing: 'right', isPraying: false,
    }]
    const messages = (hidden ? [own] : [own, other]).map(item => ({ ...item, sentAt: new Date().toISOString() }))
    if (locked) await new Promise(resolve => { held = resolve })
    await route.fulfill({ json: { peers, messages, chatSent: false } })
  }
  await page.route(live, fixture)
  await page.route(safety, async route => {
    const request = route.request()
    assert.equal(request.method(), 'POST')
    assert.ok(viewer && request.headers()['x-world-viewer'] === viewer)
    const body = request.postDataJSON()
    requests.push(body)
    if (expire) return route.fulfill({ status: 403, body: '' })
    if (body.action === 'list') {
      assert.deepEqual(body, { action: 'list' })
      return route.fulfill({ json: { ok: true, blocks: hidden ? [blocked] : [] } })
    }
    if (body.action === 'report') {
      assert.deepEqual(body, { action: 'report', messageId, reason: 'spam' })
      if (++reports === 1) return route.fulfill({ status: 429, json: { error: '잠시 후 다시 시도해 주세요.' } })
      return route.fulfill({ json: { ok: true, duplicate: reports > 2 } })
    }
    if (body.action === 'block') {
      assert.deepEqual(body, { action: 'block', messageId })
      hidden = true
    } else {
      assert.deepEqual(body, { action: 'unblock', blockId: blocked.blockId })
      hidden = false
    }
    return route.fulfill({ json: { ok: true } })
  })

  await expect(direct).toBeVisible({ timeout: 8000 })
  await expect(thread.getByRole('button')).toHaveCount(1)
  await direct.tap()
  await expect(button('메시지 신고')).toBeVisible()
  await snap('safety')
  const inVillage = await world.count()
  const start = inVillage && await world.getAttribute('data-world-position')
  await page.keyboard.down('ArrowUp')
  await page.keyboard.press('j')
  await page.waitForTimeout(300)
  await page.keyboard.up('ArrowUp')
  if (inVillage) assert.equal(await world.getAttribute('data-world-position'), start)
  await expect(dialog).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  assert.equal(requests.length, 0)
  await flag.tap()
  await expect(dialog.getByRole('link', { name: '신고·문의' })).toHaveAttribute('href', '/support')
  await expect(dialog.getByRole('list').getByRole('button')).toHaveCount(1)
  await dialog.getByRole('button', { name: /요셉-B.*신고·차단/ }).tap()
  await button('메시지 신고').tap()
  const send = button('신고 접수하기')
  await expect(send).toBeDisabled()
  await dialog.getByLabel('신고 사유').selectOption('spam')
  assert((await dialog.getByLabel('신고 사유').boundingBox()).height >= 44)
  assert((await dialog.boundingBox()).width <= page.viewportSize().width)
  await snap('report')
  await send.tap()
  await expect(dialog.getByRole('alert')).toContainText('잠시 후')
  await send.tap()
  await expect(dialog.getByRole('status')).toContainText('신고를 접수했어요')
  await button('메시지 신고').tap()
  await dialog.getByLabel('신고 사유').selectOption('spam')
  await send.tap()
  await expect(dialog.getByRole('status')).toContainText('이미 접수')
  await button('사용자 차단').tap()
  assert(!hidden)
  // Return a pre-block snapshot *after* the commit. It must not resurrect the user.
  locked = true
  await expect.poll(() => !!held, { timeout: 6000 }).toBe(true)
  await button('차단하기').tap()
  await expect(dialog.getByRole('status')).toContainText('차단했어요')
  locked = false
  held()
  await page.waitForTimeout(300)
  await expect(page.getByText(other.text)).toHaveCount(0)
  await expect(page.getByText(blocked.nickname)).toHaveCount(0)
  await button('차단 목록').tap()
  await expect(dialog.getByText(blocked.nickname)).toBeVisible()
  assert.doesNotMatch(await dialog.innerHTML(), /block-fixture-handle|peer-key-must-not-be-displayed/)
  await snap('blocks')
  await dialog.getByRole('button', { name: /요셉-B.*차단 해제/ }).tap()
  await expect(button('차단 해제하기')).toBeVisible()
  assert(hidden)
  await button('차단 해제하기').tap()
  await expect(dialog.getByText('차단한 사용자가 없어요.')).toBeVisible()
  await button('닫기').tap()
  await expect(direct).toBeVisible({ timeout: 8000 })
  expire = true
  await flag.tap()
  await button('차단 목록').tap()
  await expect(page.locator('[data-world-chat-expired]')).toBeVisible()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText(other.text)).toHaveCount(0)
  await page.unroute(live, fixture)
  await page.unroute(safety)
  return requests.map(item => item.action)
}

// qa.mjs limits all requests to loopback and intercepts every live exchange.
export async function worldChat({ engineName, openIsolatedPage, openVillage, out }) {
  const dir = join(out, 'chat-check')
  await mkdir(dir, { recursive: true })
  const browser = engineName === 'webkit' ? await webkit.launch() :
    await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--enable-webgl'] })
  try {
    const { page, errors, polls } = await openIsolatedPage(browser, {
      device: { ...devices['iPhone 15'], viewport: { width: 390, height: 844 } },
    })
    const { world } = await openVillage(page, '/pray?character=mary')
    const input = page.getByRole('textbox', { name: '보낼 채팅 메시지' })
    const send = page.getByRole('button', { name: '채팅 보내기' })
    const thread = page.getByRole('list', { name: '최근 대화' })
    const joystick = page.getByRole('button', { name: '이동 조이스틱' })
    const portals = page.getByRole('navigation', { name: '성전 앞 광장에서 갈 수 있는 곳' })
    const snap = name => page.screenshot({ path: join(dir, engineName + '-' + name + '.png'), scale: 'css' })
    async function validateDock(space) {
      const chat = page.getByRole('region', { name: space + ' 채팅' })
      await expect(chat).toBeVisible()
      const dock = await chat.boundingBox()
      const controls = await joystick.boundingBox()
      assert(dock && controls && controls.y + controls.height <= dock.y)
      assert(Math.abs(page.viewportSize().height - dock.y - dock.height - 4) <= 1, JSON.stringify(dock))
      if (await portals.isVisible()) {
        const links = await portals.boundingBox()
        const label = await world.getByText('마리아-A', { exact: true }).first().boundingBox()
        assert(links && label && links.y > 0 && links.y + links.height <= Math.min(controls.y, label.y))
      }
    }
    const first = '마을에서 인사해요'
    const second = '교회에서 만나요'
    await expect(page.locator('[data-bible-world-opening]')).toBeHidden()
    await validateDock('마을')
    await snap('village')
    const start = await world.getAttribute('data-world-position')
    await input.tap()
    await expect(page.getByText('마을 · 교회 공용', { exact: true })).toBeVisible()
    await page.keyboard.down('w')
    await page.waitForTimeout(420)
    await page.keyboard.up('w')
    assert.equal(await world.getAttribute('data-world-position'), start)
    await input.fill(first)
    await send.tap()
    await expect(thread.getByText(first)).toBeVisible()
    const sent = polls.find(row => row.chat === first)
    assert.equal(sent.position.chapelZ, undefined)
    assert.equal(sent.position.avatarId, 'mary')
    await input.blur()
    await page.getByRole('button', { name: '달리기' }).tap()
    await page.keyboard.down('ArrowUp')
    try { await expect(portals).toBeVisible({ timeout: 25000 }) }
    catch (error) {
      console.error('Position before/after moving:', start, await world.getAttribute('data-world-position'))
      throw error
    }
    finally { await page.keyboard.up('ArrowUp') }
    await validateDock('마을')
    await snap('door')
    await portals.getByRole('link', { name: '교회', exact: true }).tap()
    await expect(page.getByRole('heading', { name: '교회', exact: true })).toBeVisible({ timeout: 25000 })
    await expect(joystick).toBeVisible({ timeout: 25000 })
    await expect(thread.getByText(first)).toBeVisible()
    await input.fill(second)
    await input.press('Enter')
    await expect(thread.getByText(second)).toBeVisible()
    await input.blur()
    const reply = polls.find(row => row.chat === second)
    assert.notEqual(reply.visitId, sent.visitId)
    assert.equal(typeof reply.position.chapelZ, 'number')
    await validateDock('교회')
    await snap('church')
    const churchSafety = await testChatSafety({ page, thread, snap: name => snap('church-' + name), original: second, world })
    await page.getByRole('link', { name: '마을로 나가기' }).tap()
    await expect(portals).toBeVisible({ timeout: 25000 })
    await expect(thread.getByText(second)).toBeVisible()
    await expect.poll(() => polls.some(p => p.leave && p.visitId === reply.visitId)).toBe(true)
    for (const [width, height] of [[320, 568], [844, 390]]) {
      await page.setViewportSize({ width, height })
      await validateDock('마을')
      await snap('return-' + width)
    }
    const villageSafety = await testChatSafety({ page, thread, snap: name => snap('village-' + name), original: first, world })
    await portals.getByRole('link', { name: '골고다', exact: true }).tap()
    await expect(page.getByRole('heading', { name: '골고다', exact: true })).toBeVisible({ timeout: 25000 })
    await expect(input).toHaveCount(0)
    assert.deepEqual(errors, [])
    return { sent: 2, spaces: ['마을', '교회'], separatePresence: true, viewports: 3, churchSafety, villageSafety }
  } finally { await browser.close() }
}
