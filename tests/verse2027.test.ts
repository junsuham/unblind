import { readFileSync, existsSync, statSync } from 'node:fs'
import { Box3, Color, Fog, Group, Scene } from 'three'
import { describe, expect, it, vi } from 'vitest'
import {
  VERSE_2027_BACKGROUNDS, VERSE_2027_CARD_HEIGHT, VERSE_2027_CARD_WIDTH, VERSE_2027_COLOR_SCHEME_QUERY, VERSE_2027_NAME_MAX,
  VERSE_2027_PAGE_PATH, VERSE_2027_STORAGE_KEY, VERSE_2027_THEMES, VERSE_2027_TRANSLATION, VERSES_2027, beginVerse2027Draw,
  canRedrawVerse2027, findVerse2027, normalizeVerse2027Name, parseVerse2027State, pickVerse2027, redrawVerse2027,
  serializeVerse2027State, verse2027NameLine, verseSkinFromPrefersDark, versesForTheme,
} from '../src/lib/verse2027'
import { atVerseChest, blocksWorldView, createWorldPlayer, isWorldWalkable, planWorldWalk, WORLD_COURT_APPROACH, WORLD_VERSE_CHEST } from '../src/lib/unblindWorld'
import { buildUnblindWorldScenery } from '../src/app/pray/unblindWorldScenery'
import {
  buildVerseChest, VERSE_CHEST_CENTER, VERSE_CHEST_LABEL, VERSE_CHEST_LABEL_ANCHOR, VERSE_CHEST_LABEL_GAP, VERSE_CHEST_LABEL_LINES,
  VERSE_CHEST_LABEL_SIZE, VERSE_CHEST_LID_TOP,
} from '../src/app/pray/verseChest'
import { verseCardFontSize } from '../src/app/bible-world/2027-verse/verse2027Card'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const publicFile = (path: string) => new URL(path, import.meta.url)

