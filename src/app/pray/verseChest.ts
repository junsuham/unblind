import {
  AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, CylinderGeometry, DoubleSide, Float32BufferAttribute,
  Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry,
  PointLight, Points, PointsMaterial, SRGBColorSpace, SphereGeometry, TorusGeometry, type BufferAttribute, type Material,
  type MeshStandardMaterialParameters,
} from 'three'
import { jerusalemHeight } from '@/lib/jerusalem'
import { WORLD_VERSE_CHEST } from '@/lib/unblindWorld'

/**
 * 2027 말씀카드함 — 1세기 예루살렘 광장의 올리브나무 궤짝.
 * 새 GLB 없이 캔버스 텍스처와 기본 도형만으로 만든다.
 * 곡면 뚜껑이 살짝 열린 안쪽에 리넨 끈으로 묶은 양피지 두루마리들이 보이고,
 * 함 안에서 금빛이 퍼지며 작은 금빛 알갱이가 천천히 떠오른다.
 * 머리 위에는 다층으로 적층한 3D 플로팅 글씨 "2027 말씀카드 뽑기"가 떠 있다.
 */

export const VERSE_CHEST_LABEL = '2027 말씀카드 뽑기'
export const VERSE_CHEST_LABEL_LINES = ['2027', '말씀카드 뽑기'] as const
/** 궤짝 자체는 살짝 키워 광장에서 존재감을 준다(충돌 반지름 .70과 함께 맞춘다). */
const CHEST_SCALE = 1.14
const CHEST_GROUND = jerusalemHeight(WORLD_VERSE_CHEST.x, WORLD_VERSE_CHEST.z)
/** 궤짝 몸통(바닥 .09 ~ 뚜껑 받침 .65)의 가운데 높이 — 로컬 기준. */
const CHEST_BODY_CENTER_LOCAL = .37
/** 열린 뚜껑 맨 꼭대기까지의 높이 — 로컬 기준(뚜껑 경첩 y=.65 + 반지름 .41 × 열림 각도 보정). */
const VERSE_CHEST_LID_TOP_LOCAL = 1.40
/** 함 몸통의 3D 기하 중심(지면 기준). 글씨 정렬과 투영 검증의 기준점. */
export const VERSE_CHEST_CENTER = {
  x: WORLD_VERSE_CHEST.x, y: CHEST_GROUND + CHEST_BODY_CENTER_LOCAL * CHEST_SCALE, z: WORLD_VERSE_CHEST.z,
} as const
/** 열린 뚜껑 꼭대기(월드 y). 글씨 하단은 이 위에 뜬다. */
export const VERSE_CHEST_LID_TOP = CHEST_GROUND + VERSE_CHEST_LID_TOP_LOCAL * CHEST_SCALE
export const VERSE_CHEST_LABEL_SIZE = { width: 2.22, height: 1.11 } as const
/** 열린 뚜껑과 글씨 하단 사이 여유(부유 ±.085 포함 0.5~0.75m). */
export const VERSE_CHEST_LABEL_GAP = .62
/**
 * 3D 플로팅 글씨의 중심. 함 중심(x, z)과 정확히 같은 수직축 위에 두어
 * 어떤 각도에서 빌보드로 돌아도 화면에서 함 바로 위에 선다.
 */
export const VERSE_CHEST_LABEL_ANCHOR = {
  x: WORLD_VERSE_CHEST.x,
  y: VERSE_CHEST_LID_TOP + VERSE_CHEST_LABEL_GAP + VERSE_CHEST_LABEL_SIZE.height / 2,
  z: WORLD_VERSE_CHEST.z,
  width: VERSE_CHEST_LABEL_SIZE.width, height: VERSE_CHEST_LABEL_SIZE.height,
} as const
export const VERSE_CHEST_LABEL_YAW = Math.atan2(-VERSE_CHEST_LABEL_ANCHOR.x, 12.4 - VERSE_CHEST_LABEL_ANCHOR.z)

const FONT_STACK = '"Pretendard Variable", Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif'

function canvas2d(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return { canvas, context: canvas.getContext('2d')! }
}

