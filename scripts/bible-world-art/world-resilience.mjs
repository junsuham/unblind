import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium, expect, webkit, devices } from '@playwright/test'
import { instrument } from './benchmark.mjs'

export async function checkResilience({engineName,openIsolatedPage,openVillage,base,out,cli}) {
  const desktop = engineName==='chromium'
  const browser = desktop ? await chromium.launch({channel:'chromium',args:['--enable-gpu','--enable-webgl']}) : await webkit.launch()
  const saved = join(out,'..','bible-world-qa-20261216',engineName)
  await mkdir(saved,{recursive:true})
  const capture = {}
  try {
    const {page, errors} = await openIsolatedPage(browser,{device:desktop ? {viewport:{width:1280,height:800}} : {...devices['iPhone 15'],viewport:{width:390,height:844}}})
    const snap = name=>page.screenshot({path:join(saved,name+'.png'), scale:'css'})
    await page.addInitScript(instrument)
    const {world,gl} = await openVillage(page,'/pray?character=paul')
    const journal = page.locator('[data-episode-journal]')
    const canvas = world.locator('canvas')
    const position = ()=>world.getAttribute('data-world-position')
    const press = key => page.keyboard.press(key)
    const button = name=>page.getByRole('button',{name,exact:true})
    capture.gl = gl

    if (cli.includes('--soak')) {
      const heap = async()=> page.evaluate(()=>performance.memory?.usedJSHeapSize??null)
      capture.heap = [await heap()]
      capture.positions = []
      const start = Date.now()
      const measure = page.evaluate(()=>window.measureGame(180000))
      for (let i=0;i<60;i++) {
        const key = i%2 ? 'ArrowDown' : 'ArrowUp'
        await page.keyboard.down(key)
        await page.waitForTimeout(3000)
        await page.keyboard.up(key)
        capture.positions.push(await position())
        if ((i+1)%10===0) {
          capture.heap.push(await heap())
          console.log('soak seconds',Math.round((Date.now()-start)/1000),await position())
        }
      }
      capture.measure = await measure
      capture.durationMs = Date.now()-start
      await expect(world).toHaveAttribute('data-world-mode','3d')
      await snap('soak-end')
    } else {
      await expect(page.getByText(/조이스틱으로 이동/).first()).toBeVisible()
      const start = await position()
      const input = page.getByRole('textbox',{name:'보낼 채팅 메시지'})
      await input.fill('통합 검사')
      await input.press('j')
      await input.press('ArrowUp')
      await expect(journal).toBeHidden()
      assert.equal(await position(),start)
      await input.press('Enter')
      await expect(page.getByRole('list',{name:'최근 대화'})).toContainText('통합 검사')
      await input.blur()
      await press('j')
      await expect(journal).toBeVisible()
      await journal.getByText('화면과 소리',{exact:true}).click()
      await journal.getByLabel('낮은 해상도').check()
      await journal.getByLabel('동작 줄이기').check()
      await button('소리 켜기').click()
      await button('음소거').click()
      await expect.poll(()=>canvas.evaluate(el=>el.width)).toBeLessThan(gl.width)
      capture.lowRaster=await canvas.evaluate(el=>[el.width,el.height])
      await snap('preferences')
      await press('Escape')
      await expect(journal).toBeHidden()
      const before=await world.getAttribute('data-world-camera')
      await press('q')
      await expect(world).not.toHaveAttribute('data-world-camera',before)
      await page.keyboard.down('w')
      await page.waitForTimeout(420)
      await page.keyboard.up('w')
      assert.notEqual(await position(),start)
      await press('j')
      await journal.getByText('조작과 탐험 안내',{exact:true}).click()
      await button('출발점으로 돌아가기').click()
      await expect.poll(position).toEqual(start)
      capture.returned=start
      const lost = await canvas.evaluate(el=>{
        const ext=el.getContext('webgl2')?.getExtension('WEBGL_lose_context')
        if(!ext) return false
        ext.loseContext()
        return true
      })
      if(lost) {
        await expect(world).toHaveAttribute('data-world-mode','2d')
        await snap('fallback')
        await button('3D 다시 시도').click()
        await expect(world).toHaveAttribute('data-world-mode','3d',{timeout:20000})
        await expect.poll(position).toEqual(start)
        await snap('recovered')
      }
      capture.webglRestored=lost
      await page.route(base+'/api/prayer-room/live',r=>r.fulfill({status:401,body:''}))
      await expect(page.locator('[data-world-chat-expired]')).toBeVisible({timeout:15000})
      await expect(input).toHaveCount(0)
      await expect(page.getByRole('list',{name:'최근 대화'})).toHaveCount(0)
      capture.revocationCleared=true
      await snap('expired')
    }
    assert.deepEqual(errors,[])
    capture.passed=true
    return capture
  } finally {
    await writeFile(join(saved,cli.includes('--soak')?'soak.json':'recovery.json'), JSON.stringify(capture,null,2))
    await browser.close()
  }
}