describe('2027 말씀카드 — 개역한글 40구절', () => {
  it('다섯 기도 키워드에 8구절씩, 중복 없이 40구절을 담는다', () => {
    expect(VERSE_2027_THEMES.map((item) => item.theme)).toEqual(['평안', '지혜', '소망', '동행', '사명'])
    expect(VERSES_2027).toHaveLength(40)
    for (const item of VERSE_2027_THEMES) expect(versesForTheme(item.theme)).toHaveLength(8)
    expect(new Set(VERSES_2027.map((verse) => verse.id)).size).toBe(40)
    expect(new Set(VERSES_2027.map((verse) => verse.text)).size).toBe(40)
    for (const verse of VERSES_2027) {
      expect(verse.id).toMatch(/^[a-z]+-[a-z]+-\d+-\d+(-[\d]+)?$/)
      expect(verse.reference).toMatch(/^.+ \d+장 \d+(-\d+)?절$/)
      expect(verse.reference.startsWith(`${verse.bookLabel} `)).toBe(true)
      expect(verse.lines.length).toBeGreaterThan(0)
      expect(verse.lines.join(' ')).toBe(verse.text)
      expect(verse.text.trim()).toBe(verse.text)
      expect(verse.text.length).toBeGreaterThan(20)
      for (const line of verse.lines) expect(line.trim()).toBe(line)
      expect(findVerse2027(verse.id)).toBe(verse)
    }
  })

  it('개역한글(KRV) 원문을 그대로 쓴다 — 이사야 43:19 "정녕히 / 길과"', () => {
    const verse = findVerse2027('mission-isaiah-43-19')!
    expect(verse.text).toBe('보라 내가 새 일을 행하리니 이제 나타낼 것이라 너희가 그것을 알지 못하겠느냐 정녕히 내가 광야에 길과 사막에 강을 내리니')
    expect(verse.text).toContain('정녕히')
    expect(verse.text).not.toContain('반드시')
    expect(verse.reference).toBe('이사야 43장 19절')
    expect(verse.bookLabel).toBe('이사야')
    expect(VERSE_2027_TRANSLATION).toBe('개역한글')
    // 개역개정/다른 역본의 흔적이 섞이지 않았는지 대표 구절로 확인
    expect(findVerse2027('peace-john-14-27')!.text).toContain('평안을 너희에게 끼치노니')
    expect(findVerse2027('peace-matthew-11-28')!.text).toContain('무거운 짐진 자들아')
    expect(findVerse2027('hope-isaiah-40-31')!.text).toContain('곤비치 아니하겠고')
    expect(findVerse2027('walk-isaiah-41-10')!.text).toContain('참으로 너를 도와주리라')
    expect(findVerse2027('mission-mark-16-15')!.text).toContain('또 가라사대')
    // 시편 표제([다윗의 시])는 본문에 넣지 않는다.
    for (const verse of VERSES_2027.filter((item) => item.bookLabel === '시편')) expect(verse.text.startsWith('[')).toBe(false)
  })

  it('모든 구절은 개역한글 원문 대조 목록과 1:1로 맞는다(토씨 확인용 스냅숏)', () => {
    const byTheme = Object.fromEntries(VERSE_2027_THEMES.map((item) => [item.theme, versesForTheme(item.theme).map((verse) => verse.reference)]))
    expect(byTheme['평안']).toEqual(['요한복음 14장 27절', '빌립보서 4장 7절', '시편 4장 8절', '시편 29장 11절', '이사야 26장 3절', '마태복음 11장 28절', '골로새서 3장 15절', '요한복음 16장 33절'])
    expect(byTheme['지혜']).toEqual(['잠언 2장 6절', '잠언 3장 5절', '잠언 3장 6절', '잠언 4장 23절', '잠언 9장 10절', '시편 119장 105절', '야고보서 1장 5절', '시편 111장 10절'])
    expect(byTheme['소망']).toEqual(['예레미야 29장 11절', '이사야 40장 31절', '로마서 15장 13절', '시편 42장 11절', '예레미야애가 3장 22-23절', '로마서 8장 28절', '히브리서 11장 1절', '시편 130장 5절'])
    expect(byTheme['동행']).toEqual(['이사야 41장 10절', '시편 23장 1절', '마태복음 28장 20절', '신명기 31장 8절', '시편 139장 10절', '이사야 43장 2절', '시편 46장 1절', '시편 27장 1절'])
    expect(byTheme['사명']).toEqual(['이사야 43장 19절', '마태복음 28장 19절', '사도행전 1장 8절', '이사야 6장 8절', '빌립보서 4장 13절', '골로새서 3장 23절', '마가복음 16장 15절', '에베소서 2장 10절'])
  })

  it('9:16 카드 안에서 줄 길이와 줄 수에 맞게 본문 글씨가 맞춰진다', () => {
    const long = findVerse2027('walk-isaiah-43-2')!
    const short = findVerse2027('wisdom-psalms-119-105')!
    expect(verseCardFontSize(long)).toBeLessThan(verseCardFontSize(short))
    expect(verseCardFontSize(short)).toBeLessThanOrEqual(56)
    expect(verseCardFontSize(long)).toBeGreaterThanOrEqual(34)
    expect(VERSE_2027_CARD_WIDTH).toBe(1080)
    expect(VERSE_2027_CARD_HEIGHT).toBe(1920)
  })
})