/** 캔버스 2D 컨텍스트 스텁(테스트)에서도 그라디언트가 깨지지 않게 감싼다. */
function radial(c: CanvasRenderingContext2D, x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) {
  const grad = typeof c.createRadialGradient === 'function' ? c.createRadialGradient(x0, y0, r0, x1, y1, r1) : null
  return grad && typeof grad.addColorStop === 'function' ? grad : c.createLinearGradient(x0, y0, x1, y1)
}

function seeded(seed: number) {
  let value = seed >>> 0
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0
    return value / 4294967296
  }
}

/** 풍화된 올리브나무 널판: 판과 판 사이 이음매, 결, 은빛으로 바랜 자국. */
function woodCanvas(relief: boolean) {
  const { canvas, context: c } = canvas2d(512, 512)
  const random = seeded(2027)
  c.fillStyle = relief ? '#8c8c8c' : '#7d6140'
  c.fillRect(0, 0, 512, 512)
  const boards = 4
  const boardHeight = 512 / boards
  for (let board = 0; board < boards; board++) {
    const top = board * boardHeight
    if (relief) {
      c.fillStyle = `rgb(${132 + board * 5},${132 + board * 5},${132 + board * 5})`
    } else {
      const tone = ['#86694a', '#77593a', '#8a6c48', '#6f5334'][board % 4]
      c.fillStyle = tone
    }
    c.fillRect(0, top + 2, 512, boardHeight - 4)
    // 나뭇결: 길게 흐르는 물결
    for (let line = 0; line < 26; line++) {
      const y0 = top + 6 + random() * (boardHeight - 12)
      const amp = 1.5 + random() * 3.5
      const freq = .006 + random() * .012
      const phase = random() * Math.PI * 2
      c.beginPath()
      for (let x = 0; x <= 512; x += 16) {
        const y = y0 + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 2.7 + phase) * .8
        if (x === 0) c.moveTo(x, y)
        else c.lineTo(x, y)
      }
      if (relief) {
        c.strokeStyle = `rgba(${random() > .5 ? 200 : 60},${random() > .5 ? 200 : 60},${random() > .5 ? 200 : 60},.28)`
      } else {
        c.strokeStyle = random() > .35 ? `rgba(58, 38, 20, ${.18 + random() * .24})` : `rgba(196, 176, 142, ${.10 + random() * .16})`
      }
      c.lineWidth = .8 + random() * 1.8
      c.stroke()
    }
    // 옹이 하나씩
    if (board % 2 === 0) {
      const kx = 90 + random() * 330
      const ky = top + boardHeight * (.35 + random() * .3)
      const grad = radial(c, kx, ky, 1, kx, ky, 20)
      grad.addColorStop(0, relief ? 'rgba(60,60,60,.9)' : 'rgba(52, 34, 18, .82)')
      grad.addColorStop(1, 'rgba(52, 34, 18, 0)')
      c.fillStyle = grad
      c.beginPath()
      c.ellipse(kx, ky, 22, 12, 0, 0, Math.PI * 2)
      c.fill()
    }
    // 판 이음매
    c.fillStyle = relief ? 'rgba(30,30,30,.95)' : 'rgba(30, 20, 12, .62)'
    c.fillRect(0, top - 2, 512, 4)
    c.fillStyle = relief ? 'rgba(215,215,215,.4)' : 'rgba(206, 186, 150, .16)'
    c.fillRect(0, top + 2, 512, 1.5)
  }
  // 바람에 바랜 회청록 자국
  if (!relief) {
    for (let i = 0; i < 16; i++) {
      const x = random() * 512
      const y = random() * 512
      const r = 26 + random() * 60
      const glow = radial(c, x, y, 0, x, y, r)
      glow.addColorStop(0, `rgba(176, 166, 140, ${.05 + random() * .07})`)
      glow.addColorStop(1, 'rgba(176, 166, 140, 0)')
      c.fillStyle = glow
      c.fillRect(x - r, y - r, r * 2, r * 2)
    }
  }
  return canvas
}

