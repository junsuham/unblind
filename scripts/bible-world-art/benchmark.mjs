import { chromium, devices, expect, webkit } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// Isolated Playwright pages only. Group actual WebGL submissions by browser
// frame: rAF alone over-counts games that intentionally skip repaints.
export function instrument() {
  let calls = 0, triangles = 0, capture = false, ticks = 0
  const batches = []
  const proto = WebGL2RenderingContext.prototype
  for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
    const original = proto[name]
    const elements = name.includes('Elements')
    const instanced = name.endsWith('Instanced')
    proto[name] = function (...args) {
      if (capture && this.canvas.clientWidth >= 250) {
        calls++
        if (args[0] === this.TRIANGLES) triangles += args[elements ? 1 : 2] / 3 * (instanced ? args.at(-1) : 1)
      }
      return original.apply(this, args)
    }
  }
  function record(time) {
    if (capture) ticks++
    if (capture && calls) batches.push({ time, calls, triangles })
    calls = triangles = 0
    requestAnimationFrame(record)
  }
  requestAnimationFrame(record)
  window.measureGame = (duration) => new Promise(resolve => {
    capture = true
    setTimeout(() => {
      capture = false
      const intervals = batches.slice(1).map((item, i) => item.time - batches[i].time).sort((a, b) => a - b)
      const mean = key => Math.round(batches.reduce((total, frame) => total + frame[key], 0) / batches.length)
      const canvas = document.querySelector('canvas')
      const gl = canvas.getContext('webgl2')
      const debug = gl.getExtension('WEBGL_debug_renderer_info')
      resolve({
        browserTicks: ticks,
        fps: +(1000 * intervals.length / (batches.at(-1)?.time - batches[0]?.time)).toFixed(1),
        frames: batches.length, p95ms: +intervals[Math.floor(intervals.length * .95)]?.toFixed(1),
        calls: mean('calls'), triangles: mean('triangles'), raster: [canvas.width, canvas.height],
        gpu: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      })
    }, duration)
  })
}

export async function benchmark({ engineName, openIsolatedPage, base, out, cli }) {
  const tag = cli.find(s => s.startsWith('--tag='))?.slice(6) ?? 'local'
  const sustained = cli.includes('--sustained')
  const character = cli.includes('--paul') ? 'paul' : 'mary'
  if (!/^[a-z0-9-]+$/.test(tag)) throw Error('Invalid label')
  const dir = join(out, 'playtest', tag)
  await mkdir(dir, { recursive: true })
  const browser = await (engineName === 'webkit' ? webkit : chromium).launch(engineName === 'webkit' ? {} :
    { args: ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const device = { ...devices['iPhone 15'], viewport: { width: 390, height: 844 } }
  const result = {}
  try {
    for (const [scene, path] of [['world', ''], ['chapel', '/chapel'], ['trail', '/golgotha']]) {
      if (cli.some(s => s.startsWith('--scene=')) && !cli.includes('--scene=' + scene)) continue
      const { page, context, errors, requestedAssetStatuses } = await openIsolatedPage(browser, { device })
      try {
        await page.addInitScript(instrument)
        await page.goto(base + '/pray' + path + '?character=' + character, { waitUntil: 'domcontentloaded', timeout: 80000 })
        await page.bringToFront()
        await page.addStyleTag({ content: 'nextjs-portal{display:none}' })
        const root = page.locator('[data-' + scene + '-avatar-revision]')
        await expect(root).toBeVisible({ timeout: 30000 })
        await expect(root).toHaveAttribute('data-' + scene + '-avatar-preset', character)
        const model = scene === 'world' ? (character === 'paul' ? 'paul-v1.glb' : 'mary-pixel-v2.glb') : scene === 'chapel' ? 'chapel.glb' : null
        if (model) await expect.poll(() => requestedAssetStatuses.get('/bible-world/art-v1/' + model)).toBe(200)
        if (scene === 'world') await expect(page.getByRole('button', { name: '이동 조이스틱' })).toBeVisible()
        const shot = (suffix = '') => page.screenshot({ path: join(dir, engineName + '-' + scene + suffix + '.png'), scale: 'css' })
        await page.waitForTimeout(1450)
        await shot()
        if (scene === 'trail') await page.getByRole('button', { name: '길 걷기', exact: true }).click()
        else await page.keyboard.down('ArrowUp')
        await page.waitForTimeout(410)
        const duration = sustained ? 5500 : 2200
        const reading = page.evaluate(ms => window.measureGame(ms), duration)
        if (sustained && scene === 'chapel') {
          // Reverse in the centre aisle before the altar instead of measuring
          // stationary frames after reaching a wall.
          await page.waitForTimeout(1560)
          await page.keyboard.up('ArrowUp')
          await page.keyboard.down('ArrowDown')
          await page.waitForTimeout(1680)
          await page.keyboard.up('ArrowDown')
          await page.keyboard.down('ArrowUp')
        }
        const metrics = { ...await reading, duration, character }
        if (!metrics.fps || metrics.frames < 5) throw Error('Insufficient active frames: ' + JSON.stringify(metrics))
        await page.keyboard.up('ArrowUp')
        if (scene === 'chapel') await page.getByRole('button', { name: '기도하기', exact: true }).click()
        await page.waitForTimeout(550)
        await shot('-approach')
        if (errors.length) throw Error(errors.join('; '))
        result[scene] = metrics
        console.log(scene, JSON.stringify(metrics))
        await writeFile(join(dir, engineName + '.json'), JSON.stringify(result, null, 2))
      } finally { await context.close() }
    }
    return result
  } finally { await browser.close() }
}