describe('2027 말씀카드 — 뽑기 규칙과 저장', () => {
  it('무작위 값으로 같은 테마 안 구절을 고르고, 그 밖의 값은 안전하게 다룬다', () => {
    const first = pickVerse2027('평안', { random: () => 0 })
    const last = pickVerse2027('평안', { random: () => 0.999999 })
    expect(first).toBe(versesForTheme('평안')[0])
    expect(last).toBe(versesForTheme('평안')[7])
    expect(pickVerse2027('평안', { random: () => NaN })).toBe(first)
    expect(pickVerse2027('평안', { random: () => -3 })).toBe(first)
    expect(pickVerse2027('평안', { random: () => 42 })).toBe(last)
    // 같은 구절 회피: 제외하면 그 구절은 절대 나오지 않는다
    for (let roll = 0; roll < 1; roll += .07) {
      const next = pickVerse2027('평안', { excludeId: first.id, random: () => roll })
      expect(next.id).not.toBe(first.id)
      expect(next.theme).toBe('평안')
    }
  })

  it('처음 뽑기는 상태를 만들고, 다시 뽑기는 올해 딱 1번만 된다', () => {
    const state = beginVerse2027Draw('지혜', '  준수  ', { random: () => 0.2, now: () => '2027-01-01T00:00:00.000Z' })!
    expect(state).toEqual({ verseId: 'wisdom-proverbs-3-5', theme: '지혜', name: '준수', redrawUsed: false, drawnAt: '2027-01-01T00:00:00.000Z' })
    expect(canRedrawVerse2027(state)).toBe(true)

    const again = redrawVerse2027(state, { random: () => 0, now: () => '2027-01-01T00:01:00.000Z' })!
    expect(again.redrawUsed).toBe(true)
    expect(again.verseId).not.toBe(state.verseId)
    expect(findVerse2027(again.verseId)!.theme).toBe('지혜')
    expect(again.name).toBe('준수')
    expect(canRedrawVerse2027(again)).toBe(false)
    expect(redrawVerse2027(again, { random: () => 0 })).toBeNull()
    // 열 개의 난수로도 같은 구절은 다시 나오지 않는다
    for (let roll = 0; roll < 1; roll += .1) {
      expect(redrawVerse2027(state, { random: () => roll })!.verseId).not.toBe(state.verseId)
    }
    expect(beginVerse2027Draw('없는테마' as never, '')).toBeNull()
  })

  it('localStorage 직렬화·복원은 깨진 값과 수동 skin 시절 저장분에도 안전하다', () => {
    const state = beginVerse2027Draw('사명', '하늘', { random: () => .5, now: () => '2027-02-02T02:02:02.000Z' })!
    const raw = serializeVerse2027State(state)
    expect(parseVerse2027State(raw)).toEqual(state)
    expect(JSON.parse(raw)).not.toHaveProperty('skin')
    expect(VERSE_2027_STORAGE_KEY).toBe('unblind.bible-world.verse-2027.v1')
    for (const broken of [null, undefined, '', '{', 'null', '[]', '{"verseId":"nope"}', '"text"', '{"verseId":"mission-isaiah-43-19","theme":"평안","name":"","redrawUsed":false,"drawnAt":""}']) {
      expect(parseVerse2027State(broken)).toBeNull()
    }
    const tampered = JSON.parse(raw)
    expect(parseVerse2027State(JSON.stringify({ ...tampered, redrawUsed: 'yes' }))).toBeNull()
    // 수동 스킨 토글이 있던 시절 저장값: 쓰지 않는 skin 은 무시하고 나머지를 그대로 복원한다
    const legacy = { ...tampered, skin: 'light', verseId: 'hope-romans-8-28', theme: '소망', name: '준수', redrawUsed: true, drawnAt: '2027-03-04T05:06:07.000Z' }
    expect(parseVerse2027State(JSON.stringify(legacy))).toEqual({
      verseId: 'hope-romans-8-28', theme: '소망', name: '준수', redrawUsed: true, drawnAt: '2027-03-04T05:06:07.000Z',
    })
    expect(parseVerse2027State(JSON.stringify({ ...legacy, skin: 'neon' }))).not.toBeNull()
    // 이름은 12자까지만, 공백은 하나로
    expect(normalizeVerse2027Name('  가   나 다  ')).toBe('가 나 다')
    expect(Array.from(normalizeVerse2027Name('가'.repeat(30)))).toHaveLength(VERSE_2027_NAME_MAX)
    expect(verse2027NameLine('준수')).toBe('준수님에게 주신 2027년 말씀')
    expect(verse2027NameLine('   ')).toBe('당신에게 주신 2027년 말씀')
  })

  it('스킨은 수동 토글 없이 시스템 모드(prefers-color-scheme) 하나로 정해진다', () => {
    expect(VERSE_2027_COLOR_SCHEME_QUERY).toBe('(prefers-color-scheme: dark)')
    expect(verseSkinFromPrefersDark(true)).toBe('dark')
    expect(verseSkinFromPrefersDark(false)).toBe('light')
    expect(verseSkinFromPrefersDark(undefined)).toBe('dark')
    expect(verseSkinFromPrefersDark(null)).toBe('dark')

    const client = read('../src/app/bible-world/2027-verse/Verse2027Client.tsx')
    const css = read('../src/app/bible-world/2027-verse/verse-2027.module.css')
    // 결과 화면의 다크/라이트 세그먼트 토글은 완전히 사라졌다
    expect(client).not.toContain('skinToggle')
    expect(client).not.toContain('data-skin-toggle')
    expect(client).not.toContain('changeSkin')
    expect(client).not.toContain('withVerse2027Skin')
    expect(css).not.toContain('skinToggle')
    // 시스템 모드를 matchMedia 로 읽고 change 이벤트로 실시간 반영한다
    expect(client).toContain('VERSE_2027_COLOR_SCHEME_QUERY')
    expect(client).toContain('window.matchMedia?.(')
    expect(client).toContain("addEventListener('change', onChange)")
    expect(client).toContain("removeEventListener('change', onChange)")
    expect(client).toContain('useSyncExternalStore')
    expect(client).toContain('verseSkinFromPrefersDark')
    // 하이드레이션 전 깜박임 방지: SSR 에는 data-skin 을 붙이지 않고 CSS 미디어 쿼리가 대신한다
    expect(client).toContain('data-skin={skin ?? undefined}')
    expect(css).toContain(':not([data-skin])')
    expect(css).toContain('@media (prefers-color-scheme: light)')
    // 1080×1920 저장·공유 이미지도 현재 시스템 모드 스킨으로 그린다
    expect(client).toContain('renderVerse2027CardBlob({ verse, name: cardName, skin: activeSkin })')
    expect(client).toContain('unblind-2027-verse-${verse.id}-${activeSkin}.png')
  })
})