/** 양피지 두루마리 끝의 소용돌이 문양. */
function scrollEndCanvas() {
  const { canvas, context: c } = canvas2d(128, 128)
  const grad = radial(c, 64, 64, 4, 64, 64, 64)
  grad.addColorStop(0, '#fbf1d8')
  grad.addColorStop(.7, '#efdcb4')
  grad.addColorStop(1, '#c8a978')
  c.fillStyle = grad
  c.beginPath()
  c.arc(64, 64, 63, 0, Math.PI * 2)
  c.fill()
  c.strokeStyle = 'rgba(120, 84, 40, .78)'
  c.lineWidth = 3
  c.beginPath()
  for (let a = 0; a < Math.PI * 5.2; a += .12) {
    const r = 4 + a * 3.3
    const x = 64 + Math.cos(a) * r
    const y = 64 + Math.sin(a) * r
    if (a === 0) c.moveTo(x, y)
    else c.lineTo(x, y)
  }
  c.stroke()
  return canvas
}

function glowCanvas() {
  const { canvas, context: c } = canvas2d(128, 128)
  const grad = radial(c, 64, 64, 2, 64, 64, 63)
  grad.addColorStop(0, 'rgba(255, 231, 168, .95)')
  grad.addColorStop(.35, 'rgba(255, 206, 122, .42)')
  grad.addColorStop(1, 'rgba(255, 190, 96, 0)')
  c.fillStyle = grad
  c.fillRect(0, 0, 128, 128)
  return canvas
}

function sparkCanvas() {
  const { canvas, context: c } = canvas2d(32, 32)
  const grad = radial(c, 16, 16, 0, 16, 16, 16)
  grad.addColorStop(0, 'rgba(255, 248, 220, 1)')
  grad.addColorStop(.4, 'rgba(255, 216, 132, .7)')
  grad.addColorStop(1, 'rgba(255, 200, 100, 0)')
  c.fillStyle = grad
  c.fillRect(0, 0, 32, 32)
  return canvas
}

type LabelLayer = 'front' | 'side'

/** 3D 압출 입체 글씨: 앞면은 샴페인골드/아이보리, 측면 층은 짙은 브론즈. */
function labelCanvas(layer: LabelLayer) {
  const width = 1024, height = 512
  const { canvas, context: c } = canvas2d(width, height)
  const fonts = ['900 182px ', '900 118px ']
  const baselines = [196, 392]
  c.textAlign = 'center'
  c.textBaseline = 'alphabetic'
  c.lineJoin = 'round'
  c.lineCap = 'round'
  const draw = (strokeWidth: number, fill: string | CanvasGradient, stroke: string | CanvasGradient) => {
    VERSE_CHEST_LABEL_LINES.forEach((line, index) => {
      c.font = `${fonts[index]}${FONT_STACK}`
      if (strokeWidth > 0) {
        c.lineWidth = strokeWidth
        c.strokeStyle = stroke
        c.strokeText(line, width / 2, baselines[index])
      }
      c.fillStyle = fill
      c.fillText(line, width / 2, baselines[index])
    })
  }
  if (layer === 'side') {
    // 두꺼운 브론즈 측면: 아래로 갈수록 어둡다.
    const bronze = c.createLinearGradient(0, 0, 0, height)
    bronze.addColorStop(0, '#9a7238')
    bronze.addColorStop(.55, '#6d4b20')
    bronze.addColorStop(1, '#4a3014')
    draw(22, bronze, '#3c2710')
    return canvas
  }
  // 부드러운 외곽 글로우
  c.save()
  c.shadowColor = 'rgba(255, 210, 130, .92)'
  c.shadowBlur = 34
  draw(26, 'rgba(96, 66, 28, .96)', 'rgba(96, 66, 28, .96)')
  c.restore()
  // 브론즈 테두리
  draw(18, '#6b4a20', '#6b4a20')
  // 샴페인골드 → 아이보리 앞면
  const gold = c.createLinearGradient(0, 40, 0, 420)
  gold.addColorStop(0, '#fffaf0')
  gold.addColorStop(.42, '#f8e7bd')
  gold.addColorStop(.78, '#e8c98e')
  gold.addColorStop(1, '#cfa45f')
  draw(0, gold, gold)
  // 위쪽 하이라이트 한 줄
  c.save()
  c.globalCompositeOperation = 'source-atop'
  const sheen = c.createLinearGradient(0, 20, 0, 210)
  sheen.addColorStop(0, 'rgba(255, 255, 255, .55)')
  sheen.addColorStop(1, 'rgba(255, 255, 255, 0)')
  c.fillStyle = sheen
  c.fillRect(0, 0, width, 220)
  c.restore()
  return canvas
}

