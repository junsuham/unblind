// Offline review only. Use the original PNGs, with no retouching or network resources.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
const dir = fileURLToPath(new URL('../../output/bible-world-art/playtest/', import.meta.url))
const [outside, inside] = process.argv.slice(2)
const png = async path => 'data:image/png;base64,' + (await readFile(path)).toString('base64')
const shot = (tag, name) => png(join(dir, tag, 'webkit-' + name + '.png'))
const scores = await Promise.all(['before', 'release', 'mary-run', 'paul-run'].map(async tag =>
  JSON.parse(await readFile(join(dir, tag, 'webkit.json'), 'utf8'))))
const stress = await readFile(join(dir, 'final', 'webkit.json'), 'utf8').then(JSON.parse).catch(e => {
  if (e.code !== 'ENOENT') throw e
})
const rows = [
  ['world', '마을', '종탑을 하늘과 분리하고 석재 벽, 청동 종과 스테인드글라스를 입체로 만들었습니다.'],
  ['chapel', '교회', '입장 시 십자가와 제단을 중앙에 맞추고, 착석하면 통로 쪽으로 시점을 옮깁니다.'],
  ['trail', '골고다', '성문과 양쪽 군중이 함께 보이고, 안내창 위로 십자가 끝까지 보이도록 조정했습니다.'],
]
const styles = `
*{box-sizing:border-box}body{margin:auto;max-width:1020px;padding:4vw 28px 72px;background:#f6f3ed;color:#302820;font:16px/1.65 -apple-system,BlinkMacSystemFont,sans-serif}
h1,h2,p{margin:0}h1,h2{line-height:1.25;letter-spacing:-.045em}h1{font-size:clamp(30px,5vw,52px);margin:8px 0 15px}
h2{font-size:29px}b{color:#835224;letter-spacing:.12em;font-size:12px}p{color:#655d53}section{margin-top:40px;padding-top:24px;border-top:1px solid #cfc7b8}section p{margin:8px 0 14px}
.grid,.strip{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}figure{margin:0;align-self:start}figcaption{font-size:14px;font-weight:650;margin-bottom:8px}
img{display:block;width:100%}figure>img,.crop{overflow:hidden;border-radius:14px;box-shadow:0 4px 14px #48321817}
.crop{aspect-ratio:658/1062}.crop img{width:220%;transform:translate(-3.94%,-1.08%)}.trail img{transform:translate(-50.57%,-1.08%)}
table{width:100%;border-spacing:0;font-variant-numeric:tabular-nums}td,th{border-bottom:1px solid #d8d2c6;padding:11px;text-align:right}td:first-child,th:first-child{text-align:left}th{color:#78604c;font-weight:550}
small{display:block;color:#756451;margin-top:12px}.strip{grid-template-columns:repeat(4,1fr)}
@media(max-width:690px){body{padding:22px 14px;font-size:14px}.grid,.strip{grid-template-columns:repeat(2,1fr);gap:12px}.grid figure:last-child{grid-column:span 2}td,th{padding:6px 1px;font-size:12px}figcaption{font-size:13px}h2{font-size:23px}}
`
const fig = (title, src) => `<figure><figcaption>${title}</figcaption><img alt="${title}" src="${src}"></figure>`
let html = `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>바이블 월드 · 게임 화면 비교</title><style>${styles}</style>
<b>BIBLE WORLD　/　3D REVIEW</b><h1>바이블 월드 · 실제 플레이 비교</h1>
<p>주신 시안과 로컬 게임을 비교했습니다. 게임은 같은 크기로 직접 캡처했으며, 시안의 주인공 대신 선택 캐릭터 마리아를 사용했습니다.</p>
<section><h2>이동 중 프레임</h2><p>Mac Apple GPU · WebKit · 세로 390 × 844 CSS 픽셀 · WebGL 그리기 명령 제출 기준</p>
<table><thead><tr><th>장면</th><th>이전</th><th>개선</th><th>재측정</th><th>바울</th><th>개선 p95</th></tr></thead><tbody>`
for (const [scene, name] of rows) {
  html += `<tr><td>${name}</td>${scores.map(s => '<td>'+s[scene].fps.toFixed(1)+'</td>').join('')}<td>${scores[1][scene].p95ms} ms</td></tr>`
}
html += `</tbody></table><small>단위 fps · 이전·개선은 마리아 각 2.2초, 재측정은 마리아 ${scores[2].world.duration/1000}초, 바울 ${scores[3].world.duration/1000}초입니다. p95는 프레임 간격의 95백분위입니다. 실물 기기의 표시 속도나 발열 측정은 아닙니다.</small></section>`
if (stress) html += `<small>개선 과정에서 Mac의 다른 작업 부하가 높았을 때는 마을 ${stress.world.fps}, 교회 ${stress.chapel.fps}, 골고다 ${stress.trail.fps} fps가 나왔습니다. 조건이 다른 측정끼리의 차이를 캐릭터 자체의 성능 차이로 해석할 수는 없습니다.</small>`
const duo = await png(inside)
for (const [scene, name, desc] of rows) {
  const target = scene === 'world' ? fig('목표 시안', await png(outside)) :
    `<figure><figcaption>목표 시안</figcaption><div class="crop ${scene}"><img alt="${name} 목표 시안" src="${duo}"></div></figure>`
  html += `<section><h2>${name}</h2><p>${desc}</p><div class="grid">${target}
    ${fig('수정 전 · '+scores[0][scene].fps+' fps', await shot('before',scene))}
    ${fig('수정 후 · '+scores[1][scene].fps+' fps', await shot('release',scene))}</div></section>`
}
html += '<section><h2>조작 중 화면</h2><p>교회에 접근해 앉은 뒤 기도하고, 골고다 여섯 지점을 거쳐 정상까지 이동했습니다.</p><div class="strip">'
for (const [name, tag, file] of [['교회 문 앞','controls','01-door'],['장의자 착석','controls','03-seated'],['기도 자세','controls','04-kneeling'],['정상 도착','trail-final','mary-stop-6']]) {
  html += fig(name, await shot(tag,file))
}
await writeFile(join(dir,'review.html'), html+'</div></section></html>')