describe('2027 말씀카드함 — 바이블 월드 3D 배치와 진입', () => {
  it('입장 지점에서 함이 눈앞 오른편에 있고, 중앙 길과 회당 길은 그대로 열려 있다', () => {
    expect(existsSync(publicFile('../public/bible-world/verse-2027/bg-dark.webp'))).toBe(true)
    expect(existsSync(publicFile('../public/bible-world/verse-2027/bg-light.webp'))).toBe(true)
    for (const path of Object.values(VERSE_2027_BACKGROUNDS)) {
      const size = statSync(publicFile(`../public${path}`)).size
      expect(size).toBeGreaterThan(40_000)
      expect(size).toBeLessThan(180_000)
    }
    const spawn = createWorldPlayer()
    expect(Math.hypot(spawn.x - WORLD_VERSE_CHEST.x, spawn.z - WORLD_VERSE_CHEST.z)).toBeLessThan(4.2)
    expect(Math.hypot(spawn.x - WORLD_VERSE_CHEST.x, spawn.z - WORLD_VERSE_CHEST.z)).toBeGreaterThan(WORLD_VERSE_CHEST.reach)
    expect(isWorldWalkable(WORLD_VERSE_CHEST)).toBe(false)
    // 중앙 길(x=0)과 회당으로 걷는 길은 함이 놓이기 전과 똑같다
    expect(planWorldWalk(spawn, WORLD_COURT_APPROACH)).toEqual([WORLD_COURT_APPROACH])
    for (let z = -18; z <= 18; z++) expect(blocksWorldView(0, 2, z, .29)).toBe(false)
    // 가까이 가면 프롬프트 조건이 켜지고, 멀어지면 꺼진다(경계 여유 포함)
    expect(atVerseChest({ x: WORLD_VERSE_CHEST.x - .8, z: WORLD_VERSE_CHEST.z + 1.15 })).toBe(true)
    expect(atVerseChest(spawn)).toBe(false)
    expect(atVerseChest({ x: 0, z: WORLD_VERSE_CHEST.z + 3.6 }, true)).toBe(true)
  })

  it('절차적 1세기 말씀카드함과 다층 3D 플로팅 글씨를 장면에 세운다', () => {
    const context = new Proxy({
      createImageData: (width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) }),
      getImageData: (_x: number, _y: number, width: number, height: number) =>
        ({ data: new Uint8ClampedArray(width * height * 4).fill(128) }),
      createLinearGradient: () => ({ addColorStop() {} }),
    }, { get(target, property) { return Reflect.get(target, property) ?? (() => {}) } })
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) })
    vi.stubGlobal('Image', vi.fn())
    const scene = new Scene()
    const world = buildUnblindWorldScenery(scene)
    try {
      const root = scene.children.find((child) => child instanceof Group && child.name.startsWith('Bible World')) as Group
      const chest = root.children.find((child) => child.name === 'verse-2027-chest') as Group
      const label = root.children.find((child) => child.name === 'verse-2027-label') as Group
      expect(chest).toBeTruthy()
      expect(label).toBeTruthy()
      scene.updateMatrixWorld(true)
      expect(chest.position.x).toBeCloseTo(WORLD_VERSE_CHEST.x)
      expect(chest.position.z).toBeCloseTo(WORLD_VERSE_CHEST.z)
      // 뚜껑·두루마리·금빛 라이트·알갱이까지 여러 메시로 이루어진 절차적 궤짝
      expect(chest.children.length).toBeGreaterThan(20)
      // 측면 5겹 + 앞면 1겹 = 6장 적층
      expect(label.children.length).toBe(6)
      // 글씨는 함 중심(x, z)과 정확히 같은 수직축 위에 있다(왼쪽·앞뒤 치우침 없음)
      expect(label.position.x).toBeCloseTo(WORLD_VERSE_CHEST.x, 6)
      expect(label.position.z).toBeCloseTo(WORLD_VERSE_CHEST.z, 6)
      expect(VERSE_CHEST_LABEL_ANCHOR.x).toBe(WORLD_VERSE_CHEST.x)
      expect(VERSE_CHEST_LABEL_ANCHOR.z).toBe(WORLD_VERSE_CHEST.z)
      expect(VERSE_CHEST_CENTER.x).toBe(WORLD_VERSE_CHEST.x)
      expect(VERSE_CHEST_CENTER.z).toBe(WORLD_VERSE_CHEST.z)
      // 6겹 적층은 피벗을 앞뒤로 고르게 감싼다(회전·부유해도 피벗이 3D 중심)
      const layerZ = label.children.map((child) => child.position.z)
      expect(Math.max(...layerZ)).toBeGreaterThan(0)
      expect(Math.min(...layerZ)).toBeLessThan(0)
      expect(Math.max(...layerZ) + Math.min(...layerZ)).toBeCloseTo(0, 6)
      // 글씨 하단은 열린 뚜껑 꼭대기 위 0.5~0.75m(부유 ±.085 포함)에 떠 있다
      const labelBottom = VERSE_CHEST_LABEL_ANCHOR.y - VERSE_CHEST_LABEL_SIZE.height / 2
      expect(labelBottom - VERSE_CHEST_LID_TOP).toBeCloseTo(VERSE_CHEST_LABEL_GAP, 6)
      expect(VERSE_CHEST_LABEL_GAP - .085).toBeGreaterThanOrEqual(.5)
      expect(VERSE_CHEST_LABEL_GAP + .085).toBeLessThanOrEqual(.75)
      // 열린 뚜껑 메시의 실제 꼭대기가 VERSE_CHEST_LID_TOP 과 맞고, 글씨는 그 바로 위에 뜨다
      const lid = chest.children.find((child) => child instanceof Group) as Group
      const lidBox = new Box3().setFromObject(lid)
      expect(Math.abs(lidBox.max.y - VERSE_CHEST_LID_TOP)).toBeLessThan(.05)
      const labelBox = new Box3()
      label.children.forEach((child) => labelBox.union(new Box3().setFromObject(child)))
      expect(labelBox.min.y - lidBox.max.y).toBeGreaterThanOrEqual(.5)
      expect(labelBox.min.y - lidBox.max.y).toBeLessThanOrEqual(.75)
      // 빌보드가 어느 쪽을 보든(x,z) 3D 중심은 함 수직축 그대로
      expect((labelBox.min.x + labelBox.max.x) / 2).toBeCloseTo(WORLD_VERSE_CHEST.x, 3)
      expect((labelBox.min.z + labelBox.max.z) / 2).toBeCloseTo(WORLD_VERSE_CHEST.z, 3)
      expect((scene.fog as Fog).far).toBe(140)
      expect((scene.background as Color).getHexString()).toBe('85aad8')
      const y0 = label.position.y
      world.animate(1.2, false, undefined, 0, 17)
      expect(label.position.y).not.toBe(y0)
      expect(Math.abs(label.position.y - y0)).toBeLessThanOrEqual(.1)
      // 카메라가 있으면 글씨가 카메라 쪽을 바라본다
      world.animate(2.4, false, undefined, 6, 0)
      expect(Math.abs(label.rotation.y - Math.atan2(6 - label.position.x, 0 - label.position.z))).toBeLessThan(1e-6)
      expect(VERSE_CHEST_LABEL).toBe('2027 말씀카드 뽑기')
      expect(VERSE_CHEST_LABEL_LINES).toEqual(['2027', '말씀카드 뽑기'])
    } finally {
      world.dispose()
      vi.unstubAllGlobals()
    }
  })

  it('UnblindWorld는 함 탭·접근 프롬프트로 /bible-world/2027-verse 에 연결한다', () => {
    const world = read('../src/app/pray/UnblindWorld.tsx')
    const renderer = read('../src/app/pray/unblindWorldRenderer.ts')
    const scenery = read('../src/app/pray/unblindWorldScenery.ts')
    const chest = read('../src/app/pray/verseChest.ts')
    const css = read('../src/app/pray/UnblindWorld.module.css')
    const page = read('../src/app/bible-world/page.tsx')
    expect(VERSE_2027_PAGE_PATH).toBe('/bible-world/2027-verse')

    expect(world).toContain('VERSE_2027_PAGE_PATH')
    expect(world).toContain('data-verse-chest-prompt')
    expect(world).toContain('2027 말씀카드 뽑기')
    expect(world).toContain('atVerseChest(p, chestProximity.current)')
    expect(world).toContain('renderer.current?.isVerseChestTarget(left, top)')
    expect(world).toContain('href={VERSE_2027_PAGE_PATH}')
    expect(renderer).toContain('isVerseChestTarget(left: number, top: number)')
    expect(renderer).toContain('chestLabelSphere')
    expect(renderer).toContain('scenery.animate(now/1000,reducedMotion,visit,view.position.x,view.position.z)')
    expect(scenery).toContain('buildVerseChest(root)')
    expect(scenery).toContain('verseChest.animate(time, reducedMotion, cameraX, cameraZ)')
    expect(scenery).toContain('verseChest.dispose()')
    expect(chest).toContain('2027 말씀카드 뽑기')
    expect(chest).not.toContain('.glb')
    expect(css).toContain('.verseChestPrompt')
    expect(css).toContain('backdrop-filter: blur(26px) saturate(175%);')
    // 랜딩(/bible-world)에는 말씀카드 뽑기 버튼을 두지 않는다 — 실제 3D 월드에 들어와서 함으로 진입한다
    const landingCss = read('../src/app/bible-world/bible-world.module.css')
    expect(page).not.toContain('data-bible-world-verse2027')
    expect(page).not.toContain('VERSE_2027_PAGE_PATH')
    expect(page).not.toContain('verseLink')
    expect(page).not.toContain('말씀카드 뽑기')
    expect(landingCss).not.toContain('verseLink')
    // 저장 파일 경로도 빌드 산출물에 있어야 한다
    expect(existsSync(publicFile('../src/app/bible-world/2027-verse/page.tsx'))).toBe(true)
    expect(read('../src/app/bible-world/2027-verse/verse-2027.module.css')).toContain('Noto+Serif+KR')
  })

  it('buildVerseChest는 따로 불러도 같은 이름의 함과 글씨를 만든다', () => {
    const context = new Proxy({
      createImageData: (width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) }),
      getImageData: (_x: number, _y: number, width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4).fill(128) }),
      createLinearGradient: () => ({ addColorStop() {} }),
    }, { get(target, property) { return Reflect.get(target, property) ?? (() => {}) } })
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) })
    try {
      const root = new Group()
      const handle = buildVerseChest(root)
      expect(root.children.map((child) => child.name)).toEqual(['verse-2027-chest', 'verse-2027-label'])
      handle.animate(0.5, true, 0, 17)
      handle.dispose()
      expect(root.children).toHaveLength(0)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