function standard(map: CanvasTexture | null, options: MeshStandardMaterialParameters = {}) {
  return new MeshStandardMaterial({ map, roughness: .82, metalness: 0, ...options })
}

export type VerseChestHandle = {
  animate(time: number, reducedMotion: boolean, cameraX?: number, cameraZ?: number): void
  dispose(): void
}

export function buildVerseChest(root: Group): VerseChestHandle {
  const chest = new Group()
  chest.name = 'verse-2027-chest'
  const ground = jerusalemHeight(WORLD_VERSE_CHEST.x, WORLD_VERSE_CHEST.z)
  chest.position.set(WORLD_VERSE_CHEST.x, ground, WORLD_VERSE_CHEST.z)
  chest.scale.setScalar(CHEST_SCALE)
  // 입장 지점(남쪽) 쪽으로 살짝 틀어 세운다.
  chest.rotation.y = Math.atan2(-WORLD_VERSE_CHEST.x, 12.4 - WORLD_VERSE_CHEST.z)

  const geometries: BufferGeometry[] = []
  const materials: Material[] = []
  const textures: CanvasTexture[] = []
  const track = <T extends BufferGeometry>(geometry: T) => { geometries.push(geometry); return geometry }
  const trackTexture = (canvas: HTMLCanvasElement) => {
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    texture.magFilter = LinearFilter
    texture.minFilter = LinearMipmapLinearFilter
    texture.anisotropy = 4
    textures.push(texture)
    return texture
  }

  const woodColor = trackTexture(woodCanvas(false))
  const woodRelief = trackTexture(woodCanvas(true))
  const wood = standard(woodColor, { bumpMap: woodRelief, bumpScale: .035, roughness: .88 })
  const woodDark = standard(woodColor, { color: '#b9a58c', bumpMap: woodRelief, bumpScale: .035, roughness: .92, side: DoubleSide })
  const brass = standard(null, { color: '#c3924a', metalness: .86, roughness: .32 })
  const brassDark = standard(null, { color: '#7f5d2c', metalness: .8, roughness: .42 })
  const iron = standard(null, { color: '#3a2a18', metalness: .4, roughness: .6 })
  const parchment = standard(null, { color: '#f4e6c4', roughness: .95 })
  const linen = standard(null, { color: '#d9c8a2', roughness: .98 })
  materials.push(wood, woodDark, brass, brassDark, iron, parchment, linen)

  // ── 몸통 ─────────────────────────────────────────────
  const W = 1.08, H = .56, D = .74, T = .065
  const bodyBottom = .09
  const bodyTop = bodyBottom + H
  const slab = (w: number, h: number, d: number, x: number, y: number, z: number, mat: Material = wood) => {
    const mesh = new Mesh(track(new BoxGeometry(w, h, d)), mat)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    mesh.receiveShadow = true
    chest.add(mesh)
    return mesh
  }
  // 바닥과 네 벽(판자 두께를 드러내 안쪽이 보이게)
  slab(W, .075, D, 0, bodyBottom + .0375, 0, wood) // 선반
  slab(W, H, T, 0, bodyBottom + H / 2, D / 2 - T / 2) // 앞판
  slab(W, H, T, 0, bodyBottom + H / 2, -D / 2 + T / 2) // 뒤판
  slab(T, H, D - T * 2, -W / 2 + T / 2, bodyBottom + H / 2, 0) // 왼판
  slab(T, H, D - T * 2, W / 2 - T / 2, bodyBottom + H / 2, 0) // 오른판
  // 안쪽 어두운 바닥(내부가 깊어 보이게)
  const inner = new Mesh(track(new PlaneGeometry(W - T * 2, D - T * 2)), standard(null, { color: '#3c2a16', roughness: 1 }))
  inner.rotation.x = -Math.PI / 2
  inner.position.set(0, bodyBottom + .078, 0)
  chest.add(inner)
  materials.push(inner.material as Material)

  // 망치질한 황동 코너 띠와 가로 띠
  const band = (x: number, z: number) => {
    slab(.095, H + .02, .022, x, bodyBottom + H / 2, z, brass)
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    slab(.022, H + .02, .095, sx * (W / 2 + .006), bodyBottom + H / 2, sz * (D / 2 - .095 / 2 + .011), brass)
    band(sx * (W / 2 - .095 / 2 + .011), sz * (D / 2 + .012))
  }
  for (const y of [bodyBottom + .065, bodyTop - .045]) {
    slab(W + .03, .048, .012, 0, y, D / 2 + .008, brass)
    slab(W + .03, .048, .012, 0, y, -D / 2 - .008, brass)
    slab(.012, .048, D + .03, W / 2 + .008, y, 0, brass)
    slab(.012, .048, D + .03, -W / 2 - .008, y, 0, brass)
  }
  // 황동 못 머리
  const studGeometry = track(new SphereGeometry(.017, 8, 6))
  for (const sx of [-1, 1]) for (const y of [bodyBottom + .065, bodyTop - .045]) {
    for (const z of [D / 2 + .016, -D / 2 - .016]) {
      const stud = new Mesh(studGeometry, brass)
      stud.position.set(sx * (W / 2 - .07), y, z)
      chest.add(stud)
    }
  }
  // 정면 자물쇠판과 열쇠 구멍
  slab(.2, .23, .035, 0, bodyTop - .10, D / 2 + .02, brassDark)
  slab(.15, .16, .02, 0, bodyTop - .085, D / 2 + .046, brass)
  slab(.026, .062, .02, 0, bodyTop - .085, D / 2 + .06, iron)
  slab(.05, .036, .018, 0, bodyTop - .045, D / 2 + .06, iron)

  // ── 살짝 열린 곡면 뚜껑 ───────────────────────────────
  const lid = new Group()
  lid.position.set(0, bodyTop, -D / 2)
  lid.rotation.x = -.46
  chest.add(lid)
  const lidRadius = .41
  const lidLength = W + .05
  const lidGeometry = track(new CylinderGeometry(lidRadius, lidRadius, lidLength, 22, 1, true, -.22, Math.PI + .44))
  lidGeometry.rotateZ(Math.PI / 2)
  lidGeometry.translate(0, 0, D / 2)
  const lidMesh = new Mesh(lidGeometry, woodDark)
  lidMesh.castShadow = true
  lidMesh.receiveShadow = true
  lid.add(lidMesh)
  // 뚜껑 테두리 황동 띠 3줄: 토러스 기본 평면(xy)을 뚜껑 단면(z-y)에 맞춘다.
  const ringGeometry = new TorusGeometry(lidRadius + .006, .022, 6, 22, Math.PI + .44)
  ringGeometry.rotateZ(-.22)
  ringGeometry.rotateY(-Math.PI / 2)
  ringGeometry.translate(0, 0, D / 2)
  track(ringGeometry)
  for (const x of [-W / 2 + .06, 0, W / 2 - .06]) {
    const ring = new Mesh(ringGeometry, brass)
    ring.position.x = x
    lid.add(ring)
  }
  // 뚜껑 앞쪽 황동 장식과 걸쇠
  const clasp = new Mesh(track(new BoxGeometry(.2, .05, .035)), brass)
  clasp.position.set(0, -.02, D + .015)
  clasp.rotation.x = .2
  lid.add(clasp)
  // 경첩 두 개
  for (const x of [-.32, .32]) {
    const hinge = new Mesh(track(new BoxGeometry(.16, .07, .05)), brassDark)
    hinge.position.set(x, .01, .02)
    lid.add(hinge)
  }

  // ── 리넨 끈으로 묶인 양피지 두루마리 ─────────────────────
  const scrollGeometry = track(new CylinderGeometry(.072, .072, .48, 14, 1, false))
  scrollGeometry.rotateX(Math.PI / 2)
  const tieGeometry = track(new TorusGeometry(.078, .012, 6, 18))
  const endTexture = trackTexture(scrollEndCanvas())
  const endMaterial = standard(endTexture, { roughness: .95 })
  materials.push(endMaterial)
  const endGeometry = track(new PlaneGeometry(.135, .135))
  const scrolls: { x: number; y: number; z: number; tilt: number; turn: number; length: number; lift: number }[] = [
    { x: -.31, y: .5, z: .03, tilt: .16, turn: -.12, length: .5, lift: .1 },
    { x: -.11, y: .55, z: -.05, tilt: -.1, turn: .1, length: .46, lift: .19 },
    { x: .1, y: .56, z: .02, tilt: .08, turn: -.06, length: .52, lift: .2 },
    { x: .3, y: .51, z: -.03, tilt: -.14, turn: .14, length: .47, lift: .12 },
    { x: .0, y: .5, z: .12, tilt: .32, turn: .02, length: .42, lift: .11 },
  ]
  for (const item of scrolls) {
    const roll = new Group()
    roll.position.set(item.x, item.y, item.z)
    roll.rotation.set(item.tilt, item.turn, 0)
    const paper = new Mesh(scrollGeometry, parchment)
    paper.scale.z = item.length / .48
    paper.castShadow = true
    roll.add(paper)
    for (const endZ of [-1, 1]) {
      const cap = new Mesh(endGeometry, endMaterial)
      cap.position.z = endZ * (item.length / 2 + .002)
      if (endZ < 0) cap.rotation.y = Math.PI
      roll.add(cap)
    }
    const tie = new Mesh(tieGeometry, linen)
    tie.position.z = item.length * .12
    roll.add(tie)
    const tie2 = new Mesh(tieGeometry, linen)
    tie2.position.z = -item.length * .22
    roll.add(tie2)
    chest.add(roll)
  }

  // ── 함 안에서 퍼지는 따뜻한 금빛과 떠오르는 빛 알갱이 ────────
  const glowTexture = trackTexture(glowCanvas())
  const haloMaterial = new MeshBasicMaterial({
    map: glowTexture, transparent: true, blending: AdditiveBlending, depthWrite: false, opacity: .62, fog: false, toneMapped: false,
  })
  materials.push(haloMaterial)
  const halo = new Mesh(track(new PlaneGeometry(1.7, 2.3)), haloMaterial)
  halo.rotation.x = -Math.PI / 2
  halo.position.set(0, bodyTop + .12, 0)
  chest.add(halo)
  const bloom = new Mesh(track(new PlaneGeometry(1.25, .62)), haloMaterial.clone())
  materials.push(bloom.material as Material)
  bloom.position.set(0, bodyTop + .3, -.1)
  bloom.rotation.x = -.55
  chest.add(bloom)
  const light = new PointLight('#ffcf86', 5.2, 4.2, 2)
  light.position.set(0, bodyTop + .3, .05)
  chest.add(light)

  const sparkCount = 30
  const sparkPositions = new Float32Array(sparkCount * 3)
  const sparkSeeds = Array.from({ length: sparkCount }, (_, i) => {
    const random = seeded(7000 + i * 37)
    return { x: (random() - .5) * .78, z: (random() - .5) * .42, phase: random(), speed: .16 + random() * .2, sway: random() * Math.PI * 2 }
  })
  for (let i = 0; i < sparkCount; i++) {
    sparkPositions[i * 3] = sparkSeeds[i].x
    sparkPositions[i * 3 + 1] = bodyTop + .1 + sparkSeeds[i].phase * 1.5
    sparkPositions[i * 3 + 2] = sparkSeeds[i].z
  }
  const sparkGeometry = track(new BufferGeometry())
  sparkGeometry.setAttribute('position', new Float32BufferAttribute(sparkPositions, 3))
  const sparkMaterial = new PointsMaterial({
    map: trackTexture(sparkCanvas()), color: '#ffdca0', size: .085, sizeAttenuation: true, transparent: true,
    blending: AdditiveBlending, depthWrite: false, opacity: .92, fog: false,
  })
  materials.push(sparkMaterial)
  const sparks = new Points(sparkGeometry, sparkMaterial)
  sparks.frustumCulled = false
  chest.add(sparks)

  root.add(chest)

  // ── 함 위에 크게 뜨는 3D 플로팅 글씨 ────────────────────
  // 피벗은 함 중심 바로 위의 앵커 하나. 6겹 적층은 피벗을 기준으로 앞뒤에 고르게 놓아
  // 어느 방향에서 빌보드로 돌아도 글씨의 3D 중심이 함의 수직축 위에 머문다.
  const anchor = VERSE_CHEST_LABEL_ANCHOR
  const label = new Group()
  label.name = 'verse-2027-label'
  label.position.set(anchor.x, anchor.y, anchor.z)
  const frontTexture = trackTexture(labelCanvas('front'))
  const sideTexture = trackTexture(labelCanvas('side'))
  const labelGeometry = track(new PlaneGeometry(anchor.width, anchor.height))
  const layers: { mesh: Mesh; baseY: number }[] = []
  const spacing = .03
  const faceZ = spacing * 2.5
  // 뒤에서 앞으로 적층: 두꺼운 브론즈 측면 5겹 + 샴페인골드 앞면
  for (let depth = 5; depth >= 1; depth--) {
    const side = new Mesh(labelGeometry, new MeshBasicMaterial({
      map: sideTexture, transparent: true, alphaTest: .32, depthWrite: true, toneMapped: false, color: bronzeTint(depth),
      side: DoubleSide,
    }))
    side.position.z = faceZ - depth * spacing
    side.position.y = -depth * .006
    materials.push(side.material as Material)
    label.add(side)
    layers.push({ mesh: side, baseY: side.position.y })
  }
  const face = new Mesh(labelGeometry, new MeshBasicMaterial({
    map: frontTexture, transparent: true, alphaTest: .32, depthWrite: true, toneMapped: false,
  }))
  face.position.z = faceZ
  materials.push(face.material as Material)
  label.add(face)
  label.rotation.y = VERSE_CHEST_LABEL_YAW
  root.add(label)

  // 서체가 준비되면 글씨 텍스처를 다시 그려 선명하게 만든다.
  let stopped = false
  let redrawn = false
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts
  if (fonts?.load) {
    Promise.all([fonts.load('900 182px "Pretendard Variable"'), fonts.load('900 118px "Pretendard Variable"')])
      .then(() => {
        if (stopped || redrawn) return
        redrawn = true
        const nextFront = labelCanvas('front')
        const nextSide = labelCanvas('side')
        frontTexture.image = nextFront
        sideTexture.image = nextSide
        frontTexture.needsUpdate = true
        sideTexture.needsUpdate = true
      })
      .catch(() => { /* fallback font stays */ })
  }

  const baseLabelY = anchor.y
  return {
    animate(time, reducedMotion, cameraX, cameraZ) {
      const t = reducedMotion ? 0 : time
      // 상하 부유 + 미세한 기울기
      label.position.y = baseLabelY + Math.sin(t * .92) * .085
      label.rotation.z = Math.sin(t * .7) * .012
      if (typeof cameraX === 'number' && typeof cameraZ === 'number') {
        const dx = cameraX - anchor.x, dz = cameraZ - anchor.z
        if (Math.hypot(dx, dz) > .6) label.rotation.y = Math.atan2(dx, dz)
      }
      // 함 안쪽 금빛과 알갱이
      haloMaterial.opacity = .5 + .16 * Math.sin(t * 1.8)
      light.intensity = 5.2 + .7 * Math.sin(t * 1.8 + .6)
      const position = sparkGeometry.getAttribute('position') as BufferAttribute
      for (let i = 0; i < sparkCount; i++) {
        const seed = sparkSeeds[i]
        const rise = (seed.phase + t * seed.speed) % 1
        position.setX(i, seed.x + Math.sin(t * .8 + seed.sway) * .06)
        position.setY(i, bodyTop + .12 + rise * 1.55)
        position.setZ(i, seed.z + Math.cos(t * .7 + seed.sway) * .05)
      }
      position.needsUpdate = true
      sparkMaterial.opacity = reducedMotion ? .7 : .92
    },
    dispose() {
      stopped = true
      root.remove(chest)
      root.remove(label)
      geometries.forEach((item) => item.dispose())
      materials.forEach((item) => item.dispose())
      textures.forEach((item) => item.dispose())
    },
  }
}

/** 측면 층마다 조금씩 밝아지는 브론즈 색(뒤쪽이 더 어둡다). */
function bronzeTint(depth: number) {
  const shade = .5 + (5 - depth) * .1
  return (Math.round(255 * shade) << 16) | (Math.round(214 * shade) << 8) | Math.round(150 * shade)
}
