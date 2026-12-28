import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHmac } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { createServer } from 'node:http'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, devices, expect, webkit } from '@playwright/test'

// Intentionally never accepts a production base URL or real account credentials.
const project = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const appPort = 3148
const fixturePort = 3149
// Next dev canonicalizes the incoming mutation URL to localhost. Match
// that origin so the same CSRF check used in production remains active.
const base = `http://localhost:${appPort}`
const fixtureOrigin = `http://127.0.0.1:${fixturePort}`
const out = join(project, 'output/bible-world-art')
const chapelAssetRoot = '/bible-world/art-v1/'
const assets = /^\/bible-world\/art-v\d+\//
const editions = {
  original: { stem: '', mary: 'mary.glb', front: false, revision: null },
  pixelMaryV2: { stem: 'mary-pixel-v2-', mary: 'mary-pixel-v2.glb', front: true, revision: 'pixel-v2' },
}
const owner = {
  id: '5774fdd1-31b9-49b9-879c-ddfc795ce001',
  email: 'mary@chapel.test',
  role: 'authenticated',
  aud: 'authenticated',
  email_confirmed_at: '2026-01-02T00:00:00.000Z',
  created_at: '2026-01-02T00:00:00.000Z',
  app_metadata: { provider: 'google', providers: ['google'] },
  user_metadata: {},
}
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
const sessionExpiry = Math.floor(Date.now() / 1000) + 86400
const tokenBody = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
  sub: owner.id, aud: 'authenticated', role: 'authenticated', exp: sessionExpiry, email: owner.email, iss: fixtureOrigin,
})}`
const token = `${tokenBody}.${createHmac('sha256', 'only-used-for-chapel-local-fixtures').update(tokenBody).digest('base64url')}`
const cookie = {
  name: 'sb-127-auth-token',
  value: `base64-${encode({
    access_token: token, refresh_token: 'offline-review', token_type: 'bearer',
    expires_at: sessionExpiry, expires_in: 86400, user: owner,
  })}`,
  url: base,
}
const delay = (ms) => new Promise((done) => setTimeout(done, ms))

async function startSandbox() {
  const episode = cli.includes('--episode') ? await (await import('./episode-db.mjs')).createEpisodeDb(owner.id) : null
  const profile = {
    completed_at: owner.email_confirmed_at, agreed_at: owner.email_confirmed_at,
    church_info_consent_at: owner.email_confirmed_at, nickname: '마리아-A',
  }
  const mockSupabase = createServer((req, res) => {
    const request = new URL(req.url ?? '/', fixtureOrigin)
    const send = (state, data) => {
      res.writeHead(state, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(data))
    }
    if (episode && req.method === 'POST') return void episode.handle(req, res)
    if (req.method !== 'GET') return send(405, { error: 'This local user/profile fixture is read-only.' })
    if (request.pathname === '/__chapel_review_fixture') return send(200, { localChapelFixture: true })
    if (request.pathname === '/auth/v1/user') return send(200, owner)
    if (request.pathname === '/rest/v1/user_profiles') return send(200, [profile])
    if (request.pathname === '/rest/v1/allowed_users') return send(200, [])
    return send(404, { message: 'Unknown local fixture route' })
  })
  await new Promise((done, fail) => mockSupabase.once('error', fail).listen(fixturePort, '127.0.0.1', done))
  const next = spawn(process.execPath, [
    join(project, 'node_modules/next/dist/bin/next'), 'dev', '--hostname', '127.0.0.1', '--port', String(appPort),
  ], {
    cwd: project,
    stdio: ['ignore', 'inherit', 'inherit'],
    env: {
      ...process.env,
      NODE_ENV: 'development',
      NEXT_TELEMETRY_DISABLED: '1',
      CRON_SECRET: 'only-for-local-world-test',
      ADMIN_SESSION_TOKEN: 'only-for-local-world-test',
      NEXT_PUBLIC_SUPABASE_URL: fixtureOrigin,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'local-review-publishable-placeholder',
      SUPABASE_SECRET_KEY: 'local-review-secret-placeholder',
      SUPABASE_SERVICE_ROLE_KEY: 'local-review-service-role-placeholder',
    },
  })
  const terminating = new Promise((done) => next.once('exit', done))
  async function stop() {
    next.kill('SIGTERM')
    mockSupabase.closeAllConnections()
    mockSupabase.close()
    await episode?.close()
    await Promise.race([terminating, delay(2000)])
  }
  try {
    for (let attempts = 0; attempts < 90; attempts++) {
      if (next.exitCode !== null) throw new Error(`Next stopped during local review startup: ${next.exitCode}`)
      try {
        const response = await fetch(`${base}/api/pwa-release`, { signal: AbortSignal.timeout(1000) })
        if (response.ok) {
          console.log(`Local-only review: ${base}/pray/chapel/review`)
          console.log(`Same controls, baseline style: ${base}/pray/chapel/review?style=baseline`)
          return stop
        }
      } catch { /* The local Next process may still be compiling. */ }
      await delay(350)
    }
    throw new Error('Local review did not start in time')
  } catch (error) {
    await stop()
    throw error
  }
}

const stageSelector = '[data-prayer-room-viewport] [data-renderer]'
const seeded = [{
  id: '5774fdd1-31b9-49b9-879c-ddfc795ce002', nickname: '요셉-B', avatarId: 'joseph',
  // Left-front aisle end (slot #2) encoded in the bounded v3 room coordinates.
  x: 92, chapelZ: 100, y: 66, facing: 'right', isPraying: false,
}]
const wait = 24_000

async function openIsolatedPage(browser, options) {
  const { avatarId = 'mary', blockedAssets = false, device, movie = false, rawVideoDir = 'raw-video' } = options
  const context = await browser.newContext({
    ...device, serviceWorkers: 'block',
    ...(movie ? { recordVideo: { dir: join(out, rawVideoDir), size: { width: 390, height: 844 } } } : {}),
  })
  await context.addCookies([cookie])
  await context.addInitScript(({ id, preset }) => {
    const key = `unblind:bible-avatar-preset:v1:${id}`
    if (!localStorage.getItem(key)) localStorage.setItem(key, preset)
  }, { id: owner.id, preset: avatarId })
  const messages = []
  const requestedAssetCounts = new Map()
  const requestedAssetStatuses = new Map()
  const polls = []
  const requestedAssets = new Set()
  const errors = []
  // Other parts of the review are being authored concurrently in this
  // workspace. Keep test pages mounted through unrelated Fast Refresh events.
  await context.routeWebSocket(/.*/, (socket) => {
    const location = new URL(socket.url())
    if (location.hostname !== new URL(base).hostname || location.port !== String(appPort)) return socket.close()
    const dev = socket.connectToServer()
    dev.onMessage((data) => {
      const asString = data.toString()
      let event
      try { event = JSON.parse(asString) } catch { socket.send(data); return }
      const kind = event.type ?? event.action
      if (process.env.CHAPEL_QA_DEBUG === '1') console.log('local preview HMR', kind ?? Object.keys(event))
      if (kind === 'turbopack-connected' || kind === 'sync' || kind === 'isrManifest') socket.send(data)
    })
  })
  await context.route('**/*', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    // Web resources and telemetry may never leave the loopback sandbox.
    if (url.origin !== base) return route.abort('blockedbyclient')
    if (url.pathname === '/api/telemetry') return route.fulfill({ status: 204 })
    if (url.pathname === '/api/prayer-room/live') {
      assert.equal(request.method(), 'POST')
      const body = request.postDataJSON()
      polls.push(body)
      if (body.leave) return route.fulfill({ json: { ok: true } })
      if (typeof body.chat === 'string') {
        messages.push({
          id: `fixture-message-${messages.length + 1}`, nickname: '마리아-A', text: body.chat, sentAt: new Date().toISOString(),
        })
      }
      const peers = options.solo || body.position?.chapelZ == null ? [] : seeded
      return route.fulfill({ json: { peers, messages, chatSent: Boolean(body.chat) } })
    }
    if (assets.test(url.pathname)) {
      requestedAssets.add(url.pathname)
      requestedAssetCounts.set(url.pathname, (requestedAssetCounts.get(url.pathname) ?? 0) + 1)
      if (blockedAssets === true || blockedAssets === url.pathname) return route.fulfill({ status: 404 })
    }
    return route.continue()
  })
  const page = await context.newPage()
  page.on('response', (response) => {
    const url = new URL(response.url())
    if (url.origin === base && assets.test(url.pathname)) requestedAssetStatuses.set(url.pathname, response.status())
  })
  if (process.env.CHAPEL_QA_DEBUG === '1') {
    page.on('console', (message) => console.log('browser', message.type(), message.text().slice(0, 400)))
    page.on('requestfailed', (request) => console.log('request blocked/failed', new URL(request.url()).pathname, request.failure()?.errorText))
  }
  page.on('pageerror', (error) => errors.push(`${new URL(page.url()).pathname}: ${error.message}`))
  page.on('console', (message) => {
    if (/WebGLProgram|shader error|THREE\.WebGLRenderer.*Error|THREE\.GLTFLoader: Couldn't load texture/i.test(message.text())) {
      errors.push(`${new URL(page.url()).pathname}: ${message.text()}`)
    }
  })
  return { page, context, requestedAssets, requestedAssetCounts, requestedAssetStatuses, errors, polls }
}

async function openRoom(page, path) {
  await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded', timeout: 80_000 })
  await page.bringToFront()
  await page.addStyleTag({ content: 'nextjs-portal { display: none }' })
  const stage = page.locator(stageSelector)
  try { await expect(stage).toHaveAttribute('data-renderer', '3d', { timeout: wait }) }
  catch (error) {
    const state = await page.evaluate((selector) => {
      const element = document.querySelector(selector)
      return {
        path: location.pathname,
        width: element?.clientWidth, height: element?.clientHeight, visibility: document.visibilityState,
        launched: sessionStorage.getItem('unblind-launch-splash-seen'),
        bodies: [...document.querySelectorAll('[role="status"], h1')].slice(0, 6).map((item) => item.textContent),
      }
    }, stageSelector).catch(() => null)
    console.log('stage state', state)
    throw error
  }
  await expect(page.locator('[aria-label="언블라인드 시작 화면"]')).toBeHidden({ timeout: 8000 })
  await expect(page.getByRole('heading', { name: /교회/ })).toBeVisible()
  await expect(stage.locator('canvas')).toBeVisible()
  const gl = await stage.locator('canvas').evaluate((canvas) => {
    const context = canvas.getContext('webgl2')
    return { version: context?.getParameter(context.VERSION), antialias: context?.getContextAttributes()?.antialias, width: canvas.width, height: canvas.height }
  })
  assert.match(gl.version ?? '', /WebGL 2\.0/)
  assert.equal(gl.antialias, true)
  assert.ok(gl.width >= 310 && gl.height >= 570, JSON.stringify(gl))
  return { stage, gl }
}

async function nudge(page, stage, key, stop, label) {
  await page.keyboard.down(key)
  try {
    await expect.poll(async () => {
      const coords = (await stage.getAttribute('data-chapel-position'))?.split(',').map(Number)
      return coords?.length === 2 && stop(...coords)
    }, { message: label, timeout: 8400, intervals: [65, 90, 125] }).toBe(true)
  } finally {
    await page.keyboard.up(key)
  }
}

async function exerciseRoom(page, stage, stem, { showcase = false, front = false } = {}) {
  const pray = page.getByRole('button', { name: '기도하기', exact: true })
  await expect(stage).toHaveAttribute('data-chapel-pose', 'stand')
  await page.screenshot({ path: `${stem}-standing.png`, scale: 'css' })
  if (showcase) await page.waitForTimeout(900)
  await pray.click()
  await expect(stage).toHaveAttribute('data-chapel-pose', 'pray')
  await page.waitForTimeout(showcase ? 1600 : 1000) // captures the settled prayer keyframe, not the transition
  await page.screenshot({ path: `${stem}-prayer.png`, scale: 'css' })
  await page.getByRole('button', { name: '기도 마치기' }).click()
  await expect(stage).toHaveAttribute('data-chapel-pose', 'stand')

  await page.keyboard.down('ArrowUp')
  try {
    await expect.poll(async () => Number((await stage.getAttribute('data-chapel-position'))?.split(',')[1]), {
      message: 'arrow control moves toward the altar', timeout: 7800, intervals: [45, 65, 90],
    }).toBeLessThan(2.85)
  } finally {
    await page.keyboard.up('ArrowUp')
  }
  await nudge(page, stage, 'ArrowUp', (_x, z) => z < 1.14, 'walk toward the aisle edge of the front pew')
  await nudge(page, stage, 'ArrowRight', (x) => x > 1.75, 'approach the right pew from its aisle')
  const seat = page.getByRole('button', { name: '앉기', exact: true })
  await expect(seat).toBeVisible({ timeout: 5000 })
  await seat.click()
  await expect(stage).toHaveAttribute('data-chapel-pose', 'sit')
  await page.waitForTimeout(showcase ? 1550 : 800)
  await page.screenshot({ path: `${stem}-seated.png`, scale: 'css' })
  await page.getByRole('button', { name: '일어서기', exact: true }).click()
  await expect(stage).toHaveAttribute('data-chapel-pose', 'stand')

  const local = stage.locator('[data-local-avatar]')
  const before = await local.evaluate((anchor) => anchor.style.transform)
  const viewport = page.viewportSize()
  assert.ok(viewport)
  await page.mouse.move(viewport.width * .49, viewport.height * .35)
  await page.mouse.down()
  await page.mouse.move(viewport.width * .68, viewport.height * .36, { steps: 8 })
  await page.mouse.up()
  await expect.poll(() => local.evaluate((anchor) => anchor.style.transform), {
    message: 'drag changes the projected 3D position', timeout: 4500,
  }).not.toBe(before)
  const shifted = await local.evaluate((anchor) => anchor.style.transform)
  await page.getByRole('button', { name: '시점 초기화' }).click()
  await expect.poll(() => local.evaluate((anchor) => anchor.style.transform), {
    message: 'camera reset updates projection', timeout: 4500,
  }).not.toBe(shifted)

  if (front) {
    // Move toward the fixed follow camera so the exported face is visible
    // without editing scene lights, camera, or skeleton in the harness.
    await nudge(page, stage, 'ArrowLeft', (x) => x < .18, 'leave the bench for the center aisle')
    await nudge(page, stage, 'ArrowDown', (_x, z) => z > 1.8, 'turn the authored figure toward the viewer')
    // The Playwright iPhone profile rejects hardware mouse wheel input.
    // Send the same room zoom event solely to frame this comparison still.
    await stage.evaluate((viewport) => {
      viewport.dispatchEvent(new WheelEvent('wheel', { deltaY: -112, cancelable: true, bubbles: true }))
    })
    await page.waitForTimeout(520)
    await page.screenshot({ path: `${stem}-front.png`, scale: 'css' })
    if (showcase) await page.waitForTimeout(380)
    await pray.click()
    await expect(stage).toHaveAttribute('data-chapel-pose', 'pray')
    await page.waitForTimeout(1100)
    await page.screenshot({ path: `${stem}-front-prayer.png`, scale: 'css' })
    await page.getByRole('button', { name: '기도 마치기' }).click()
    await expect(stage).toHaveAttribute('data-chapel-pose', 'stand')
  }

  const text = '새 교회를 둘러보고 있어요.'
  const input = page.getByRole('textbox', { name: /보낼 채팅 메시지/ })
  await input.fill(text)
  const send = page.getByRole('button', { name: '채팅 보내기' })
  await expect(send).toBeEnabled({ timeout: 8000 })
  await send.click()
  await expect(page.getByRole('list', { name: '최근 대화' }).getByText(text)).toBeVisible({ timeout: 8000 })
  if (showcase) await page.waitForTimeout(950)
}

async function reviewMetrics(stage) {
  return await stage.evaluate((element) => {
    const data = element.dataset
    return {
      avatar: data.chapelAvatar ?? null,
      preset: data.chapelAvatarPreset ?? null,
      revision: data.chapelAvatarRevision ?? null,
      drawCalls: Number(data.chapelDrawCalls),
      triangles: Number(data.chapelTriangles),
      frames: Number(data.chapelFrames),
    }
  })
}

function assertReviewAssets(requestedAssets, edition) {
  assert.deepEqual([...requestedAssets].sort(), [
    chapelAssetRoot + 'chapel.glb',
    chapelAssetRoot + edition.mary,
  ].sort(), 'The review must fetch the exact edition, not a previous Mary model.')
}

async function profileEngine(name, { baselineOnly, reviewOnly, movie, edition, probe, captureOnly, rollout }) {
  const engine = name === 'webkit' ? webkit : chromium
  // The Chromium fallback pins ANGLE SwiftShader on macOS automation. It checks
  // real WebGL shader/draw correctness, not the GPU speed of actual iPhones.
  const browser = await engine.launch(name === 'chromium' ? {
    args: ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  } : {})
  // Standalone PWA fills the portrait screen; the stock browser preset
  // subtracts Safari chrome from its screen height.
  const phone = devices['iPhone 13']
  const device = { ...phone, viewport: { width: 390, height: 844 } }
  const outputStem = (name) => join(out, `${edition.stem}${rollout ? 'release-' : ''}${name}`)
  const artPath = rollout ? '/pray/chapel' : '/pray/chapel?art=review'
  const result = {}
  try {
    if (!reviewOnly && !captureOnly) {
      const baseline = await openIsolatedPage(browser, { device })
      try {
        const { stage, gl } = await openRoom(baseline.page, rollout ? '/pray/chapel?art=baseline' : '/pray/chapel')
        if (!probe) {
          const stem = outputStem(`baseline-${name}-iphone`)
          await exerciseRoom(baseline.page, stage, stem)
          assert.ok(baseline.polls.some(({ roomVersion, position }) => roomVersion === 3 && position?.avatarId === 'mary'))
          assert.ok(baseline.polls.some(({ chat }) => Boolean(chat)))
        }
        assert.deepEqual([...baseline.requestedAssets], [], 'Explicit base art must not download Blender assets')
        assert.deepEqual(baseline.errors, [])
        result.baseline = gl
      } finally {
        await baseline.context.close()
      }
    }
    if (baselineOnly) return result

    if (!captureOnly) {
      const auth = await openIsolatedPage(browser, { device })
      try {
        const { stage, gl } = await openRoom(auth.page, artPath)
        await expect(stage).toHaveAttribute('data-chapel-art', 'ready', { timeout: wait })
        if (edition.revision) await expect(stage).toHaveAttribute('data-chapel-avatar-revision', edition.revision)
        assertReviewAssets(auth.requestedAssets, edition)
        if (rollout) {
          await expect(stage).toHaveAttribute('data-chapel-avatar-preset', 'mary')
          await expect.poll(() => auth.polls.some(({ position }) => position?.avatarId === 'mary')).toBe(true)
        }
        if (!probe) {
          await exerciseRoom(auth.page, stage, outputStem(`${rollout ? 'authenticated' : 'review'}-${name}-iphone`), { front: edition.front })
          assert.ok(auth.polls.some(({ chat }) => Boolean(chat)))
        }
        await expect.poll(async () => (await reviewMetrics(stage)).frames, { timeout: 5000 }).toBeGreaterThan(5)
        assert.deepEqual(auth.errors, [])
        const stats = await reviewMetrics(stage)
        assert.equal(stats.avatar, 'Mary')
        assert.ok(stats.drawCalls > 0 && stats.triangles > 0 && stats.frames > 5, JSON.stringify(stats))
        result[rollout ? 'defaultAuthenticated' : 'review'] = { ...gl, ...stats }
      } finally {
        await auth.context.close()
      }

      if (rollout) {
        const alternate = await openIsolatedPage(browser, { device, avatarId: 'daniel' })
        try {
          const { stage, gl } = await openRoom(alternate.page, '/pray/chapel')
          await expect(stage).toHaveAttribute('data-chapel-art', 'ready', { timeout: wait })
          assertReviewAssets(alternate.requestedAssets, edition)
          await expect(stage).toHaveAttribute('data-chapel-avatar-preset', 'daniel')
          assert.notEqual(await stage.getAttribute('data-chapel-avatar-revision'), edition.revision, 'Selected Daniel must not use the authored Mary mesh')
          await expect.poll(() => alternate.polls.some(({ position }) => position?.avatarId === 'daniel')).toBe(true)
          assert.deepEqual(alternate.errors, [])
          if (!probe) {
            await nudge(alternate.page, stage, 'ArrowDown', (_x, z) => z > 3.29, 'turn the existing Daniel preset toward the camera')
            await alternate.page.screenshot({ path: outputStem(`daniel-${name}-iphone.png`), scale: 'css' })
          }
          result.otherAvatarPreserved = { ...gl, ...await reviewMetrics(stage) }
        } finally {
          await alternate.context.close()
        }
      }
      if (probe) return result

      const denied = await openIsolatedPage(browser, { device, blockedAssets: true })
      try {
        const { stage } = await openRoom(denied.page, artPath)
        await expect(stage).toHaveAttribute('data-chapel-art', 'fallback', { timeout: wait })
        assertReviewAssets(denied.requestedAssets, edition)
        await denied.page.getByRole('button', { name: '기도하기', exact: true }).click()
        await expect(stage).toHaveAttribute('data-chapel-pose', 'pray')
        assert.deepEqual(denied.errors, [])
        result.blockedAssets = 'playable fallback'
      } finally {
        await denied.context.close()
      }
    }

    if (name === 'webkit' || captureOnly) {
      const review = await openIsolatedPage(browser, { device, movie, rawVideoDir: `${edition.stem}${rollout ? 'release-' : ''}raw-video` })
      const recording = review.page.video()
      try {
        const { stage, gl } = await openRoom(review.page, '/pray/chapel/review')
        await expect(stage).toHaveAttribute('data-chapel-art', 'ready', { timeout: wait })
        if (edition.revision) await expect(stage).toHaveAttribute('data-chapel-avatar-revision', edition.revision)
        assertReviewAssets(review.requestedAssets, edition)
        await exerciseRoom(review.page, stage, outputStem('browser-review-iphone'), { showcase: movie, front: edition.front })
        assert.deepEqual(review.polls, [], 'standalone review must never use the live chat API')
        assert.deepEqual(review.errors, [])
        result.clickableReview = {
          ...gl, ...await reviewMetrics(stage),
          checks: 'prayer, walking, seat, camera and in-memory chat',
        }
        const baselineLink = review.page.getByRole('link', { name: '기존 3D 보기' })
        await baselineLink.click()
        await expect(review.page).toHaveURL(/\/pray\/chapel\/review\?style=baseline$/)
        await expect(stage).toHaveAttribute('data-chapel-art', 'default', { timeout: wait })
        await expect(review.page.getByRole('link', { name: '새 3D 보기' })).toBeVisible()
        result.comparison = 'existing room toggle loads default art'
      } finally {
        await review.context.close()
        if (recording) await recording.saveAs(outputStem('browser-review-iphone.webm'))
      }
    }
    return result
  } finally {
    await browser.close()
  }
}

const worldMary = `${chapelAssetRoot}mary-pixel-v2.glb`

async function openVillage(page, path) {
  if (path) await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded', timeout: 80_000 })
  await page.bringToFront()
  await page.addStyleTag({ content: 'nextjs-portal { display: none }' })
  const world = page.locator('[data-world-mode]')
  await expect(world).toHaveAttribute('data-world-mode', '3d', { timeout: wait })
  await expect(world.getByRole('button', { name: '이동 조이스틱' })).toBeVisible({ timeout: 12_000 })
  const gl = await world.locator('canvas').evaluate((canvas) => {
    const context = canvas.getContext('webgl2')
    return { version: context?.getParameter(context.VERSION), width: canvas.width, height: canvas.height }
  })
  assert.match(gl.version ?? '', /WebGL 2\.0/)
  const { width, height } = page.viewportSize()
  assert.ok(width > height ? gl.width >= 570 && gl.height >= 350 : gl.width >= 350 && gl.height >= 570, JSON.stringify(gl))
  return { world, gl }
}

async function position(world) {
  const values = (await world.getAttribute('data-world-position'))?.split(',').map(Number).filter(Number.isFinite)
  assert.equal(values?.length, 2, 'Village movement must publish an x/z coordinate')
  return values
}

async function villageNudge(page, world, key, inside) {
  await page.keyboard.down(key)
  try {
    // SwiftShader may advance less simulation time than wall time. Check the
    // same destination and log the last real position if the trip stalls.
    const software = page.context().browser()?.browserType().name() === 'chromium'
    await expect.poll(async () => inside(...await position(world)), { timeout: software ? 30_000 : 13_000, intervals: [100, 150, 250] }).toBe(true)
  } catch (error) {
    console.error('Input:', key, 'Last village position:', await position(world))
    throw error
  } finally {
    await page.keyboard.up(key)
  }
}

async function exerciseJoystick(client, world, engine) {
  const joystick = world.getByRole('button', { name: '이동 조이스틱' })
  const bounds = await joystick.boundingBox()
  assert(bounds, 'Mobile joystick is visible')
  const start = await position(world)
  const { x: left, y: top, width, height } = bounds
  const x = Math.round(left + width / 2)
  const y = Math.round(top + height / 2)
  const radius = Math.round(height / 3)
  const moved = async () => Math.abs((await position(world))[1] - start[1]) > .55
  const check = () => expect.poll(moved, { timeout: 8_000, intervals: [100, 160, 250] }).toBe(true)
  if (engine === 'chromium') {
    const cdp = await client.context.newCDPSession(client.page)
    const finger = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
    await finger('touchStart', [{ x, y, id: 0 }])
    try {
      await finger('touchMove', [{ x, y: y - radius, id: 0 }])
      await check()
    } finally {
      await finger('touchEnd', [])
      await cdp.detach()
    }
    return 'emulated touchscreen drag'
  }
  await client.page.mouse.move(x, y)
  await client.page.mouse.down()
  try {
    await client.page.mouse.move(x, y - radius, { steps: 4 })
    await check()
  } finally {
    await client.page.mouse.up()
  }
  return 'mouse pointer drag on mobile layout'
}

async function selectMaryOnHome(page, proof = join(out, 'mary-pixel-v2-home-selection-iphone.png')) {
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 80_000 })
  await page.bringToFront()
  await page.addStyleTag({ content: 'nextjs-portal { display: none }' })
  const home = page.getByRole('region', { name: '마음과 신앙 기록' })
  await expect(home.getByRole('img', { name: /도트 캐릭터: 다니엘/ })).toBeVisible({ timeout: wait })
  await home.getByRole('button', { name: '캐릭터 선택', exact: true }).click()
  await home.getByRole('button', { name: /여성 인물/ }).click()
  await home.getByRole('group', { name: '선택할 성경 인물' }).getByRole('button', { name: '마리아', exact: true }).click()
  await home.getByRole('button', { name: '이 캐릭터 적용' }).click()
  await expect(home.getByRole('img', { name: /도트 캐릭터: 마리아/ })).toBeVisible()
  const key = `unblind:bible-avatar-preset:v1:${owner.id}`
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), key), 'mary')
  await home.getByRole('button', { name: '캐릭터 닫기', exact: true }).click()
  await page.screenshot({ path: proof, scale: 'css' })
  const installOffer = page.getByRole('button', { name: '설치 안내 닫기', exact: true })
  if (await installOffer.isVisible()) await installOffer.click()
  const bottom = page.getByRole('navigation', { name: '하단 탐색' })
  await bottom.locator('a[href^="/pray"]').click()
  await expect(page).toHaveURL(/\/pray(?:\?|$)/)
}

async function profileVillage(engine) {
  const browser = await (engine === 'webkit' ? webkit : chromium).launch()
  const device = devices['iPhone 15']
  try {
    const client = await openIsolatedPage(browser, { device, avatarId: 'daniel' })
    let result
    try {
      await selectMaryOnHome(client.page)
      const { world, gl } = await openVillage(client.page)
      await expect(world).toHaveAttribute('data-world-avatar-preset', 'mary')
      await expect(world).toHaveAttribute('data-world-avatar-revision', 'pixel-v2', { timeout: wait })
      assert.equal(client.requestedAssetCounts.get(worldMary), 1)
      assert.equal(client.requestedAssetStatuses.get(worldMary), 200)
      assert.deepEqual([...client.requestedAssets], [worldMary], 'The village should fetch only the selected avatar model')
      const baseZ = (await position(world))[1]
      await villageNudge(client.page, world, 'ArrowDown', (_x, z) => z > baseZ + .35)
      await client.page.screenshot({ path: join(out, `mary-pixel-v2-village-${engine}-iphone-front.png`), scale: 'css' })
      await client.page.waitForTimeout(1100) // allow the walk cycle to blend into idle before the posed front capture
      await client.page.screenshot({ path: join(out, `mary-pixel-v2-village-${engine}-iphone-front-idle.png`), scale: 'css' })
      const movement = await exerciseJoystick(client, world, engine)
      await world.getByRole('button', { name: '마을 지도' }).click()
      await expect(world.getByRole('dialog', { name: '예루살렘 지도' })).toBeVisible()
      await world.getByRole('button', { name: '지도 닫기' }).click()
      const sprint = world.getByRole('button', { name: '달리기' })
      await sprint.click()
      await expect(sprint).toHaveAttribute('aria-pressed', 'true')
      await villageNudge(client.page, world, 'ArrowUp', (_x, z) => z < -16.5)
      const portal = world.getByRole('navigation', { name: '성전 앞 광장에서 갈 수 있는 곳' })
      await expect(portal.getByRole('link', { name: '골고다' })).toHaveAttribute('href', '/pray/golgotha')
      await portal.getByRole('link', { name: '교회' }).click()
      await expect(client.page).toHaveURL(/\/pray\/chapel$/)
      const { stage } = await openRoom(client.page, '/pray/chapel')
      await expect(stage).toHaveAttribute('data-chapel-avatar-preset', 'mary')
      await expect(stage).toHaveAttribute('data-chapel-avatar-revision', 'pixel-v2', { timeout: wait })
      await client.page.getByRole('link', { name: '마을로 나가기' }).click()
      await expect(client.page).toHaveURL(/\/pray\?from=chapel$/)
      const returned = await openVillage(client.page)
      await expect(returned.world).toHaveAttribute('data-world-avatar-revision', 'pixel-v2', { timeout: wait })
      assert.deepEqual(client.errors, [])
      result = { gl, movement, persistentMary: true, churchPortals: true, returnToVillage: true }
    } finally {
      await client.context.close()
    }

    const daniel = await openIsolatedPage(browser, { device, avatarId: 'daniel' })
    try {
      const { world } = await openVillage(daniel.page, '/pray')
      await expect(world).toHaveAttribute('data-world-avatar-preset', 'daniel')
      await expect(world).toHaveAttribute('data-world-avatar-revision', 'default')
      assert.deepEqual([...daniel.requestedAssets], [], 'Selecting Daniel should not fetch the Mary model')
      assert.deepEqual(daniel.errors, [])
      result.danielUnchanged = true
    } finally {
      await daniel.context.close()
    }

    const unavailable = await openIsolatedPage(browser, { device, avatarId: 'mary', blockedAssets: true })
    try {
      const { world } = await openVillage(unavailable.page, '/pray')
      await expect(world).toHaveAttribute('data-world-avatar-preset', 'mary')
      await expect.poll(() => unavailable.requestedAssetStatuses.get(worldMary), { timeout: wait }).toBe(404)
      await expect(world).toHaveAttribute('data-world-avatar-revision', 'default')
      assert.equal(unavailable.requestedAssetCounts.get(worldMary), 1)
      const baseZ = (await position(world))[1]
      await villageNudge(unavailable.page, world, 'ArrowUp', (_x, z) => z < baseZ - .35)
      assert.deepEqual(unavailable.errors, [])
      result.missingGLB = 'existing 3D avatar and movement stay available'
    } finally {
      await unavailable.context.close()
    }
    return result
  } finally {
    await browser.close()
  }
}

async function profileCharacterSelection(engine, nativeGpu) {
  // Use the normal Chromium GPU path when available. The explicit SwiftShader
  // option stays available for CI without a physical graphics adapter.
  const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch(nativeGpu
    ? { channel: 'chromium', args: ['--enable-gpu', '--enable-webgl'] }
    : { args: ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const device = { ...devices['iPhone 15'], viewport: { width: 390, height: 844 } }
  const client = await openIsolatedPage(browser, { device, avatarId: 'daniel' })
  const { page, requestedAssets, requestedAssetStatuses, polls, errors } = client
  const picker = page.locator('[data-world-character-picker]')
  const stem = (frame) => join(out, `world-picker-${engine}-${frame}.png`)
  const legacy = []
  page.on('request', (request) => {
    if (/^\/pray(?:\/|$)/.test(new URL(page.url() || base).pathname) &&
      /^\/avatars\/(?:bible(?:-v|-prayer|-expressions|-mbti)|pixel)/.test(new URL(request.url()).pathname)) {
      legacy.push(request.url())
    }
  })
  const settleAvatar = async (element, prefix, character) => {
    await expect(element).toHaveAttribute(`data-${prefix}-avatar-preset`, character, { timeout: wait })
    await expect(element).toHaveAttribute(`data-${prefix}-avatar-revision`, /^(?!default$|sprite$|loading$|fallback$).+$/, { timeout: wait })
  }
  const verifyPicker = async () => {
    await expect(picker.getByRole('heading', { name: '캐릭터 선택', exact: true })).toBeVisible({ timeout: wait })
    await expect(page.locator('[aria-label="언블라인드 시작 화면"]')).toBeHidden({ timeout: wait })
    await expect(picker.getByRole('link', { name: '바울로 시작하기' })).toHaveAttribute('href', '/pray?character=paul')
    await expect(picker.getByRole('link', { name: '마리아로 시작하기' })).toHaveAttribute('href', '/pray?character=mary')
    await expect.poll(() => picker.locator('[data-character] img').evaluateAll((nodes) =>
      nodes.length === 2 && nodes.every((img) => {
        const url = new URL(img.src)
        const id = img.closest('[data-character]').dataset.character
        return url.pathname.endsWith('/' + id + '-preview.webp') && url.searchParams.has('v') &&
          img.complete && img.naturalWidth === 384 && img.naturalHeight === 480
      })), { timeout: wait }).toBe(true)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
  }
  try {
    await selectMaryOnHome(page, stem('home-selection'))
    await page.addStyleTag({ content: 'nextjs-portal { display: none }' })
    await verifyPicker()
    assert.deepEqual([...requestedAssets].filter((path) => path.endsWith('.glb')), [], 'The picker does not load WebGL assets')
    await page.screenshot({ path: stem('selection'), scale: 'css' })
    await picker.getByRole('link', { name: '바울로 시작하기' }).click()
    await expect(page).toHaveURL(/\/pray\?character=paul$/)
    const { world } = await openVillage(page)
    await settleAvatar(world, 'world', 'paul')
    assert.equal(requestedAssetStatuses.get(chapelAssetRoot + 'paul-v1.glb'), 200)
    assert.equal(requestedAssetStatuses.has(worldMary), false, 'The village loads only the character selected in the picker')
    const key = `unblind:bible-avatar-preset:v1:${owner.id}`
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), key), 'mary', 'The world must not overwrite the home character')
    const baseZ = (await position(world))[1]
    await villageNudge(page, world, 'ArrowDown', (_x, z) => z > baseZ + .35)
    await page.screenshot({ path: stem('paul-village'), scale: 'css' })
    await world.getByRole('button', { name: '달리기' }).click()
    await villageNudge(page, world, 'ArrowUp', (_x, z) => z < -16.5)
    const portals = world.getByRole('navigation', { name: '성전 앞 광장에서 갈 수 있는 곳' })
    await expect(portals.getByRole('link', { name: '골고다' })).toHaveAttribute('href', '/pray/golgotha?character=paul')
    await portals.getByRole('link', { name: '교회' }).click()
    await expect(page).toHaveURL(/\/pray\/chapel\?character=paul$/)
    let stage = page.locator(stageSelector)
    await expect(stage).toHaveAttribute('data-renderer', '3d', { timeout: wait })
    await settleAvatar(stage, 'chapel', 'paul')
    await expect.poll(() => polls.some(({ position }) => position?.avatarId === 'paul' && position.chapelZ != null), { timeout: wait }).toBe(true)
    await page.getByRole('button', { name: '기도하기', exact: true }).click()
    await expect(stage).toHaveAttribute('data-chapel-pose', 'pray')
    await page.screenshot({ path: stem('paul-chapel'), scale: 'css' })
    await page.reload({ waitUntil: 'domcontentloaded' })
    await settleAvatar(stage, 'chapel', 'paul')
    await page.getByRole('link', { name: '마을로 나가기' }).click()
    await expect(page).toHaveURL(/\/pray\?character=paul&from=chapel$/)
    const returned = await openVillage(page)
    await settleAvatar(returned.world, 'world', 'paul')
    await portals.getByRole('link', { name: '골고다' }).click()
    await expect(page).toHaveURL(/\/pray\/golgotha\?character=paul$/)
    const trail = page.locator('[data-trail-mode]')
    await expect(trail).toHaveAttribute('data-trail-mode', '3d', { timeout: wait })
    await settleAvatar(trail, 'trail', 'paul')
    await page.getByRole('button', { name: '길 걷기', exact: true }).click()
    await expect(page.getByRole('button', { name: '잠시 멈추기', exact: true })).toBeVisible()
    await page.screenshot({ path: stem('paul-trail'), scale: 'css' })

    await page.goto(`${base}/pray/golgotha?character=daniel`, { waitUntil: 'domcontentloaded' })
    await expect(page).toHaveURL(/\/pray$/)
    await verifyPicker()
    await picker.getByRole('link', { name: '마리아로 시작하기' }).click()
    const maryVillage = await openVillage(page)
    await settleAvatar(maryVillage.world, 'world', 'mary')
    await page.goto(`${base}/pray/chapel?character=mary`, { waitUntil: 'domcontentloaded' })
    await settleAvatar(stage, 'chapel', 'mary')
    await expect(stage.locator('[data-local-avatar]').getByText('마리아-A', { exact: true })).toBeVisible({ timeout: wait })
    // Wait for the second, fixture peer's Paul model, not just the local
    // Mary. Navigating away mid-decode can abort WebKit's async blob decode.
    await expect(stage.getByText('요셉-B', { exact: true })).toBeVisible({ timeout: wait })
    await page.goto(`${base}/pray/golgotha?character=mary`, { waitUntil: 'domcontentloaded' })
    await expect(trail).toHaveAttribute('data-trail-mode', '3d', { timeout: wait })
    await settleAvatar(trail, 'trail', 'mary')
    await page.screenshot({ path: stem('mary-trail'), scale: 'css' })
    await page.getByRole('link', { name: '마을로 나가기', exact: true }).click()
    await expect(page).toHaveURL(/\/pray\?character=mary&from=chapel$/)
    await settleAvatar(page.locator('[data-world-mode]'), 'world', 'mary')
    assert.equal(requestedAssetStatuses.get(worldMary), 200)
    assert.deepEqual(legacy, [], 'World pages must not request any old home avatar images')
    assert.deepEqual(errors, [])
    // Do not retain a live 3D scene when testing another low-budget mobile window.
    await client.context.close()
    const churchFile = chapelAssetRoot + 'village-church-v2.glb'
    const degraded = await openIsolatedPage(browser, { device, blockedAssets: churchFile })
    try {
      const { world: village } = await openVillage(degraded.page, '/pray?character=mary')
      await settleAvatar(village, 'world', 'mary')
      assert.equal(degraded.requestedAssetStatuses.has(churchFile), false, 'Jerusalem must not download the old village façade')
      await villageNudge(degraded.page, village, 'ArrowUp', (_x, z) => z < 11.8)
      await expect(village).toHaveAttribute('data-world-mode', '3d')
      assert.deepEqual(degraded.errors, [])
    } finally { await degraded.context.close() }
    const failure = await openIsolatedPage(browser, { device, avatarId: 'daniel', blockedAssets: true })
    try {
      await failure.page.goto(`${base}/pray?character=paul`, { waitUntil: 'domcontentloaded' })
      await failure.page.bringToFront()
      const unavailable = failure.page.locator('[data-world-mode]')
      await expect(unavailable).toHaveAttribute('data-world-mode', '2d', { timeout: wait })
      expect(await unavailable.getAttribute('data-world-avatar-revision')).toBeNull()
      await expect(unavailable.locator('img[src^="/avatars/"]')).toHaveCount(0)
      assert.equal(failure.requestedAssetStatuses.get(chapelAssetRoot + 'paul-v1.glb'), 404)
    } finally {
      await failure.context.close()
    }
    return { homeUntouched: true, paul: ['village', 'chapel', 'trail'], mary: ['village', 'chapel', 'trail'], deepLinkGuard: true, reload: true, noLegacyFallback: true }
  } finally {
    await client.context.close()
    await browser.close()
  }
}

await mkdir(out, { recursive: true })
const cli = process.argv.slice(2)
const reuse = cli.includes('--reuse-server')
let stop
try {
  if (reuse) {
    const identity = await fetch(`${fixtureOrigin}/__chapel_review_fixture`).then((response) => response.json())
    assert.equal(identity.localChapelFixture, true, 'Only the loopback fixture created by this script is supported.')
  } else stop = await startSandbox()
  if (cli.includes('--serve')) {
    await new Promise((done) => { process.once('SIGINT', done); process.once('SIGTERM', done) })
  } else {
    const choose = cli.find((item) => item.startsWith('--engine='))?.split('=')[1]
    assert.ok(!choose || choose === 'webkit' || choose === 'chromium', 'Use --engine=webkit or --engine=chromium')
    const captureOnly = cli.includes('--capture-only')
    for (const engineName of choose ? [choose] : captureOnly ? ['webkit'] : ['webkit', 'chromium']) {
      // Each full playthrough starts with its own in-memory PG. Within a
      // playthrough, reloads and the fresh browser context still share it.
      if (cli.includes('--episode') && !choose && !reuse && engineName === 'chromium' && !captureOnly) {
        await stop()
        stop = undefined
        stop = await startSandbox()
      }
      const result = cli.includes('--resilience') ? await (await import('./world-resilience.mjs')).checkResilience({
        engineName, openIsolatedPage, openVillage, base, out, cli,
      }) : cli.includes('--episode') ? await (await import('./episode-play.mjs')).playEpisode({
        engineName, openIsolatedPage, openVillage, base, out, cli,
      }) : cli.includes('--jerusalem') ? await (await import('./jerusalem.mjs')).inspectJerusalem({
        engineName, openIsolatedPage, openVillage, base, out, cli,
      }) : cli.includes('--art-pass') ? await (await import('./art-pass.mjs')).artPass({
        engineName, openIsolatedPage, openVillage, base, out, cli,
      }) : cli.includes('--world-chat') ? await (await import('./world-chat.mjs')).worldChat({
        engineName, openIsolatedPage, openVillage, out,
      }) : cli.includes('--trail-walk') ? await (await import('./trail-walk.mjs')).walkTrail({
        engineName, openIsolatedPage, base, out, cli,
      }) : cli.includes('--playability') ? await (await import('./playability.mjs')).playability({
        engineName, openIsolatedPage, openVillage, exerciseJoystick, out, cli,
      }) : cli.includes('--benchmark') ? await (await import('./benchmark.mjs')).benchmark({
        engineName, openIsolatedPage, base, out, cli,
      }) : cli.includes('--character-selection') ? await profileCharacterSelection(engineName, cli.includes('--native-gpu'))
        : cli.includes('--village') ? await profileVillage(engineName) : await profileEngine(engineName, {
        baselineOnly: cli.includes('--baseline-only'), reviewOnly: cli.includes('--review-only'), movie: cli.includes('--record'),
        edition: cli.includes('--mary-original') ? editions.original : editions.pixelMaryV2,
        probe: cli.includes('--probe'),
        captureOnly,
        rollout: cli.includes('--production-art') || (!cli.includes('--preview-art') && !cli.includes('--mary-original')),
      })
      console.log(`PASS ${engineName}`, JSON.stringify(result))
    }
  }
} finally {
  await stop?.()
}
