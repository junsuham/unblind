import { expect, test, type Page } from '@playwright/test'

const enabled = process.env.PLAYWRIGHT_RACING === '1'
test.skip(!enabled, 'Requires a running Bible Racing WebSocket service')

async function waitConnection(page: Page) {
  await expect(page.getByText('연결됨', {exact:false})).toBeVisible({timeout:18_000})
}

test('방에 선택한 맵과 거리 옵션이 저장되고 다시 접속해도 유지된다', async ({page}) => {
  await page.goto('/bible-racing')
  await waitConnection(page)
  await expect(page.getByRole('radio', {name:/기본 540 m/})).toBeChecked()
  await expect(page.getByRole('radio', {name:/아라랏 산/})).toBeChecked()
  await expect(page.getByRole('group', {name:'성경 맵'}).getByRole('radio')).toHaveCount(4)

  for (const option of [
    {length:/2배 1,080 m/, map:/시내산/, label:/시내산 · 2배 · 1,080 m/},
    {length:/3배 1,620 m/, map:/홍해/, label:/홍해.* · 3배 · 1,620 m/},
  ]) {
    await page.getByRole('radio', {name:option.length}).check()
    await page.getByRole('radio', {name:option.map}).check()
    await page.getByRole('button', {name:'큰 화면에서 방 만들기'}).click()
    await expect(page.getByTestId('race-course')).toHaveText(option.label)
    const code = (await page.getByTestId('race-code').innerText()).trim()
    await page.reload()
    await expect(page.getByTestId('race-code')).toHaveText(code)
    await expect(page.getByTestId('race-course')).toHaveText(option.label)
    await page.getByRole('button', {name:'방 종료'}).click()
    await page.getByRole('button', {name:'종료 확인'}).click()
    await expect(page.getByRole('heading', {name:'레이스 설정'})).toBeVisible()
    await waitConnection(page)
  }
})

