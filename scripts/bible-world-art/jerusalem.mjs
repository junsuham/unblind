import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium, devices, expect, webkit } from '@playwright/test'

export async function inspectJerusalem({engineName, openIsolatedPage, openVillage, out, cli}) {
  const directory = join(out, 'jerusalem-v1', engineName)
  await mkdir(directory, {recursive:true})
  const browser = engineName === 'webkit' ? await webkit.launch() :
    await chromium.launch({ channel:'chromium',args:['--enable-gpu','--enable-webgl'] })
  const character = cli.includes('--paul') ? 'paul' : 'mary'
  const device = { ...devices['iPhone 15'], viewport: {width:390,height:844} }
  const places = cli.find(arg=>arg.startsWith('--places='))?.slice(9).split(',') ??
    ['siloam','upper','house','golgotha','tomb','bethesda','temple','garden','olives']
  try {
    if (cli.includes('--sprite-report')) {
      // Capture the local comparison only after both live paths have been tested.
      const page = await browser.newPage({viewport:{width:1120,height:910}})
      await page.goto(pathToFileURL(join(directory,'..','characters.html')).href)
      await page.evaluate(()=>Promise.all(Array.from(document.images,image=>image.decode())))
      await page.locator('#comparison').screenshot({path: join(directory, '..','characters.png')})
      await page.setViewportSize({width:360,height:740})
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),360)
      return {comparison:true}
    }
    const {page,errors} = await openIsolatedPage(browser, {device, avatarId:'daniel'})
    page.on('console', msg => { if(msg.type()==='error') console.log('WebGL console:', msg.text().slice(0,500)) })
    const {world,gl} = await openVillage(page,'/pray?character='+character)
    const snap = async (label, delay=500) => {
      await page.waitForTimeout(delay)
      await page.screenshot({path:join(directory,character+'-'+label+'.png'),scale:'css'})
      console.log('Captured',label,await world.getAttribute('data-world-position'))
    }
    await expect(world).toHaveAttribute('data-world-avatar-preset',character)
    await snap('entry',1000)
    if (cli.includes('--portraits')) {
      for(let n=0;n<2;n++){
        await page.mouse.move(325,355)
        await page.mouse.down()
        await page.mouse.move(63,355,{steps:12})
        await page.mouse.up()
      }
      await snap('front',950)
      await world.locator('#unblind-world-stage').evaluate(node=>node.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:-420})))
      await snap('portrait',900)
      if (cli.includes('--sprite-check')) {
        // Turn the live game camera to match the home avatar's three-quarter view.
        await page.mouse.move(118,340)
        await page.mouse.down()
        await page.mouse.move(220,330,{steps:10})
        await page.mouse.up()
        await snap('quarter',1000)
        await expect(world).toHaveAttribute('data-world-mode','3d')
        assert.deepEqual(errors,[])
        return {gl,character,spriteViews:['entry','front','portrait','quarter']}
      }
      await world.getByRole('button',{name:'캐릭터 뒤로 시점 맞추기'}).click()
    }
    await world.getByRole('button',{name:'달리기',exact:true}).click()
    for (const [i,place] of places.entries()) {
      await world.getByRole('button',{name:'마을 지도'}).click()
      if (!i) {
        await snap('map')
        const atlas=world.getByRole('dialog',{name:'예루살렘 지도'})
        await expect(atlas.locator('[data-place]')).toHaveCount(9)
        await atlas.getByRole('button',{name:'지도 확대'}).click()
        await expect(atlas.locator('svg[data-zoom]')).toHaveAttribute('data-zoom','1.5')
        const plot=atlas.locator('svg[data-zoom]')
        const view=await plot.getAttribute('viewBox')
        await page.mouse.move(180,380)
        await page.mouse.down()
        await page.mouse.move(226,455,{steps:9})
        await page.mouse.up()
        await expect(plot).not.toHaveAttribute('viewBox',view)
        await atlas.getByRole('button',{name:'지도 축소'}).click()
        await expect(plot).toHaveAttribute('data-zoom','1')
        await atlas.getByRole('button',{name:'장소 목록',exact:true}).click()
        await atlas.locator('section button').filter({hasText:'겟세마네'}).click()
        await expect(atlas.locator('[data-walk-route]')).toBeVisible()
        await snap('route')
        if(cli.includes('--map-only')){
          await atlas.getByRole('button',{name:'경로 미리보기 닫기'}).click()
          for (const [width,height] of [[320,568],[844,390]]) {
            await page.setViewportSize({width,height})
            await snap('map-'+width)
            const cropped = await atlas.locator('[data-place] text').evaluateAll(nodes=>nodes.filter(n=>{
              const r=n.getBoundingClientRect()
              return r.left<0||r.right>innerWidth||r.top<0||r.bottom>innerHeight
            }).map(n=>n.textContent))
            assert.deepEqual(cropped,[])
          }
          await atlas.getByRole('button',{name:'지도 닫기'}).click()
          await expect(atlas).toHaveCount(0)
          assert.deepEqual(errors,[])
          return {gl,character,mapChecked:true}
        }
      }
      const target = world.locator('[data-place="'+place+'"]')
      await expect(target).toBeVisible()
      await target.locator('[data-label-hit]').tap({timeout:3000})
      await world.locator('[data-start-walk="'+place+'"]').click()
      await expect(world.getByRole('button',{name:'길 안내 중지'})).toHaveCount(0,{timeout:100_000})
      const action=world.locator('[data-site-action="'+place+'"]')
      await expect(action).toBeVisible({timeout:3000})
      await snap(place,900)
      await action.click()
      await expect(world.locator('[data-reading="'+place+'"]')).toBeVisible()
      await snap(place+'-story',1500)
      await world.getByRole('button',{name:'묵상 닫기'}).click()
      await expect(world).toHaveAttribute('data-world-mode','3d')
    }
    assert.deepEqual(errors,[])
    return {gl,character,places}
  } finally { await browser.close() }
}
