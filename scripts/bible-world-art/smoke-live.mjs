import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { devices, expect, webkit } from '@playwright/test'

// No cookies, credentials or writes: this targets only the anonymous, canonical PWA.
const origin = 'https://unbd.vercel.app'
const expectedRelease = process.argv.find((arg) => arg.startsWith('--release='))?.slice('--release='.length)
const characterPicker = process.argv.includes('--character-picker')
const workerSource = await readFile(new URL('../../public/sw.js', import.meta.url), 'utf8')
const expectedWorker = workerSource.match(/WORKER_VERSION = '([^']+)'/)?.[1]
assert(expectedWorker, 'Local worker version is missing')

async function get(path) {
  const response = await fetch(`${origin}${path}`, {
    method: 'GET',
    redirect: 'manual',
    signal: AbortSignal.timeout(20_000),
  })
  console.log(`HTTP ${response.status} ${path}`)
  return response
}

const checks = await Promise.all([
  (async () => {
    const response = await get('/api/pwa-release')
    assert.equal(response.status, 200)
    assert.match(response.headers.get('cache-control') ?? '', /no-store/)
    const { release } = await response.json()
    assert.match(release, /^(?:dpl_[a-zA-Z0-9]+|[a-f0-9]{40})$/)
    if (expectedRelease) assert.equal(release, expectedRelease)
    console.log(`Release: ${release}`)
  })(),
  (async () => {
    const response = await get('/sw.js')
    assert.equal(response.status, 200)
    assert.match(response.headers.get('cache-control') ?? '', /no-store/)
    assert.equal(await response.text(), workerSource, 'Canonical worker differs from the local candidate')
  })(),
  (async () => {
    const response = await get('/manifest.webmanifest')
    assert.equal(response.status, 200)
    const manifest = await response.json()
    assert.equal(manifest.display, 'standalone')
    assert.equal(manifest.start_url, '/')
    assert(manifest.icons.some((icon) => icon.src === '/icons/icon-512-v6.png' && icon.purpose === 'maskable'))
  })(),
  (async () => {
    const response = await get('/pray/chapel/review')
    assert.equal(response.status, 404, 'Local art review unexpectedly reachable in production')
  })(),
  ...['chapel.glb', 'mary-pixel-v2.glb', ...(characterPicker ? ['paul-v1.glb', 'paul-preview.webp', 'mary-preview.webp'] : [])].map(async (name) => {
    const path = `/bible-world/art-v1/${name}`
    const response = await get(path)
    assert.equal(response.status, 200)
    const bytes = Buffer.from(await response.arrayBuffer())
    const source = await readFile(new URL(`../../public${path}`, import.meta.url))
    const sha = (value) => createHash('sha256').update(value).digest('hex')
    const fetchedHash = sha(bytes)
    if (name.endsWith('.glb')) {
      assert.equal(bytes.subarray(0, 4).toString(), 'glTF')
      assert.equal(bytes.readUInt32LE(4), 2)
      assert.equal(bytes.readUInt32LE(8), bytes.length)
    } else {
      assert.equal(bytes.subarray(0, 4).toString(), 'RIFF')
      assert.equal(bytes.subarray(8, 12).toString(), 'WEBP')
    }
    assert.equal(fetchedHash, sha(source), `Canonical ${name} differs from the local candidate`)
    console.log(`${name}: ${bytes.length} bytes, SHA-256 ${fetchedHash}`)
  }),
  ...(characterPicker ? ['/pray', '/pray/chapel?character=paul', '/pray/golgotha?character=mary'].map(async (path) => {
    const response = await get(path)
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      assert.equal(new URL(response.headers.get('location') ?? '/', origin).pathname, '/login')
    } else {
      assert.equal(response.status, 200)
      const html = await response.text()
      assert.match(html, /<meta\b[^>]*http-equiv="refresh"[^>]*content="\d+;url=\/login(?:["?])/i,
        `${path} must stream a login redirect for visitors`)
    }
  }) : []),
].map((check) => check.then(() => ({ ok: true }), (error) => ({ ok: false, error }))))
const failures = checks.filter(({ ok }) => !ok).map(({ error }) => error)
if (failures.length) throw new AggregateError(failures, 'Canonical HTTP checks failed')

if (process.argv.includes('--http-only')) process.exit(0)

const browser = await webkit.launch()
try {
  const context = await browser.newContext({ ...devices['iPhone 15'], serviceWorkers: 'allow' })
  await context.addInitScript(() => {
    // Exercise the installed-window code path without claiming a physical install.
    Object.defineProperty(navigator, 'standalone', { configurable: true, value: true })
  })
  // Prevent page-originated writes or third-party traffic in this public anonymous test.
  await context.route('**/*', (route) => {
    const request = route.request()
    const url = new URL(request.url())
    return url.origin === origin && ['GET', 'HEAD'].includes(request.method())
      ? route.continue()
      : route.abort()
  })
  const page = await context.newPage()
  const activeReleaseResponse = page.waitForResponse(
    (response) => response.url() === `${origin}/api/pwa-release` && response.ok(),
    { timeout: 20_000 },
  )
  activeReleaseResponse.catch(() => {})
  await page.goto(`${origin}/pray/chapel`, { waitUntil: 'domcontentloaded' })
  await expect(page).toHaveURL(/\/login(?:[/?#]|$)/, { timeout: 20_000 })
  await expect(page.getByRole('button', { name: /Google/ }).first()).toBeVisible({ timeout: 15_000 })
  console.log('WebKit: anonymous chapel visit goes to login; no art or account data exposed')
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker?.controller?.scriptURL ?? null),
    { timeout: 20_000, intervals: [250, 500, 1000] }).toBe(`${origin}/sw.js`)
  const reportedWorker = await page.evaluate(() => new Promise((resolve) => {
    const channel = new MessageChannel()
    const timer = setTimeout(() => resolve(null), 4_000)
    channel.port1.onmessage = (event) => {
      clearTimeout(timer)
      resolve(event.data?.version ?? null)
    }
    navigator.serviceWorker.controller?.postMessage({ type: 'GET_VERSION' }, [channel.port2])
  }))
  assert.equal(reportedWorker, expectedWorker)
  const { release: checkedRelease } = await (await activeReleaseResponse).json()
  if (expectedRelease) assert.equal(checkedRelease, expectedRelease)
  assert.match(checkedRelease, /^(?:dpl_[a-zA-Z0-9]+|[a-f0-9]{40})$/)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page).toHaveURL(/\/login(?:[/?#]|$)/)
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker?.controller?.state ?? null))
    .toBe('activated')
  console.log(`WebKit: anonymous iPhone emulation is controlled by the deployed v${reportedWorker} worker before and after reload`)
  console.log(`WebKit: emulated standalone login queried canonical release ${checkedRelease}`)
} finally {
  await browser.close()
}