test('QR로 두 선수가 참가하고 조향, 완주, 재경기 및 종료까지 진행한다', async ({browser, browserName, baseURL, page: touch}) => {
  test.setTimeout(105_000)
  const hostCtx = await browser.newContext({baseURL,viewport:{width:1320,height:860}})
  const sensorCtx = await browser.newContext({baseURL,viewport:{width:390,height:770},hasTouch:true,isMobile:true})
  // WebKit validates the denied-permission fallback. Synthetic motion delivery
  // in headless WebKit isn't used to certify iPhone sensor support.
  const tiltTest = browserName !== 'webkit'
  try {
    const host = await hostCtx.newPage()
    const sensor = await sensorCtx.newPage()
    await touch.addInitScript(() => Object.defineProperty(document,'hidden',{configurable:true,get:() => false}))
    await sensor.addInitScript(granted => {
      // The two isolated pages represent two phones, both foregrounded.
      Object.defineProperty(document,'hidden',{configurable:true,get:() => false})
      // Viewport emulation does not set a consistent hardware screen angle.
      if (screen.orientation) Object.defineProperty(screen.orientation,'angle',{configurable:true,get:() => 0})
      Object.defineProperty(window,'orientation',{configurable:true,get:() => 0})
      Object.defineProperty(window.DeviceOrientationEvent,'requestPermission',{configurable:true,value:async () => granted ? 'granted' : 'denied'})
      if (granted) setInterval(() => {
        const event = new Event('deviceorientation')
        Object.defineProperties(event,{beta:{value:0},gamma:{value:Number(document.documentElement?.dataset.raceTestGamma ?? 0)}})
        window.dispatchEvent(event)
      }, 55)
    },tiltTest)
    let hostRaceState: {phase:string;players:{name:string;steer:number;checkpoint:number;finishMs:number|null}[]} | undefined
    host.on('websocket',ws => {
      if (new URL(ws.url()).pathname !== '/race') return
      ws.on('framereceived',frame => {
        if (typeof frame.payload !== 'string' || !frame.payload.startsWith('{')) return
        const msg = JSON.parse(frame.payload)
        if (msg.type === 'state') hostRaceState = msg.room
      })
    })
    await host.goto('/bible-racing')
    await waitConnection(host)
    await host.getByRole('button',{name:'큰 화면에서 방 만들기'}).click()
    await expect(host.getByRole('img',{name:'참가 QR 코드'})).toBeVisible()
    const code = (await host.getByTestId('race-code').innerText()).trim()
    const href = await host.getByRole('link',{name:'참가 페이지'}).getAttribute('href')
    const join = new URL(href!)
    expect(join.searchParams.get('code')).toBe(code)
    expect([...join.searchParams.keys()]).toEqual(['code'])
    await Promise.all([sensor.goto(join.toString()),touch.goto('/bible-racing/join')])
    await Promise.all([waitConnection(sensor),waitConnection(touch)])
    await expect(sensor.getByLabel('방 코드')).toHaveValue(code)
    await touch.getByLabel('방 코드').fill(code)
    await touch.getByLabel('참가 이름').fill('바울')
    await touch.getByRole('button',{name:'참가하기'}).click()
    await expect(touch.getByRole('heading',{name:'내 썰매 핸들'})).toBeVisible()
    await touch.getByRole('button',{name:'터치 조향',exact:true}).click()
    await sensor.getByLabel('참가 이름').fill('바울')
    await sensor.getByRole('button',{name:'참가하기'}).click()
    await expect(sensor.getByText('이미 같은 별명을 쓰는 참가자가 있어요.')).toBeVisible()
    await sensor.getByLabel('참가 이름').fill('루디아')
    await sensor.getByRole('button',{name:'참가하기'}).click()
    await expect(sensor.getByRole('heading',{name:'내 썰매 핸들'})).toBeVisible()
    await expect(host.getByRole('button',{name:'레이스 시작'})).toBeDisabled()
    await sensor.getByRole('button',{name:'기울기 켜기'}).click()
    if (tiltTest) {
      await sensor.getByRole('button',{name:'중앙 맞추기'}).click({timeout:6000})
      await expect(sensor.getByText('중앙을 맞췄어요.',{exact:false})).toBeVisible()
    } else {
      await expect(sensor.getByText('센서 권한이 거부되어 터치 조향으로 전환했어요.')).toBeVisible()
      await expect(sensor.getByRole('button',{name:'오른쪽으로 조향'})).toBeVisible()
    }
    await touch.getByRole('button',{name:'준비 완료'}).click()
    await sensor.getByRole('button',{name:'준비 완료'}).click()
    await host.getByRole('button',{name:'레이스 시작'}).click()
    await expect(host.getByLabel('출발 카운트다운')).toBeVisible()
    await expect.poll(() => hostRaceState?.phase,{timeout:9000}).toBe('racing')
    if (tiltTest) {
      await sensor.evaluate(() => { document.documentElement.dataset.raceTestGamma = '16' })
      await expect.poll(() => hostRaceState?.players.find(p => p.name === '루디아')?.steer ?? 0).toBeGreaterThan(.08)
      await sensor.evaluate(() => { document.documentElement.dataset.raceTestGamma = '0' })
      await expect.poll(() => hostRaceState?.players.find(p => p.name === '루디아')?.steer ?? 1).toBeLessThan(.04)
    }
    const left = touch.getByRole('button',{name:'왼쪽으로 조향'})
    await left.scrollIntoViewIfNeeded()
    const box = (await left.boundingBox())!
    await touch.mouse.move(box.x+box.width/2,box.y+box.height/2)
    await touch.mouse.down()
    await expect.poll(() => hostRaceState?.players.find(p => p.name === '바울')?.steer ?? 0).toBeLessThan(-.08)
    await touch.mouse.up()
    await touch.reload()
    await expect(touch.getByRole('heading',{name:'내 썰매 핸들'})).toBeVisible()
    await expect(host.getByRole('heading',{name:'레이스 결과'})).toBeVisible({timeout:67_000})
    expect(hostRaceState?.players.every(p => p.checkpoint === 4 && p.finishMs !== null)).toBe(true)
    await host.getByRole('button',{name:'같은 방에서 재경기'}).click()
    await expect(host.getByTestId('race-code')).toHaveText(code)
    await expect(touch.getByRole('button',{name:'준비 완료'})).toBeVisible()
    await host.getByRole('button',{name:'방 종료'}).click()
    await host.getByRole('button',{name:'종료 확인'}).click()
    await expect(touch.getByText('진행자가 방을 종료했어요.')).toBeVisible()
  } finally {
    await hostCtx.close()
    await sensorCtx.close()
  }
})
