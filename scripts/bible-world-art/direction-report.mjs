// Generate an offline, responsive review from unmodified game captures and both source sheets.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const root = fileURLToPath(new URL('../../output/bible-world-art/', import.meta.url))
const [villageSource, otherSource] = process.argv.slice(2)
assert(villageSource && otherSource, 'Provide the village and paired interior/trail reference PNGs.')
const folder = join(root, 'direction', 'final')
const inline = async (path, type = 'png') =>
  'data:image/' + type + ';base64,' + (await readFile(path)).toString('base64')
const old = name => inline(join(root, 'live-comparison', name + '.jpg'), 'jpeg')
const game = name => inline(join(folder, name + '.png'))
const data = JSON.parse(await readFile(join(root, 'playtest', 'direction-final', 'webkit.json'), 'utf8'))
const scenes = [
  ['village', 'world', '마을', '돌길에서 바라본 종탑',
    '파란 두건이 등을 덮던 마리아를 시안처럼 땋은 머리와 청록색 겉옷으로 다시 만들었습니다. 돌길의 줄눈을 흐트러뜨리고 분수와 나무의 실루엣을 분리했습니다.',
    '가까운 잎과 화분은 시안보다 단순합니다. 다음에는 가까운 올리브나무에만 굽은 가지와 잎 뒷면의 밝은 색을 더하는 편이 효과적입니다.'],
  ['church', 'chapel', '교회', '제단을 향한 기도',
    '기도할 때만 카메라가 어깨 옆으로 다가갑니다. 화면에서 두 손과 접힌 무릎, 신발이 구분되도록 자세를 바꾸고 이름표는 숨겼습니다. 창빛과 촛불은 Blender에서 미리 계산했습니다.',
    '시안의 옷 주름은 무릎에 눌리면서 부드럽게 퍼집니다. 실제 모델은 천이 다리 뼈를 따라 접히므로, 무릎을 꿇을 때만 적용되는 치맛단 모양을 별도로 만드는 것이 다음 단계입니다.'],
  ['street', 'trail', '골고다', '성문을 지난 거리',
    '십자가 가로대는 수평을 유지하고 긴 나무는 왼쪽 어깨에서 뒤로 이어집니다. 길의 경사에 따라 끝 높이와 그림자를 조정했습니다. 군중은 가까운 구역에서 얼굴·손짓과 옷을 더 자세히 그립니다.',
    '시안보다 양옆 인물의 체형과 표정이 반복됩니다. 가장 가까운 몇 명에게만 서로 다른 시선과 반응 동작을 주면 화면의 생동감을 높일 수 있습니다.'],
]
const style = `
*{box-sizing:border-box}html{background:#f6f4ef;color:#30271f;font:16px/1.55 -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo",sans-serif;word-break:keep-all}
body{margin:0 auto;padding:0 clamp(16px,4vw,52px) 64px;max-width:1130px}
header{padding:42px 0 24px}p,h1,h2,figure{margin:0}
h1,h2{letter-spacing:-.055em;line-height:1.24}h1{font-size:clamp(30px,5vw,52px);margin:22px 0 14px}
header p,footer,p small{color:#706459}header p{max-width:53em}
.eyebrow,nav,.cap{display:flex;gap:16px;align-items:center}.eyebrow{justify-content:space-between;font-size:12px;letter-spacing:.09em;border-bottom:1px solid #473c30;padding-bottom:14px;color:#754a2d}
nav{margin-top:22px;gap:8px;flex-wrap:wrap}nav a{border:1px solid #cfc4b6;border-radius:30px;padding:6px 14px;font-size:14px;color:#543927;text-decoration:none}nav a:hover,nav a:focus{background:#e4dacf}
section{border-top:1px solid #d3cabe;padding:32px 0 40px}.cap{gap:12px;margin:0 0 20px}.cap span{color:#8f512e;font-size:13px;font-weight:730}
h2{font-size:clamp(22px,3.2vw,34px)}h2 small{font-size:.53em;font-weight:500;letter-spacing:-.03em;color:#715f51;margin-left:13px}
.frames{display:grid;gap:clamp(8px,1.7vw,20px);grid-template-columns:1.341fr 1fr 1fr}
#village .frames{grid-template-columns:1.218fr 1fr 1fr}
figcaption{padding-bottom:9px;font-size:14px;color:#665d55}
figure:last-child figcaption{font-weight:750;color:#8d4c22}
img,.pair{width:100%;display:block;height:auto;border-radius:13px;box-shadow:0 4px 16px #3d210d13}
.pair{aspect-ratio:658/1062;background:var(--pair) no-repeat 7.215% 50%/220.061% auto}
#street .pair{background-position:92.658% 50%}
.notes{display:grid;grid-template-columns:1fr 1fr;gap:22px;margin-top:22px}
.notes b{display:block;font-size:14px;margin-bottom:5px;color:#513620}
.notes p,footer{font-size:15px;line-height:1.7;color:#665a4e}
.stats{margin-top:16px;font-size:13px;color:#89664d;font-variant-numeric:tabular-nums}
details{margin-top:18px}summary{cursor:pointer;font-weight:640}details .frames{grid-template-columns:repeat(2,minmax(0,1fr));max-width:625px;margin-top:15px}
@media(max-width:650px){.notes{grid-template-columns:1fr;gap:14px}.frames figcaption{font-size:12px}img,.pair{border-radius:7px}.frames{gap:7px}section{padding:26px 0}header{padding-top:25px}h2 small{margin-left:8px}}
`
const figure = (title, markup) => '<figure><figcaption>' + title + '</figcaption>' + markup + '</figure>'
const img = (src, alt) => '<img src="' + src + '" alt="' + alt + '">'
let html = `<!DOCTYPE html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>바이블 월드 · 시안과 게임 화면</title><style>${style}:root{--pair:url(${await inline(otherSource)})}</style>
<header><div class="eyebrow"><b>BIBLE WORLD</b><span>2026. 12. 15</span></div>
<h1>시안과 실제 게임 화면</h1><p>같은 장소를 기존 운영 화면과 새 로컬 빌드에서 비교했습니다. 게임 캡처는 마리아로 플레이한 390 × 844 화면입니다. 각 장면 아래에서 바울의 모습도 확인할 수 있습니다.</p>
<nav><a href="#village">01　마을</a><a href="#church">02　교회</a><a href="#street">03　골고다</a></nav></header><main>`
for (const [idx, [key, engine, name, subtitle, changes, next]] of scenes.entries()) {
  const m = data[engine]
  const concept = key === 'village' ? img(await inline(villageSource), name + ' 시안') :
    '<div class="pair" role="img" aria-label="' + name + ' 시안"></div>'
  const extra = key === 'village' ? ['selection','캐릭터 선택'] :
    key === 'church' ? ['mary-standing','교회 입장'] : ['mary-golgotha','골고다 출발']
  const bonus = extra[0] === 'selection' ? await inline(join(root, 'world-picker-webkit-selection.png')) : await game(extra[0])
  html += `<section id="${key}"><div class="cap"><span>0${idx+1}</span><h2>${name}<small>${subtitle}</small></h2></div>
    <div class="frames">${figure('컨셉 시안', concept)}${figure('기존 운영판', img(await old(key), name + ' 변경 전'))}${figure('수정 후 · 로컬', img(await game('mary-' + key), name + ' 마리아'))}</div>
    <div class="notes"><p><b>달라진 점</b>${changes}</p><p><b>시안과 남은 차이</b>${next}</p></div>
    <div class="stats">평균 ${m.fps} fps　·　프레임 간격 95백분위 ${m.p95ms} ms　·　프레임당 그리기 명령 평균 ${m.calls}회</div>
    <details><summary>바울과 ${extra[1]} 보기</summary><div class="frames">${figure(extra[1], img(bonus, extra[1]))}${figure('바울 · ' + name, img(await game('paul-' + key), name + ' 바울'))}</div></details></section>`
}
html += `</main><footer>시안은 제공된 두 원본에서 각 장면을 나누어 표시했습니다. 운영판은 앞서 촬영한 unbd.vercel.app 화면이며, 수정판은 테스트 계정으로 로컬에서 실행한 실시간 3D 화면입니다. 스크린샷을 보정하지 않았습니다. 골고다는 같은 성문 구간으로 보행 시점에 따라 위치가 조금 다릅니다. 측정은 Mac WebKit의 모바일 뷰에서 각 장면 이동 중 ${data.world.duration / 1000}초간 수행했습니다. 실제 아이폰의 발열·배터리나 장시간 플레이를 평가한 수치가 아닙니다.</footer></html>`
await writeFile(join(folder, 'index.html'), html)
if (process.argv.includes('--verify')) {
  const { webkit } = await import('@playwright/test')
  const browser = await webkit.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 985, height: 1000 } })
    await page.goto(pathToFileURL(join(folder, 'index.html')).href)
    await page.evaluate(() => Promise.all([...document.images].map(img => img.decode())))
    assert.equal(await page.locator('section').count(), 3)
    for (const [key] of scenes) {
      const panel = page.locator('#' + key + ' > .frames')
      await panel.screenshot({ path: join(folder, 'compare-' + key + '.png') })
    }
    await page.setViewportSize({ width: 390, height: 844 })
    for (const details of await page.locator('summary').all()) await details.click()
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    // A compact contact sheet of the same three unmodified screenshots
    // makes the local build easy to inspect without opening the whole report.
    await page.setViewportSize({ width: 920, height: 820 })
    await page.evaluate(() => {
      const sheet = document.createElement('div')
      sheet.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:14px;padding:16px'
      for (const section of document.querySelectorAll('section')) {
        const capture = section.querySelector(':scope > .frames figure:last-child').cloneNode(true)
        capture.querySelector('figcaption').textContent = section.querySelector('h2').firstChild.textContent
        sheet.append(capture)
      }
      document.body.replaceChildren(sheet)
    })
    await page.locator('body > div').screenshot({ path: join(folder, 'three-scenes.png') })
  } finally { await browser.close() }
}
