import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Fog,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  Quaternion,
  Raycaster,
  RepeatWrapping,
  RingGeometry,
  Scene,
  Sphere,
  SphereGeometry,
  SpotLight,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
  type Texture,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { parseBibleWorldCharacter, type BibleWorldCharacter } from '@/lib/bibleWorld'
import { findBibleAvatarPreset, type BibleAvatarPreset } from '@/lib/pixelAvatar'
import {
  ESCAPE_3D_WALK_SPEED,
  escape3DTransition,
  type Escape3DPlayerState,
  type Escape3DSceneConfig,
} from '@/lib/escapeWorld3D'
import { createBibleWorldAvatarPool } from '../pray/bibleWorldAvatarPool'
import type { AuthoredBibleWorldAvatar, BibleWorldMotion } from '../pray/chapelArtAssets'
import { createWorldAvatar } from '../pray/unblindWorldAvatar'

/**
 * 방탈출 이동 속도(ESCAPE_3D_WALK_SPEED)에 맞춘 발걸음 — 바이블 월드 GLB 아바타의
 * Idle / Walk / Run 전환과 보폭 타이밍을 이 방탈출의 실제 이동 속도에 맞춘다.
 */
const playerMotion: BibleWorldMotion = {
  walkSpeed: ESCAPE_3D_WALK_SPEED,
  runThreshold: ESCAPE_3D_WALK_SPEED + 0.35,
  runSpeed: ESCAPE_3D_WALK_SPEED * (5 / 3),
}

type Rgb = string

function rng(seed: number) {
  let value = seed >>> 0
  return () => {
    value = (value + 0x6d2b79f5) >>> 0
    let t = Math.imul(value ^ (value >>> 15), 1 | value)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function canvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
  options: { repeat?: [number, number] } = {},
): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (ctx) draw(ctx, width, height)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  if (options.repeat) {
    texture.wrapS = texture.wrapT = RepeatWrapping
    texture.repeat.set(options.repeat[0], options.repeat[1])
  }
  texture.needsUpdate = true
  return texture
}

function glowTexture(inner: string, mid: string, outer: string = 'rgba(0,0,0,0)') {
  return canvasTexture(128, 128, (ctx, w, h) => {
    const gradient = ctx.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2)
    gradient.addColorStop(0, inner)
    gradient.addColorStop(0.42, mid)
    gradient.addColorStop(1, outer)
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, w, h)
  })
}

function verticalGradient(stops: readonly [number, string][]) {
  return canvasTexture(64, 512, (ctx, w, h) => {
    const gradient = ctx.createLinearGradient(0, 0, 0, h)
    for (const [offset, color] of stops) gradient.addColorStop(offset, color)
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, w, h)
  })
}

function groundNoiseTexture(base: Rgb, blobs: readonly Rgb[], count: number, seed: number, repeat: [number, number]) {
  const random = rng(seed)
  return canvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = base
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < count; i++) {
        ctx.globalAlpha = 0.16 + random() * 0.34
        ctx.fillStyle = blobs[Math.floor(random() * blobs.length)] as string
        const x = random() * w
        const y = random() * h
        const rx = 4 + random() * 22
        const ry = rx * (0.4 + random() * 0.8)
        ctx.beginPath()
        ctx.ellipse(x, y, rx, ry, random() * Math.PI, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
    },
    { repeat },
  )
}

function pathTexture(base: Rgb, pebbles: readonly Rgb[], seed: number) {
  const random = rng(seed)
  return canvasTexture(128, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = base
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 140; i++) {
      ctx.globalAlpha = 0.25 + random() * 0.4
      ctx.fillStyle = pebbles[Math.floor(random() * pebbles.length)] as string
      const x = random() * w
      const y = random() * h
      const r = 2 + random() * 9
      ctx.beginPath()
      ctx.ellipse(x, y, r, r * (0.5 + random() * 0.5), random() * Math.PI, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
    // 길 양옆을 부드럽게 지워 흙길이 자연스럽게 이어지게 한다.
    ctx.globalCompositeOperation = 'destination-in'
    const fade = ctx.createLinearGradient(0, 0, w, 0)
    fade.addColorStop(0, 'rgba(0,0,0,0)')
    fade.addColorStop(0.2, 'rgba(0,0,0,0.92)')
    fade.addColorStop(0.8, 'rgba(0,0,0,0.92)')
    fade.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = fade
    ctx.fillRect(0, 0, w, h)
    ctx.globalCompositeOperation = 'source-over'
  })
}

type SceneBuilder = {
  scene: Scene
  geometries: { dispose(): void }[]
  materials: Material[]
  textures: Texture[]
  addGeometry<T extends { dispose(): void }>(item: T): T
  addTexture<T extends Texture>(texture: T): T
  material<T extends Material>(material: T): T
}

function createBuilder(scene: Scene): SceneBuilder {
  const builder: SceneBuilder = {
    scene,
    geometries: [],
    materials: [],
    textures: [],
    addGeometry(item) {
      this.geometries.push(item)
      return item
    },
    addTexture(texture) {
      this.textures.push(texture)
      return texture
    },
    material(material) {
      this.materials.push(material)
      return material
    },
  }
  return builder
}

/** 위아래가 울퉁불퉁한 석회암 돌담 — 인스턴싱으로 가볍게 쌓는다. */
function buildStoneWall(
  builder: SceneBuilder,
  options: {
    from: readonly [number, number]
    to: readonly [number, number]
    courses: number
    blockWidth: number
    blockHeight: number
    depth: number
    seed: number
    minFraction?: number
    jitter?: number
    color?: Rgb
    castShadow?: boolean
  },
) {
  const random = rng(options.seed)
  const [x1, z1] = options.from
  const [x2, z2] = options.to
  const dx = x2 - x1
  const dz = z2 - z1
  const length = Math.hypot(dx, dz)
  if (length < 1e-4) return null
  const dirX = dx / length
  const dirZ = dz / length
  const angle = Math.atan2(-dirZ, dirX)
  const columns = Math.max(1, Math.round(length / options.blockWidth))
  const step = length / columns
  const baseColor = new Color(options.color ?? '#b9a98d')
  const minFraction = options.minFraction ?? 0.55
  const jitter = options.jitter ?? 0.03
  const dummy = new Object3D()
  const items: { matrix: Matrix4; color: Color }[] = []
  for (let column = 0; column < columns; column++) {
    const t = (column + 0.5) / columns
    const wave = 0.5 + 0.5 * Math.sin(t * 7.3 + options.seed * 0.37 + Math.sin(t * 3.1 + options.seed) * 1.4)
    const heightFraction = Math.min(1, Math.max(minFraction, minFraction + (1 - minFraction) * wave))
    const rows = Math.max(1, Math.min(options.courses, Math.round(options.courses * heightFraction)))
    for (let row = 0; row < rows; row++) {
      const along = (column + 0.5 + (row % 2 ? 0.22 : -0.1)) * step
      if (along < 0.05 || along > length - 0.05) continue
      dummy.position.set(
        x1 + dirX * along + (random() - 0.5) * jitter,
        row * options.blockHeight + options.blockHeight * 0.5 + (random() - 0.5) * 0.025,
        z1 + dirZ * along + (random() - 0.5) * jitter,
      )
      dummy.rotation.set(0, angle + (random() - 0.5) * 0.055, 0)
      dummy.scale.set(
        step * (0.95 + random() * 0.1),
        options.blockHeight * (0.9 + random() * 0.12),
        options.depth * (0.88 + random() * 0.16),
      )
      dummy.updateMatrix()
      const color = baseColor.clone().multiplyScalar(0.78 + random() * 0.36)
      color.offsetHSL((random() - 0.5) * 0.025, (random() - 0.5) * 0.05, (random() - 0.5) * 0.028)
      items.push({ matrix: dummy.matrix.clone(), color })
    }
  }
  if (items.length === 0) return null
  const geometry = builder.addGeometry(new RoundedBoxGeometry(1, 1, 1, 2, 0.055))
  const material = builder.material(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 }))
  const mesh = new InstancedMesh(geometry, material, items.length)
  items.forEach((item, index) => {
    mesh.setMatrixAt(index, item.matrix)
    mesh.setColorAt(index, item.color)
  })
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.castShadow = options.castShadow ?? true
  mesh.receiveShadow = true
  builder.scene.add(mesh)
  return mesh
}

function addStoneBlock(
  builder: SceneBuilder,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  depth: number,
  options: { rotationZ?: number; rotationY?: number; color?: Rgb; radius?: number; castShadow?: boolean } = {},
) {
  const geometry = builder.addGeometry(
    new RoundedBoxGeometry(width, height, depth, 2, options.radius ?? Math.min(width, height, depth) * 0.12),
  )
  const material = builder.material(
    new MeshStandardMaterial({ color: options.color ?? '#c2b092', roughness: 0.94, metalness: 0 }),
  )
  const mesh = new Mesh(geometry, material)
  mesh.position.set(x, y, z)
  mesh.rotation.z = options.rotationZ ?? 0
  mesh.rotation.y = options.rotationY ?? 0
  mesh.castShadow = options.castShadow ?? true
  mesh.receiveShadow = true
  builder.scene.add(mesh)
  return mesh
}

/** 각지고 울퉁불퉁한 바위 — 꼭짓점을 조금씩 밀어 유기적인 실루엣을 만든다. */
function makeRockGeometry(radius: number, seed: number, detail = 1) {
  const random = rng(seed)
  const geometry = new IcosahedronGeometry(radius, detail)
  const position = geometry.attributes.position
  if (position) {
    const seen = new Map<string, number>()
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i)
      const y = position.getY(i)
      const z = position.getZ(i)
      const key = `${x.toFixed(3)}:${y.toFixed(3)}:${z.toFixed(3)}`
      let scale = seen.get(key)
      if (scale === undefined) {
        scale = 0.84 + random() * 0.3
        seen.set(key, scale)
      }
      position.setXYZ(i, x * scale, y * scale, z * scale)
    }
    position.needsUpdate = true
    geometry.computeVertexNormals()
  }
  return geometry
}

function addRock(
  builder: SceneBuilder,
  x: number,
  y: number,
  z: number,
  radius: number,
  seed: number,
  options: { color?: Rgb; scale?: [number, number, number]; castShadow?: boolean; detail?: number } = {},
) {
  const geometry = builder.addGeometry(makeRockGeometry(radius, seed, options.detail ?? 1))
  const material = builder.material(
    new MeshStandardMaterial({ color: options.color ?? '#b9a88f', roughness: 0.96, metalness: 0, flatShading: true }),
  )
  const mesh = new Mesh(geometry, material)
  mesh.position.set(x, y, z)
  mesh.rotation.set(0, seed * 0.71, 0)
  if (options.scale) mesh.scale.set(...options.scale)
  mesh.castShadow = options.castShadow ?? true
  mesh.receiveShadow = true
  builder.scene.add(mesh)
  return mesh
}

type OliveTree = {
  group: Group
  foliage: { mesh: Mesh; baseY: number; phase: number }[]
  dispose: () => void
}

function createOliveTree(seed: number, scale = 1, leafColors: readonly Rgb[] = ['#4f6648', '#3f573d', '#5f7350']): OliveTree {
  const random = rng(seed)
  const group = new Group()
  const geometries: { dispose(): void }[] = []
  const materials: Material[] = []
  const barkMaterial = new MeshStandardMaterial({ color: '#5c4534', roughness: 0.96, metalness: 0, flatShading: true })
  materials.push(barkMaterial)
  const leafMaterials = leafColors.map(
    (color) => new MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, flatShading: true }),
  )
  materials.push(...leafMaterials)
  const foliage: { mesh: Mesh; baseY: number; phase: number }[] = []

  const limb = (from: Vector3, to: Vector3, radiusBottom: number, radiusTop: number) => {
    const d = new Vector3().subVectors(to, from)
    const length = d.length()
    if (length < 1e-4) return
    const geometry = new CylinderGeometry(radiusTop, radiusBottom, length, 7, 1, false)
    geometries.push(geometry)
    const mesh = new Mesh(geometry, barkMaterial)
    mesh.position.copy(from).addScaledVector(d.normalize(), length / 2)
    mesh.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d))
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
  }

  // 구불구불 휘어 오르는 감람나무 줄기.
  const trunkPoints: Vector3[] = []
  const trunkHeight = 2.1
  const bendX = (random() - 0.5) * 0.62
  const bendZ = (random() - 0.5) * 0.42
  for (let i = 0; i <= 4; i++) {
    const t = i / 4
    trunkPoints.push(
      new Vector3(
        bendX * Math.sin(t * Math.PI * 1.1) + (random() - 0.5) * 0.12,
        t * trunkHeight,
        bendZ * Math.sin(t * Math.PI * 0.9) + (random() - 0.5) * 0.12,
      ),
    )
  }
  for (let i = 0; i < trunkPoints.length - 1; i++) {
    limb(trunkPoints[i]!, trunkPoints[i + 1]!, 0.3 * (1 - i * 0.13), 0.3 * (1 - (i + 1) * 0.13))
  }
  const crown = trunkPoints[trunkPoints.length - 1]!
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + random() * 0.6
    limb(
      new Vector3(Math.cos(angle) * 0.12, 0.32, Math.sin(angle) * 0.12),
      new Vector3(Math.cos(angle) * 0.62, 0.02, Math.sin(angle) * 0.62),
      0.11,
      0.045,
    )
  }
  const branchCount = 5
  for (let b = 0; b < branchCount; b++) {
    const angle = (b / branchCount) * Math.PI * 2 + random() * 0.8
    const reach = 0.78 + random() * 0.5
    const tip = new Vector3(
      crown.x + Math.cos(angle) * reach,
      crown.y + 0.35 + random() * 0.55,
      crown.z + Math.sin(angle) * reach * 0.85,
    )
    limb(crown.clone().add(new Vector3(0, -0.35 + random() * 0.25, 0)), tip, 0.11, 0.04)
    const clusterCount = 2 + Math.floor(random() * 2)
    for (let c = 0; c < clusterCount; c++) {
      const radius = 0.42 + random() * 0.34
      const geometry = new IcosahedronGeometry(radius, 1)
      geometries.push(geometry)
      const mesh = new Mesh(geometry, leafMaterials[Math.floor(random() * leafMaterials.length)] as Material)
      mesh.position.set(
        tip.x + (random() - 0.5) * 0.78,
        tip.y + (random() - 0.3) * 0.52,
        tip.z + (random() - 0.5) * 0.7,
      )
      mesh.scale.set(1.25, 0.78, 1.05)
      mesh.rotation.y = random() * Math.PI
      mesh.castShadow = true
      mesh.receiveShadow = true
      group.add(mesh)
      foliage.push({ mesh, baseY: mesh.position.y, phase: random() * Math.PI * 2 })
    }
  }
  group.scale.setScalar(scale)
  return {
    group,
    foliage,
    dispose() {
      geometries.forEach((geometry) => geometry.dispose())
      materials.forEach((material) => material.dispose())
    },
  }
}

function createClayOilLamp(builder: SceneBuilder) {
  const group = new Group()
  const geometries: { dispose(): void }[] = []
  const materials: Material[] = []
  const terracotta = new MeshStandardMaterial({ color: '#b96f43', roughness: 0.82, metalness: 0.02 })
  materials.push(terracotta)
  // 1세기 이스라엘의 접시형 토기 등잔 — 둥근 몸체, 부리, 손잡이.
  const profile = [
    new Vector2(0.015, 0),
    new Vector2(0.13, 0.012),
    new Vector2(0.185, 0.055),
    new Vector2(0.175, 0.105),
    new Vector2(0.135, 0.085),
    new Vector2(0.11, 0.05),
    new Vector2(0.0, 0.042),
  ]
  const bodyGeometry = new LatheGeometry(profile, 18)
  geometries.push(bodyGeometry)
  const body = new Mesh(bodyGeometry, terracotta)
  body.castShadow = true
  group.add(body)

  const spoutGeometry = new ConeGeometry(0.062, 0.2, 10)
  geometries.push(spoutGeometry)
  const spout = new Mesh(spoutGeometry, terracotta)
  spout.rotation.z = Math.PI / 2
  spout.rotation.y = 0.22
  spout.position.set(0.2, 0.075, 0.04)
  spout.castShadow = true
  group.add(spout)

  const handleGeometry = new TorusGeometry(0.07, 0.022, 8, 14, Math.PI * 1.25)
  geometries.push(handleGeometry)
  const handle = new Mesh(handleGeometry, terracotta)
  handle.position.set(-0.16, 0.085, 0)
  handle.rotation.z = -1.15
  handle.castShadow = true
  group.add(handle)

  const flameMaterial = new MeshBasicMaterial({ color: '#ffd887' })
  const coreMaterial = new MeshBasicMaterial({ color: '#fff6d6' })
  materials.push(flameMaterial, coreMaterial)
  const flameGeometry = new ConeGeometry(0.06, 0.22, 8)
  const coreGeometry = new ConeGeometry(0.032, 0.13, 8)
  geometries.push(flameGeometry, coreGeometry)
  const flame = new Mesh(flameGeometry, flameMaterial)
  flame.position.set(0.3, 0.21, 0.05)
  const core = new Mesh(coreGeometry, coreMaterial)
  core.position.set(0.3, 0.19, 0.05)
  group.add(flame, core)

  const haloTexture = builder.addTexture(glowTexture('rgba(255,214,128,0.9)', 'rgba(255,168,72,0.35)'))
  const haloMaterial = new MeshBasicMaterial({
    map: haloTexture,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    opacity: 0.85,
  })
  materials.push(haloMaterial)
  const haloGeometry = new PlaneGeometry(1.35, 1.35)
  geometries.push(haloGeometry)
  const halo = new Mesh(haloGeometry, haloMaterial)
  halo.position.set(0.28, 0.24, 0.06)
  group.add(halo)
  return {
    group,
    flame,
    core,
    halo,
    haloMaterial,
    dispose() {
      haloTexture.dispose()
      geometries.forEach((geometry) => geometry.dispose())
      materials.forEach((material) => material.dispose())
    },
  }
}

function addBackdrop(builder: SceneBuilder, stops: readonly [number, string][]) {
  const texture = builder.addTexture(verticalGradient(stops))
  const material = builder.material(new MeshBasicMaterial({ map: texture, fog: false, depthWrite: false }))
  const geometry = builder.addGeometry(new PlaneGeometry(150, 70))
  const plane = new Mesh(geometry, material)
  plane.position.set(0, 18, -44)
  plane.renderOrder = -10
  builder.scene.add(plane)
  return plane
}

function roundDotTexture() {
  return canvasTexture(64, 64, (ctx, w, h) => {
    const gradient = ctx.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2)
    gradient.addColorStop(0, 'rgba(255,255,255,1)')
    gradient.addColorStop(0.45, 'rgba(255,255,255,0.72)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = gradient
    ctx.beginPath()
    ctx.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2)
    ctx.fill()
  })
}

function addStars(builder: SceneBuilder, seed: number, count = 280) {
  const random = rng(seed)
  const positions = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (random() - 0.5) * 70
    positions[i * 3 + 1] = 4 + random() * 30
    positions[i * 3 + 2] = -22 - random() * 18
  }
  const geometry = builder.addGeometry(new BufferGeometry())
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  const material = builder.material(
    new PointsMaterial({
      color: '#e6eeff',
      map: builder.addTexture(roundDotTexture()),
      size: 0.28,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.9,
      alphaTest: 0.02,
      depthWrite: false,
      fog: false,
    }),
  )
  const points = new Points(geometry, material)
  builder.scene.add(points)
  return points
}

function addGrassTufts(
  builder: SceneBuilder,
  seed: number,
  color: Rgb,
  count: number,
  area: { minX: number; maxX: number; minZ: number; maxZ: number },
  avoid: (x: number, z: number) => boolean,
) {
  const random = rng(seed)
  const geometry = builder.addGeometry(new ConeGeometry(0.09, 0.32, 5))
  const material = builder.material(new MeshStandardMaterial({ color, roughness: 0.95, metalness: 0, flatShading: true }))
  const mesh = new InstancedMesh(geometry, material, count)
  const dummy = new Object3D()
  let placed = 0
  let attempts = 0
  while (placed < count && attempts < count * 8) {
    attempts++
    const x = area.minX + random() * (area.maxX - area.minX)
    const z = area.minZ + random() * (area.maxZ - area.minZ)
    if (avoid(x, z)) continue
    const s = 0.6 + random() * 0.9
    dummy.position.set(x, 0.1 * s, z)
    dummy.rotation.set(0, random() * Math.PI, 0)
    dummy.scale.set(s, s * (0.7 + random() * 0.7), s)
    dummy.updateMatrix()
    mesh.setMatrixAt(placed++, dummy.matrix.clone())
  }
  mesh.count = placed
  mesh.instanceMatrix.needsUpdate = true
  mesh.castShadow = false
  mesh.receiveShadow = false
  builder.scene.add(mesh)
  return mesh
}

function addPavingStones(builder: SceneBuilder, seed: number, color: Rgb) {
  const random = rng(seed)
  const positions: [number, number, number][] = [
    [-0.55, -4.45, 0.42],
    [0.35, -4.62, 0.36],
    [-0.1, -3.85, 0.3],
    [0.68, -3.52, 0.28],
    [-0.72, -3.05, 0.3],
    [0.25, -2.72, 0.25],
    [-0.35, -1.88, 0.24],
    [0.55, -1.28, 0.22],
    [-0.65, 4.02, 0.26],
    [0.45, 3.68, 0.22],
  ]
  const geometry = builder.addGeometry(new CylinderGeometry(1, 1.05, 0.055, 9))
  const material = builder.material(new MeshStandardMaterial({ color, roughness: 0.97, metalness: 0, flatShading: true }))
  const mesh = new InstancedMesh(geometry, material, positions.length)
  const dummy = new Object3D()
  positions.forEach(([x, z, r], index) => {
    dummy.position.set(x, 0.022, z)
    dummy.rotation.set(0, random() * Math.PI, 0)
    dummy.scale.set(r * (0.72 + random() * 0.26), 1, r * (0.64 + random() * 0.26))
    dummy.updateMatrix()
    mesh.setMatrixAt(index, dummy.matrix.clone())
  })
  mesh.instanceMatrix.needsUpdate = true
  mesh.receiveShadow = true
  mesh.castShadow = false
  builder.scene.add(mesh)
  return mesh
}

function addDustMotes(
  builder: SceneBuilder,
  seed: number,
  count: number,
  color: Rgb,
  size: number,
  bounds: { x: [number, number]; y: [number, number]; z: [number, number] },
) {
  const random = rng(seed)
  const positions = new Float32Array(count * 3)
  const phases = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    positions[i * 3] = bounds.x[0] + random() * (bounds.x[1] - bounds.x[0])
    positions[i * 3 + 1] = bounds.y[0] + random() * (bounds.y[1] - bounds.y[0])
    positions[i * 3 + 2] = bounds.z[0] + random() * (bounds.z[1] - bounds.z[0])
    phases[i] = random() * Math.PI * 2
  }
  const geometry = builder.addGeometry(new BufferGeometry())
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  const material = builder.material(
    new PointsMaterial({
      color,
      map: builder.addTexture(roundDotTexture()),
      size,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.7,
      alphaTest: 0.02,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: false,
    }),
  )
  const points = new Points(geometry, material)
  builder.scene.add(points)
  return { points, phases, base: positions.slice(), material }
}

// ── 월드 공용 렌더러 ──────────────────────────────────────────────────────

export type Escape3DWorldState = {
  player: Escape3DPlayerState
  solved: boolean
  solvedElapsedMs: number
  nowMs: number
  dt: number
  reducedMotion: boolean
  /** 겟세마네 근접 링을 그릴 바닥 지점(없으면 숨김). */
  ring?: { x: number; z: number } | null
}

export type Escape3DProjected = { left: number; top: number; visible: boolean }

/** 지금 플레이어를 그리고 있는 아바타 — 준비된 바이블 월드 GLB 또는 기존 절차적 폴백. */
export type Escape3DAvatarState = {
  character: BibleWorldCharacter
  mode: 'glb' | 'fallback'
  status: 'loading' | 'ready' | 'error'
  revision: string | null
}

export type Escape3DWorld = {
  resize(width: number, height: number): void
  render(state: Escape3DWorldState): void
  project(x: number, y: number, z: number): Escape3DProjected
  pickAnchor(left: number, top: number): string | null
  /** 씬을 다시 만들지 않고 플레이어 캐릭터만 바울 ↔ 마리아로 전환한다. */
  setCharacter(character: BibleWorldCharacter): void
  avatarState(): Escape3DAvatarState
  dispose(): void
}

type InternalScene = {
  update(state: Escape3DWorldState, elapsed: number, dawnProgress: number, reducedMotion: boolean): void
  dispose(): void
  addPlayer(avatar: { root: Object3D }): void
}

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas')
    const gl = (probe.getContext('webgl2') || probe.getContext('webgl')) as WebGLRenderingContext | null
    if (!gl) return true
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : ''
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return /swiftshader|llvmpipe|software/i.test(name)
  } catch {
    return false
  }
}

function createPlayerShadow(builder: SceneBuilder) {
  const penumbra = document.createElement('canvas')
  penumbra.width = penumbra.height = 128
  const sh = penumbra.getContext('2d')
  if (sh) {
    const fade = sh.createRadialGradient(62, 63, 1, 63, 63, 62)
    fade.addColorStop(0, 'rgba(10,8,10,.66)')
    fade.addColorStop(0.49, 'rgba(14,11,14,.32)')
    fade.addColorStop(1, 'rgba(12,10,14,0)')
    sh.fillStyle = fade
    sh.fillRect(0, 0, 128, 128)
  }
  const texture = builder.addTexture(new CanvasTexture(penumbra))
  const geometry = builder.addGeometry(new PlaneGeometry(1.18, 0.9))
  geometry.rotateX(-Math.PI / 2)
  const material = builder.material(
    new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, opacity: 0.82 }),
  )
  const material2 = builder.material(
    new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, opacity: 0.6 }),
  )
  const shortShadow = new Mesh(geometry, material)
  const longShadow = new Mesh(geometry, material2)
  longShadow.scale.set(1.85, 1, 0.78)
  longShadow.rotation.y = 0.62
  shortShadow.position.y = 0.035
  shortShadow.renderOrder = 2
  longShadow.position.y = 0.032
  longShadow.renderOrder = 2
  builder.scene.add(shortShadow, longShadow)
  return { shortShadow, longShadow }
}

export function createEscape3DWorld(
  canvas: HTMLCanvasElement,
  config: Escape3DSceneConfig,
  avatarPreset: BibleAvatarPreset,
  initialCharacter?: BibleWorldCharacter,
): Escape3DWorld {
  // SwiftShader 같은 소프트웨어 WebGL은 렌더 비용이 커서 안티앨리어스·해상도를 낮춘다.
  const software = detectSoftwareWebGL()
  const webgl = new WebGLRenderer({ canvas, antialias: !software, powerPreference: 'low-power', alpha: false })
  webgl.toneMapping = NeutralToneMapping
  webgl.toneMappingExposure = 1.06
  webgl.shadowMap.enabled = true
  webgl.shadowMap.type = PCFShadowMap
  // 환경(달·해·등불·문·무덤)은 한 번만 굽는 정적 그림자 지도와
  // 캐릭터 발밑의 별도 부드러운 그림자로 나눈다(unblindWorldRenderer와 같은 패턴).
  webgl.shadowMap.autoUpdate = false
  webgl.shadowMap.needsUpdate = true

  const scene = new Scene()
  scene.fog =
    config.kind === 'gethsemane'
      ? new Fog('#0b1730', 16, 52)
      : config.kind === 'galilee'
        ? new Fog('#f2bb8d', 20, 62)
        : config.kind === 'cana'
          ? new Fog('#4a3a5e', 18, 60)
          : config.kind === 'field'
            ? new Fog('#d9e9ef', 22, 66)
            : new Fog('#e0b184', 22, 60)
  const builder = createBuilder(scene)
  let disposed = false

  const internal =
    config.kind === 'gethsemane'
      ? buildGethsemane(builder)
      : config.kind === 'galilee'
        ? buildGalilee(builder)
        : config.kind === 'cana'
          ? buildCana(builder)
          : config.kind === 'field'
            ? buildField(builder)
            : buildTomb(builder)

  const playerAvatarScope = {
    /** 현재 선택된 캐릭터 — 전환 중 늦게 끝난 이전 요청이 현재 선택을 덮지 않는 가드. */
    activeCharacter: (parseBibleWorldCharacter(initialCharacter) ??
      parseBibleWorldCharacter(avatarPreset.id) ??
      'paul') as BibleWorldCharacter,
    /** 선택이 바뀔 때마다 올라가는 세대 번호 — 비동기 완료 시점의 선택 일치를 확인한다. */
    generation: 0,
    authored: null as AuthoredBibleWorldAvatar | null,
    authoredCharacter: null as BibleWorldCharacter | null,
    fallback: null as ReturnType<typeof createWorldAvatar> | null,
    fallbackCharacter: null as BibleWorldCharacter | null,
  }
  const avatars = createBibleWorldAvatarPool(() => {
    /* 소스가 준비되면 다음 render()의 syncPlayerAvatar가 교체한다. */
  })
  avatars.ensure(playerAvatarScope.activeCharacter)

  function presetFor(character: BibleWorldCharacter): BibleAvatarPreset {
    return findBibleAvatarPreset(character) ?? avatarPreset
  }

  function addFallback(character: BibleWorldCharacter) {
    if (playerAvatarScope.fallback && playerAvatarScope.fallbackCharacter === character) return
    releaseFallback()
    const fallback = createWorldAvatar(presetFor(character))
    fallback.root.traverse((part) => {
      if (part instanceof Mesh) {
        part.castShadow = false
        part.receiveShadow = true
      }
    })
    internal.addPlayer(fallback)
    playerAvatarScope.fallback = fallback
    playerAvatarScope.fallbackCharacter = character
  }

  function releaseFallback() {
    const fallback = playerAvatarScope.fallback
    playerAvatarScope.fallback = null
    playerAvatarScope.fallbackCharacter = null
    if (!fallback) return
    try {
      fallback.root.visible = false
      fallback.root.removeFromParent()
      fallback.dispose()
    } catch {
      /* noop */
    }
  }

  function releaseAuthored() {
    const authored = playerAvatarScope.authored
    playerAvatarScope.authored = null
    playerAvatarScope.authoredCharacter = null
    if (!authored) return
    try {
      authored.dispose()
    } catch {
      /* noop */
    }
  }

  // 초기 렌더 · 로딩 중 · 실패 시에는 기존 createWorldAvatar 폴백을 먼저 보여 준다.
  addFallback(playerAvatarScope.activeCharacter)

  /** GLB 소스가 준비된 현재 캐릭터를 AuthoredBibleWorldAvatar로 교체한다(위치·프레임 상태 이어받기). */
  function syncPlayerAvatar(player: Escape3DPlayerState) {
    const wanted = playerAvatarScope.activeCharacter
    if (playerAvatarScope.authored && playerAvatarScope.authoredCharacter === wanted) return
    if (avatars.status(wanted) !== 'ready') return
    const generation = playerAvatarScope.generation
    const next = avatars.create(wanted, playerMotion)
    if (!next) return
    // 로딩 중 다른 캐릭터로 바뀌었거나 늦게 도착했으면 버린다.
    if (generation !== playerAvatarScope.generation || wanted !== playerAvatarScope.activeCharacter) {
      next.dispose()
      return
    }
    next.root.traverse((part) => {
      if (part instanceof Mesh) {
        part.castShadow = false
        part.receiveShadow = true
      }
    })
    next.root.position.set(player.x, 0, player.z)
    next.root.visible = true
    releaseAuthored()
    internal.addPlayer(next)
    playerAvatarScope.authored = next
    playerAvatarScope.authoredCharacter = wanted
    releaseFallback()
  }

  const playerShadow = createPlayerShadow(builder)

  const view = new PerspectiveCamera(56, 1, 0.1, 120)
  const look = new Vector3()
  const ideal = new Vector3()
  const focus = new Vector3()
  const projected = new Vector3()
  let width = 0
  let height = 0
  let initialized = false
  let lastNow = 0
  let elapsed = 0
  let lastPlayer: Escape3DPlayerState = { x: config.spawn.x, z: config.spawn.z, heading: config.spawn.heading, speed: 0 }
  const ray = new Raycaster()
  const ndc = new Vector2()
  const sphere = new Sphere()
  const hit = new Vector3()

  function placeCamera(player: Escape3DPlayerState, dt: number, reducedMotion: boolean) {
    const portrait = width / height < 0.78
    const distance = portrait ? 5.7 : 4.6
    const camHeight = portrait ? 2.95 : 2.35
    const lookAhead = portrait ? 3.9 : 3.2
    const lookHeight = portrait ? 1.5 : 1.28
    ideal.set(player.x * 0.9, camHeight, player.z + distance)
    focus.set(player.x, lookHeight, player.z - lookAhead)
    if (!initialized) {
      view.position.copy(ideal)
      look.copy(focus)
      view.lookAt(look)
      initialized = true
    } else {
      const smooth = reducedMotion ? 1 : 1 - Math.exp(-Math.min(dt, 0.1) * 6.5)
      view.position.lerp(ideal, smooth)
      look.lerp(focus, smooth)
      view.lookAt(look)
    }
    view.updateMatrixWorld(true)
  }

  return {
    resize(nextWidth, nextHeight) {
      if (disposed || nextWidth < 1 || nextHeight < 1) return
      width = nextWidth
      height = nextHeight
      view.aspect = width / height
      view.fov = view.aspect < 0.78 ? 60 : 48
      const ratio = Math.min(window.devicePixelRatio || 1, software ? 1.5 : 2)
      webgl.setPixelRatio(ratio)
      webgl.setSize(width, height, false)
      view.updateProjectionMatrix()
      initialized = false
    },

    render(state) {
      if (disposed || width < 1 || height < 1) return
      const dt = Math.min(0.1, Math.max(0, Number.isFinite(state.dt) ? state.dt : 0))
      if (lastNow === 0) lastNow = state.nowMs
      const frameSeconds = Math.min(0.1, Math.max(0, (state.nowMs - lastNow) / 1000))
      lastNow = state.nowMs
      const step = dt > 0 ? dt : frameSeconds
      elapsed += step

      placeCamera(state.player, step, state.reducedMotion)
      const transition = escape3DTransition(state.solved, state.solvedElapsedMs)
      internal.update(state, elapsed, transition.dawn, state.reducedMotion)

      lastPlayer = state.player
      syncPlayerAvatar(state.player)
      const frameDelta = Math.max(0.001, step)
      if (playerAvatarScope.authored) {
        // 바이블 월드의 실제 GLB 캐릭터 — 위치·회전을 이어받아 Idle/Walk 발걸음을 그린다.
        const authored = playerAvatarScope.authored
        authored.root.position.set(state.player.x, 0, state.player.z)
        authored.update({
          heading: state.player.heading,
          speed: state.player.speed,
          time: state.nowMs / 1000,
          delta: frameDelta,
          reducedMotion: state.reducedMotion,
          pose: 'stand',
        })
      } else if (playerAvatarScope.fallback) {
        // 로딩 중 · 실패 시의 기존 절차적 아바타 폴백.
        const fallback = playerAvatarScope.fallback
        fallback.root.position.set(state.player.x, 0, state.player.z)
        fallback.update({
          heading: state.player.heading,
          speed: state.player.speed,
          time: state.nowMs / 1000,
          delta: frameDelta,
          reducedMotion: state.reducedMotion,
          pose: 'stand',
        })
      }
      playerShadow.shortShadow.position.x = state.player.x + 0.02
      playerShadow.shortShadow.position.z = state.player.z - 0.02
      playerShadow.longShadow.position.x = state.player.x + 0.52
      playerShadow.longShadow.position.z = state.player.z - 0.42

      webgl.render(scene, view)
    },

    project(x, y, z) {
      if (width < 1 || height < 1) return { left: 0, top: 0, visible: false }
      projected.set(x, y, z).project(view)
      return {
        left: (projected.x + 1) * width * 0.5,
        top: (1 - projected.y) * height * 0.5,
        visible: projected.z > -1 && projected.z < 1,
      }
    },

    pickAnchor(left, top) {
      if (width < 1 || height < 1) return null
      ndc.set((left / width) * 2 - 1, 1 - (top / height) * 2)
      ray.setFromCamera(ndc, view)
      let best: { hotspotId: string; distance: number } | null = null
      for (const anchor of config.anchors) {
        sphere.center.set(anchor.x, anchor.y, anchor.z)
        sphere.radius = anchor.hitRadius
        if (!ray.ray.intersectSphere(sphere, hit)) continue
        const distance = ray.ray.origin.distanceTo(hit)
        if (!best || distance < best.distance) best = { hotspotId: anchor.hotspotId, distance }
      }
      return best?.hotspotId ?? null
    },

    setCharacter(character) {
      if (disposed) return
      const next = parseBibleWorldCharacter(character)
      if (!next) return
      avatars.ensure(next)
      if (next === playerAvatarScope.activeCharacter) return
      playerAvatarScope.activeCharacter = next
      playerAvatarScope.generation += 1
      if (avatars.status(next) === 'ready') {
        syncPlayerAvatar(lastPlayer)
      } else {
        // 새 캐릭터 GLB가 준비될 때까지는 그 캐릭터의 기존 폴백으로 즉시 바꿔 보여 준다.
        releaseAuthored()
        addFallback(next)
      }
    },

    avatarState() {
      const character = playerAvatarScope.activeCharacter
      const authored = playerAvatarScope.authored !== null && playerAvatarScope.authoredCharacter === character
      return {
        character,
        mode: authored ? 'glb' : 'fallback',
        status: avatars.status(character),
        revision: authored ? playerAvatarScope.authored?.revision ?? null : null,
      }
    },

    dispose() {
      if (disposed) return
      disposed = true
      try {
        internal.dispose()
      } catch {
        /* 컨텍스트가 이미 사라졌으면 정리 호출이 거절될 수 있다. */
      }
      releaseAuthored()
      releaseFallback()
      try {
        avatars.dispose()
      } catch {
        /* noop */
      }
      builder.geometries.forEach((geometry) => {
        try {
          geometry.dispose()
        } catch {
          /* noop */
        }
      })
      builder.materials.forEach((material) => material.dispose())
      builder.textures.forEach((texture) => texture.dispose())
      try {
        webgl.dispose()
      } catch {
        /* noop */
      }
      if (!canvas.isConnected && !webgl.getContext().isContextLost()) webgl.forceContextLoss()
    },
  }
}

function doorRotation(doors: { hinge: Group; side: -1 | 1 }[], angle: number) {
  for (const door of doors) door.hinge.rotation.y = door.side * -angle
}

// ── ① 겟세마네의 밤 ────────────────────────────────────────────────────────

function buildGethsemane(builder: SceneBuilder): InternalScene {
  const scene = builder.scene

  // 하늘 · 별 · 달.
  addBackdrop(builder, [
    [0, '#040814'],
    [0.38, '#0a1730'],
    [0.62, '#16294d'],
    [0.78, '#273f63'],
    [1, '#31496a'],
  ])
  addStars(builder, 41)
  const moonTexture = builder.addTexture(
    canvasTexture(128, 128, (ctx, w, h) => {
      const gradient = ctx.createRadialGradient(w * 0.44, h * 0.42, 4, w / 2, h / 2, w / 2)
      gradient.addColorStop(0, '#fffdf0')
      gradient.addColorStop(0.62, '#e6e4cf')
      gradient.addColorStop(0.85, '#c2c8d2')
      gradient.addColorStop(1, '#aab4c6')
      ctx.fillStyle = gradient
      ctx.beginPath()
      ctx.arc(w / 2, h / 2, w / 2 - 1, 0, Math.PI * 2)
      ctx.fill()
      ctx.globalAlpha = 0.22
      ctx.fillStyle = '#8f97a8'
      const craters: [number, number, number][] = [
        [0.36, 0.38, 0.1],
        [0.58, 0.55, 0.13],
        [0.4, 0.63, 0.07],
        [0.66, 0.34, 0.06],
        [0.52, 0.72, 0.05],
      ]
      for (const [cx, cy, cr] of craters) {
        ctx.beginPath()
        ctx.arc(cx * w, cy * h, cr * w, 0, Math.PI * 2)
        ctx.fill()
      }
    }),
  )
  const moonMaterial = builder.material(
    new MeshBasicMaterial({ map: moonTexture, transparent: true, fog: false, depthWrite: false }),
  )
  const moon = new Mesh(builder.addGeometry(new CircleGeometry(2.25, 40)), moonMaterial)
  moon.position.set(2.9, 8.4, -26)
  moon.renderOrder = -8
  scene.add(moon)
  const moonGlowTexture = builder.addTexture(glowTexture('rgba(214,226,255,0.55)', 'rgba(150,180,240,0.2)'))
  const moonGlowMaterial = builder.material(
    new MeshBasicMaterial({
      map: moonGlowTexture,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: false,
      opacity: 0.8,
    }),
  )
  const moonGlow = new Mesh(builder.addGeometry(new PlaneGeometry(11, 11)), moonGlowMaterial)
  moonGlow.position.set(2.9, 8.4, -26.4)
  moonGlow.renderOrder = -9
  scene.add(moonGlow)

  // 지면 · 길 · 풀 · 바닥 돌.
  const groundTexture = builder.addTexture(
    groundNoiseTexture('#484936', ['#5b5a3d', '#2d3a29', '#585038', '#34442f', '#6a5d43'], 420, 7, [7, 7]),
  )
  const groundMaterial = builder.material(
    new MeshStandardMaterial({ map: groundTexture, color: '#b9b8a4', roughness: 1, metalness: 0 }),
  )
  const groundGeometry = builder.addGeometry(new PlaneGeometry(46, 46))
  groundGeometry.rotateX(-Math.PI / 2)
  const ground = new Mesh(groundGeometry, groundMaterial)
  ground.receiveShadow = true
  scene.add(ground)

  const pathTex = builder.addTexture(pathTexture('#8b7759', ['#a89470', '#6f5f47', '#c0aa80', '#7c6d54'], 13))
  const pathMaterial = builder.material(
    new MeshStandardMaterial({
      map: pathTex,
      transparent: true,
      roughness: 1,
      metalness: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  )
  const pathGeometry = builder.addGeometry(new PlaneGeometry(2.65, 15.5))
  pathGeometry.rotateX(-Math.PI / 2)
  const path = new Mesh(pathGeometry, pathMaterial)
  path.position.set(0.05, 0.012, 0.1)
  path.receiveShadow = true
  scene.add(path)

  addPavingStones(builder, 23, '#857458')
  addGrassTufts(
    builder,
    31,
    '#445a3a',
    70,
    { minX: -5.4, maxX: 5.4, minZ: -5.8, maxZ: 6.8 },
    (x, z) => Math.hypot(x + 0.25, z - 1.15) < 1.0 || Math.hypot(x - 2.45, z + 0.1) < 1.25 || (Math.abs(x) < 0.9 && z > -5.4),
  )
  addGrassTufts(
    builder,
    37,
    '#566b45',
    40,
    { minX: -5.8, maxX: 5.8, minZ: -6.2, maxZ: 6.6 },
    (x, z) => (Math.abs(x) < 1.1 && z > -5.6) || Math.abs(x) > 4.9,
  )

  // 성벽 — 뒤쪽과 양옆의 돌담.
  buildStoneWall(builder, {
    from: [-7.4, -6.55],
    to: [-4.1, -6.55],
    courses: 5,
    blockWidth: 0.62,
    blockHeight: 0.4,
    depth: 0.5,
    seed: 3,
    minFraction: 0.5,
    color: '#b3a58d',
  })
  buildStoneWall(builder, {
    from: [4.1, -6.55],
    to: [7.6, -6.55],
    courses: 6,
    blockWidth: 0.62,
    blockHeight: 0.4,
    depth: 0.5,
    seed: 9,
    minFraction: 0.62,
    color: '#b7a88f',
  })
  buildStoneWall(builder, {
    from: [-5.2, -3.2],
    to: [-5.2, 2.6],
    courses: 3,
    blockWidth: 0.6,
    blockHeight: 0.4,
    depth: 0.45,
    seed: 17,
    minFraction: 0.42,
    color: '#a99d88',
  })
  buildStoneWall(builder, {
    from: [5.25, -4.2],
    to: [5.25, 3.2],
    courses: 3,
    blockWidth: 0.62,
    blockHeight: 0.4,
    depth: 0.45,
    seed: 29,
    minFraction: 0.38,
    color: '#ad9f87',
  })
  buildStoneWall(builder, {
    from: [-7.0, 4.8],
    to: [-5.15, 5.35],
    courses: 2,
    blockWidth: 0.62,
    blockHeight: 0.4,
    depth: 0.45,
    seed: 51,
    minFraction: 0.4,
    color: '#a39882',
  })

  // ── 먼 끝의 돌 아치 성문 + 나무 두 짝 문 ────────────────────────────────
  const gateZ = -6.35
  const openingHalf = 1.12
  const springY = 2.08
  const pillarW = 0.88
  const pillarDepth = 1.0
  for (const side of [-1, 1] as const) {
    const px = side * (openingHalf + pillarW / 2 + 0.02)
    for (let row = 0; row < 6; row++) {
      addStoneBlock(
        builder,
        px + (row % 2 === 0 ? -0.02 : 0.02) * side,
        0.2 + row * 0.41,
        gateZ + (row % 2 === 0 ? 0.015 : -0.015),
        pillarW * (0.96 + ((row * 7) % 5) * 0.015),
        0.4,
        pillarDepth,
        { color: row % 2 === 0 ? '#c1af92' : '#b7a588', radius: 0.05 },
      )
    }
    addStoneBlock(builder, px, springY + 0.2, gateZ, pillarW + 0.16, 0.24, pillarDepth + 0.14, {
      color: '#c8b697',
      radius: 0.06,
    })
    // 아치 어깨와 기둥 사이의 삼각 벽을 채우는 큰 돌.
    addStoneBlock(builder, px, 3.28, gateZ, pillarW * 0.92, 1.72, pillarDepth * 0.94, {
      color: side < 0 ? '#b9a689' : '#bca98c',
      radius: 0.055,
    })
  }
  const archRadius = openingHalf + 0.27
  const archCount = 9
  for (let i = 0; i < archCount; i++) {
    const theta = ((i + 0.5) / archCount) * Math.PI
    addStoneBlock(
      builder,
      Math.cos(theta) * archRadius,
      springY + Math.sin(theta) * archRadius,
      gateZ,
      0.56,
      0.52,
      pillarDepth + 0.04,
      {
        rotationZ: theta - Math.PI / 2,
        color: i % 2 === 0 ? '#c6b394' : '#b9a688',
        radius: 0.05,
      },
    )
  }
  const archTopWall = buildStoneWall(builder, {
    from: [-(openingHalf + pillarW + 0.3), gateZ],
    to: [openingHalf + pillarW + 0.3, gateZ],
    courses: 2,
    blockWidth: 0.62,
    blockHeight: 0.4,
    depth: 0.92,
    seed: 71,
    minFraction: 1,
    color: '#bda98b',
  })
  if (archTopWall) archTopWall.position.y = 3.36
  addStoneBlock(builder, 0, 4.2, gateZ, openingHalf * 2 + pillarW * 2 + 0.9, 0.26, 1.12, {
    color: '#cbb998',
    radius: 0.06,
  })
  buildStoneWall(builder, {
    from: [-4.5, gateZ],
    to: [-2.0, gateZ],
    courses: 10,
    blockWidth: 0.6,
    blockHeight: 0.4,
    depth: 0.6,
    seed: 83,
    minFraction: 0.86,
    color: '#b3a488',
  })
  buildStoneWall(builder, {
    from: [2.0, gateZ],
    to: [4.6, gateZ],
    courses: 10,
    blockWidth: 0.6,
    blockHeight: 0.4,
    depth: 0.6,
    seed: 89,
    minFraction: 0.88,
    color: '#b6a78b',
  })

  // 문 뒤의 새벽 동산 — 문이 열리면 황금빛 새벽이 쏟아진다.
  const vistaTexture = builder.addTexture(
    canvasTexture(256, 256, (ctx, w, h) => {
      const sky = ctx.createLinearGradient(0, 0, 0, h)
      sky.addColorStop(0, '#ffd27a')
      sky.addColorStop(0.2, '#ffb94f')
      sky.addColorStop(0.4, '#ff9f40')
      sky.addColorStop(0.55, '#ef8f48')
      sky.addColorStop(1, '#c97a3e')
      ctx.fillStyle = sky
      ctx.fillRect(0, 0, w, h)
      const sun = ctx.createRadialGradient(w * 0.5, h * 0.34, 4, w * 0.5, h * 0.34, w * 0.34)
      sun.addColorStop(0, 'rgba(255,255,242,1)')
      sun.addColorStop(0.24, 'rgba(255,246,196,0.95)')
      sun.addColorStop(0.6, 'rgba(255,214,120,0.4)')
      sun.addColorStop(1, 'rgba(255,200,100,0)')
      ctx.fillStyle = sun
      ctx.fillRect(0, 0, w, h)
      // 먼 언덕.
      ctx.fillStyle = '#e9a052'
      ctx.beginPath()
      ctx.moveTo(0, h * 0.5)
      ctx.quadraticCurveTo(w * 0.26, h * 0.4, w * 0.5, h * 0.47)
      ctx.quadraticCurveTo(w * 0.76, h * 0.52, w, h * 0.44)
      ctx.lineTo(w, h)
      ctx.lineTo(0, h)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = '#d18a45'
      ctx.beginPath()
      ctx.moveTo(0, h * 0.6)
      ctx.quadraticCurveTo(w * 0.3, h * 0.52, w * 0.58, h * 0.6)
      ctx.quadraticCurveTo(w * 0.8, h * 0.64, w, h * 0.56)
      ctx.lineTo(w, h)
      ctx.lineTo(0, h)
      ctx.closePath()
      ctx.fill()
      // 동산으로 이어지는 빛나는 길.
      ctx.fillStyle = '#ffd88c'
      ctx.beginPath()
      ctx.moveTo(w * 0.08, h)
      ctx.quadraticCurveTo(w * 0.38, h * 0.62, w * 0.5, h * 0.5)
      ctx.quadraticCurveTo(w * 0.62, h * 0.62, w * 0.92, h)
      ctx.closePath()
      ctx.fill()
      // 먼 감람나무 실루엣.
      ctx.fillStyle = '#b97c3c'
      for (const [tx, ty, tr] of [
        [0.16, 0.42, 0.1],
        [0.85, 0.4, 0.11],
        [0.7, 0.45, 0.075],
        [0.31, 0.45, 0.07],
      ] as const) {
        ctx.beginPath()
        ctx.ellipse(tx * w, ty * h, tr * w, tr * h * 0.78, 0, 0, Math.PI * 2)
        ctx.fill()
      }
      // 먼 동산의 빈 무덤 입구.
      ctx.fillStyle = '#a56d38'
      ctx.beginPath()
      ctx.arc(w * 0.52, h * 0.518, w * 0.085, Math.PI, 0)
      ctx.lineTo(w * 0.605, h * 0.63)
      ctx.lineTo(w * 0.435, h * 0.63)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = '#5f3b21'
      ctx.beginPath()
      ctx.arc(w * 0.52, h * 0.54, w * 0.05, Math.PI, 0)
      ctx.lineTo(w * 0.57, h * 0.63)
      ctx.lineTo(w * 0.47, h * 0.63)
      ctx.closePath()
      ctx.fill()
    }),
  )
  const vistaMaterial = builder.material(
    new MeshBasicMaterial({ map: vistaTexture, fog: false, toneMapped: false }),
  )
  const vista = new Mesh(builder.addGeometry(new PlaneGeometry(2.6, 3.34)), vistaMaterial)
  vista.position.set(0, 1.66, -7.15)
  scene.add(vista)

  // 나무 두 짝 문 — 경첩 그룹을 회전시켜 안쪽으로 열린다.
  const doorMaterial = builder.material(new MeshStandardMaterial({ color: '#7c5a3c', roughness: 0.86, metalness: 0.02 }))
  const plankMaterial = builder.material(new MeshStandardMaterial({ color: '#5f4229', roughness: 0.9, metalness: 0.02 }))
  const ironMaterial = builder.material(new MeshStandardMaterial({ color: '#3d342c', roughness: 0.6, metalness: 0.45 }))
  const doorWidth = openingHalf - 0.03
  const doorHeight = 2.86
  const doorGeometry = builder.addGeometry(new RoundedBoxGeometry(doorWidth, doorHeight, 0.09, 2, 0.02))
  const plankGeometry = builder.addGeometry(new BoxGeometry(0.035, doorHeight * 0.94, 0.105))
  const bandGeometry = builder.addGeometry(new BoxGeometry(doorWidth * 0.92, 0.09, 0.115))
  const ringGeometry = builder.addGeometry(new TorusGeometry(0.075, 0.018, 8, 16))
  const doors: { hinge: Group; side: -1 | 1 }[] = []
  for (const side of [-1, 1] as const) {
    const hinge = new Group()
    hinge.position.set(side * (openingHalf - 0.015), 0.02 + doorHeight / 2, gateZ + 0.12)
    const panel = new Mesh(doorGeometry, doorMaterial)
    panel.position.x = -side * (doorWidth / 2)
    panel.castShadow = true
    panel.receiveShadow = true
    hinge.add(panel)
    for (const offset of [-0.3, 0, 0.3]) {
      const plank = new Mesh(plankGeometry, plankMaterial)
      plank.position.set(-side * (doorWidth / 2 + offset), 0, 0.03)
      hinge.add(plank)
    }
    for (const y of [-0.9, 0.55]) {
      const band = new Mesh(bandGeometry, ironMaterial)
      band.position.set(-side * (doorWidth / 2), y, 0.04)
      hinge.add(band)
    }
    const ring = new Mesh(ringGeometry, ironMaterial)
    ring.position.set(-side * (doorWidth - 0.18), -0.02, 0.075)
    hinge.add(ring)
    scene.add(hinge)
    doors.push({ hinge, side })
  }
  addStoneBlock(builder, 0, 0.07, gateZ + 0.82, openingHalf * 2 + 0.7, 0.14, 0.7, {
    color: '#b3a184',
    radius: 0.04,
  })

  // 새벽 빛줄기와 아치 안쪽 금빛 조명.
  const beamTexture = builder.addTexture(
    canvasTexture(64, 256, (ctx, w, h) => {
      const gradient = ctx.createLinearGradient(0, 0, 0, h)
      gradient.addColorStop(0, 'rgba(255,196,120,0)')
      gradient.addColorStop(0.32, 'rgba(255,184,104,0.85)')
      gradient.addColorStop(1, 'rgba(255,160,80,0)')
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'destination-in'
      const side = ctx.createLinearGradient(0, 0, w, 0)
      side.addColorStop(0, 'rgba(0,0,0,0)')
      side.addColorStop(0.5, 'rgba(0,0,0,1)')
      side.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = side
      ctx.fillRect(0, 0, w, h)
    }),
  )
  const beamMaterial = builder.material(
    new MeshBasicMaterial({
      map: beamTexture,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
      side: DoubleSide,
    }),
  )
  const beam = new Mesh(builder.addGeometry(new PlaneGeometry(2.2, 7.0)), beamMaterial)
  beam.position.set(0, 1.8, -3.4)
  beam.rotation.x = -0.44
  scene.add(beam)
  const dawnLight = new PointLight('#ffd08c', 0, 24, 2)
  dawnLight.position.set(0, 2.0, -7.4)
  scene.add(dawnLight)
  const dawnFill = new PointLight('#ffd9a0', 0, 16, 2)
  dawnFill.position.set(0, 1.4, -4.4)
  scene.add(dawnFill)

  // ── 감람나무들 ──────────────────────────────────────────────────────────
  const oliveTrees: OliveTree[] = []
  const treeSpecs: { x: number; z: number; scale: number; seed: number }[] = [
    { x: -3.05, z: 2.9, scale: 1.12, seed: 5 },
    { x: 3.05, z: 1.55, scale: 1.06, seed: 12 },
    { x: -2.35, z: -2.55, scale: 0.86, seed: 19 },
    { x: 2.95, z: -3.35, scale: 0.9, seed: 27 },
  ]
  for (const spec of treeSpecs) {
    const tree = createOliveTree(spec.seed, spec.scale)
    tree.group.position.set(spec.x, 0, spec.z)
    tree.group.rotation.y = spec.seed * 0.9
    scene.add(tree.group)
    oliveTrees.push(tree)
  }
  for (const [x, z, r, seed, color] of [
    [-1.75, 4.6, 0.24, 3, '#b3a389'],
    [1.7, 4.25, 0.3, 8, '#b9a88e'],
    [2.2, 2.7, 0.22, 14, '#a99b84'],
    [-1.45, -1.1, 0.2, 21, '#b6a68d'],
    [1.45, -2.2, 0.26, 26, '#b2a288'],
    [-4.1, 0.6, 0.42, 33, '#a99b84'],
    [4.25, -1.2, 0.38, 39, '#ad9f86'],
  ] as const) {
    addRock(builder, x, r * 0.55, z, r, seed, { color, scale: [1.15, 0.72, 1] })
  }
  // 잠든 제자들이 기댄 큰 바위(오른쪽).
  addRock(builder, 2.5, 0.72, -0.85, 0.95, 44, { color: '#9f917c', scale: [1.42, 0.86, 0.9] })
  addRock(builder, 3.5, 0.5, -0.35, 0.62, 47, { color: '#a79882', scale: [1.1, 0.82, 1] })
  addRock(builder, 1.72, 0.34, -0.62, 0.42, 52, { color: '#a1947e', scale: [1.15, 0.7, 1] })

  // ── 기도하신 바위와 1세기 토기 등잔 ─────────────────────────────────────
  addRock(builder, -0.25, 0.26, 1.15, 0.78, 61, { color: '#b8a78c', scale: [1.24, 0.52, 1.02] })
  addRock(builder, -0.86, 0.16, 1.46, 0.42, 66, { color: '#aa9a82', scale: [1.05, 0.6, 0.95] })
  addRock(builder, 0.36, 0.12, 1.52, 0.34, 69, { color: '#b3a288', scale: [1.1, 0.58, 0.9] })
  const lamp = createClayOilLamp(builder)
  lamp.group.position.set(-0.25, 0.61, 1.15)
  lamp.group.rotation.y = 0.55
  lamp.group.scale.setScalar(1.08)
  scene.add(lamp.group)
  const lampLight = new PointLight('#ffb35c', 10, 7.5, 2)
  lampLight.position.set(-0.2, 0.86, 1.12)
  scene.add(lampLight)

  // ── 잠든 제자 셋 (기존 아바타의 sit 자세) ───────────────────────────────
  const sleepingSpecs: { id: string; x: number; z: number; heading: number; scale: number; seatY: number }[] = [
    { id: 'peter', x: 2.14, z: 0.06, heading: 2.62, scale: 0.86, seatY: 0.34 },
    { id: 'john', x: 2.62, z: -0.38, heading: 3.02, scale: 0.85, seatY: 0.34 },
    { id: 'david', x: 3.1, z: 0.02, heading: 2.32, scale: 0.86, seatY: 0.34 },
  ]
  const sleepers = sleepingSpecs.map((spec) => {
    const preset: BibleAvatarPreset = {
      id: spec.id,
      name: spec.id,
      gender: 'male',
      src: `/avatars/bible-v1/${spec.id}.webp`,
      caption: '',
    }
    const avatar = createWorldAvatar(preset)
    avatar.root.position.set(spec.x, 0, spec.z)
    avatar.root.scale.setScalar(spec.scale)
    avatar.root.traverse((part) => {
      if (part instanceof Mesh) {
        part.castShadow = true
        part.receiveShadow = true
      }
    })
    avatar.update({
      heading: spec.heading,
      pose: 'sit',
      seatY: spec.seatY,
      speed: 0,
      time: spec.id.length,
      delta: 0.016,
      reducedMotion: true,
    })
    scene.add(avatar.root)
    return { avatar, spec }
  })

  // 등불 주변의 작은 먼지·반딧불.
  const motes = addDustMotes(builder, 73, 46, '#ffd99a', 0.075, {
    x: [-2.2, 2.0],
    y: [0.45, 2.6],
    z: [-1.6, 3.6],
  })

  // 2.3m 황금 근접 링 — 노란 빛무리와 또렷한 테두리.
  const ringGroup = new Group()
  const ringGlowTexture = builder.addTexture(glowTexture('rgba(255,225,150,0.42)', 'rgba(255,208,120,0.16)', 'rgba(255,200,110,0)'))
  const ringDiscMaterial = builder.material(
    new MeshBasicMaterial({
      map: ringGlowTexture,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: false,
    }),
  )
  const ringDiscGeometry = builder.addGeometry(new PlaneGeometry(4.9, 4.9))
  ringDiscGeometry.rotateX(-Math.PI / 2)
  const ringDisc = new Mesh(ringDiscGeometry, ringDiscMaterial)
  ringDisc.position.y = 0.04
  const ringEdgeMaterial = builder.material(
    new MeshBasicMaterial({ color: '#ffe19a', transparent: true, opacity: 0.82, depthWrite: false, fog: false }),
  )
  const ringEdgeGeometry = builder.addGeometry(new RingGeometry(1.0, 1.035, 96))
  ringEdgeGeometry.rotateX(-Math.PI / 2)
  ringEdgeGeometry.scale(2.22, 1, 2.22)
  const ringEdge = new Mesh(ringEdgeGeometry, ringEdgeMaterial)
  ringEdge.position.y = 0.055
  const ringOuterMaterial = builder.material(
    new MeshBasicMaterial({ color: '#ffe6b0', transparent: true, opacity: 0.24, depthWrite: false, fog: false }),
  )
  const ringOuterGeometry = builder.addGeometry(new RingGeometry(1.0, 1.012, 96))
  ringOuterGeometry.rotateX(-Math.PI / 2)
  ringOuterGeometry.scale(2.52, 1, 2.52)
  const ringOuter = new Mesh(ringOuterGeometry, ringOuterMaterial)
  ringOuter.position.y = 0.05
  ringGroup.add(ringDisc, ringEdge, ringOuter)
  ringGroup.visible = false
  scene.add(ringGroup)

  // ── 조명 ───────────────────────────────────────────────────────────────
  const hemisphere = new HemisphereLight('#5b7ab8', '#2d2a24', 1.05)
  scene.add(hemisphere)
  const moonLight = new DirectionalLight('#b9ccff', 1.85)
  moonLight.position.set(5.5, 12, -4.5)
  moonLight.target.position.set(0, 0.4, -0.6)
  moonLight.castShadow = true
  moonLight.shadow.mapSize.set(1024, 1024)
  moonLight.shadow.camera.left = -9
  moonLight.shadow.camera.right = 9
  moonLight.shadow.camera.top = 9
  moonLight.shadow.camera.bottom = -7
  moonLight.shadow.camera.near = 1
  moonLight.shadow.camera.far = 36
  moonLight.shadow.bias = -0.0009
  moonLight.shadow.normalBias = 0.025
  scene.add(moonLight, moonLight.target)
  const warmFill = new DirectionalLight('#ffb876', 0.2)
  warmFill.position.set(-2.5, 3.5, 3.5)
  warmFill.target.position.set(-0.25, 0.6, 1.15)
  scene.add(warmFill, warmFill.target)

  return {
    addPlayer(avatar) {
      scene.add(avatar.root)
    },
    update(state, elapsed, dawn, reducedMotion) {
      const t = state.nowMs / 1000
      const flicker = reducedMotion
        ? 0
        : Math.sin(t * 11.3) * 0.08 + Math.sin(t * 23.7 + 1.2) * 0.05 + Math.sin(t * 5.1) * 0.04
      lampLight.intensity = 10 * (1 + flicker) * (1 + dawn * 0.25)
      lampLight.position.x = -0.2 + (reducedMotion ? 0 : Math.sin(t * 6.4) * 0.012)
      lamp.flame.scale.set(1 + flicker * 0.8, 1 + flicker * 1.3, 1 + flicker * 0.8)
      lamp.core.scale.copy(lamp.flame.scale)
      lamp.haloMaterial.opacity = 0.8 + flicker * 0.6
      lamp.halo.rotation.z = t * 0.12

      for (const tree of oliveTrees) {
        for (const leaf of tree.foliage) {
          leaf.mesh.position.y = leaf.baseY + (reducedMotion ? 0 : Math.sin(elapsed * 1.15 + leaf.phase) * 0.035)
          leaf.mesh.rotation.z = reducedMotion ? 0 : Math.sin(elapsed * 0.9 + leaf.phase) * 0.035
        }
      }

      doorRotation(doors, dawn * 1.18)
      beamMaterial.opacity = dawn * 0.1
      dawnLight.intensity = dawn * 46
      dawnFill.intensity = dawn * 15
      moonLight.intensity = 1.85 - dawn * 0.45
      hemisphere.intensity = 1.05 + dawn * 0.28
      hemisphere.color.setRGB(0.357 + dawn * 0.45, 0.478 + dawn * 0.34, 0.722 + dawn * 0.05)

      for (const sleeper of sleepers) {
        sleeper.avatar.update({
          heading: sleeper.spec.heading,
          pose: 'sit',
          seatY: sleeper.spec.seatY,
          speed: 0,
          time: t + sleeper.spec.z,
          delta: Math.max(0.001, Math.min(0.1, state.dt)),
          reducedMotion,
        })
      }

      const posAttr = motes.points.geometry.getAttribute('position') as { array: Float32Array; needsUpdate: boolean }
      if (!reducedMotion) {
        for (let i = 0; i < motes.phases.length; i++) {
          const phase = motes.phases[i] as number
          posAttr.array[i * 3] = (motes.base[i * 3] as number) + Math.sin(elapsed * 0.5 + phase) * 0.25
          posAttr.array[i * 3 + 1] = (motes.base[i * 3 + 1] as number) + Math.sin(elapsed * 0.7 + phase * 1.3) * 0.18
          posAttr.array[i * 3 + 2] = (motes.base[i * 3 + 2] as number) + Math.cos(elapsed * 0.4 + phase) * 0.2
        }
        posAttr.needsUpdate = true
      }
      motes.material.opacity = 0.55 + dawn * 0.25

      const ring = state.ring ?? null
      ringGroup.visible = Boolean(ring)
      if (ring) {
        ringGroup.position.set(ring.x, 0, ring.z)
        const pulse = reducedMotion ? 0 : Math.sin(elapsed * 2.1) * 0.16
        ringEdgeMaterial.opacity = 0.78 + pulse
        ringOuterMaterial.opacity = 0.26 + pulse * 0.5
        ringDiscMaterial.opacity = 0.34 + pulse
      }
    },
    dispose() {
      oliveTrees.forEach((tree) => tree.dispose())
      lamp.dispose()
      sleepers.forEach(({ avatar }) => avatar.dispose())
    },
  }
}

// ── ② 새벽의 빈 무덤 ───────────────────────────────────────────────────────

function buildTomb(builder: SceneBuilder): InternalScene {
  const scene = builder.scene

  // 새벽 하늘.
  addBackdrop(builder, [
    [0, '#141d3b'],
    [0.3, '#3d3f66'],
    [0.55, '#9a6c7a'],
    [0.72, '#e9a266'],
    [0.86, '#ffd390'],
    [1, '#ffe5b0'],
  ])
  const sunTexture = builder.addTexture(glowTexture('rgba(255,248,224,1)', 'rgba(255,214,140,0.55)'))
  const sunMaterial = builder.material(
    new MeshBasicMaterial({ map: sunTexture, transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false }),
  )
  const sun = new Mesh(builder.addGeometry(new PlaneGeometry(9.5, 9.5)), sunMaterial)
  sun.position.set(-3.9, 6.6, -21.2)
  sun.renderOrder = -8
  scene.add(sun)
  const sunCoreMaterial = builder.material(
    new MeshBasicMaterial({ color: '#fff6dc', fog: false, transparent: true, opacity: 0.95 }),
  )
  const sunCore = new Mesh(builder.addGeometry(new CircleGeometry(1.55, 32)), sunCoreMaterial)
  sunCore.position.set(-3.9, 6.6, -21)
  sunCore.renderOrder = -7
  scene.add(sunCore)

  // 동산 지면 — 새벽 햇살에 물든 흙과 풀.
  const groundTexture = builder.addTexture(
    groundNoiseTexture('#8e7a5c', ['#a8926d', '#756a4c', '#6f7a50', '#b29c75', '#5f6f47'], 420, 57, [7, 7]),
  )
  const groundMaterial = builder.material(
    new MeshStandardMaterial({ map: groundTexture, color: '#cfc3ab', roughness: 1, metalness: 0 }),
  )
  const groundGeometry = builder.addGeometry(new PlaneGeometry(46, 46))
  groundGeometry.rotateX(-Math.PI / 2)
  const ground = new Mesh(groundGeometry, groundMaterial)
  ground.receiveShadow = true
  scene.add(ground)

  const pathTex = builder.addTexture(pathTexture('#b7a17c', ['#d2bd97', '#8f7c5d', '#e0cda6', '#9c8a68'], 31))
  const pathMaterial = builder.material(
    new MeshStandardMaterial({
      map: pathTex,
      transparent: true,
      roughness: 1,
      metalness: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  )
  const pathGeometry = builder.addGeometry(new PlaneGeometry(2.55, 12.5))
  pathGeometry.rotateX(-Math.PI / 2)
  const path = new Mesh(pathGeometry, pathMaterial)
  path.position.set(0.08, 0.012, 0.4)
  path.receiveShadow = true
  scene.add(path)
  addPavingStones(builder, 43, '#b29d79')
  addGrassTufts(
    builder,
    47,
    '#6d7c4c',
    60,
    { minX: -5.4, maxX: 5.4, minZ: -3.8, maxZ: 5.9 },
    (x, z) => Math.hypot(x - 1.98, z + 3.95) < 1.1 || Math.abs(x) < 0.9,
  )
  addGrassTufts(
    builder,
    53,
    '#87905a',
    34,
    { minX: -5.8, maxX: 5.6, minZ: -3.9, maxZ: 5.6 },
    (x, z) => (Math.abs(x) < 1.1 && z > -0.5) || Math.hypot(x, z + 4) < 2.2,
  )

  // ── 무덤 어귀: 큰 돌 아치와 암반 ─────────────────────────────────────────
  const gateZ = -4.92
  const openingHalf = 1.12
  const springY = 1.95
  const pillarW = 1.0
  const pillarDepth = 1.15
  for (const side of [-1, 1] as const) {
    const px = side * (openingHalf + pillarW / 2 + 0.03)
    for (let row = 0; row < 5; row++) {
      addStoneBlock(
        builder,
        px + (row % 2 === 0 ? -0.03 : 0.025) * side,
        0.22 + row * 0.4,
        gateZ + (row % 2 === 0 ? 0.02 : -0.02),
        pillarW * (0.94 + ((row * 5) % 4) * 0.02),
        0.39,
        pillarDepth,
        { color: row % 2 === 0 ? '#d6c09b' : '#c9b28c', radius: 0.07 },
      )
    }
  }
  const archRadius = openingHalf + 0.3
  const archCount = 8
  for (let i = 0; i < archCount; i++) {
    const theta = ((i + 0.5) / archCount) * Math.PI
    addStoneBlock(
      builder,
      Math.cos(theta) * archRadius,
      springY + Math.sin(theta) * archRadius,
      gateZ,
      0.7,
      0.56,
      pillarDepth + 0.05,
      { rotationZ: theta - Math.PI / 2, color: i % 2 === 0 ? '#dcc6a0' : '#cdb690', radius: 0.07 },
    )
  }
  addStoneBlock(builder, 0, springY + archRadius + 0.5, gateZ, openingHalf * 2 + pillarW * 2 + 0.7, 0.5, pillarDepth + 0.04, {
    color: '#d4bd96',
    radius: 0.08,
  })

  // 암반 벽 — 아치 둘레를 채우는 커다란 바위들.
  const cliffRocks = [
    [-3.9, 1.0, -5.5, 1.75, 101, '#b49f7f'],
    [-3.2, 2.7, -5.5, 1.6, 103, '#c4ae8b'],
    [-5.3, 2.3, -5.8, 1.8, 107, '#a89373'],
    [-2.55, 4.0, -5.4, 1.5, 109, '#cbb490'],
    [-0.9, 4.5, -5.35, 1.45, 113, '#d5bf9b'],
    [0.85, 4.6, -5.35, 1.4, 127, '#cfb892'],
    [2.5, 4.05, -5.4, 1.55, 131, '#d7c19c'],
    [3.3, 2.65, -5.5, 1.7, 137, '#c9b28d'],
    [4.05, 0.95, -5.6, 1.75, 139, '#b9a381'],
    [5.3, 2.0, -5.9, 1.75, 149, '#b29c7c'],
    [3.2, 0.5, -5.05, 0.65, 151, '#c7b08b'],
    [-3.1, 0.45, -5.0, 0.62, 157, '#c2ab87'],
  ] as const
  for (const [x, y, z, radius, seed, color] of cliffRocks) {
    addRock(builder, x, y, z, radius, seed, { color, scale: [1.25, 0.92, 0.95] })
  }
  const backingMaterial = builder.material(new MeshStandardMaterial({ color: '#7f6c52', roughness: 1, metalness: 0 }))
  const backing = new Mesh(builder.addGeometry(new PlaneGeometry(18, 8)), backingMaterial)
  backing.position.set(0, 3.6, -6.6)
  scene.add(backing)

  // ── 무덤 내부 방(어두운 돌방) ────────────────────────────────────────────
  const innerMaterial = builder.material(
    new MeshStandardMaterial({ color: '#8f7a5e', roughness: 1, metalness: 0, side: BackSide }),
  )
  const innerRoom = new Mesh(builder.addGeometry(new BoxGeometry(2.44, 3.0, 2.05)), innerMaterial)
  innerRoom.position.set(0.05, 1.5, -5.72)
  innerRoom.receiveShadow = true
  scene.add(innerRoom)
  addStoneBlock(builder, 0.1, 0.27, -5.55, 1.82, 0.52, 0.84, { color: '#d8c7a6', radius: 0.07 })
  addStoneBlock(builder, 0.12, 0.55, -5.57, 1.9, 0.1, 0.9, { color: '#e3d3b1', radius: 0.04 })

  // 놓여 있던 천(세마포) — 겹겹이 접힌 흰 천과 선반 앞으로 흘러내린 자락.
  const linenMaterial = builder.material(
    new MeshStandardMaterial({
      color: '#f7f0e0',
      roughness: 0.82,
      metalness: 0,
      emissive: '#5a4a30',
      emissiveIntensity: 0.22,
    }),
  )
  const linenBottomGeometry = builder.addGeometry(new RoundedBoxGeometry(0.62, 0.11, 0.46, 3, 0.05))
  const linenTopGeometry = builder.addGeometry(new RoundedBoxGeometry(0.58, 0.1, 0.42, 3, 0.045))
  const linenFoldGeometry = builder.addGeometry(new RoundedBoxGeometry(0.16, 0.085, 0.42, 2, 0.035))
  const linenDrapeGeometry = builder.addGeometry(new RoundedBoxGeometry(0.42, 0.4, 0.06, 3, 0.03))
  const linenGroup = new Group()
  const linenBottom = new Mesh(linenBottomGeometry, linenMaterial)
  linenBottom.position.set(0, 0.085, 0)
  const linenTop = new Mesh(linenTopGeometry, linenMaterial)
  linenTop.position.set(0.01, 0.185, 0.01)
  const linenFold = new Mesh(linenFoldGeometry, linenMaterial)
  linenFold.position.set(-0.19, 0.14, 0.01)
  const linenDrape = new Mesh(linenDrapeGeometry, linenMaterial)
  linenDrape.position.set(0.02, -0.14, 0.26)
  linenDrape.rotation.x = 0.16
  linenBottom.castShadow = linenTop.castShadow = linenFold.castShadow = linenDrape.castShadow = true
  linenGroup.add(linenBottom, linenTop, linenFold, linenDrape)
  linenGroup.position.set(-0.38, 0.58, -5.5)
  linenGroup.rotation.y = 0.05
  scene.add(linenGroup)

  // 따로 개켜진 머리 수건.
  const napkinGeometry = builder.addGeometry(new RoundedBoxGeometry(0.3, 0.13, 0.3, 3, 0.05))
  const napkinTopGeometry = builder.addGeometry(new RoundedBoxGeometry(0.26, 0.1, 0.26, 3, 0.045))
  const napkinGroup = new Group()
  const napkinBottom = new Mesh(napkinGeometry, linenMaterial)
  napkinBottom.position.y = 0.08
  const napkinTop = new Mesh(napkinTopGeometry, linenMaterial)
  napkinTop.position.set(0.01, 0.18, 0.012)
  napkinTop.rotation.y = 0.18
  napkinBottom.castShadow = napkinTop.castShadow = true
  napkinGroup.add(napkinBottom, napkinTop)
  napkinGroup.position.set(0.58, 0.58, -5.5)
  scene.add(napkinGroup)

  // 굴려진 큰 돌 — 입구 오른쪽에 세워진 둥근 돌.
  const stoneMaterial = builder.material(
    new MeshStandardMaterial({ color: '#c9b492', roughness: 0.95, metalness: 0, flatShading: true }),
  )
  const rolledStoneGeometry = builder.addGeometry(new CylinderGeometry(1.02, 1.02, 0.6, 26, 1, false))
  rolledStoneGeometry.rotateX(Math.PI / 2)
  const rolledStone = new Mesh(rolledStoneGeometry, stoneMaterial)
  rolledStone.position.set(1.98, 1.0, -4.28)
  rolledStone.rotation.y = -0.24
  rolledStone.castShadow = true
  rolledStone.receiveShadow = true
  scene.add(rolledStone)
  const stoneHubMaterial = builder.material(
    new MeshStandardMaterial({ color: '#b39e7d', roughness: 1, metalness: 0, flatShading: true }),
  )
  const stoneHubGeometry = builder.addGeometry(new CylinderGeometry(0.3, 0.34, 0.64, 12))
  stoneHubGeometry.rotateX(Math.PI / 2)
  const stoneHub = new Mesh(stoneHubGeometry, stoneHubMaterial)
  stoneHub.position.copy(rolledStone.position)
  stoneHub.rotation.y = -0.24
  stoneHub.castShadow = false
  scene.add(stoneHub)

  addRock(builder, -1.75, 0.24, -4.2, 0.34, 163, { color: '#cdb792', scale: [1.2, 0.7, 1] })
  addRock(builder, 0.75, 0.18, -3.95, 0.26, 167, { color: '#c3ad8a', scale: [1.1, 0.66, 1] })
  addRock(builder, 2.9, 0.26, -3.55, 0.35, 173, { color: '#c6b08c', scale: [1.15, 0.7, 1] })

  // ── 동산의 감람나무와 감람 가지 ─────────────────────────────────────────
  const oliveTrees: OliveTree[] = []
  const treeSpecs: { x: number; z: number; scale: number; seed: number }[] = [
    { x: -3.1, z: 2.25, scale: 1.02, seed: 55 },
    { x: 3.25, z: 2.65, scale: 1.08, seed: 61 },
    { x: -4.35, z: -2.3, scale: 0.9, seed: 67 },
    { x: 4.5, z: -1.8, scale: 0.94, seed: 71 },
  ]
  for (const spec of treeSpecs) {
    const tree = createOliveTree(spec.seed, spec.scale, ['#5a7350', '#496345', '#6c855b'])
    tree.group.position.set(spec.x, 0, spec.z)
    tree.group.rotation.y = spec.seed * 1.3
    scene.add(tree.group)
    oliveTrees.push(tree)
  }
  const branchTree = createOliveTree(83, 1.05, ['#5c7651', '#4c6646', '#728b60'])
  branchTree.group.position.set(-3.35, 1.8, -3.85)
  branchTree.group.rotation.z = -0.72
  branchTree.group.rotation.y = 0.5
  scene.add(branchTree.group)
  oliveTrees.push(branchTree)
  const branchTreeRight = createOliveTree(89, 0.92, ['#59734f', '#486243', '#6f885d'])
  branchTreeRight.group.position.set(3.85, 1.7, -4.0)
  branchTreeRight.group.rotation.z = 0.78
  branchTreeRight.group.rotation.y = -0.55
  scene.add(branchTreeRight.group)
  oliveTrees.push(branchTreeRight)

  // ── 새벽 빛줄기와 먼지 ──────────────────────────────────────────────────
  const beamTexture = builder.addTexture(
    canvasTexture(64, 256, (ctx, w, h) => {
      const gradient = ctx.createLinearGradient(0, 0, 0, h)
      gradient.addColorStop(0, 'rgba(255,198,122,0.9)')
      gradient.addColorStop(0.55, 'rgba(255,178,100,0.45)')
      gradient.addColorStop(1, 'rgba(255,166,92,0)')
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'destination-in'
      const side = ctx.createLinearGradient(0, 0, w, 0)
      side.addColorStop(0, 'rgba(0,0,0,0)')
      side.addColorStop(0.5, 'rgba(0,0,0,1)')
      side.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = side
      ctx.fillRect(0, 0, w, h)
    }),
  )
  const beamSpecs = [
    { x: 0.35, y: 1.65, z: -4.95, w: 0.62, h: 3.5, rotZ: 0.52, rotY: 0.08, opacity: 0.46 },
    { x: -0.35, y: 1.5, z: -5.15, w: 0.44, h: 3.1, rotZ: 0.44, rotY: -0.06, opacity: 0.32 },
    { x: 0.05, y: 1.35, z: -4.55, w: 0.9, h: 3.9, rotZ: 0.56, rotY: 0.02, opacity: 0.24 },
  ]
  const beams = beamSpecs.map((spec) => {
    const material = builder.material(
      new MeshBasicMaterial({
        map: beamTexture,
        transparent: true,
        opacity: spec.opacity,
        depthWrite: false,
        fog: false,
        side: DoubleSide,
      }),
    )
    const beam = new Mesh(builder.addGeometry(new PlaneGeometry(spec.w, spec.h)), material)
    beam.position.set(spec.x, spec.y, spec.z)
    beam.rotation.z = spec.rotZ
    beam.rotation.y = spec.rotY
    scene.add(beam)
    return { beam, spec }
  })
  const motes = addDustMotes(builder, 97, 64, '#ffe6ae', 0.085, {
    x: [-0.9, 1.0],
    y: [0.45, 2.55],
    z: [-5.3, -4.3],
  })
  const frontMotes = addDustMotes(builder, 99, 30, '#ffe3a8', 0.07, {
    x: [-2.0, 2.0],
    y: [0.5, 2.4],
    z: [-4.2, -2.2],
  })

  // ── 조명 ───────────────────────────────────────────────────────────────
  const hemisphere = new HemisphereLight('#ffd9aa', '#584b3a', 1.0)
  scene.add(hemisphere)
  const sunLight = new DirectionalLight('#ffd4a0', 2.35)
  sunLight.position.set(-7, 8, 2.5)
  sunLight.target.position.set(0.1, 0.4, -4.4)
  // 새벽 동산의 햇살은 mockup처럼 부드러운 확산광으로 둔다 — 거친 그림자 지도 대신
  // 빛줄기 · 먼지 · 캐릭터 발밑 그림자로 입체감을 낸다(정적 베이크는 겟세마네 달빛이 담당).
  sunLight.castShadow = false
  scene.add(sunLight, sunLight.target)
  const interiorLight = new PointLight('#ffd08e', 7, 7.5, 2)
  interiorLight.position.set(0.08, 1.85, -5.45)
  scene.add(interiorLight)
  const beamSpot = new SpotLight('#ffe0a6', 42, 22, 0.55, 0.75, 2)
  beamSpot.position.set(-3.6, 5.4, -0.2)
  beamSpot.target.position.set(0.1, 0.7, -5.4)
  scene.add(beamSpot, beamSpot.target)
  const rimLight = new DirectionalLight('#fff0d0', 0.5)
  rimLight.position.set(2, 4, 6)
  rimLight.target.position.set(0, 1, -4)
  scene.add(rimLight, rimLight.target)

  return {
    addPlayer(avatar) {
      scene.add(avatar.root)
    },
    update(state, elapsed, solvedProgress, reducedMotion) {
      sunLight.intensity = 2.35 + solvedProgress * 1.15
      sunMaterial.opacity = 0.85 + solvedProgress * 0.15
      interiorLight.intensity = 7 + solvedProgress * 18
      beamSpot.intensity = 42 + solvedProgress * 26
      hemisphere.intensity = 1.0 + solvedProgress * 0.32
      rimLight.intensity = 0.5 + solvedProgress * 0.3
      for (const [index, entry] of beams.entries()) {
        const material = entry.beam.material as MeshBasicMaterial
        material.opacity =
          entry.spec.opacity *
          (0.9 + solvedProgress * 0.5) *
          (reducedMotion ? 1 : 0.9 + Math.sin(elapsed * 0.8 + index) * 0.1)
      }
      linenMaterial.emissiveIntensity = 0.22 + solvedProgress * 0.22

      for (const tree of oliveTrees) {
        for (const leaf of tree.foliage) {
          leaf.mesh.position.y = leaf.baseY + (reducedMotion ? 0 : Math.sin(elapsed * 1.05 + leaf.phase) * 0.03)
          leaf.mesh.rotation.z = reducedMotion ? 0 : Math.sin(elapsed * 0.85 + leaf.phase) * 0.03
        }
      }

      for (const dust of [motes, frontMotes]) {
        const attr = dust.points.geometry.getAttribute('position') as { array: Float32Array; needsUpdate: boolean }
        if (!reducedMotion) {
          for (let i = 0; i < dust.phases.length; i++) {
            const phase = dust.phases[i] as number
            attr.array[i * 3] = (dust.base[i * 3] as number) + Math.sin(elapsed * 0.42 + phase) * 0.16
            attr.array[i * 3 + 1] =
              (dust.base[i * 3 + 1] as number) +
              Math.sin(elapsed * 0.55 + phase * 1.4) * 0.14 -
              ((elapsed * 0.04 + phase) % 0.3) * 0.3
            attr.array[i * 3 + 2] = (dust.base[i * 3 + 2] as number) + Math.cos(elapsed * 0.36 + phase) * 0.12
          }
          attr.needsUpdate = true
        }
        dust.material.opacity = 0.55 + solvedProgress * 0.3
      }
    },
    dispose() {
      oliveTrees.forEach((tree) => tree.dispose())
    },
  }
}

// ── ③ 갈릴리 해변 ─────────────────────────────────────────────────────────

/** 배 외판을 따라 흐르는 나무결 텍스처. */
function woodPlankTexture() {
  const random = rng(211)
  return canvasTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#9a7445'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 80; i++) {
      ctx.globalAlpha = 0.07 + random() * 0.16
      ctx.fillStyle = random() > 0.5 ? '#c79d63' : '#6f5028'
      const x = random() * w
      const y = random() * h
      ctx.fillRect(x, y, 18 + random() * 90, 1 + random() * 2)
    }
    ctx.globalAlpha = 1
    ctx.strokeStyle = 'rgba(78, 54, 26, 0.55)'
    ctx.lineWidth = 3
    for (let row = 1; row < 5; row++) {
      const y = (row / 5) * h + (random() - 0.5) * 3
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(w, y + (random() - 0.5) * 2)
      ctx.stroke()
    }
  })
}

/** 1세기 갈릴리 목선의 반달형 외판 — 길이 방향으로 단면을 늘어뜨려 만든다. */
function makeBoatHullGeometry(length: number, width: number, height: number, stations = 18, sides = 8) {
  const cols = stations + 1
  const rows = sides + 1
  const positions = new Float32Array(cols * rows * 3)
  const uvs = new Float32Array(cols * rows * 2)
  const indices: number[] = []
  const halfLength = length / 2
  const halfWidth = width / 2
  for (let i = 0; i < cols; i++) {
    const t = (i / stations) * 2 - 1
    const taper = Math.max(0.07, Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 2.3)), 0.62))
    const w = halfWidth * taper
    const sheer = height * 0.42 * Math.pow(Math.abs(t), 2.6)
    for (let j = 0; j < rows; j++) {
      const u = (j / sides) * 2 - 1
      const k = (i * rows + j) * 3
      positions[k] = t * halfLength
      positions[k + 1] = height * (0.14 + 0.86 * Math.pow(Math.abs(u), 1.9)) + sheer
      positions[k + 2] = w * u
      const uv = (i * rows + j) * 2
      uvs[uv] = (t + 1) / 2
      uvs[uv + 1] = (u + 1) / 2
    }
  }
  for (let i = 0; i < stations; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * rows + j
      const b = a + 1
      const c = (i + 1) * rows + j
      const d = c + 1
      indices.push(a, c, b, b, c, d)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

/** 배의 위 가장자리를 따라 도는 둥근 목재 테두리 곡선. */
function makeBoatRimCurve(length: number, width: number, height: number, steps = 16) {
  const points: Vector3[] = []
  const halfLength = length / 2
  const halfWidth = width / 2
  const rim = (t: number, side: number) => {
    const taper = Math.max(0.07, Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 2.3)), 0.62))
    const sheer = height * 0.42 * Math.pow(Math.abs(t), 2.6)
    return new Vector3(t * halfLength, height + sheer + 0.012, halfWidth * taper * side)
  }
  for (let i = 0; i <= steps; i++) points.push(rim(-1 + (2 * i) / steps, 1))
  for (let i = steps; i >= 0; i--) points.push(rim(-1 + (2 * i) / steps, -1))
  return new CatmullRomCurve3(points, true, 'centripetal', 0.5)
}

/** 클리어 뒤 해변 너머로 열리는 빛의 길 텍스처. */
function pathLightTexture() {
  return canvasTexture(128, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h)
    const along = ctx.createLinearGradient(0, 0, 0, h)
    along.addColorStop(0, 'rgba(255, 226, 160, 0.12)')
    along.addColorStop(0.42, 'rgba(255, 226, 158, 0.58)')
    along.addColorStop(0.82, 'rgba(255, 242, 204, 0.96)')
    along.addColorStop(1, 'rgba(255, 232, 170, 0.62)')
    ctx.fillStyle = along
    ctx.fillRect(0, 0, w, h)
    const random = rng(353)
    for (let i = 0; i < 26; i++) {
      ctx.globalAlpha = 0.12 + random() * 0.22
      ctx.fillStyle = '#fff8e2'
      ctx.fillRect(random() * w, random() * h, 8 + random() * 34, 1 + random() * 2.4)
    }
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'destination-in'
    const edge = ctx.createLinearGradient(0, 0, w, 0)
    edge.addColorStop(0, 'rgba(0,0,0,0)')
    edge.addColorStop(0.24, 'rgba(0,0,0,0.95)')
    edge.addColorStop(0.76, 'rgba(0,0,0,0.95)')
    edge.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = edge
    ctx.fillRect(0, 0, w, h)
    ctx.globalCompositeOperation = 'destination-out'
    const ends = ctx.createLinearGradient(0, 0, 0, h)
    ends.addColorStop(0, 'rgba(0,0,0,1)')
    ends.addColorStop(0.16, 'rgba(0,0,0,0)')
    ends.addColorStop(0.86, 'rgba(0,0,0,0)')
    ends.addColorStop(1, 'rgba(0,0,0,1)')
    ctx.fillStyle = ends
    ctx.fillRect(0, 0, w, h)
    ctx.globalCompositeOperation = 'source-over'
  })
}

/** 2.3m 황금 근접 링 (겟세마네와 같은 모양). */
function createProximityRing(builder: SceneBuilder) {
  const group = new Group()
  const glowTex = builder.addTexture(
    glowTexture('rgba(255,225,150,0.42)', 'rgba(255,208,120,0.16)', 'rgba(255,200,110,0)'),
  )
  const discMaterial = builder.material(
    new MeshBasicMaterial({
      map: glowTex,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: false,
    }),
  )
  const discGeometry = builder.addGeometry(new PlaneGeometry(4.9, 4.9))
  discGeometry.rotateX(-Math.PI / 2)
  const disc = new Mesh(discGeometry, discMaterial)
  disc.position.y = 0.04
  const edgeMaterial = builder.material(
    new MeshBasicMaterial({ color: '#ffe19a', transparent: true, opacity: 0.82, depthWrite: false, fog: false }),
  )
  const edgeGeometry = builder.addGeometry(new RingGeometry(1.0, 1.035, 96))
  edgeGeometry.rotateX(-Math.PI / 2)
  edgeGeometry.scale(2.22, 1, 2.22)
  const edge = new Mesh(edgeGeometry, edgeMaterial)
  edge.position.y = 0.055
  const outerMaterial = builder.material(
    new MeshBasicMaterial({ color: '#ffe6b0', transparent: true, opacity: 0.24, depthWrite: false, fog: false }),
  )
  const outerGeometry = builder.addGeometry(new RingGeometry(1.0, 1.012, 96))
  outerGeometry.rotateX(-Math.PI / 2)
  outerGeometry.scale(2.52, 1, 2.52)
  const outer = new Mesh(outerGeometry, outerMaterial)
  outer.position.y = 0.05
  group.add(disc, edge, outer)
  group.visible = false
  return { group, discMaterial, edgeMaterial, outerMaterial }
}

/** 물가 모래톱에 자란 갈대 무더기. */
function addReeds(
  builder: SceneBuilder,
  clumps: readonly { x: number; z: number; count: number; seed: number; height: number }[],
) {
  const total = clumps.reduce((sum, clump) => sum + clump.count, 0)
  if (total <= 0) return
  const stalkGeometry = builder.addGeometry(new ConeGeometry(0.028, 1, 5))
  const stalkMaterial = builder.material(
    new MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, metalness: 0, flatShading: true }),
  )
  const headGeometry = builder.addGeometry(new CylinderGeometry(0.036, 0.05, 0.34, 6))
  const headMaterial = builder.material(new MeshStandardMaterial({ color: '#7d5a36', roughness: 0.9, metalness: 0 }))
  const stalks = new InstancedMesh(stalkGeometry, stalkMaterial, total)
  const heads = new InstancedMesh(headGeometry, headMaterial, total)
  const dummy = new Object3D()
  let index = 0
  for (const clump of clumps) {
    const random = rng(clump.seed)
    for (let i = 0; i < clump.count; i++) {
      const angle = random() * Math.PI * 2
      const radius = Math.sqrt(random()) * 0.52
      const x = clump.x + Math.cos(angle) * radius
      const z = clump.z + Math.sin(angle) * radius * 0.55
      const stalkHeight = clump.height * (0.66 + random() * 0.52)
      const leanX = (random() - 0.5) * 0.22
      const leanZ = (random() - 0.5) * 0.18
      const yaw = random() * Math.PI
      dummy.position.set(x, stalkHeight / 2 + 0.02, z)
      dummy.rotation.set(leanX, yaw, leanZ)
      dummy.scale.set(0.9 + random() * 0.5, stalkHeight, 0.9 + random() * 0.5)
      dummy.updateMatrix()
      stalks.setMatrixAt(index, dummy.matrix.clone())
      const color = new Color()
        .setStyle(random() > 0.5 ? '#8a9a58' : '#6f8448')
        .offsetHSL((random() - 0.5) * 0.03, (random() - 0.5) * 0.06, (random() - 0.5) * 0.06)
      stalks.setColorAt(index, color)
      dummy.position.set(x + Math.sin(leanZ) * stalkHeight * 0.9, stalkHeight + 0.1, z - Math.sin(leanX) * stalkHeight * 0.9)
      dummy.scale.set(1, 0.8 + random() * 0.5, 1)
      dummy.updateMatrix()
      heads.setMatrixAt(index, dummy.matrix.clone())
      index++
    }
  }
  stalks.instanceMatrix.needsUpdate = true
  if (stalks.instanceColor) stalks.instanceColor.needsUpdate = true
  heads.instanceMatrix.needsUpdate = true
  stalks.castShadow = false
  heads.castShadow = false
  builder.scene.add(stalks, heads)
}

function buildGalilee(builder: SceneBuilder): InternalScene {
  const scene = builder.scene
  const SUN_X = 1.6
  const SUN_Y = 5.4
  const SUN_Z = -26

  // ── 하늘: 짙은 청남색에서 복숭아·금빛 수평선으로 번지는 새벽 ──────────
  addBackdrop(builder, [
    [0, '#0f2244'],
    [0.3, '#2a4f80'],
    [0.52, '#5d7fa6'],
    [0.64, '#b68f92'],
    [0.715, '#f0a978'],
    [0.775, '#ffcf8a'],
    [0.88, '#ffd9a2'],
    [1, '#ffcc8c'],
  ])

  // 먼 갈릴리 구릉지 실루엣.
  const hillsTexture = builder.addTexture(
    canvasTexture(512, 256, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h)
      const hill = (fill: string, peaks: readonly [number, number][]) => {
        ctx.fillStyle = fill
        ctx.beginPath()
        ctx.moveTo(0, h)
        ctx.lineTo(0, peaks[0]![1] * h)
        for (let i = 1; i < peaks.length; i++) {
          const [px, py] = peaks[i]!
          const [prevX, prevY] = peaks[i - 1]!
          const cx = ((prevX + px) / 2) * w
          const cy = Math.min(prevY, py) * h - 6
          ctx.quadraticCurveTo(cx, cy, px * w, py * h)
        }
        ctx.lineTo(w, h)
        ctx.closePath()
        ctx.fill()
      }
      hill('rgba(216, 150, 132, 0.85)', [
        [0, 0.66],
        [0.1, 0.6],
        [0.22, 0.645],
        [0.34, 0.575],
        [0.47, 0.635],
        [0.6, 0.59],
        [0.73, 0.65],
        [0.86, 0.6],
        [1, 0.655],
      ])
      hill('rgba(176, 116, 106, 0.9)', [
        [0, 0.71],
        [0.08, 0.675],
        [0.2, 0.705],
        [0.3, 0.66],
        [0.44, 0.72],
        [0.58, 0.675],
        [0.7, 0.7],
        [0.82, 0.665],
        [0.93, 0.7],
        [1, 0.68],
      ])
    }),
  )
  const hillsMaterial = builder.material(
    new MeshBasicMaterial({ map: hillsTexture, transparent: true, depthWrite: false, fog: false }),
  )
  const hills = new Mesh(builder.addGeometry(new PlaneGeometry(130, 18)), hillsMaterial)
  hills.position.set(0, 2.6, -41)
  hills.renderOrder = -9
  scene.add(hills)

  // 새벽 구름 — 복숭아빛으로 물든 띠구름.
  const cloudTexture = builder.addTexture(
    canvasTexture(512, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h)
      const random = rng(223)
      const tones = ['rgba(255, 224, 190, 0.85)', 'rgba(255, 200, 170, 0.7)', 'rgba(236, 190, 190, 0.6)']
      for (let i = 0; i < 26; i++) {
        const cx = w * (0.12 + random() * 0.76)
        const cy = h * (0.35 + random() * 0.36)
        const rx = 26 + random() * 58
        const ry = 7 + random() * 12
        const tone = tones[Math.floor(random() * tones.length)] as string
        const gradient = ctx.createRadialGradient(cx, cy, 1, cx, cy, rx)
        gradient.addColorStop(0, tone)
        gradient.addColorStop(1, 'rgba(255, 210, 180, 0)')
        ctx.fillStyle = gradient
        ctx.save()
        ctx.translate(cx, cy)
        ctx.scale(1, ry / rx)
        ctx.translate(-cx, -cy)
        ctx.beginPath()
        ctx.arc(cx, cy, rx, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }
    }),
  )
  const cloudSpecs = [
    { x: -12, y: 10.6, z: -34, w: 34, h: 8.5, opacity: 0.78 },
    { x: 13, y: 8.8, z: -33, w: 26, h: 6.5, opacity: 0.66 },
    { x: -1.5, y: 13.2, z: -36, w: 30, h: 7, opacity: 0.5 },
  ]
  for (const spec of cloudSpecs) {
    const material = builder.material(
      new MeshBasicMaterial({ map: cloudTexture, transparent: true, depthWrite: false, opacity: spec.opacity, fog: false }),
    )
    const cloud = new Mesh(builder.addGeometry(new PlaneGeometry(spec.w, spec.h)), material)
    cloud.position.set(spec.x, spec.y, spec.z)
    cloud.renderOrder = -8
    scene.add(cloud)
  }

  // 떠오르는 해 — 넓은 노을 후광 · 밝은 햇살 · 해 코어.
  const sunGroup = new Group()
  sunGroup.position.set(SUN_X, SUN_Y, SUN_Z)
  const sunHaloMat = builder.material(
    new MeshBasicMaterial({
      map: builder.addTexture(glowTexture('rgba(255, 190, 120, 0.5)', 'rgba(255, 146, 96, 0.12)')),
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: false,
      opacity: 0.55,
    }),
  )
  const sunHalo = new Mesh(builder.addGeometry(new PlaneGeometry(34, 34)), sunHaloMat)
  sunHalo.position.z = -0.3
  sunHalo.renderOrder = -9
  const sunGlowMat = builder.material(
    new MeshBasicMaterial({
      map: builder.addTexture(glowTexture('rgba(255, 240, 196, 0.96)', 'rgba(255, 186, 104, 0.5)')),
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: false,
      opacity: 0.85,
    }),
  )
  const sunGlow = new Mesh(builder.addGeometry(new PlaneGeometry(15, 15)), sunGlowMat)
  sunGlow.position.z = -0.2
  sunGlow.renderOrder = -8
  const sunCoreTexture = builder.addTexture(
    canvasTexture(128, 128, (ctx, w, h) => {
      const gradient = ctx.createRadialGradient(w * 0.5, h * 0.46, 2, w / 2, h / 2, w / 2)
      gradient.addColorStop(0, '#fffbe9')
      gradient.addColorStop(0.55, '#fff0c2')
      gradient.addColorStop(0.86, '#ffd985')
      gradient.addColorStop(1, '#ffc469')
      ctx.fillStyle = gradient
      ctx.beginPath()
      ctx.arc(w / 2, h / 2, w / 2 - 1, 0, Math.PI * 2)
      ctx.fill()
    }),
  )
  const sunCoreMat = builder.material(
    new MeshBasicMaterial({ map: sunCoreTexture, fog: false, transparent: true, opacity: 0.96 }),
  )
  const sunCore = new Mesh(builder.addGeometry(new CircleGeometry(1.75, 40)), sunCoreMat)
  sunCore.renderOrder = -7
  sunGroup.add(sunHalo, sunGlow, sunCore)
  scene.add(sunGroup)

  // 클리어 때 피어나는 아침 햇살 광선 — 해에서 사방으로 부드럽게 퍼진다.
  const sunRaysTexture = builder.addTexture(
    canvasTexture(256, 256, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h)
      const random = rng(367)
      for (let i = 0; i < 16; i++) {
        const angle = (i / 16) * Math.PI * 2 + random() * 0.18
        const length = 78 + random() * 48
        const halfWidth = 0.035 + random() * 0.045
        const g = ctx.createRadialGradient(w / 2, h / 2, 8, w / 2, h / 2, length)
        g.addColorStop(0, 'rgba(255, 240, 200, 0.55)')
        g.addColorStop(0.55, 'rgba(255, 216, 150, 0.22)')
        g.addColorStop(1, 'rgba(255, 210, 140, 0)')
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.moveTo(w / 2, h / 2)
        ctx.lineTo(w / 2 + Math.cos(angle - halfWidth) * length, h / 2 + Math.sin(angle - halfWidth) * length)
        ctx.lineTo(w / 2 + Math.cos(angle + halfWidth) * length, h / 2 + Math.sin(angle + halfWidth) * length)
        ctx.closePath()
        ctx.fill()
      }
      // 해 코어는 광선으로 가리지 않는다.
      ctx.globalCompositeOperation = 'destination-out'
      const hole = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, 40)
      hole.addColorStop(0, 'rgba(0,0,0,1)')
      hole.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = hole
      ctx.fillRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'source-over'
    }),
  )
  const sunRaysMat = builder.material(
    new MeshBasicMaterial({
      map: sunRaysTexture,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: false,
      opacity: 0,
    }),
  )
  const sunRays = new Mesh(builder.addGeometry(new PlaneGeometry(30, 30)), sunRaysMat)
  sunRays.position.set(SUN_X, SUN_Y, SUN_Z + 0.6)
  sunRays.renderOrder = -6
  scene.add(sunRays)

  // ── 갈릴리 호수 — 잔물결 텍스처가 천천히 흐른다 ────────────────────────
  const waterTile = builder.addTexture(
    canvasTexture(
      256,
      256,
      (ctx, w, h) => {
        const random = rng(311)
        ctx.fillStyle = '#4f88a8'
        ctx.fillRect(0, 0, w, h)
        for (let i = 0; i < 170; i++) {
          ctx.globalAlpha = 0.05 + random() * 0.14
          ctx.fillStyle = random() > 0.42 ? '#c6e4ee' : '#2a5f80'
          const x = random() * w
          const y = random() * h
          const rx = 8 + random() * 40
          const ry = 0.8 + random() * 1.5
          ctx.beginPath()
          ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.globalAlpha = 1
      },
      { repeat: [9, 7] },
    ),
  )
  const waterMaterial = builder.material(
    new MeshStandardMaterial({ map: waterTile, color: '#e2eef2', roughness: 0.34, metalness: 0.14 }),
  )
  const waterGeometry = builder.addGeometry(new PlaneGeometry(150, 76))
  waterGeometry.rotateX(-Math.PI / 2)
  const water = new Mesh(waterGeometry, waterMaterial)
  water.position.set(0, -0.06, -40)
  scene.add(water)

  // 수평선 근처의 따뜻한 반사.
  const horizonGlowTexture = builder.addTexture(
    canvasTexture(8, 128, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h)
      g.addColorStop(0, 'rgba(255, 198, 132, 0.72)')
      g.addColorStop(0.35, 'rgba(255, 196, 130, 0.34)')
      g.addColorStop(1, 'rgba(255, 190, 124, 0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, w, h)
    }),
  )
  const horizonGlowMat = builder.material(
    new MeshBasicMaterial({ map: horizonGlowTexture, transparent: true, depthWrite: false, fog: false, opacity: 0.85 }),
  )
  const horizonGlowGeometry = builder.addGeometry(new PlaneGeometry(150, 30))
  horizonGlowGeometry.rotateX(-Math.PI / 2)
  const horizonGlow = new Mesh(horizonGlowGeometry, horizonGlowMat)
  horizonGlow.position.set(0, -0.045, -18.5)
  scene.add(horizonGlow)

  // 해 아래로 길게 번지는 황금빛 물결 반사.
  const sunColumnTexture = builder.addTexture(
    canvasTexture(
      64,
      256,
      (ctx, w, h) => {
        const random = rng(331)
        ctx.clearRect(0, 0, w, h)
        for (let i = 0; i < 150; i++) {
          const y = random() * h
          const cx = w / 2 + (random() - 0.5) * w * 0.62
          const half = 2.5 + random() * 9
          const alpha = 0.16 + random() * 0.5
          const g = ctx.createLinearGradient(cx - half, 0, cx + half, 0)
          g.addColorStop(0, 'rgba(255, 205, 130, 0)')
          g.addColorStop(0.5, `rgba(255, 232, 178, ${alpha.toFixed(3)})`)
          g.addColorStop(1, 'rgba(255, 205, 130, 0)')
          ctx.fillStyle = g
          ctx.fillRect(cx - half, y, half * 2, 1.2 + random() * 2.4)
        }
        // 좌우 가장자리를 부드럽게 지워 직사각형 경계가 보이지 않게 한다.
        ctx.globalCompositeOperation = 'destination-in'
        const edge = ctx.createLinearGradient(0, 0, w, 0)
        edge.addColorStop(0, 'rgba(0,0,0,0)')
        edge.addColorStop(0.3, 'rgba(0,0,0,1)')
        edge.addColorStop(0.7, 'rgba(0,0,0,1)')
        edge.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = edge
        ctx.fillRect(0, 0, w, h)
        ctx.globalCompositeOperation = 'source-over'
      },
      { repeat: [1, 1.6] },
    ),
  )
  const sunColumnMat = builder.material(
    new MeshBasicMaterial({
      map: sunColumnTexture,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: false,
      opacity: 0.34,
    }),
  )
  const sunColumnGeometry = builder.addGeometry(new PlaneGeometry(7.5, 30))
  sunColumnGeometry.rotateX(-Math.PI / 2)
  const sunColumn = new Mesh(sunColumnGeometry, sunColumnMat)
  sunColumn.position.set(SUN_X, -0.04, -17.5)
  sunColumn.renderOrder = 1
  scene.add(sunColumn)

  // ── 모래 해변 ───────────────────────────────────────────────────────────
  const sandTexture = builder.addTexture(
    groundNoiseTexture('#d9bd90', ['#e8cfa3', '#cbab7c', '#bd9c6d', '#ecd6ac', '#d2b183'], 520, 19, [8, 8]),
  )
  const sandMaterial = builder.material(
    new MeshStandardMaterial({ map: sandTexture, color: '#fbf1de', roughness: 1, metalness: 0 }),
  )
  const sandGeometry = builder.addGeometry(new PlaneGeometry(50, 27))
  sandGeometry.rotateX(-Math.PI / 2)
  const sand = new Mesh(sandGeometry, sandMaterial)
  sand.position.set(0, 0, 10.6)
  sand.receiveShadow = true
  scene.add(sand)

  // 물에 젖은 모래톱.
  const wetSandTexture = builder.addTexture(
    canvasTexture(16, 128, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h)
      g.addColorStop(0, 'rgba(150, 118, 82, 0.92)')
      g.addColorStop(0.55, 'rgba(172, 138, 98, 0.5)')
      g.addColorStop(1, 'rgba(190, 160, 118, 0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, w, h)
    }),
  )
  const wetSandMaterial = builder.material(
    new MeshStandardMaterial({ map: wetSandTexture, transparent: true, roughness: 0.35, metalness: 0.08, depthWrite: false }),
  )
  const wetSandGeometry = builder.addGeometry(new PlaneGeometry(50, 2.6))
  wetSandGeometry.rotateX(-Math.PI / 2)
  const wetSand = new Mesh(wetSandGeometry, wetSandMaterial)
  wetSand.position.set(0, 0.008, -1.55)
  wetSand.receiveShadow = true
  scene.add(wetSand)

  // 잔잔히 밀려오는 물결 가장자리와 포말.
  const waterEdgeTexture = builder.addTexture(
    canvasTexture(16, 64, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h)
      g.addColorStop(0, 'rgba(150, 200, 216, 0.62)')
      g.addColorStop(1, 'rgba(170, 214, 226, 0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, w, h)
    }),
  )
  const waterEdgeMaterial = builder.material(
    new MeshBasicMaterial({ map: waterEdgeTexture, transparent: true, depthWrite: false, opacity: 0.34, fog: false }),
  )
  const waterEdgeGeometry = builder.addGeometry(new PlaneGeometry(50, 1.5))
  waterEdgeGeometry.rotateX(-Math.PI / 2)
  const waterEdge = new Mesh(waterEdgeGeometry, waterEdgeMaterial)
  waterEdge.position.set(0, 0.014, -2.6)
  waterEdge.renderOrder = 1
  scene.add(waterEdge)

  const foamTexture = builder.addTexture(
    canvasTexture(
      256,
      32,
      (ctx, w, h) => {
        const random = rng(347)
        ctx.clearRect(0, 0, w, h)
        for (let i = 0; i < 90; i++) {
          const x = random() * w
          const y = h * (0.3 + random() * 0.45)
          const rx = 6 + random() * 22
          const ry = 1.2 + random() * 2.6
          ctx.globalAlpha = 0.15 + random() * 0.4
          ctx.fillStyle = '#fff7e6'
          ctx.beginPath()
          ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.globalAlpha = 1
      },
      { repeat: [4, 1] },
    ),
  )
  const foamMaterial = builder.material(
    new MeshBasicMaterial({ map: foamTexture, transparent: true, depthWrite: false, opacity: 0.5, fog: false }),
  )
  const foamGeometry = builder.addGeometry(new PlaneGeometry(50, 0.7))
  foamGeometry.rotateX(-Math.PI / 2)
  const foam = new Mesh(foamGeometry, foamMaterial)
  foam.position.set(0, 0.02, -2.82)
  foam.renderOrder = 1
  scene.add(foam)

  // 해변을 흩뿌린 작은 조약돌.
  {
    const random = rng(359)
    const count = 44
    const pebbleGeometry = builder.addGeometry(new IcosahedronGeometry(1, 0))
    const pebbleMaterial = builder.material(
      new MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, metalness: 0, flatShading: true }),
    )
    const pebbles = new InstancedMesh(pebbleGeometry, pebbleMaterial, count)
    const dummy = new Object3D()
    const palette = ['#c9b28d', '#b29c7c', '#d8c4a0', '#9f8c70']
    for (let i = 0; i < count; i++) {
      const x = -4.6 + random() * 9.2
      const z = -2.4 + random() * 8.8
      const r = 0.045 + random() * 0.085
      dummy.position.set(x, r * 0.5, z)
      dummy.rotation.set(random() * 0.4, random() * Math.PI, random() * 0.4)
      dummy.scale.set(r * (1 + random() * 0.5), r * (0.5 + random() * 0.3), r * (0.9 + random() * 0.4))
      dummy.updateMatrix()
      pebbles.setMatrixAt(i, dummy.matrix.clone())
      pebbles.setColorAt(i, new Color(palette[Math.floor(random() * palette.length)] as string))
    }
    pebbles.instanceMatrix.needsUpdate = true
    if (pebbles.instanceColor) pebbles.instanceColor.needsUpdate = true
    pebbles.castShadow = false
    pebbles.receiveShadow = true
    scene.add(pebbles)
  }

  // ── 감람나무 · 갈대 · 바위 ─────────────────────────────────────────────
  const oliveTrees: OliveTree[] = []
  const treeSpecs: { x: number; z: number; scale: number; seed: number }[] = [
    { x: -3.95, z: 4.7, scale: 1.14, seed: 105 },
    { x: 5.9, z: 1.4, scale: 0.85, seed: 111 },
    { x: -4.2, z: -1.1, scale: 0.82, seed: 117 },
  ]
  for (const spec of treeSpecs) {
    const tree = createOliveTree(spec.seed, spec.scale, ['#70885a', '#5f784d', '#82996a'])
    tree.group.position.set(spec.x, 0, spec.z)
    tree.group.rotation.y = spec.seed * 0.9
    scene.add(tree.group)
    oliveTrees.push(tree)
  }

  addReeds(builder, [
    { x: -4.35, z: -2.2, count: 16, seed: 401, height: 1.9 },
    { x: -3.6, z: -2.55, count: 10, seed: 409, height: 1.6 },
    { x: 4.35, z: -2.25, count: 15, seed: 419, height: 1.85 },
    { x: 4.45, z: -0.6, count: 9, seed: 431, height: 1.5 },
  ])

  for (const [x, y, z, radius, seed, color, sx, sy, sz] of [
    [-1.9, 0.18, -2.35, 0.26, 121, '#b6a488', 1.15, 0.7, 1],
    [0.55, 0.22, -2.5, 0.32, 127, '#ad9a7f', 1.2, 0.72, 1],
    [3.75, 0.25, -2.1, 0.4, 131, '#b3a186', 1.18, 0.7, 1],
    [-3.6, 0.3, -1.3, 0.45, 137, '#ab9a80', 1.15, 0.72, 1],
    [4.25, 0.3, 0.9, 0.5, 139, '#b5a48a', 1.15, 0.7, 1],
    [-1.35, 0.2, 3.9, 0.3, 149, '#b8a78c', 1.15, 0.68, 1],
    [1.65, 0.16, 4.4, 0.24, 151, '#b09f86', 1.15, 0.68, 1],
    [-4.35, 0.28, 2.6, 0.42, 157, '#ac9b81', 1.15, 0.7, 1],
  ] as const) {
    addRock(builder, x, y, z, radius, seed, { color, scale: [sx, sy, sz] })
  }

  // ── 물가의 작은 나무배 ────────────────────────────────────────────────
  const boatGroup = new Group()
  boatGroup.position.set(3.0, -0.05, -1.2)
  boatGroup.rotation.y = -0.2
  boatGroup.rotation.x = 0.035
  const woodTexture = builder.addTexture(woodPlankTexture())
  const hullMaterial = builder.material(
    new MeshStandardMaterial({
      map: woodTexture,
      color: '#d8b688',
      roughness: 0.86,
      metalness: 0.02,
      side: DoubleSide,
      flatShading: true,
    }),
  )
  const hull = new Mesh(builder.addGeometry(makeBoatHullGeometry(4.6, 1.6, 0.78)), hullMaterial)
  hull.castShadow = true
  hull.receiveShadow = true
  boatGroup.add(hull)
  const railMaterial = builder.material(new MeshStandardMaterial({ color: '#6d4a2a', roughness: 0.82, metalness: 0.02 }))
  const railGeometry = builder.addGeometry(new TubeGeometry(makeBoatRimCurve(4.6, 1.6, 0.78), 64, 0.055, 6, true))
  const rail = new Mesh(railGeometry, railMaterial)
  rail.castShadow = true
  boatGroup.add(rail)
  const benchMaterial = builder.material(new MeshStandardMaterial({ color: '#8f6a40', roughness: 0.88, metalness: 0.02 }))
  for (const [bx, bw] of [[-0.75, 0.3], [0.65, 0.28]] as const) {
    const bench = new Mesh(builder.addGeometry(new RoundedBoxGeometry(bw, 0.055, 1.05, 2, 0.02)), benchMaterial)
    bench.position.set(bx, 0.56, 0)
    bench.castShadow = true
    boatGroup.add(bench)
  }
  const pegGeometry = builder.addGeometry(new CylinderGeometry(0.028, 0.036, 0.18, 6))
  for (const side of [-1, 1] as const) {
    const peg = new Mesh(pegGeometry, railMaterial)
    peg.position.set(0.15, 0.86, side * 0.74)
    boatGroup.add(peg)
  }
  const ropeMaterial = builder.material(new MeshStandardMaterial({ color: '#c9a96e', roughness: 0.95, metalness: 0 }))
  const ropeGeometry = builder.addGeometry(new TorusGeometry(0.17, 0.035, 6, 16))
  ropeGeometry.rotateX(Math.PI / 2)
  const rope = new Mesh(ropeGeometry, ropeMaterial)
  rope.position.set(-0.25, 0.3, 0.08)
  boatGroup.add(rope)
  scene.add(boatGroup)

  // ── 모래 위에 눕혀 둔 노 두 개 ─────────────────────────────────────────
  const oarShaftGeometry = builder.addGeometry(new CylinderGeometry(0.032, 0.04, 2.15, 7))
  oarShaftGeometry.rotateZ(Math.PI / 2)
  const oarBladeGeometry = builder.addGeometry(new RoundedBoxGeometry(0.62, 0.034, 0.22, 2, 0.028))
  const oarMaterial = builder.material(new MeshStandardMaterial({ color: '#a9814f', roughness: 0.88, metalness: 0.02 }))
  const oarSpecs = [
    { x: 0.5, y: 0.06, z: -0.55, yaw: 0.06, tilt: 0.015 },
    { x: 0.68, y: 0.115, z: -0.32, yaw: -0.1, tilt: -0.02 },
  ]
  for (const spec of oarSpecs) {
    const oar = new Group()
    const shaft = new Mesh(oarShaftGeometry, oarMaterial)
    shaft.position.x = -0.28
    shaft.castShadow = true
    const blade = new Mesh(oarBladeGeometry, oarMaterial)
    blade.position.set(1.04, 0.01, 0)
    blade.castShadow = true
    oar.add(shaft, blade)
    oar.position.set(spec.x, spec.y, spec.z)
    oar.rotation.y = spec.yaw
    oar.rotation.z = spec.tilt
    scene.add(oar)
  }

  // ── 찢어진 그물 더미 (왼쪽 모래 위) ──────────────────────────────────
  const netGroup = new Group()
  netGroup.position.set(-2.55, 0, 1.35)
  const netMoundMat = builder.material(
    new MeshStandardMaterial({ color: '#98865f', roughness: 0.96, metalness: 0, flatShading: true }),
  )
  const netMound = new Mesh(builder.addGeometry(new IcosahedronGeometry(0.55, 1)), netMoundMat)
  netMound.position.y = 0.24
  netMound.scale.set(1.3, 0.56, 1.02)
  netMound.castShadow = true
  netMound.receiveShadow = true
  netGroup.add(netMound)
  const netTexture = builder.addTexture(
    canvasTexture(
      128,
      128,
      (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h)
        ctx.strokeStyle = 'rgba(238, 219, 174, 0.92)'
        ctx.lineWidth = 2.4
        for (let i = -h; i < w + h; i += 15) {
          ctx.beginPath()
          ctx.moveTo(i, 0)
          ctx.lineTo(i + h, h)
          ctx.stroke()
          ctx.beginPath()
          ctx.moveTo(i + h, 0)
          ctx.lineTo(i, h)
          ctx.stroke()
        }
      },
      { repeat: [2, 2] },
    ),
  )
  const netMat = builder.material(
    new MeshStandardMaterial({
      map: netTexture,
      color: '#e9d3a2',
      transparent: true,
      alphaTest: 0.18,
      roughness: 0.95,
      metalness: 0,
      side: DoubleSide,
    }),
  )
  const netSheetGeometry = builder.addGeometry(new PlaneGeometry(1.75, 1.4, 10, 8))
  {
    const position = netSheetGeometry.attributes.position
    if (position) {
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i)
        const y = position.getY(i)
        const dome = Math.max(0, Math.cos((x / 0.95) * 1.1) * Math.cos((y / 0.78) * 1.15))
        position.setZ(i, 0.05 + dome * 0.5)
      }
      position.needsUpdate = true
      netSheetGeometry.computeVertexNormals()
    }
    netSheetGeometry.rotateX(-Math.PI / 2)
  }
  const netSheet = new Mesh(netSheetGeometry, netMat)
  netSheet.castShadow = true
  netGroup.add(netSheet)
  const floatGeometry = builder.addGeometry(new SphereGeometry(0.065, 10, 8))
  const floatMaterial = builder.material(new MeshStandardMaterial({ color: '#d9b98a', roughness: 0.8, metalness: 0.02 }))
  for (const [fx, fz] of [
    [-0.95, 0.5],
    [-0.55, -0.72],
    [0.85, 0.35],
    [0.55, 0.78],
    [1.02, -0.25],
  ] as const) {
    const cork = new Mesh(floatGeometry, floatMaterial)
    cork.position.set(fx, 0.07, fz)
    cork.castShadow = true
    netGroup.add(cork)
  }
  scene.add(netGroup)

  // ── 등불 바위와 1세기 토기 등잔 ───────────────────────────────────────
  addRock(builder, 3.4, 0.3, 1.95, 0.58, 163, { color: '#b7a68a', scale: [1.25, 0.62, 1.05] })
  const lamp = createClayOilLamp(builder)
  lamp.group.position.set(3.4, 0.64, 1.95)
  lamp.group.rotation.y = 0.6
  lamp.group.scale.setScalar(1.06)
  // 아침 햇살 속이라 등잔 후광은 작게 — 바위·등잔이 하얗게 날아가지 않도록.
  lamp.halo.scale.setScalar(0.6)
  scene.add(lamp.group)
  const lampLight = new PointLight('#ffb35c', 2.6, 5.5, 2)
  lampLight.position.set(3.42, 0.92, 1.9)
  scene.add(lampLight)

  // 그물 뒤에 놓인 토기 항아리 두 개.
  const jarMaterial = builder.material(new MeshStandardMaterial({ color: '#b4703f', roughness: 0.86, metalness: 0.02 }))
  const jarGeometry = builder.addGeometry(
    new LatheGeometry(
      [
        new Vector2(0.02, 0),
        new Vector2(0.24, 0.02),
        new Vector2(0.32, 0.24),
        new Vector2(0.3, 0.5),
        new Vector2(0.2, 0.68),
        new Vector2(0.14, 0.76),
        new Vector2(0.17, 0.82),
      ],
      16,
    ),
  )
  for (const [jx, jz, js] of [[-3.55, 2.45, 1], [-3.05, 2.75, 0.82]] as const) {
    const jar = new Mesh(jarGeometry, jarMaterial)
    jar.position.set(jx, 0, jz)
    jar.scale.setScalar(js)
    jar.castShadow = true
    jar.receiveShadow = true
    scene.add(jar)
  }

  // 아침 햇살 속을 떠도는 먼지.
  const motes = addDustMotes(builder, 173, 52, '#ffe6b0', 0.085, {
    x: [-4, 4],
    y: [0.4, 3.2],
    z: [-2.4, 4],
  })

  // 2.3m 황금 근접 링.
  const ringView = createProximityRing(builder)
  scene.add(ringView.group)

  // ── 클리어 전환: 햇살이 퍼지고 호수 너머 다음 여정으로 빛의 길이 열린다 ──
  const pathTexture = builder.addTexture(pathLightTexture())
  const pathMaterial = builder.material(
    new MeshBasicMaterial({
      map: pathTexture,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
      side: DoubleSide,
      blending: AdditiveBlending,
    }),
  )
  const pathGeometry = builder.addGeometry(new PlaneGeometry(3.1, 7.6))
  pathGeometry.rotateX(-Math.PI / 2)
  const lightPath = new Mesh(pathGeometry, pathMaterial)
  lightPath.position.set(2.35, 0.045, 3.65)
  lightPath.rotation.y = 0.95
  lightPath.renderOrder = 2
  scene.add(lightPath)
  // 호수 위로 해를 향해 길게 뻗는 황금빛 길 (먼 쪽이 더 밝다).
  const waterPathTexture = builder.addTexture(pathLightTexture())
  waterPathTexture.center.set(0.5, 0.5)
  waterPathTexture.rotation = Math.PI
  const waterPathMat = builder.material(
    new MeshBasicMaterial({
      map: waterPathTexture,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
      side: DoubleSide,
      blending: AdditiveBlending,
    }),
  )
  const waterPathGeometry = builder.addGeometry(new PlaneGeometry(3.8, 48))
  waterPathGeometry.rotateX(-Math.PI / 2)
  const waterPath = new Mesh(waterPathGeometry, waterPathMat)
  waterPath.position.set(SUN_X, -0.03, -24.5)
  waterPath.renderOrder = 1
  scene.add(waterPath)

  // ── 조명 ───────────────────────────────────────────────────────────────
  const hemisphere = new HemisphereLight('#ffe2c0', '#7d664a', 1.0)
  scene.add(hemisphere)
  const sunLight = new DirectionalLight('#ffd3a1', 2.25)
  sunLight.position.set(4.5, 9, -7)
  sunLight.target.position.set(0.2, 0.3, 0.6)
  sunLight.castShadow = true
  sunLight.shadow.mapSize.set(1024, 1024)
  sunLight.shadow.camera.left = -9
  sunLight.shadow.camera.right = 9
  sunLight.shadow.camera.top = 9
  sunLight.shadow.camera.bottom = -7
  sunLight.shadow.camera.near = 1
  sunLight.shadow.camera.far = 40
  sunLight.shadow.bias = -0.0009
  sunLight.shadow.normalBias = 0.025
  scene.add(sunLight, sunLight.target)
  const skyFill = new DirectionalLight('#cfe4ff', 0.38)
  skyFill.position.set(-4.5, 7, 9)
  skyFill.target.position.set(0, 1, 0)
  scene.add(skyFill, skyFill.target)

  return {
    addPlayer(avatar) {
      scene.add(avatar.root)
    },
    update(state, elapsed, dawn, reducedMotion) {
      const t = state.nowMs / 1000
      const flicker = reducedMotion
        ? 0
        : Math.sin(t * 11.3) * 0.08 + Math.sin(t * 23.7 + 1.2) * 0.05 + Math.sin(t * 5.1) * 0.04
      lampLight.intensity = 2.6 * (1 + flicker) * (1 + dawn * 0.25)
      lamp.flame.scale.set(1 + flicker * 0.8, 1 + flicker * 1.3, 1 + flicker * 0.8)
      lamp.core.scale.copy(lamp.flame.scale)
      lamp.haloMaterial.opacity = 0.36 + flicker * 0.5
      lamp.halo.rotation.z = t * 0.12

      // 호수 잔물결 · 수면 반사.
      waterTile.offset.x = Math.sin(t * 0.11) * 0.03
      waterTile.offset.y = (t * 0.014) % 1
      sunColumnTexture.offset.y = (t * 0.05) % 1
      sunColumnTexture.offset.x = Math.sin(t * 0.4) * 0.02
      const shimmer = reducedMotion ? 0 : Math.sin(t * 1.9) * 0.06 + Math.sin(t * 3.7 + 0.6) * 0.04
      sunColumnMat.opacity = (0.34 + shimmer) * (1 + dawn * 0.6)
      horizonGlowMat.opacity = 0.8 + dawn * 0.2
      const wave = reducedMotion ? 0 : Math.sin(t * 0.62) * 0.5 + Math.sin(t * 0.27 + 1.2) * 0.5
      foam.position.z = -2.82 + wave * 0.07
      foamMaterial.opacity = 0.5 + wave * 0.16
      foamTexture.offset.x = (t * 0.012) % 1
      waterEdge.position.z = -2.6 + wave * 0.16
      waterEdgeMaterial.opacity = 0.34 + wave * 0.12

      // 햇살 · 해 · 빛 전환.
      sunLight.intensity = 2.25 + dawn * 1.15
      hemisphere.intensity = 1.0 + dawn * 0.24
      skyFill.intensity = 0.38 + dawn * 0.14
      sunGlowMat.opacity = 0.8 + shimmer * 0.35 + dawn * 0.12
      sunHaloMat.opacity = 0.5 + dawn * 0.22
      sunCoreMat.opacity = 0.94 + dawn * 0.06
      sunGroup.scale.setScalar(1 + dawn * 0.1)
      sunRaysMat.opacity = dawn * (reducedMotion ? 0.5 : 0.42 + Math.sin(t * 0.7) * 0.08)
      sunRays.rotation.z = reducedMotion ? 0 : t * 0.035
      waterPathMat.opacity = dawn * (reducedMotion ? 0.7 : 0.62 + Math.sin(t * 1.4) * 0.08)
      pathMaterial.opacity = dawn * (reducedMotion ? 0.92 : 0.82 + Math.sin(t * 1.6) * 0.1)

      for (const tree of oliveTrees) {
        for (const leaf of tree.foliage) {
          leaf.mesh.position.y = leaf.baseY + (reducedMotion ? 0 : Math.sin(elapsed * 1.15 + leaf.phase) * 0.035)
          leaf.mesh.rotation.z = reducedMotion ? 0 : Math.sin(elapsed * 0.9 + leaf.phase) * 0.035
        }
      }

      const posAttr = motes.points.geometry.getAttribute('position') as { array: Float32Array; needsUpdate: boolean }
      if (!reducedMotion) {
        for (let i = 0; i < motes.phases.length; i++) {
          const phase = motes.phases[i] as number
          posAttr.array[i * 3] = (motes.base[i * 3] as number) + Math.sin(elapsed * 0.5 + phase) * 0.25
          posAttr.array[i * 3 + 1] = (motes.base[i * 3 + 1] as number) + Math.sin(elapsed * 0.7 + phase * 1.3) * 0.18
          posAttr.array[i * 3 + 2] = (motes.base[i * 3 + 2] as number) + Math.cos(elapsed * 0.4 + phase) * 0.2
        }
        posAttr.needsUpdate = true
      }
      motes.material.opacity = 0.5 + dawn * 0.32

      const ring = state.ring ?? null
      ringView.group.visible = Boolean(ring)
      if (ring) {
        ringView.group.position.set(ring.x, 0, ring.z)
        const pulse = reducedMotion ? 0 : Math.sin(elapsed * 2.1) * 0.16
        ringView.edgeMaterial.opacity = 0.78 + pulse
        ringView.outerMaterial.opacity = 0.26 + pulse * 0.5
        ringView.discMaterial.opacity = 0.34 + pulse
      }
    },
    dispose() {
      oliveTrees.forEach((tree) => tree.dispose())
      lamp.dispose()
    },
  }
}

// ── ④ 가나 혼인잔치 (jesus-2) ────────────────────────────────────────────

/** 잔치 마당 바닥의 불규칙한 판석(flagstone) 패턴. */
function courtyardPavingTexture() {
  const random = rng(251)
  return canvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#a9895f'
      ctx.fillRect(0, 0, w, h)
      const rows = 6
      const rowH = h / rows
      for (let row = 0; row < rows; row++) {
        const offset = (row % 2) * 46
        let x = -offset
        while (x < w) {
          const cw = 74 + random() * 46
          const tone = 0.82 + random() * 0.3
          ctx.fillStyle = `rgb(${Math.round(186 * tone)},${Math.round(156 * tone)},${Math.round(118 * tone)})`
          const pad = 3.5
          const rx = 7
          const px = x + pad
          const py = row * rowH + pad
          const pw = cw - pad * 2
          const ph = rowH - pad * 2
          ctx.beginPath()
          ctx.moveTo(px + rx, py)
          ctx.lineTo(px + pw - rx, py)
          ctx.quadraticCurveTo(px + pw, py, px + pw, py + rx)
          ctx.lineTo(px + pw, py + ph - rx)
          ctx.quadraticCurveTo(px + pw, py + ph, px + pw - rx, py + ph)
          ctx.lineTo(px + rx, py + ph)
          ctx.quadraticCurveTo(px, py + ph, px, py + ph - rx)
          ctx.lineTo(px, py + rx)
          ctx.quadraticCurveTo(px, py, px + rx, py)
          ctx.fill()
          x += cw
        }
      }
      // 이끼 낀 틈새와 모래 먼지.
      ctx.globalAlpha = 0.09
      ctx.fillStyle = '#5d4c36'
      for (let i = 0; i < 70; i++) {
        ctx.beginPath()
        ctx.ellipse(random() * w, random() * h, 6 + random() * 18, 2 + random() * 5, random() * Math.PI, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
    },
    { repeat: [16, 16] },
  )
}

/** 잔치 마당 한가운데 깔린 직조 융단 — 남보라 바탕에 금실 문양. */
function feastRunnerTexture() {
  return canvasTexture(
    128,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#2b3a66'
      ctx.fillRect(0, 0, w, h)
      for (const [x0, x1, color] of [
        [0, 9, '#b6502f'],
        [9, 14, '#e9c67f'],
        [14, 19, '#8f2f3e'],
        [w - 19, w - 14, '#8f2f3e'],
        [w - 14, w - 9, '#e9c67f'],
        [w - 9, w, '#b6502f'],
      ] as const) {
        ctx.fillStyle = color
        ctx.fillRect(x0, 0, x1 - x0, h)
      }
      ctx.strokeStyle = 'rgba(233,198,127,0.85)'
      ctx.lineWidth = 3
      for (let y = 24; y < h; y += 58) {
        ctx.beginPath()
        ctx.moveTo(w / 2, y - 17)
        ctx.lineTo(w / 2 + 17, y)
        ctx.lineTo(w / 2, y + 17)
        ctx.lineTo(w / 2 - 17, y)
        ctx.closePath()
        ctx.stroke()
        ctx.fillStyle = 'rgba(182,80,47,0.85)'
        ctx.beginPath()
        ctx.moveTo(w / 2, y - 7)
        ctx.lineTo(w / 2 + 7, y)
        ctx.lineTo(w / 2, y + 7)
        ctx.lineTo(w / 2 - 7, y)
        ctx.closePath()
        ctx.fill()
      }
      const random = rng(263)
      ctx.globalAlpha = 0.08
      for (let i = 0; i < 260; i++) {
        ctx.fillStyle = random() > 0.5 ? '#ffffff' : '#000000'
        ctx.fillRect(random() * w, random() * h, 1, 3 + random() * 8)
      }
      ctx.globalAlpha = 1
    },
    { repeat: [1, 2] },
  )
}

/** 전대 위에 펼쳐진 양피지 초대장 — 붓 획 제목·먹 줄·붉은 밀랍 인장. */
function invitationScrollTexture() {
  const random = rng(271)
  return canvasTexture(256, 192, (ctx, w, h) => {
    const paper = ctx.createLinearGradient(0, 0, w, h)
    paper.addColorStop(0, '#f7ebcd')
    paper.addColorStop(0.55, '#efdfba')
    paper.addColorStop(1, '#e2cc9e')
    ctx.fillStyle = paper
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = 'rgba(150,112,64,0.55)'
    ctx.lineWidth = 6
    ctx.strokeRect(7, 7, w - 14, h - 14)
    ctx.strokeStyle = 'rgba(178,72,48,0.8)'
    ctx.lineWidth = 2.5
    ctx.strokeRect(15, 15, w - 30, h - 30)
    ctx.strokeStyle = 'rgba(52,32,16,0.9)'
    ctx.lineWidth = 7
    ctx.lineCap = 'round'
    for (const [y, x0, x1] of [[46, 72, 184], [62, 90, 166]] as const) {
      ctx.beginPath()
      ctx.moveTo(x0, y)
      ctx.lineTo(x1, y)
      ctx.stroke()
    }
    ctx.strokeStyle = 'rgba(70,46,24,0.55)'
    ctx.lineWidth = 2.4
    for (let y = 86; y < 160; y += 13) {
      const end = 196 - random() * 50
      ctx.beginPath()
      ctx.moveTo(42, y)
      ctx.lineTo(end, y)
      ctx.stroke()
    }
    ctx.fillStyle = '#a5302c'
    ctx.beginPath()
    ctx.arc(208, 148, 17, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,210,170,0.55)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(208, 148, 10, 0, Math.PI * 2)
    ctx.stroke()
  })
}

/** 문 너머로 이어지는 금빛 잔치 — 문이 열리면 이 빛이 쏟아진다. */
function canaVistaTexture() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    const glow = ctx.createRadialGradient(w * 0.5, h * 0.42, 6, w * 0.5, h * 0.42, w * 0.62)
    glow.addColorStop(0, '#fffbe8')
    glow.addColorStop(0.22, '#fff0b8')
    glow.addColorStop(0.48, '#ffd27a')
    glow.addColorStop(0.76, '#e6933e')
    glow.addColorStop(1, '#9a5a26')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, w, h)
    ctx.globalAlpha = 0.22
    ctx.fillStyle = '#fff6d2'
    for (let i = 0; i < 7; i++) {
      const angle = -Math.PI / 2 + (i - 3) * 0.22
      ctx.beginPath()
      ctx.moveTo(w * 0.5, h * 0.42)
      ctx.lineTo(w * 0.5 + Math.cos(angle - 0.05) * w, h * 0.42 + Math.sin(angle - 0.05) * h)
      ctx.lineTo(w * 0.5 + Math.cos(angle + 0.05) * w, h * 0.42 + Math.sin(angle + 0.05) * h)
      ctx.closePath()
      ctx.fill()
    }
    ctx.globalAlpha = 1
    ctx.fillStyle = 'rgba(92,52,26,0.72)'
    ctx.beginPath()
    ctx.ellipse(w * 0.5, h * 0.82, w * 0.3, h * 0.045, 0, 0, Math.PI * 2)
    ctx.fill()
    for (const [jx, js] of [[0.2, 1], [0.3, 0.8], [0.72, 0.85], [0.82, 1]] as const) {
      ctx.beginPath()
      ctx.ellipse(w * jx, h * 0.74, 13 * js, 26 * js, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    for (const [px, pr] of [[0.4, 13], [0.48, 15], [0.57, 13], [0.64, 12]] as const) {
      ctx.beginPath()
      ctx.arc(w * px, h * 0.66, pr, Math.PI, 0)
      ctx.lineTo(w * px + pr, h * 0.78)
      ctx.lineTo(w * px - pr, h * 0.78)
      ctx.closePath()
      ctx.fill()
    }
    ctx.fillStyle = '#fff3c8'
    for (const [lx, ly] of [[0.32, 0.3], [0.5, 0.24], [0.68, 0.31], [0.42, 0.34], [0.59, 0.35]] as const) {
      ctx.beginPath()
      ctx.arc(w * lx, h * ly, 4.5, 0, Math.PI * 2)
      ctx.fill()
    }
  })
}

/** 해 질 녘 담장 너머 마을 실루엣 — 낮은 집·둥근 돔·사이프러스와 창 불빛. */
function eveningVillageTexture() {
  const random = rng(281)
  return canvasTexture(1024, 112, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = 'rgba(52,36,74,0.88)'
    ctx.beginPath()
    ctx.moveTo(0, h)
    ctx.lineTo(0, h * 0.62)
    ctx.quadraticCurveTo(w * 0.12, h * 0.5, w * 0.25, h * 0.6)
    ctx.quadraticCurveTo(w * 0.4, h * 0.7, w * 0.55, h * 0.58)
    ctx.quadraticCurveTo(w * 0.72, h * 0.46, w * 0.86, h * 0.6)
    ctx.quadraticCurveTo(w * 0.94, h * 0.66, w, h * 0.58)
    ctx.lineTo(w, h)
    ctx.closePath()
    ctx.fill()
    let x = 20
    while (x < w - 40) {
      const bw = 46 + random() * 54
      const bh = 22 + random() * 26
      const tone = 0.82 + random() * 0.3
      ctx.fillStyle = `rgb(${Math.round(46 * tone)},${Math.round(32 * tone)},${Math.round(66 * tone)})`
      ctx.fillRect(x, h - bh, bw, bh)
      if (random() > 0.55) {
        ctx.beginPath()
        ctx.arc(x + bw / 2, h - bh, bw * 0.32, Math.PI, 0)
        ctx.fill()
      }
      const windows = 1 + Math.floor(random() * 2)
      for (let i = 0; i < windows; i++) {
        ctx.fillStyle = 'rgba(255,196,104,0.9)'
        ctx.fillRect(x + 8 + random() * (bw - 22), h - bh + 7 + random() * (bh - 20), 5, 6)
      }
      x += bw + 6 + random() * 18
    }
    for (let i = 0; i < 12; i++) {
      const tx = random() * w
      const th = 30 + random() * 30
      ctx.fillStyle = 'rgba(34,26,52,0.94)'
      ctx.beginPath()
      ctx.moveTo(tx, h - th)
      ctx.lineTo(tx + 9, h)
      ctx.lineTo(tx - 9, h)
      ctx.closePath()
      ctx.fill()
    }
  })
}

/** 잔치 깃발 줄 — 처진 밧줄을 따라 천 조각 페넌트가 걸린다. */
function addPennantStrings(
  builder: SceneBuilder,
  strings: readonly {
    from: readonly [number, number, number]
    to: readonly [number, number, number]
    sag: number
    count: number
    seed: number
  }[],
) {
  const ropeMaterial = builder.material(new MeshStandardMaterial({ color: '#6d5233', roughness: 0.95, metalness: 0 }))
  const triangle = new BufferGeometry()
  triangle.setAttribute('position', new Float32BufferAttribute([-0.085, 0, 0, 0.085, 0, 0, 0, -0.23, 0], 3))
  triangle.setAttribute('uv', new Float32BufferAttribute([0, 1, 1, 1, 0.5, 0], 2))
  triangle.computeVertexNormals()
  const pennantGeometry = builder.addGeometry(triangle)
  const pennantMaterial = builder.material(
    new MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, metalness: 0, side: DoubleSide }),
  )
  const palette = ['#f3e5c4', '#c3553a', '#39538a', '#e0a94e', '#7a8f5a', '#b6502f']
  let total = 0
  for (const s of strings) total += s.count
  const pennants = new InstancedMesh(pennantGeometry, pennantMaterial, total)
  const dummy = new Object3D()
  let index = 0
  for (const s of strings) {
    const random = rng(s.seed)
    const points: Vector3[] = []
    for (let i = 0; i <= 12; i++) {
      const t = i / 12
      points.push(
        new Vector3(
          s.from[0] + (s.to[0] - s.from[0]) * t,
          s.from[1] + (s.to[1] - s.from[1]) * t - Math.sin(Math.PI * t) * s.sag,
          s.from[2] + (s.to[2] - s.from[2]) * t,
        ),
      )
    }
    const curve = new CatmullRomCurve3(points)
    const rope = new Mesh(builder.addGeometry(new TubeGeometry(curve, 24, 0.012, 5, false)), ropeMaterial)
    builder.scene.add(rope)
    for (let i = 0; i < s.count; i++) {
      const t = (i + 0.5) / s.count
      const p = curve.getPoint(t)
      dummy.position.copy(p)
      dummy.rotation.set(0, (t - 0.5) * 0.5 + (random() - 0.5) * 0.25, (random() - 0.5) * 0.18)
      const scale = 0.85 + random() * 0.4
      dummy.scale.set(scale, scale, scale)
      dummy.updateMatrix()
      pennants.setMatrixAt(index, dummy.matrix.clone())
      pennants.setColorAt(index, new Color(palette[Math.floor(random() * palette.length)] as string))
      index++
    }
  }
  pennants.instanceMatrix.needsUpdate = true
  if (pennants.instanceColor) pennants.instanceColor.needsUpdate = true
  builder.scene.add(pennants)
  return pennants
}

/** 잔치 상의 토기 잔 — 발그릇과 짧은 굽이 있는 1세기 잔. */
function makeGobletGeometry() {
  return new LatheGeometry(
    [
      new Vector2(0.05, 0),
      new Vector2(0.055, 0.012),
      new Vector2(0.028, 0.032),
      new Vector2(0.022, 0.082),
      new Vector2(0.05, 0.1),
      new Vector2(0.078, 0.128),
      new Vector2(0.084, 0.175),
      new Vector2(0.07, 0.178),
      new Vector2(0.0, 0.158),
    ],
    14,
  )
}

type StoneJarRow = {
  waterMaterial: MeshStandardMaterial
}

/** 정결 예식용 돌항아리 여섯 — solvedProgress에 따라 물빛이 포도주빛으로 물든다. */
function addStonePurificationJars(builder: SceneBuilder, specs: readonly [number, number, number, number][]): StoneJarRow {
  const profile = [
    new Vector2(0.02, 0),
    new Vector2(0.26, 0.02),
    new Vector2(0.355, 0.17),
    new Vector2(0.375, 0.46),
    new Vector2(0.34, 0.7),
    new Vector2(0.27, 0.83),
    new Vector2(0.262, 0.89),
    new Vector2(0.292, 0.925),
    new Vector2(0.3, 0.955),
    new Vector2(0.27, 0.955),
  ]
  const jarGeometry = builder.addGeometry(new LatheGeometry(profile, 24))
  const jarMaterial = builder.material(new MeshStandardMaterial({ color: '#cfbf9e', roughness: 0.9, metalness: 0 }))
  const bandGeometry = builder.addGeometry(new TorusGeometry(0.366, 0.026, 8, 28))
  bandGeometry.rotateX(Math.PI / 2)
  const bandMaterial = builder.material(new MeshStandardMaterial({ color: '#b39f7c', roughness: 0.92, metalness: 0 }))
  const waterGeometry = builder.addGeometry(new CircleGeometry(0.262, 24))
  waterGeometry.rotateX(-Math.PI / 2)
  const waterMaterial = builder.material(
    new MeshStandardMaterial({ color: '#2f5c6c', emissive: '#103842', emissiveIntensity: 0.45, roughness: 0.16, metalness: 0.3 }),
  )
  for (const [x, z, scale, rotY] of specs) {
    const jar = new Group()
    const body = new Mesh(jarGeometry, jarMaterial)
    body.castShadow = true
    body.receiveShadow = true
    const band = new Mesh(bandGeometry, bandMaterial)
    band.position.y = 0.3
    const water = new Mesh(waterGeometry, waterMaterial)
    water.position.y = 0.84
    jar.add(body, band, water)
    jar.position.set(x, 0, z)
    jar.scale.setScalar(scale)
    jar.rotation.y = rotY
    builder.scene.add(jar)
  }
  return { waterMaterial }
}

function buildCana(builder: SceneBuilder): InternalScene {
  const scene = builder.scene
  const SUNSET_X = -1.4
  const SUNSET_Y = 4.2
  const SUNSET_Z = -24

  // ── 초저녁 하늘: 짙은 남보라에서 노을의 주홍·금빛으로 번진다 ──────────
  addBackdrop(builder, [
    [0, '#0a0e2c'],
    [0.28, '#1d1d50'],
    [0.46, '#3f2d66'],
    [0.58, '#7b3f6b'],
    [0.67, '#c95f5f'],
    [0.735, '#f78d55'],
    [0.79, '#ffb968'],
    [0.88, '#ffd489'],
    [1, '#ffe1a3'],
  ])

  // 초저녁의 옅은 별 — 지평선 위 높은 하늘에만 뿌린다.
  {
    const random = rng(47)
    const count = 110
    const positions = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (random() - 0.5) * 76
      positions[i * 3 + 1] = 9 + random() * 24
      positions[i * 3 + 2] = -31 - random() * 11
    }
    const geometry = builder.addGeometry(new BufferGeometry())
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
    const material = builder.material(
      new PointsMaterial({
        color: '#f4ecff',
        map: builder.addTexture(roundDotTexture()),
        size: 0.24,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.7,
        alphaTest: 0.02,
        depthWrite: false,
        fog: false,
      }),
    )
    scene.add(new Points(geometry, material))
  }

  // 먼 언덕 실루엣.
  const hillsTexture = builder.addTexture(
    canvasTexture(512, 256, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h)
      const hill = (fill: string, peaks: readonly [number, number][]) => {
        ctx.fillStyle = fill
        ctx.beginPath()
        ctx.moveTo(0, h)
        ctx.lineTo(0, peaks[0]![1] * h)
        for (let i = 1; i < peaks.length; i++) {
          const [px, py] = peaks[i]!
          const [prevX, prevY] = peaks[i - 1]!
          ctx.quadraticCurveTo(((prevX + px) / 2) * w, Math.min(prevY, py) * h - 6, px * w, py * h)
        }
        ctx.lineTo(w, h)
        ctx.closePath()
        ctx.fill()
      }
      hill('rgba(108, 70, 110, 0.9)', [
        [0, 0.64], [0.1, 0.56], [0.22, 0.63], [0.36, 0.54], [0.5, 0.62], [0.64, 0.55], [0.78, 0.63], [0.9, 0.57], [1, 0.64],
      ])
      hill('rgba(64, 42, 82, 0.95)', [
        [0, 0.7], [0.09, 0.66], [0.2, 0.7], [0.33, 0.64], [0.46, 0.71], [0.6, 0.66], [0.72, 0.7], [0.85, 0.65], [1, 0.69],
      ])
    }),
  )
  const hillsMaterial = builder.material(
    new MeshBasicMaterial({ map: hillsTexture, transparent: true, depthWrite: false, fog: false }),
  )
  const hills = new Mesh(builder.addGeometry(new PlaneGeometry(130, 18)), hillsMaterial)
  hills.position.set(0, 2.6, -41)
  hills.renderOrder = -10
  scene.add(hills)

  // 노을 구름 — 분홍빛으로 물든 띠구름.
  const cloudTexture = builder.addTexture(
    canvasTexture(512, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h)
      const random = rng(229)
      const tones = ['rgba(255, 190, 150, 0.8)', 'rgba(244, 150, 150, 0.62)', 'rgba(206, 140, 176, 0.5)']
      for (let i = 0; i < 24; i++) {
        const cx = w * (0.12 + random() * 0.76)
        const cy = h * (0.32 + random() * 0.36)
        const rx = 26 + random() * 58
        const ry = 6 + random() * 10
        const tone = tones[Math.floor(random() * tones.length)] as string
        const gradient = ctx.createRadialGradient(cx, cy, 1, cx, cy, rx)
        gradient.addColorStop(0, tone)
        gradient.addColorStop(1, 'rgba(220, 140, 150, 0)')
        ctx.fillStyle = gradient
        ctx.save()
        ctx.translate(cx, cy)
        ctx.scale(1, ry / rx)
        ctx.translate(-cx, -cy)
        ctx.beginPath()
        ctx.arc(cx, cy, rx, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }
    }),
  )
  for (const spec of [
    { x: -9, y: 9.4, z: -36, w: 30, h: 7, opacity: 0.72 },
    { x: 10, y: 8.2, z: -35, w: 24, h: 5.6, opacity: 0.6 },
    { x: 1, y: 10.8, z: -37, w: 26, h: 5.4, opacity: 0.44 },
  ]) {
    const material = builder.material(
      new MeshBasicMaterial({ map: cloudTexture, transparent: true, depthWrite: false, opacity: spec.opacity, fog: false }),
    )
    const cloud = new Mesh(builder.addGeometry(new PlaneGeometry(spec.w, spec.h)), material)
    cloud.position.set(spec.x, spec.y, spec.z)
    cloud.renderOrder = -9
    scene.add(cloud)
  }

  // 지는 해 — 주홍빛 후광 · 밝은 광휘 · 해 코어.
  const sunGroup = new Group()
  sunGroup.position.set(SUNSET_X, SUNSET_Y, SUNSET_Z)
  const sunsetHaloMat = builder.material(
    new MeshBasicMaterial({
      map: builder.addTexture(glowTexture('rgba(255, 150, 96, 0.5)', 'rgba(230, 96, 92, 0.14)')),
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: false,
      opacity: 0.62,
    }),
  )
  const sunsetHalo = new Mesh(builder.addGeometry(new PlaneGeometry(26, 26)), sunsetHaloMat)
  sunsetHalo.position.z = -0.3
  sunsetHalo.renderOrder = -9
  const sunsetGlowMat = builder.material(
    new MeshBasicMaterial({
      map: builder.addTexture(glowTexture('rgba(255, 232, 186, 0.95)', 'rgba(255, 160, 96, 0.48)')),
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: false,
      opacity: 0.86,
    }),
  )
  const sunsetGlow = new Mesh(builder.addGeometry(new PlaneGeometry(11, 11)), sunsetGlowMat)
  sunsetGlow.position.z = -0.2
  sunsetGlow.renderOrder = -8
  const sunsetCoreTexture = builder.addTexture(
    canvasTexture(128, 128, (ctx, w, h) => {
      const gradient = ctx.createRadialGradient(w * 0.5, h * 0.5, 2, w / 2, h / 2, w / 2)
      gradient.addColorStop(0, '#fff8e2')
      gradient.addColorStop(0.5, '#ffe2a4')
      gradient.addColorStop(0.84, '#ffb068')
      gradient.addColorStop(1, '#ff8f52')
      ctx.fillStyle = gradient
      ctx.beginPath()
      ctx.arc(w / 2, h / 2, w / 2 - 1, 0, Math.PI * 2)
      ctx.fill()
    }),
  )
  const sunsetCoreMat = builder.material(
    new MeshBasicMaterial({ map: sunsetCoreTexture, fog: false, transparent: true, opacity: 0.97 }),
  )
  const sunsetCore = new Mesh(builder.addGeometry(new CircleGeometry(1.35, 36)), sunsetCoreMat)
  sunsetCore.renderOrder = -7
  sunGroup.add(sunsetHalo, sunsetGlow, sunsetCore)
  scene.add(sunGroup)

  // 담장 너머 먼 마을 실루엣.
  const villageMaterial = builder.material(
    new MeshBasicMaterial({ map: builder.addTexture(eveningVillageTexture()), transparent: true, depthWrite: false, fog: false }),
  )
  const village = new Mesh(builder.addGeometry(new PlaneGeometry(70, 7)), villageMaterial)
  village.position.set(0, 3.4, -23.2)
  village.renderOrder = -6
  scene.add(village)

  // ── 돌을 깐 잔치 마당 ─────────────────────────────────────────────────
  const paving = builder.addTexture(courtyardPavingTexture())
  const groundMaterial = builder.material(
    new MeshStandardMaterial({ map: paving, color: '#f2e0c2', roughness: 0.96, metalness: 0 }),
  )
  const groundGeometry = builder.addGeometry(new PlaneGeometry(50, 50))
  groundGeometry.rotateX(-Math.PI / 2)
  const ground = new Mesh(groundGeometry, groundMaterial)
  ground.receiveShadow = true
  scene.add(ground)

  // 입구에서 문까지 이어지는 직조 융단.
  const runnerTexture = builder.addTexture(feastRunnerTexture())
  const runnerMaterial = builder.material(
    new MeshStandardMaterial({
      map: runnerTexture,
      roughness: 1,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  )
  const runnerGeometry = builder.addGeometry(new PlaneGeometry(1.45, 6.4))
  runnerGeometry.rotateX(-Math.PI / 2)
  const runner = new Mesh(runnerGeometry, runnerMaterial)
  runner.position.set(0.12, 0.012, 0.3)
  runner.receiveShadow = true
  scene.add(runner)

  // 담장 밖으로 스며드는 모래·흙 바닥.
  const dirtTexture = builder.addTexture(
    groundNoiseTexture('#7a6748', ['#8c7654', '#5f5238', '#6f6046', '#957e58'], 420, 33, [7, 7]),
  )
  const dirtMaterial = builder.material(
    new MeshStandardMaterial({ map: dirtTexture, color: '#cbb694', roughness: 1, metalness: 0 }),
  )
  const dirtGeometry = builder.addGeometry(new PlaneGeometry(46, 46))
  dirtGeometry.rotateX(-Math.PI / 2)
  const dirt = new Mesh(dirtGeometry, dirtMaterial)
  dirt.position.set(0, -0.05, 0)
  scene.add(dirt)

  // ── 담장 — 좌우와 뒤를 두르는 석회암 돌담 (마당 입구는 활짝 열려 있다) ──
  buildStoneWall(builder, { from: [-4.55, -4.4], to: [-4.55, 4.9], courses: 6, blockWidth: 0.62, blockHeight: 0.4, depth: 0.5, seed: 21, minFraction: 0.72, color: '#c5ad87' })
  buildStoneWall(builder, { from: [4.55, -4.4], to: [4.55, 4.9], courses: 6, blockWidth: 0.62, blockHeight: 0.4, depth: 0.5, seed: 27, minFraction: 0.7, color: '#c9b08a' })
  addStoneBlock(builder, -4.55, 0.32, 4.98, 0.72, 0.64, 0.72, { color: '#c8b089', radius: 0.06 })
  addStoneBlock(builder, 4.55, 0.32, 4.98, 0.72, 0.64, 0.72, { color: '#cbb38c', radius: 0.06 })

  // ── 먼 끝의 아치 성문 + 나무 두 짝 문 ─────────────────────────────────
  const gateZ = -4.35
  const openingHalf = 1.02
  const springY = 1.86
  const pillarW = 0.86
  const pillarDepth = 0.92
  for (const side of [-1, 1] as const) {
    const px = side * (openingHalf + pillarW / 2 + 0.02)
    for (let row = 0; row < 5; row++) {
      addStoneBlock(
        builder,
        px + (row % 2 === 0 ? -0.02 : 0.02) * side,
        0.2 + row * 0.4,
        gateZ + (row % 2 === 0 ? 0.015 : -0.015),
        pillarW * (0.95 + ((row * 7) % 5) * 0.016),
        0.39,
        pillarDepth,
        { color: row % 2 === 0 ? '#cdb58c' : '#c1a980', radius: 0.05 },
      )
    }
    addStoneBlock(builder, px, springY + 0.19, gateZ, pillarW + 0.16, 0.24, pillarDepth + 0.12, {
      color: '#d4bc92',
      radius: 0.06,
    })
    addStoneBlock(builder, px, 3.32, gateZ, pillarW * 0.92, 1.86, pillarDepth * 0.94, {
      color: side < 0 ? '#c4ab82' : '#c8af86',
      radius: 0.055,
    })
  }
  const archRadius = openingHalf + 0.28
  const archCount = 9
  for (let i = 0; i < archCount; i++) {
    const theta = ((i + 0.5) / archCount) * Math.PI
    addStoneBlock(
      builder,
      Math.cos(theta) * archRadius,
      springY + Math.sin(theta) * archRadius,
      gateZ,
      0.54,
      0.5,
      pillarDepth + 0.04,
      { rotationZ: theta - Math.PI / 2, color: i % 2 === 0 ? '#d0b78e' : '#c3aa82', radius: 0.05 },
    )
  }
  const archTopWall = buildStoneWall(builder, {
    from: [-(openingHalf + pillarW + 0.34), gateZ],
    to: [openingHalf + pillarW + 0.34, gateZ],
    courses: 2,
    blockWidth: 0.62,
    blockHeight: 0.4,
    depth: 0.86,
    seed: 73,
    minFraction: 1,
    color: '#c8ae86',
  })
  if (archTopWall) archTopWall.position.y = 3.28
  addStoneBlock(builder, 0, 4.14, gateZ, openingHalf * 2 + pillarW * 2 + 0.92, 0.26, 1.04, {
    color: '#d6bd92',
    radius: 0.06,
  })
  buildStoneWall(builder, { from: [-4.9, gateZ], to: [-(openingHalf + pillarW + 0.3), gateZ], courses: 10, blockWidth: 0.6, blockHeight: 0.4, depth: 0.6, seed: 83, minFraction: 0.86, color: '#bea67e' })
  buildStoneWall(builder, { from: [openingHalf + pillarW + 0.3, gateZ], to: [4.9, gateZ], courses: 10, blockWidth: 0.6, blockHeight: 0.4, depth: 0.6, seed: 89, minFraction: 0.88, color: '#c1a981' })

  // 문 너머 금빛 잔치 — 문이 열리면 이 빛이 쏟아진다.
  const vistaMaterial = builder.material(
    new MeshBasicMaterial({ map: builder.addTexture(canaVistaTexture()), fog: false, toneMapped: false }),
  )
  const vista = new Mesh(builder.addGeometry(new PlaneGeometry(2.42, 3.2)), vistaMaterial)
  vista.position.set(0, 1.6, -5.1)
  scene.add(vista)

  // 나무 두 짝 문 — 경첩 그룹을 회전시켜 안쪽으로 열린다.
  const doorMaterial = builder.material(new MeshStandardMaterial({ color: '#77563a', roughness: 0.86, metalness: 0.02 }))
  const plankMaterial = builder.material(new MeshStandardMaterial({ color: '#5c3f28', roughness: 0.9, metalness: 0.02 }))
  const brassMaterial = builder.material(new MeshStandardMaterial({ color: '#c8a24e', roughness: 0.42, metalness: 0.65 }))
  const doorWidth = openingHalf - 0.03
  const doorHeight = 2.62
  const doorGeometry = builder.addGeometry(new RoundedBoxGeometry(doorWidth, doorHeight, 0.09, 2, 0.02))
  const panelGeometry = builder.addGeometry(new RoundedBoxGeometry(doorWidth * 0.62, doorHeight * 0.34, 0.035, 2, 0.02))
  const plankGeometry = builder.addGeometry(new BoxGeometry(0.035, doorHeight * 0.94, 0.105))
  const bandGeometry = builder.addGeometry(new BoxGeometry(doorWidth * 0.9, 0.085, 0.115))
  const ringGeometry = builder.addGeometry(new TorusGeometry(0.075, 0.02, 8, 16))
  const doors: { hinge: Group; side: -1 | 1 }[] = []
  for (const side of [-1, 1] as const) {
    const hinge = new Group()
    hinge.position.set(side * (openingHalf - 0.015), 0.02 + doorHeight / 2, gateZ + 0.12)
    const panel = new Mesh(doorGeometry, doorMaterial)
    panel.position.x = -side * (doorWidth / 2)
    panel.castShadow = true
    panel.receiveShadow = true
    hinge.add(panel)
    for (const offset of [-0.28, 0.28]) {
      const inset = new Mesh(panelGeometry, plankMaterial)
      inset.position.set(-side * (doorWidth / 2), offset, 0.052)
      inset.castShadow = true
      hinge.add(inset)
    }
    for (const x of [-0.3, 0, 0.3]) {
      const plank = new Mesh(plankGeometry, plankMaterial)
      plank.position.set(-side * (doorWidth / 2 + x), 0, -0.035)
      hinge.add(plank)
    }
    for (const y of [-0.88, 0.62]) {
      const band = new Mesh(bandGeometry, brassMaterial)
      band.position.set(-side * (doorWidth / 2), y, 0.04)
      hinge.add(band)
    }
    const ring = new Mesh(ringGeometry, brassMaterial)
    ring.position.set(-side * (doorWidth - 0.17), -0.04, 0.075)
    hinge.add(ring)
    scene.add(hinge)
    doors.push({ hinge, side })
  }
  addStoneBlock(builder, 0, 0.07, gateZ + 0.78, openingHalf * 2 + 0.66, 0.14, 0.66, { color: '#bfa77e', radius: 0.04 })

  // 새벽 같은 금빛 빛줄기와 문 안쪽 조명.
  const beamTexture = builder.addTexture(
    canvasTexture(64, 256, (ctx, w, h) => {
      const gradient = ctx.createLinearGradient(0, 0, 0, h)
      gradient.addColorStop(0, 'rgba(255,206,128,0)')
      gradient.addColorStop(0.32, 'rgba(255,198,110,0.88)')
      gradient.addColorStop(1, 'rgba(255,172,84,0)')
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'destination-in'
      const side = ctx.createLinearGradient(0, 0, w, 0)
      side.addColorStop(0, 'rgba(0,0,0,0)')
      side.addColorStop(0.5, 'rgba(0,0,0,1)')
      side.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = side
      ctx.fillRect(0, 0, w, h)
    }),
  )
  const beamMaterial = builder.material(
    new MeshBasicMaterial({ map: beamTexture, transparent: true, opacity: 0, depthWrite: false, fog: false, side: DoubleSide }),
  )
  const beam = new Mesh(builder.addGeometry(new PlaneGeometry(2.1, 6.6)), beamMaterial)
  beam.position.set(0, 1.75, -2.5)
  beam.rotation.x = -0.42
  scene.add(beam)
  const dawnLight = new PointLight('#ffd28c', 0, 24, 2)
  dawnLight.position.set(0, 1.95, -5.3)
  scene.add(dawnLight)
  const dawnFill = new PointLight('#ffd9a0', 0, 16, 2)
  dawnFill.position.set(0, 1.35, -2.6)
  scene.add(dawnFill)

  // ── 정결 예식 돌항아리 여섯 — 왼쪽 벽 앞 돌 선반을 따라 ────────────────
  const jarRow = addStonePurificationJars(builder, [
    [-2.45, -1.3, 1.02, 0.2],
    [-2.48, -0.8, 0.96, 1.1],
    [-2.45, -0.3, 1.05, 2.0],
    [-2.48, 0.2, 0.98, 0.7],
    [-2.45, 0.7, 1.04, 1.7],
    [-2.48, 1.2, 0.95, 2.6],
  ])
  addStoneBlock(builder, -2.47, 0.05, -0.05, 0.72, 0.1, 3.3, { color: '#b09a76', radius: 0.03 })

  // ── 연회 탁자와 빈 포도주잔 ───────────────────────────────────────────
  const tableGroup = new Group()
  tableGroup.position.set(1.95, 0, -0.1)
  const woodMaterial = builder.material(new MeshStandardMaterial({ color: '#8a5f3a', roughness: 0.82, metalness: 0.02 }))
  const darkWoodMaterial = builder.material(new MeshStandardMaterial({ color: '#6a472a', roughness: 0.86, metalness: 0.02 }))
  const linenMaterial = builder.material(new MeshStandardMaterial({ color: '#f3e7cd', roughness: 0.9, metalness: 0 }))
  const tableTop = new Mesh(builder.addGeometry(new RoundedBoxGeometry(1.95, 0.09, 0.85, 2, 0.03)), woodMaterial)
  tableTop.position.y = 0.72
  tableTop.castShadow = true
  tableTop.receiveShadow = true
  const tableCloth = new Mesh(builder.addGeometry(new RoundedBoxGeometry(2.04, 0.035, 0.93, 2, 0.015)), linenMaterial)
  tableCloth.position.y = 0.785
  tableCloth.castShadow = true
  tableCloth.receiveShadow = true
  tableGroup.add(tableTop, tableCloth)
  for (const [lx, lz] of [[-0.84, -0.33], [0.84, -0.33], [-0.84, 0.33], [0.84, 0.33]] as const) {
    const leg = new Mesh(builder.addGeometry(new BoxGeometry(0.09, 0.7, 0.09)), darkWoodMaterial)
    leg.position.set(lx, 0.35, lz)
    leg.castShadow = true
    tableGroup.add(leg)
  }
  const gobletGeometry = builder.addGeometry(makeGobletGeometry())
  const gobletMaterial = builder.material(new MeshStandardMaterial({ color: '#d7c5a1', roughness: 0.62, metalness: 0.05 }))
  const plateGeometry = builder.addGeometry(new CylinderGeometry(0.16, 0.14, 0.02, 20))
  const plateMaterial = builder.material(new MeshStandardMaterial({ color: '#e7d9bd', roughness: 0.8, metalness: 0.02 }))
  const gobletSpecs: [number, number, number, number][] = [
    [-0.72, 0.83, -0.16, 0],
    [-0.52, 0.83, 0.12, 0.3],
    [-0.14, 0.83, -0.18, 0],
    [0.08, 0.83, 0.14, 0],
    [0.46, 0.88, -0.1, -1.18],
    [0.68, 0.83, 0.16, 0],
  ]
  for (const [gx, gy, gz, tilt] of gobletSpecs) {
    const goblet = new Mesh(gobletGeometry, gobletMaterial)
    goblet.position.set(gx, tilt ? gy - 0.05 : gy, gz)
    goblet.rotation.z = tilt
    goblet.rotation.y = gx * 3
    goblet.castShadow = true
    tableGroup.add(goblet)
  }
  for (const [px, pz] of [[-0.34, 0.02], [0.28, -0.04]] as const) {
    const plate = new Mesh(plateGeometry, plateMaterial)
    plate.position.set(px, 0.815, pz)
    plate.receiveShadow = true
    tableGroup.add(plate)
  }
  // 상 가운데 작은 등잔.
  const tableLamp = createClayOilLamp(builder)
  tableLamp.group.position.set(0.02, 0.81, -0.02)
  tableLamp.group.scale.setScalar(0.72)
  tableLamp.group.rotation.y = 0.4
  tableGroup.add(tableLamp.group)
  // 탁자 곁에 기대어 앉을 방석들.
  for (const [cx, cz, color] of [[0.78, -0.42, '#a0453a'], [0.72, 0.52, '#33507a'], [1.7, 0.7, '#c79a4a']] as const) {
    const cushion = new Mesh(
      builder.addGeometry(new RoundedBoxGeometry(0.52, 0.13, 0.5, 3, 0.055)),
      builder.material(new MeshStandardMaterial({ color, roughness: 0.92, metalness: 0 })),
    )
    cushion.position.set(cx, 0.07, cz)
    cushion.rotation.y = cx * 1.3
    cushion.castShadow = true
    cushion.receiveShadow = true
    tableGroup.add(cushion)
  }
  scene.add(tableGroup)

  // ── 두루마리 초대장 — 오른쪽 앞 전대 위 ──────────────────────────────
  const scrollGroup = new Group()
  scrollGroup.position.set(2.75, 0, 2.65)
  scrollGroup.rotation.y = -0.22
  const scrollTop = new Mesh(builder.addGeometry(new RoundedBoxGeometry(0.82, 0.06, 0.6, 2, 0.025)), woodMaterial)
  scrollTop.position.set(0, 0.74, 0)
  scrollTop.rotation.x = 0.95
  scrollTop.castShadow = true
  scrollGroup.add(scrollTop)
  for (const side of [-1, 1] as const) {
    const support = new Mesh(builder.addGeometry(new RoundedBoxGeometry(0.07, 0.76, 0.44, 2, 0.02)), darkWoodMaterial)
    support.position.set(side * 0.33, 0.38, 0.02)
    support.castShadow = true
    scrollGroup.add(support)
  }
  const parchment = new Mesh(
    builder.addGeometry(new PlaneGeometry(0.62, 0.46)),
    builder.material(
      new MeshStandardMaterial({
        map: builder.addTexture(invitationScrollTexture()),
        roughness: 0.86,
        metalness: 0,
        emissive: '#4a3416',
        emissiveIntensity: 0.24,
        side: DoubleSide,
      }),
    ),
  )
  // 책상 상판의 법선(0, cos0.95, sin0.95)을 따라 양피지를 얹는다.
  parchment.rotation.x = -0.95
  parchment.position.set(0, 0.758, 0.026)
  scrollGroup.add(parchment)
  const rollMaterial = builder.material(new MeshStandardMaterial({ color: '#e4d0a2', roughness: 0.85, metalness: 0 }))
  for (const side of [-1, 1] as const) {
    const roll = new Mesh(builder.addGeometry(new CylinderGeometry(0.042, 0.042, 0.54, 12)), rollMaterial)
    roll.rotation.z = Math.PI / 2
    roll.position.set(side * 0.335, 0.892, -0.158)
    roll.castShadow = true
    scrollGroup.add(roll)
  }
  const weight = new Mesh(builder.addGeometry(new IcosahedronGeometry(0.06, 0)), builder.material(new MeshStandardMaterial({ color: '#9c8d74', roughness: 0.95, flatShading: true })))
  weight.position.set(0.2, 0.645, 0.232)
  scrollGroup.add(weight)
  scene.add(scrollGroup)

  // ── 큰 토기 항아리 · 벤치 · 방석 ─────────────────────────────────────
  const amphoraMaterial = builder.material(new MeshStandardMaterial({ color: '#ad663c', roughness: 0.86, metalness: 0.02 }))
  const amphoraGeometry = builder.addGeometry(
    new LatheGeometry(
      [
        new Vector2(0.04, 0),
        new Vector2(0.26, 0.02),
        new Vector2(0.4, 0.28),
        new Vector2(0.42, 0.62),
        new Vector2(0.3, 0.9),
        new Vector2(0.2, 1.02),
        new Vector2(0.22, 1.1),
        new Vector2(0.26, 1.16),
      ],
      18,
    ),
  )
  for (const [ax, az, as] of [[-3.78, -2.78, 1.05], [-4.05, 3.5, 0.9], [4.08, 1.9, 0.86]] as const) {
    const amphora = new Mesh(amphoraGeometry, amphoraMaterial)
    amphora.position.set(ax, 0, az)
    amphora.scale.setScalar(as)
    amphora.rotation.y = ax * 1.7
    amphora.castShadow = true
    amphora.receiveShadow = true
    scene.add(amphora)
  }
  const bench = new Group()
  bench.position.set(3.92, 0, -1.5)
  const benchTop = new Mesh(builder.addGeometry(new RoundedBoxGeometry(0.5, 0.09, 1.5, 2, 0.03)), woodMaterial)
  benchTop.position.y = 0.42
  benchTop.castShadow = true
  bench.add(benchTop)
  for (const bz of [-0.6, 0, 0.6]) {
    const benchLeg = new Mesh(builder.addGeometry(new BoxGeometry(0.44, 0.4, 0.09)), darkWoodMaterial)
    benchLeg.position.set(0, 0.2, bz)
    bench.add(benchLeg)
  }
  for (const [bz, color] of [[-0.36, '#a0453a'], [0.34, '#33507a']] as const) {
    const benchCushion = new Mesh(
      builder.addGeometry(new RoundedBoxGeometry(0.42, 0.12, 0.62, 3, 0.05)),
      builder.material(new MeshStandardMaterial({ color, roughness: 0.92, metalness: 0 })),
    )
    benchCushion.position.set(0.02, 0.53, bz)
    benchCushion.castShadow = true
    bench.add(benchCushion)
  }
  scene.add(bench)

  // ── 잔치 깃발 줄과 매단 등불 ──────────────────────────────────────────
  const pennantStrings = [
    { from: [-4.16, 2.86, 2.95] as const, to: [4.16, 2.9, 2.72] as const, sag: 0.4, count: 17, seed: 541 },
    { from: [-4.5, 2.34, -1.7] as const, to: [4.5, 2.38, -1.9] as const, sag: 0.32, count: 18, seed: 547 },
  ]
  addPennantStrings(builder, pennantStrings)
  for (const [px, pz, ph] of [[-4.18, 2.9, 3.05], [4.18, 2.7, 3.08]] as const) {
    const post = new Mesh(builder.addGeometry(new CylinderGeometry(0.055, 0.07, ph, 8)), darkWoodMaterial)
    post.position.set(px, ph / 2, pz)
    post.castShadow = true
    scene.add(post)
  }

  // 밧줄에 매단 등잔 둘 — 따뜻한 불빛이 마당을 데운다.
  const pendantRopeMaterial = builder.material(new MeshStandardMaterial({ color: '#6d5233', roughness: 0.95, metalness: 0 }))
  const hangingLamps: ReturnType<typeof createClayOilLamp>[] = []
  const hangingLights: PointLight[] = []
  for (const [lx, ly, lz, drop, lightIntensity] of [[-1.45, 2.52, 2.86, 0.34, 8.5], [0.85, 2.36, -1.8, 0.3, 7]] as const) {
    const lamp = createClayOilLamp(builder)
    lamp.group.position.set(lx, ly - drop, lz)
    lamp.group.scale.setScalar(0.85)
    lamp.group.rotation.y = lx * 0.8
    scene.add(lamp.group)
    hangingLamps.push(lamp)
    const rope = new Mesh(builder.addGeometry(new CylinderGeometry(0.008, 0.008, drop, 5)), pendantRopeMaterial)
    rope.position.set(lx, ly - drop / 2, lz)
    scene.add(rope)
    const light = new PointLight('#ffb45e', lightIntensity, 8, 2)
    light.position.set(lx, ly - drop + 0.22, lz)
    scene.add(light)
    hangingLights.push(light)
  }

  // ── 담장 밖 감람나무와 사이프러스 ─────────────────────────────────────
  const oliveTrees: OliveTree[] = []
  for (const spec of [
    { x: -5.75, z: 0.6, scale: 1.0, seed: 221 },
    { x: 5.85, z: 0.2, scale: 0.94, seed: 227 },
    { x: 6.15, z: 4.3, scale: 0.98, seed: 233 },
    { x: -5.9, z: 4.9, scale: 0.92, seed: 239 },
  ]) {
    const tree = createOliveTree(spec.seed, spec.scale, ['#3d4b3c', '#323f31', '#495845'])
    tree.group.position.set(spec.x, 0, spec.z)
    tree.group.rotation.y = spec.seed * 0.9
    scene.add(tree.group)
    oliveTrees.push(tree)
  }
  for (const [tx, tz, th] of [[-6.6, -3.5, 3.4], [6.7, -3.9, 3.8], [-5.6, -5.8, 3.1], [5.9, -6.0, 3.6]] as const) {
    const cypress = new Mesh(
      builder.addGeometry(new ConeGeometry(0.52, th, 8)),
      builder.material(new MeshStandardMaterial({ color: '#27342f', roughness: 1, metalness: 0, flatShading: true })),
    )
    cypress.position.set(tx, th / 2, tz)
    cypress.castShadow = true
    scene.add(cypress)
  }

  // 해 질 녘을 떠도는 반딧불 같은 먼지.
  const motes = addDustMotes(builder, 173, 56, '#ffd79a', 0.08, {
    x: [-3.8, 3.8],
    y: [0.45, 3.0],
    z: [-2.6, 4.0],
  })

  // 2.3m 황금 근접 링.
  const ringView = createProximityRing(builder)
  scene.add(ringView.group)

  // ── 조명 ───────────────────────────────────────────────────────────────
  const hemisphere = new HemisphereLight('#8676c2', '#3d2f2a', 0.95)
  scene.add(hemisphere)
  const sunsetLight = new DirectionalLight('#ffb27a', 1.7)
  sunsetLight.position.set(-5.5, 7.5, -6)
  sunsetLight.target.position.set(0, 0.5, 0.2)
  sunsetLight.castShadow = true
  sunsetLight.shadow.mapSize.set(1024, 1024)
  sunsetLight.shadow.camera.left = -9
  sunsetLight.shadow.camera.right = 9
  sunsetLight.shadow.camera.top = 9
  sunsetLight.shadow.camera.bottom = -7
  sunsetLight.shadow.camera.near = 1
  sunsetLight.shadow.camera.far = 36
  sunsetLight.shadow.bias = -0.0009
  sunsetLight.shadow.normalBias = 0.025
  scene.add(sunsetLight, sunsetLight.target)
  const duskFill = new DirectionalLight('#7d8fd6', 0.34)
  duskFill.position.set(3, 6, 8)
  duskFill.target.position.set(0, 1, 0.4)
  scene.add(duskFill, duskFill.target)

  const waterColor = new Color('#2f5c6c')
  const wineColor = new Color('#7c1f37')
  const waterGlow = new Color('#103842')
  const wineGlow = new Color('#5a1226')
  const lampBase = [8.5, 7]
  const hangingLightBaseX = hangingLights.map((light) => light.position.x)

  return {
    addPlayer(avatar) {
      scene.add(avatar.root)
    },
    update(state, elapsed, dawn, reducedMotion) {
      const t = state.nowMs / 1000
      const flicker = reducedMotion
        ? 0
        : Math.sin(t * 11.3) * 0.08 + Math.sin(t * 23.7 + 1.2) * 0.05 + Math.sin(t * 5.1) * 0.04
      hangingLights.forEach((light, index) => {
        light.intensity = (lampBase[index] ?? 7) * (1 + flicker * 1.4) * (1 + dawn * 0.3)
        light.position.x = (hangingLightBaseX[index] ?? 0) + (reducedMotion ? 0 : Math.sin(t * 6.1 + index) * 0.012)
      })
      for (const lamp of hangingLamps) {
        lamp.flame.scale.set(1 + flicker * 0.8, 1 + flicker * 1.3, 1 + flicker * 0.8)
        lamp.core.scale.copy(lamp.flame.scale)
        lamp.haloMaterial.opacity = 0.72 + flicker * 0.5
        lamp.halo.rotation.z = t * 0.12
      }
      tableLamp.flame.scale.set(1 + flicker * 0.8, 1 + flicker * 1.3, 1 + flicker * 0.8)
      tableLamp.core.scale.copy(tableLamp.flame.scale)
      tableLamp.haloMaterial.opacity = 0.6 + flicker * 0.4

      // 표적: 항아리 속 물이 포도주빛으로 물든다.
      jarRow.waterMaterial.color.copy(waterColor).lerp(wineColor, dawn)
      jarRow.waterMaterial.emissive.copy(waterGlow).lerp(wineGlow, dawn)
      jarRow.waterMaterial.emissiveIntensity = 0.45 + dawn * 0.5

      doorRotation(doors, dawn * 1.18)
      beamMaterial.opacity = dawn * 0.13
      dawnLight.intensity = dawn * 44
      dawnFill.intensity = dawn * 15
      sunsetLight.intensity = 1.7 + dawn * 0.55
      hemisphere.intensity = 0.95 + dawn * 0.26
      sunsetGlowMat.opacity = 0.8 + dawn * 0.18
      sunsetCoreMat.opacity = 0.94 + dawn * 0.06
      sunGroup.scale.setScalar(1 + dawn * 0.08)
      duskFill.intensity = 0.34 + dawn * 0.2

      for (const tree of oliveTrees) {
        for (const leaf of tree.foliage) {
          leaf.mesh.position.y = leaf.baseY + (reducedMotion ? 0 : Math.sin(elapsed * 1.1 + leaf.phase) * 0.035)
          leaf.mesh.rotation.z = reducedMotion ? 0 : Math.sin(elapsed * 0.9 + leaf.phase) * 0.035
        }
      }

      const posAttr = motes.points.geometry.getAttribute('position') as { array: Float32Array; needsUpdate: boolean }
      if (!reducedMotion) {
        for (let i = 0; i < motes.phases.length; i++) {
          const phase = motes.phases[i] as number
          posAttr.array[i * 3] = (motes.base[i * 3] as number) + Math.sin(elapsed * 0.45 + phase) * 0.26
          posAttr.array[i * 3 + 1] = (motes.base[i * 3 + 1] as number) + Math.sin(elapsed * 0.62 + phase * 1.3) * 0.18
          posAttr.array[i * 3 + 2] = (motes.base[i * 3 + 2] as number) + Math.cos(elapsed * 0.38 + phase) * 0.2
        }
        posAttr.needsUpdate = true
      }
      motes.material.opacity = 0.55 + dawn * 0.28

      const ring = state.ring ?? null
      ringView.group.visible = Boolean(ring)
      if (ring) {
        ringView.group.position.set(ring.x, 0, ring.z)
        const pulse = reducedMotion ? 0 : Math.sin(elapsed * 2.1) * 0.16
        ringView.edgeMaterial.opacity = 0.78 + pulse
        ringView.outerMaterial.opacity = 0.26 + pulse * 0.5
        ringView.discMaterial.opacity = 0.34 + pulse
      }
    },
    dispose() {
      oliveTrees.forEach((tree) => tree.dispose())
      tableLamp.dispose()
      hangingLamps.forEach((lamp) => lamp.dispose())
    },
  }
}

// ── ⑤ 들판의 식탁 (jesus-3) ───────────────────────────────────────────────

/** 보자기 천 — 상아색 리넨에 주홍·남색 테두리와 다이아몬드 격자. */
function fieldClothTexture() {
  const random = rng(293)
  return canvasTexture(512, 400, (ctx, w, h) => {
    ctx.fillStyle = '#efe3c4'
    ctx.fillRect(0, 0, w, h)
    ctx.globalAlpha = 0.07
    for (let i = 0; i < 520; i++) {
      ctx.fillStyle = random() > 0.5 ? '#ffffff' : '#8a7550'
      ctx.fillRect(random() * w, random() * h, 2 + random() * 14, 1)
    }
    ctx.globalAlpha = 1
    ctx.strokeStyle = '#b04a30'
    ctx.lineWidth = 16
    ctx.strokeRect(14, 14, w - 28, h - 28)
    ctx.strokeStyle = '#2f4a7a'
    ctx.lineWidth = 5
    ctx.strokeRect(32, 32, w - 64, h - 64)
    ctx.strokeStyle = 'rgba(176,74,48,0.8)'
    ctx.lineWidth = 3
    ctx.strokeRect(42, 42, w - 84, h - 84)
    ctx.strokeStyle = 'rgba(47,74,122,0.36)'
    ctx.lineWidth = 2
    for (let y = 0; y <= h + 70; y += 70) {
      for (let x = 0; x <= w + 70; x += 70) {
        ctx.beginPath()
        ctx.moveTo(x, y - 34)
        ctx.lineTo(x + 34, y)
        ctx.lineTo(x, y + 34)
        ctx.lineTo(x - 34, y)
        ctx.closePath()
        ctx.stroke()
      }
    }
    ctx.globalAlpha = 0.08
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = '#7a623c'
      ctx.beginPath()
      ctx.ellipse(random() * w, random() * h, 10 + random() * 30, 6 + random() * 16, random() * Math.PI, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  })
}

/** 보리떡 겉면 — 구운 껍질과 굵은 칼집. */
function barleyBreadTexture() {
  const random = rng(307)
  return canvasTexture(128, 64, (ctx, w, h) => {
    const base = ctx.createLinearGradient(0, 0, 0, h)
    base.addColorStop(0, '#d39a55')
    base.addColorStop(0.55, '#b2763a')
    base.addColorStop(1, '#8a5626')
    ctx.fillStyle = base
    ctx.fillRect(0, 0, w, h)
    ctx.globalAlpha = 0.35
    for (let i = 0; i < 70; i++) {
      ctx.fillStyle = random() > 0.5 ? '#e2b672' : '#7a4a1e'
      ctx.beginPath()
      ctx.ellipse(random() * w, random() * h, 3 + random() * 8, 1.5 + random() * 3, random() * Math.PI, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
    ctx.strokeStyle = 'rgba(244, 214, 150, 0.72)'
    ctx.lineWidth = 3.2
    ctx.lineCap = 'round'
    for (let i = 0; i < 4; i++) {
      const x = 18 + i * 30
      ctx.beginPath()
      ctx.moveTo(x, h * 0.2)
      ctx.lineTo(x + 16, h * 0.8)
      ctx.stroke()
    }
  })
}

/** 버드나무 채로 엮은 바구니 무늬. */
function wickerTexture() {
  return canvasTexture(
    128,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#c0914f'
      ctx.fillRect(0, 0, w, h)
      ctx.lineWidth = 5
      for (let i = -h; i < w + h; i += 16) {
        ctx.strokeStyle = 'rgba(120,82,36,0.85)'
        ctx.beginPath()
        ctx.moveTo(i, 0)
        ctx.lineTo(i + h, h)
        ctx.stroke()
        ctx.strokeStyle = 'rgba(236,196,124,0.7)'
        ctx.beginPath()
        ctx.moveTo(i + h, 0)
        ctx.lineTo(i, h)
        ctx.stroke()
      }
      ctx.strokeStyle = 'rgba(96,64,28,0.55)'
      ctx.lineWidth = 3
      for (let y = 8; y < h; y += 22) {
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(w, y)
        ctx.stroke()
      }
    },
    { repeat: [3, 1.4] },
  )
}

/** 들판 너머 언덕에 앉아 있는 큰 무리 — 능선과 무리 실루엣을 한 장에 그린다. */
function crowdHillTexture() {
  const random = rng(311)
  return canvasTexture(1024, 320, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h)
    const grass = ctx.createLinearGradient(0, h * 0.36, 0, h)
    grass.addColorStop(0, '#a7c68c')
    grass.addColorStop(0.28, '#93b565')
    grass.addColorStop(0.6, '#7fa555')
    grass.addColorStop(1, '#6c8f49')
    ctx.fillStyle = grass
    ctx.beginPath()
    ctx.moveTo(0, h)
    ctx.lineTo(0, h * 0.52)
    ctx.quadraticCurveTo(w * 0.16, h * 0.4, w * 0.34, h * 0.46)
    ctx.quadraticCurveTo(w * 0.52, h * 0.52, w * 0.7, h * 0.42)
    ctx.quadraticCurveTo(w * 0.86, h * 0.34, w, h * 0.44)
    ctx.lineTo(w, h)
    ctx.closePath()
    ctx.fill()
    ctx.globalAlpha = 0.16
    for (let i = 0; i < 300; i++) {
      const gx = random() * w
      const gy = h * (0.44 + random() * 0.54)
      ctx.fillStyle = random() > 0.5 ? '#c6d98a' : '#4f7238'
      ctx.beginPath()
      ctx.ellipse(gx, gy, 4 + random() * 12, 1.5 + random() * 3, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
    const robes = ['#c9533f', '#e0b04a', '#4f73a8', '#ddd4c0', '#7f5594', '#3f8d7a', '#cc7e3c', '#8f9d72', '#b0463f', '#d8c48e']
    const rows = 6
    for (let row = 0; row < rows; row++) {
      const t = row / (rows - 1)
      const rowY = h * (0.44 + t * 0.24)
      const size = 6.5 + t * 10
      const step = 14 + t * 10
      const count = Math.floor(w / step)
      for (let i = 0; i < count; i++) {
        if (random() < 0.1) continue
        const cx = (i + 0.5) * step + (random() - 0.5) * step * 0.7
        const cy = rowY + (random() - 0.5) * size * 0.6
        ctx.globalAlpha = 0.72 + t * 0.26
        ctx.fillStyle = robes[Math.floor(random() * robes.length)] as string
        ctx.beginPath()
        ctx.moveTo(cx - size * 0.62, cy + size * 0.9)
        ctx.lineTo(cx - size * 0.32, cy + size * 0.1)
        ctx.lineTo(cx + size * 0.32, cy + size * 0.1)
        ctx.lineTo(cx + size * 0.62, cy + size * 0.9)
        ctx.closePath()
        ctx.fill()
        ctx.fillStyle = random() > 0.5 ? '#e4b58d' : '#c99a72'
        ctx.beginPath()
        ctx.arc(cx, cy - size * 0.05, size * 0.3, 0, Math.PI * 2)
        ctx.fill()
        if (random() > 0.55) {
          ctx.fillStyle = random() > 0.5 ? '#e8dcc2' : '#8a6a4a'
          ctx.beginPath()
          ctx.arc(cx, cy - size * 0.14, size * 0.32, Math.PI, 0)
          ctx.fill()
        }
      }
    }
    ctx.globalAlpha = 1
  })
}

/** 문 너머 햇살 내리쬐는 푸른 언덕과 황금빛 길. */
function fieldVistaTexture() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, '#6fb0e6')
    sky.addColorStop(0.42, '#bfe0f2')
    sky.addColorStop(0.58, '#ffe9b4')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, w, h)
    const sun = ctx.createRadialGradient(w * 0.62, h * 0.3, 3, w * 0.62, h * 0.3, w * 0.3)
    sun.addColorStop(0, 'rgba(255,255,240,1)')
    sun.addColorStop(0.3, 'rgba(255,240,190,0.9)')
    sun.addColorStop(1, 'rgba(255,220,140,0)')
    ctx.fillStyle = sun
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#9cc28a'
    ctx.beginPath()
    ctx.moveTo(0, h * 0.56)
    ctx.quadraticCurveTo(w * 0.3, h * 0.46, w * 0.55, h * 0.54)
    ctx.quadraticCurveTo(w * 0.8, h * 0.6, w, h * 0.5)
    ctx.lineTo(w, h)
    ctx.lineTo(0, h)
    ctx.fill()
    ctx.fillStyle = '#7da552'
    ctx.beginPath()
    ctx.moveTo(0, h * 0.68)
    ctx.quadraticCurveTo(w * 0.3, h * 0.6, w * 0.55, h * 0.68)
    ctx.quadraticCurveTo(w * 0.8, h * 0.74, w, h * 0.64)
    ctx.lineTo(w, h)
    ctx.lineTo(0, h)
    ctx.fill()
    ctx.fillStyle = '#f4dd9a'
    ctx.beginPath()
    ctx.moveTo(w * 0.34, h)
    ctx.quadraticCurveTo(w * 0.44, h * 0.8, w * 0.5, h * 0.66)
    ctx.quadraticCurveTo(w * 0.56, h * 0.8, w * 0.66, h)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#4f7a42'
    for (const [tx, ty, tr] of [[0.2, 0.6, 0.07], [0.82, 0.57, 0.075]] as const) {
      ctx.beginPath()
      ctx.ellipse(tx * w, ty * h, tr * w, tr * h, 0, 0, Math.PI * 2)
      ctx.fill()
    }
  })
}

/** 물고기 한 마리 — 은빛 몸통·꼬리·등지느러미·눈. */
function createFieldFish(builder: SceneBuilder, bodyMaterial: Material, eyeMaterial: Material) {
  const group = new Group()
  const bodyGeometry = builder.addGeometry(new SphereGeometry(1, 18, 12))
  bodyGeometry.scale(0.26, 0.095, 0.055)
  const body = new Mesh(bodyGeometry, bodyMaterial)
  body.castShadow = true
  group.add(body)
  const tailGeometry = builder.addGeometry(new ConeGeometry(0.085, 0.19, 8))
  tailGeometry.scale(1, 1, 0.3)
  tailGeometry.rotateZ(Math.PI / 2)
  const tail = new Mesh(tailGeometry, bodyMaterial)
  tail.position.set(-0.3, 0, 0)
  group.add(tail)
  const finGeometry = builder.addGeometry(new ConeGeometry(0.05, 0.12, 5))
  finGeometry.scale(1, 1, 0.25)
  const fin = new Mesh(finGeometry, bodyMaterial)
  fin.position.set(0.02, 0.1, 0)
  fin.rotation.z = -0.25
  group.add(fin)
  const eyeGeometry = builder.addGeometry(new SphereGeometry(0.016, 8, 6))
  for (const side of [-1, 1] as const) {
    const eye = new Mesh(eyeGeometry, eyeMaterial)
    eye.position.set(0.2, 0.028, side * 0.05)
    group.add(eye)
  }
  return group
}

function buildField(builder: SceneBuilder): InternalScene {
  const scene = builder.scene
  const SUN_X = 1.9
  const SUN_Y = 6.7
  const SUN_Z = -26
  const MOUND = { cx: 0, cy: -1.3, cz: -9.8, rx: 9.6, ry: 4.2, rz: 4.3 }
  const moundY = (x: number, z: number) => {
    const nx = (x - MOUND.cx) / MOUND.rx
    const nz = (z - MOUND.cz) / MOUND.rz
    const k = 1 - nx * nx - nz * nz
    return k <= 0 ? 0 : MOUND.cy + MOUND.ry * Math.sqrt(k)
  }

  // ── 하늘: 한낮 지난 오후의 푸른 하늘에서 따스한 지평선으로 ────────────
  addBackdrop(builder, [
    [0, '#2c6cb0'],
    [0.3, '#4f8fcf'],
    [0.52, '#7fb4e0'],
    [0.66, '#b7d8ec'],
    [0.74, '#f2e6c2'],
    [0.82, '#ffe0a0'],
    [1, '#ffd68c'],
  ])

  // 먼 푸른 능선.
  const farHillsTexture = builder.addTexture(
    canvasTexture(512, 256, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h)
      const hill = (fill: string, peaks: readonly [number, number][]) => {
        ctx.fillStyle = fill
        ctx.beginPath()
        ctx.moveTo(0, h)
        ctx.lineTo(0, peaks[0]![1] * h)
        for (let i = 1; i < peaks.length; i++) {
          const [px, py] = peaks[i]!
          const [prevX, prevY] = peaks[i - 1]!
          ctx.quadraticCurveTo(((prevX + px) / 2) * w, Math.min(prevY, py) * h - 6, px * w, py * h)
        }
        ctx.lineTo(w, h)
        ctx.closePath()
        ctx.fill()
      }
      hill('rgba(150, 186, 186, 0.8)', [
        [0, 0.62], [0.12, 0.54], [0.24, 0.6], [0.38, 0.52], [0.52, 0.6], [0.66, 0.5], [0.8, 0.6], [0.92, 0.54], [1, 0.6],
      ])
      hill('rgba(112, 156, 140, 0.86)', [
        [0, 0.68], [0.1, 0.62], [0.22, 0.67], [0.35, 0.6], [0.48, 0.68], [0.62, 0.62], [0.76, 0.68], [0.88, 0.62], [1, 0.67],
      ])
    }),
  )
  const farHillsMaterial = builder.material(
    new MeshBasicMaterial({ map: farHillsTexture, transparent: true, depthWrite: false, fog: false }),
  )
  const farHills = new Mesh(builder.addGeometry(new PlaneGeometry(130, 16)), farHillsMaterial)
  farHills.position.set(0, 2.4, -38)
  farHills.renderOrder = -10
  scene.add(farHills)

  // 오후의 흰 구름.
  const cloudTexture = builder.addTexture(
    canvasTexture(512, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h)
      const random = rng(317)
      for (let i = 0; i < 26; i++) {
        const cx = w * (0.14 + random() * 0.72)
        const cy = h * (0.38 + random() * 0.3)
        const rx = 30 + random() * 60
        const ry = 10 + random() * 14
        const gradient = ctx.createRadialGradient(cx, cy, 1, cx, cy, rx)
        gradient.addColorStop(0, 'rgba(255,255,255,0.92)')
        gradient.addColorStop(1, 'rgba(255,255,255,0)')
        ctx.fillStyle = gradient
        ctx.save()
        ctx.translate(cx, cy)
        ctx.scale(1, ry / rx)
        ctx.translate(-cx, -cy)
        ctx.beginPath()
        ctx.arc(cx, cy, rx, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }
    }),
  )
  const clouds: { mesh: Mesh; baseX: number; drift: number }[] = []
  for (const spec of [
    { x: -11, y: 12.4, z: -36, w: 32, h: 8, opacity: 0.9, drift: 0.05 },
    { x: 11, y: 10.2, z: -34, w: 26, h: 6.6, opacity: 0.82, drift: 0.04 },
    { x: 1.5, y: 14.2, z: -38, w: 30, h: 6.8, opacity: 0.66, drift: 0.06 },
  ]) {
    const material = builder.material(
      new MeshBasicMaterial({ map: cloudTexture, transparent: true, depthWrite: false, opacity: spec.opacity, fog: false }),
    )
    const cloud = new Mesh(builder.addGeometry(new PlaneGeometry(spec.w, spec.h)), material)
    cloud.position.set(spec.x, spec.y, spec.z)
    cloud.renderOrder = -9
    scene.add(cloud)
    clouds.push({ mesh: cloud, baseX: spec.x, drift: spec.drift })
  }

  // 오후의 해 — 넓은 후광 · 밝은 광휘 · 해 코어.
  const sunGroup = new Group()
  sunGroup.position.set(SUN_X, SUN_Y, SUN_Z)
  const sunHaloMat = builder.material(
    new MeshBasicMaterial({
      map: builder.addTexture(glowTexture('rgba(255, 232, 176, 0.5)', 'rgba(255, 210, 130, 0.12)')),
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: false,
      opacity: 0.6,
    }),
  )
  const sunHalo = new Mesh(builder.addGeometry(new PlaneGeometry(34, 34)), sunHaloMat)
  sunHalo.position.z = -0.3
  sunHalo.renderOrder = -9
  const sunGlowMat = builder.material(
    new MeshBasicMaterial({
      map: builder.addTexture(glowTexture('rgba(255, 248, 220, 0.95)', 'rgba(255, 214, 140, 0.45)')),
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: false,
      opacity: 0.86,
    }),
  )
  const sunGlow = new Mesh(builder.addGeometry(new PlaneGeometry(15, 15)), sunGlowMat)
  sunGlow.position.z = -0.2
  sunGlow.renderOrder = -8
  const sunCoreTexture = builder.addTexture(
    canvasTexture(128, 128, (ctx, w, h) => {
      const gradient = ctx.createRadialGradient(w * 0.5, h * 0.5, 2, w / 2, h / 2, w / 2)
      gradient.addColorStop(0, '#fffdf2')
      gradient.addColorStop(0.56, '#fff3c8')
      gradient.addColorStop(0.86, '#ffe08f')
      gradient.addColorStop(1, '#ffd074')
      ctx.fillStyle = gradient
      ctx.beginPath()
      ctx.arc(w / 2, h / 2, w / 2 - 1, 0, Math.PI * 2)
      ctx.fill()
    }),
  )
  const sunCoreMat = builder.material(
    new MeshBasicMaterial({ map: sunCoreTexture, fog: false, transparent: true, opacity: 0.97 }),
  )
  const sunCore = new Mesh(builder.addGeometry(new CircleGeometry(1.7, 40)), sunCoreMat)
  sunCore.renderOrder = -7
  sunGroup.add(sunHalo, sunGlow, sunCore)
  scene.add(sunGroup)

  // 문이 열릴 때 퍼지는 오후 햇살 광선.
  const sunRaysTexture = builder.addTexture(
    canvasTexture(256, 256, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h)
      const random = rng(373)
      for (let i = 0; i < 16; i++) {
        const angle = (i / 16) * Math.PI * 2 + random() * 0.18
        const length = 78 + random() * 48
        const halfWidth = 0.035 + random() * 0.045
        const g = ctx.createRadialGradient(w / 2, h / 2, 8, w / 2, h / 2, length)
        g.addColorStop(0, 'rgba(255, 246, 212, 0.55)')
        g.addColorStop(0.55, 'rgba(255, 226, 156, 0.22)')
        g.addColorStop(1, 'rgba(255, 214, 140, 0)')
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.moveTo(w / 2, h / 2)
        ctx.lineTo(w / 2 + Math.cos(angle - halfWidth) * length, h / 2 + Math.sin(angle - halfWidth) * length)
        ctx.lineTo(w / 2 + Math.cos(angle + halfWidth) * length, h / 2 + Math.sin(angle + halfWidth) * length)
        ctx.closePath()
        ctx.fill()
      }
      ctx.globalCompositeOperation = 'destination-out'
      const hole = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, 40)
      hole.addColorStop(0, 'rgba(0,0,0,1)')
      hole.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = hole
      ctx.fillRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'source-over'
    }),
  )
  const sunRaysMat = builder.material(
    new MeshBasicMaterial({
      map: sunRaysTexture,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: false,
      opacity: 0,
    }),
  )
  const sunRays = new Mesh(builder.addGeometry(new PlaneGeometry(30, 30)), sunRaysMat)
  sunRays.position.set(SUN_X, SUN_Y, SUN_Z + 0.6)
  sunRays.renderOrder = -6
  scene.add(sunRays)

  // ── 초록 들판 ──────────────────────────────────────────────────────────
  const groundTexture = builder.addTexture(
    groundNoiseTexture('#7fa152', ['#94b661', '#6b8d45', '#a9c376', '#5f8040', '#8db15e'], 520, 41, [9, 9]),
  )
  const groundMaterial = builder.material(
    new MeshStandardMaterial({ map: groundTexture, color: '#eff6de', roughness: 1, metalness: 0 }),
  )
  const groundGeometry = builder.addGeometry(new PlaneGeometry(60, 46))
  groundGeometry.rotateX(-Math.PI / 2)
  const ground = new Mesh(groundGeometry, groundMaterial)
  ground.position.set(0, 0, 8)
  ground.receiveShadow = true
  scene.add(ground)

  // 발길이 닳은 흙길 — 입구에서 문까지.
  const pathTex = builder.addTexture(pathTexture('#c9b183', ['#dcc79a', '#a48f66', '#e6d4a8', '#b09a70'], 37))
  const pathMaterial = builder.material(
    new MeshStandardMaterial({
      map: pathTex,
      transparent: true,
      roughness: 1,
      metalness: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  )
  const pathGeometry = builder.addGeometry(new PlaneGeometry(2.0, 15.6))
  pathGeometry.rotateX(-Math.PI / 2)
  const path = new Mesh(pathGeometry, pathMaterial)
  path.position.set(0, 0.012, 0.4)
  path.receiveShadow = true
  scene.add(path)

  // 문 뒤로 완만하게 솟는 풀언덕.
  const moundGeometry = builder.addGeometry(new SphereGeometry(1, 36, 18))
  moundGeometry.scale(MOUND.rx, MOUND.ry, MOUND.rz)
  const moundMaterial = builder.material(
    new MeshStandardMaterial({ map: groundTexture, color: '#b4d58c', roughness: 1, metalness: 0 }),
  )
  const mound = new Mesh(moundGeometry, moundMaterial)
  mound.position.set(MOUND.cx, MOUND.cy, MOUND.cz)
  mound.receiveShadow = true
  scene.add(mound)

  // 언덕 위에 앉아 있는 큰 무리 — 한 장 그림.
  const crowdHillMaterial = builder.material(
    new MeshBasicMaterial({ map: builder.addTexture(crowdHillTexture()), transparent: true, depthWrite: false }),
  )
  const crowdHill = new Mesh(builder.addGeometry(new PlaneGeometry(64, 10)), crowdHillMaterial)
  crowdHill.position.set(0, 4.6, -19)
  crowdHill.renderOrder = -6
  scene.add(crowdHill)

  // 가까이 앉은 사람들 — 멀리는 절차적 수염 없는 실루엣.
  {
    const random = rng(331)
    const robeColors = ['#c9533f', '#e0b04a', '#4f73a8', '#ddd4c0', '#7f5594', '#3f8d7a', '#cc7e3c', '#8f9d72']
    const robeGeometry = builder.addGeometry(new ConeGeometry(0.25, 0.72, 7))
    const headGeometry = builder.addGeometry(new SphereGeometry(0.11, 10, 8))
    const headMaterial = builder.material(new MeshStandardMaterial({ color: '#dfae86', roughness: 0.9, metalness: 0 }))
    const figureSpots: [number, number][] = [
      [-5.2, -6.6], [-4.0, -7.0], [-2.7, -7.5], [-1.5, -7.9], [1.6, -7.7], [2.9, -7.2], [4.1, -6.8], [5.2, -6.4], [-3.3, -8.3], [3.5, -8.2], [0.2, -8.5], [-0.9, -6.6],
    ]
    for (const [fx, fz] of figureSpots) {
      const fy = moundY(fx, fz)
      if (fy < 0.35) continue
      const robe = new Mesh(
        robeGeometry,
        builder.material(
          new MeshStandardMaterial({ color: robeColors[Math.floor(random() * robeColors.length)] as string, roughness: 0.92, metalness: 0, flatShading: true }),
        ),
      )
      const scale = 0.85 + random() * 0.2
      const group = new Group()
      robe.position.y = 0.34
      const head = new Mesh(headGeometry, headMaterial)
      head.position.y = 0.79
      group.add(robe, head)
      group.position.set(fx, fy - 0.06, fz)
      group.rotation.y = (random() - 0.5) * 0.9
      group.scale.setScalar(scale)
      scene.add(group)
    }
  }

  // ── 들판 문 — 돌 아치와 나무 두 짝 문 ─────────────────────────────────
  const gateZ = -4.35
  const openingHalf = 1.06
  const springY = 1.9
  const pillarW = 0.9
  const pillarDepth = 0.96
  for (const side of [-1, 1] as const) {
    const px = side * (openingHalf + pillarW / 2 + 0.02)
    for (let row = 0; row < 5; row++) {
      addStoneBlock(
        builder,
        px + (row % 2 === 0 ? -0.02 : 0.02) * side,
        0.2 + row * 0.4,
        gateZ + (row % 2 === 0 ? 0.015 : -0.015),
        pillarW * (0.95 + ((row * 5) % 4) * 0.02),
        0.39,
        pillarDepth,
        { color: row % 2 === 0 ? '#cfc3a8' : '#c2b69a', radius: 0.05 },
      )
    }
    addStoneBlock(builder, px, springY + 0.19, gateZ, pillarW + 0.16, 0.24, pillarDepth + 0.12, {
      color: '#d6cbb0',
      radius: 0.06,
    })
    addStoneBlock(builder, px, 3.4, gateZ, pillarW * 0.92, 1.96, pillarDepth * 0.94, {
      color: side < 0 ? '#c6b99d' : '#cabda1',
      radius: 0.055,
    })
  }
  const archRadius = openingHalf + 0.28
  const archCount = 9
  for (let i = 0; i < archCount; i++) {
    const theta = ((i + 0.5) / archCount) * Math.PI
    addStoneBlock(
      builder,
      Math.cos(theta) * archRadius,
      springY + Math.sin(theta) * archRadius,
      gateZ,
      0.56,
      0.52,
      pillarDepth + 0.04,
      { rotationZ: theta - Math.PI / 2, color: i % 2 === 0 ? '#d2c6ab' : '#c5b99d', radius: 0.05 },
    )
  }
  const archTopWall = buildStoneWall(builder, {
    from: [-(openingHalf + pillarW + 0.34), gateZ],
    to: [openingHalf + pillarW + 0.34, gateZ],
    courses: 2,
    blockWidth: 0.62,
    blockHeight: 0.4,
    depth: 0.88,
    seed: 79,
    minFraction: 1,
    color: '#c9bc9f',
  })
  if (archTopWall) archTopWall.position.y = 3.34
  addStoneBlock(builder, 0, 4.22, gateZ, openingHalf * 2 + pillarW * 2 + 0.94, 0.26, 1.06, {
    color: '#d8ccb1',
    radius: 0.06,
  })
  buildStoneWall(builder, { from: [-5.2, gateZ], to: [-(openingHalf + pillarW + 0.3), gateZ], courses: 9, blockWidth: 0.6, blockHeight: 0.4, depth: 0.6, seed: 85, minFraction: 0.84, color: '#c1b598' })
  buildStoneWall(builder, { from: [openingHalf + pillarW + 0.3, gateZ], to: [5.2, gateZ], courses: 9, blockWidth: 0.6, blockHeight: 0.4, depth: 0.6, seed: 91, minFraction: 0.86, color: '#c4b89b' })

  // 문 너머 햇살 가득한 언덕 — 문이 열리면 이 빛이 쏟아진다.
  const vistaMaterial = builder.material(
    new MeshBasicMaterial({ map: builder.addTexture(fieldVistaTexture()), fog: false, toneMapped: false }),
  )
  const vista = new Mesh(builder.addGeometry(new PlaneGeometry(2.5, 3.26)), vistaMaterial)
  vista.position.set(0, 1.63, -5.12)
  scene.add(vista)

  // 나무 두 짝 문 — 경첩 그룹을 회전시켜 안쪽으로 열린다.
  const doorMaterial = builder.material(new MeshStandardMaterial({ color: '#8a653f', roughness: 0.86, metalness: 0.02 }))
  const plankMaterial = builder.material(new MeshStandardMaterial({ color: '#6a4a2c', roughness: 0.9, metalness: 0.02 }))
  const ironMaterial = builder.material(new MeshStandardMaterial({ color: '#4a4038', roughness: 0.6, metalness: 0.42 }))
  const doorWidth = openingHalf - 0.03
  const doorHeight = 2.62
  const doorGeometry = builder.addGeometry(new RoundedBoxGeometry(doorWidth, doorHeight, 0.09, 2, 0.02))
  const plankGeometry = builder.addGeometry(new BoxGeometry(0.035, doorHeight * 0.94, 0.105))
  const bandGeometry = builder.addGeometry(new BoxGeometry(doorWidth * 0.9, 0.085, 0.115))
  const ringGeometry = builder.addGeometry(new TorusGeometry(0.07, 0.018, 8, 16))
  const doors: { hinge: Group; side: -1 | 1 }[] = []
  for (const side of [-1, 1] as const) {
    const hinge = new Group()
    hinge.position.set(side * (openingHalf - 0.015), 0.02 + doorHeight / 2, gateZ + 0.12)
    const panel = new Mesh(doorGeometry, doorMaterial)
    panel.position.x = -side * (doorWidth / 2)
    panel.castShadow = true
    panel.receiveShadow = true
    hinge.add(panel)
    for (const offset of [-0.3, 0, 0.3]) {
      const plank = new Mesh(plankGeometry, plankMaterial)
      plank.position.set(-side * (doorWidth / 2 + offset), 0, 0.03)
      hinge.add(plank)
    }
    for (const y of [-0.86, 0.64]) {
      const band = new Mesh(bandGeometry, ironMaterial)
      band.position.set(-side * (doorWidth / 2), y, 0.04)
      hinge.add(band)
    }
    const ring = new Mesh(ringGeometry, ironMaterial)
    ring.position.set(-side * (doorWidth - 0.17), -0.04, 0.075)
    hinge.add(ring)
    scene.add(hinge)
    doors.push({ hinge, side })
  }
  addStoneBlock(builder, 0, 0.07, gateZ + 0.8, openingHalf * 2 + 0.7, 0.14, 0.68, { color: '#c3b79b', radius: 0.04 })

  // 오후 햇살 빛줄기.
  const beamTexture = builder.addTexture(
    canvasTexture(64, 256, (ctx, w, h) => {
      const gradient = ctx.createLinearGradient(0, 0, 0, h)
      gradient.addColorStop(0, 'rgba(255,244,208,0.9)')
      gradient.addColorStop(0.55, 'rgba(255,232,170,0.45)')
      gradient.addColorStop(1, 'rgba(255,226,150,0)')
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'destination-in'
      const side = ctx.createLinearGradient(0, 0, w, 0)
      side.addColorStop(0, 'rgba(0,0,0,0)')
      side.addColorStop(0.5, 'rgba(0,0,0,1)')
      side.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = side
      ctx.fillRect(0, 0, w, h)
    }),
  )
  const beamSpecs = [
    { x: 0.3, y: 1.6, z: -3.3, w: 0.8, h: 4.4, rotZ: 0.42, rotY: 0.08, opacity: 0.3 },
    { x: -0.3, y: 1.55, z: -3.2, w: 0.6, h: 4.0, rotZ: 0.34, rotY: -0.06, opacity: 0.22 },
    { x: 0.02, y: 1.5, z: -2.8, w: 1.2, h: 4.8, rotZ: 0.5, rotY: 0.02, opacity: 0.16 },
  ]
  const beams = beamSpecs.map((spec) => {
    const material = builder.material(
      new MeshBasicMaterial({
        map: beamTexture,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false,
        side: DoubleSide,
      }),
    )
    const beam = new Mesh(builder.addGeometry(new PlaneGeometry(spec.w, spec.h)), material)
    beam.position.set(spec.x, spec.y, spec.z)
    beam.rotation.z = spec.rotZ
    beam.rotation.y = spec.rotY
    scene.add(beam)
    return { beam, spec }
  })
  const dawnLight = new PointLight('#ffe2a4', 0, 22, 2)
  dawnLight.position.set(0, 1.95, -5.0)
  scene.add(dawnLight)
  const dawnFill = new PointLight('#ffedc4', 0, 16, 2)
  dawnFill.position.set(0, 1.4, -2.6)
  scene.add(dawnFill)

  // ── 보자기와 떡·물고기 ────────────────────────────────────────────────
  const clothTexture = builder.addTexture(fieldClothTexture())
  const clothMaterial = builder.material(
    new MeshStandardMaterial({ map: clothTexture, color: '#fbf5e6', roughness: 0.95, metalness: 0, side: DoubleSide }),
  )
  const clothGeometry = builder.addGeometry(new PlaneGeometry(2.6, 2.05, 18, 14))
  {
    const pos = clothGeometry.attributes.position
    if (pos) {
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i)
        const y = pos.getY(i)
        const lift = 0.05 + 0.05 * Math.cos(x * 1.9) * Math.cos(y * 1.8) + 0.014 * Math.sin(x * 5.2 + y * 3.4)
        pos.setZ(i, Math.max(0.012, lift))
      }
      pos.needsUpdate = true
      clothGeometry.computeVertexNormals()
    }
    clothGeometry.rotateX(-Math.PI / 2)
  }
  const cloth = new Mesh(clothGeometry, clothMaterial)
  cloth.position.set(-0.75, 0.02, 0.64)
  cloth.receiveShadow = true
  scene.add(cloth)

  const woodMaterial = builder.material(new MeshStandardMaterial({ color: '#8a5f3a', roughness: 0.82, metalness: 0.02 }))
  const breadTexture = builder.addTexture(barleyBreadTexture())
  const breadMaterial = builder.material(new MeshStandardMaterial({ map: breadTexture, roughness: 0.85, metalness: 0 }))
  const loafGeometry = builder.addGeometry(new SphereGeometry(0.13, 18, 12))
  loafGeometry.scale(1.08, 0.62, 1.0)
  const breadPlatter = new Mesh(builder.addGeometry(new CylinderGeometry(0.42, 0.44, 0.05, 28)), woodMaterial)
  breadPlatter.position.set(-1.55, 0.085, 0.4)
  breadPlatter.castShadow = true
  breadPlatter.receiveShadow = true
  scene.add(breadPlatter)
  const loafSpecs: [number, number, number][] = [
    [-1.55, 0.4, 0.15],
    [-1.74, 0.4, 0.46],
    [-1.36, 0.4, 0.46],
    [-1.55, 0.4, 0.66],
    [-1.52, 0.4, 0.36],
  ]
  loafSpecs.forEach(([lx, , lz], index) => {
    const loaf = new Mesh(loafGeometry, breadMaterial)
    loaf.position.set(lx, index === 4 ? 0.19 : 0.155, index === 4 ? 0.36 : lz)
    loaf.rotation.y = index * 1.1
    loaf.castShadow = true
    scene.add(loaf)
  })

  const plateMaterial = builder.material(new MeshStandardMaterial({ color: '#e6dcc6', roughness: 0.7, metalness: 0.02 }))
  const fishPlate = new Mesh(builder.addGeometry(new CylinderGeometry(0.34, 0.36, 0.04, 26)), plateMaterial)
  fishPlate.position.set(-0.95, 0.1, 0.9)
  fishPlate.castShadow = true
  fishPlate.receiveShadow = true
  scene.add(fishPlate)
  const fishMaterial = builder.material(
    new MeshStandardMaterial({ color: '#9fb5c2', roughness: 0.36, metalness: 0.45 }),
  )
  const fishEyeMaterial = builder.material(new MeshStandardMaterial({ color: '#1c1a18', roughness: 0.4, metalness: 0.1 }))
  const fishA = createFieldFish(builder, fishMaterial, fishEyeMaterial)
  fishA.position.set(-1.02, 0.2, 0.93)
  fishA.rotation.y = 0.55
  fishA.rotation.z = 0.04
  scene.add(fishA)
  const fishB = createFieldFish(builder, fishMaterial, fishEyeMaterial)
  fishB.position.set(-0.94, 0.21, 0.84)
  fishB.rotation.y = -0.4
  fishB.rotation.x = 0.18
  scene.add(fishB)

  // ── 바구니 더미 — 남은 부스러기를 담은 열두 바구니 ──────────────────
  const wickerMap = builder.addTexture(wickerTexture())
  const basketGeometry = builder.addGeometry(
    new LatheGeometry(
      [
        new Vector2(0.02, 0),
        new Vector2(0.155, 0.0),
        new Vector2(0.19, 0.025),
        new Vector2(0.222, 0.24),
        new Vector2(0.232, 0.29),
        new Vector2(0.25, 0.315),
        new Vector2(0.235, 0.33),
        new Vector2(0.2, 0.31),
      ],
      18,
    ),
  )
  const basketMaterial = builder.material(
    new MeshStandardMaterial({ map: wickerMap, color: '#e6c592', roughness: 0.92, metalness: 0, side: DoubleSide }),
  )
  const basketRimGeometry = builder.addGeometry(new TorusGeometry(0.242, 0.02, 7, 22))
  basketRimGeometry.rotateX(Math.PI / 2)
  const basketRimMaterial = builder.material(new MeshStandardMaterial({ color: '#8a6434', roughness: 0.9, metalness: 0 }))
  const basketHandleGeometry = builder.addGeometry(new TorusGeometry(0.2, 0.016, 6, 18, Math.PI))
  const crumbGeometry = builder.addGeometry(new SphereGeometry(0.05, 10, 8))
  const crumbMaterial = builder.material(new MeshStandardMaterial({ color: '#b97f42', roughness: 0.88, metalness: 0 }))
  const addBasket = (x: number, y: number, z: number, rotY: number, scale = 1, tilt = 0) => {
    const group = new Group()
    const body = new Mesh(basketGeometry, basketMaterial)
    body.castShadow = true
    body.receiveShadow = true
    const rim = new Mesh(basketRimGeometry, basketRimMaterial)
    rim.position.y = 0.312
    const handle = new Mesh(basketHandleGeometry, basketRimMaterial)
    handle.position.y = 0.318
    group.add(body, rim, handle)
    for (const [cx, cy, cz] of [[0.05, 0.26, 0.03], [-0.07, 0.24, -0.02], [0, 0.27, -0.08]] as const) {
      const crumb = new Mesh(crumbGeometry, crumbMaterial)
      crumb.position.set(cx, cy, cz)
      group.add(crumb)
    }
    group.position.set(x, y, z)
    group.rotation.y = rotY
    group.rotation.z = tilt
    group.scale.setScalar(scale)
    scene.add(group)
  }
  const basketSpecs: [number, number, number, number, number, number][] = [
    [2.12, 0, 0.22, 0.3, 1, 0],
    [2.58, 0, 0.22, 1.2, 1, 0],
    [2.12, 0, 0.68, 2.1, 1, 0],
    [2.58, 0, 0.68, 0.8, 1, 0],
    [2.22, 0.3, 0.22, 1.7, 0.94, 0.05],
    [2.5, 0.3, 0.46, 0.4, 0.92, -0.04],
    [2.22, 0.3, 0.66, 2.6, 0.94, 0.03],
    [2.35, 0.59, 0.42, 1.1, 0.88, 0.02],
    [1.72, 0, 0.05, 0.6, 0.96, 0.12],
    [2.96, 0, 0.1, 1.9, 1, -0.1],
    [1.82, 0, 1.12, 2.4, 0.98, 0],
    [2.82, 0, 1.06, 0.2, 0.96, 0],
  ]
  for (const [bx, by, bz, rot, scale, tilt] of basketSpecs) addBasket(bx, by, bz, rot, scale, tilt)

  // ── 감람나무 · 바위 · 풀 · 들꽃 ─────────────────────────────────────────
  const oliveTrees: OliveTree[] = []
  for (const spec of [
    { x: -4.05, z: 2.1, scale: 1.06, seed: 251 },
    { x: 4.1, z: 2.45, scale: 1.0, seed: 257 },
    { x: -5.7, z: 5.1, scale: 0.92, seed: 263 },
    { x: 5.75, z: 4.8, scale: 0.94, seed: 269 },
    { x: -5.3, z: -2.8, scale: 0.86, seed: 271 },
    { x: 5.45, z: -2.6, scale: 0.88, seed: 277 },
  ]) {
    const tree = createOliveTree(spec.seed, spec.scale, ['#6f9152', '#5d7f45', '#84a763'])
    tree.group.position.set(spec.x, 0, spec.z)
    tree.group.rotation.y = spec.seed * 0.9
    scene.add(tree.group)
    oliveTrees.push(tree)
  }
  for (const [rx, rz, radius, seed, color] of [
    [-3.85, -1.9, 0.4, 373, '#b3a98e'],
    [4.0, -1.85, 0.46, 379, '#b8ad91'],
    [-1.9, 4.2, 0.28, 383, '#b0a68b'],
    [1.55, 4.35, 0.24, 389, '#b6ab90'],
    [-4.35, -0.2, 0.34, 397, '#aca287'],
    [4.4, 0.4, 0.36, 401, '#b4a98d'],
    [0.9, -3.4, 0.22, 409, '#b8ad91'],
  ] as const) {
    addRock(builder, rx, radius * 0.55, rz, radius, seed, { color, scale: [1.15, 0.7, 1] })
  }
  const avoidGrass = (x: number, z: number) =>
    ((x + 0.75) / 1.55) ** 2 + ((z - 0.64) / 1.25) ** 2 < 1 ||
    Math.hypot(x - 2.35, z - 0.6) < 1.15 ||
    (Math.abs(x) < 1.05 && z > -4.3) ||
    Math.hypot(x + 1.55, z - 0.4) < 0.5 ||
    Math.hypot(x + 0.95, z - 0.9) < 0.42
  addGrassTufts(builder, 137, '#8fb35e', 120, { minX: -4.9, maxX: 4.9, minZ: -4.2, maxZ: 6.8 }, avoidGrass)
  addGrassTufts(builder, 149, '#a4c274', 80, { minX: -5.4, maxX: 5.4, minZ: -4.6, maxZ: 6.8 }, avoidGrass)
  addGrassTufts(builder, 157, '#7da055', 46, { minX: -5.6, maxX: 5.6, minZ: -4.8, maxZ: 6.4 }, avoidGrass)

  // 들꽃 — 흰꽃·노란꽃·보랏빛 꽃이 점점이.
  {
    const random = rng(163)
    const count = 96
    const flowerGeometry = builder.addGeometry(new IcosahedronGeometry(0.032, 0))
    const flowerMaterial = builder.material(new MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, metalness: 0 }))
    const flowers = new InstancedMesh(flowerGeometry, flowerMaterial, count)
    const bloomPalette = ['#fff7e0', '#ffe066', '#f7c948', '#c9a2e0', '#ffd9e8']
    const dummy = new Object3D()
    let placed = 0
    let attempts = 0
    while (placed < count && attempts < count * 10) {
      attempts++
      const x = -4.6 + random() * 9.2
      const z = -3.6 + random() * 9.8
      if (avoidGrass(x, z)) continue
      dummy.position.set(x, 0.11 + random() * 0.05, z)
      dummy.rotation.set(random() * 0.5, random() * Math.PI, random() * 0.5)
      dummy.scale.setScalar(0.8 + random() * 0.7)
      dummy.updateMatrix()
      flowers.setMatrixAt(placed, dummy.matrix.clone())
      flowers.setColorAt(placed, new Color(bloomPalette[Math.floor(random() * bloomPalette.length)] as string))
      placed++
    }
    flowers.count = placed
    flowers.instanceMatrix.needsUpdate = true
    if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true
    flowers.castShadow = false
    scene.add(flowers)
  }

  // 하늘을 가르는 새 몇 마리.
  const birds: { group: Group; baseX: number; baseY: number; phase: number; wingL: Mesh; wingR: Mesh }[] = []
  {
    const wingGeometry = builder.addGeometry(new BoxGeometry(0.24, 0.014, 0.07))
    const birdMaterial = builder.material(new MeshStandardMaterial({ color: '#3c4250', roughness: 0.8, metalness: 0 }))
    for (const [bx, by, bz, phase] of [[-6.2, 8.1, -17, 0], [-5.0, 8.6, -18.5, 1.4], [3.4, 8.9, -19, 2.6], [4.9, 8.3, -16.5, 3.7]] as const) {
      const group = new Group()
      const wingL = new Mesh(wingGeometry, birdMaterial)
      wingL.position.x = -0.115
      wingL.rotation.z = 0.42
      const wingR = new Mesh(wingGeometry, birdMaterial)
      wingR.position.x = 0.115
      wingR.rotation.z = -0.42
      group.add(wingL, wingR)
      group.position.set(bx, by, bz)
      scene.add(group)
      birds.push({ group, baseX: bx, baseY: by, phase, wingL, wingR })
    }
  }

  // 오후 햇살 속을 떠도는 꽃가루 같은 먼지.
  const motes = addDustMotes(builder, 211, 60, '#fff2c2', 0.082, {
    x: [-4, 4],
    y: [0.4, 3.4],
    z: [-2.6, 4.2],
  })

  // 2.3m 황금 근접 링.
  const ringView = createProximityRing(builder)
  scene.add(ringView.group)

  // ── 조명 ───────────────────────────────────────────────────────────────
  const hemisphere = new HemisphereLight('#dff0ff', '#70884a', 1.02)
  scene.add(hemisphere)
  const sunLight = new DirectionalLight('#fff1cc', 2.3)
  sunLight.position.set(-4.5, 9.5, -4.5)
  sunLight.target.position.set(0, 0.3, 0.6)
  sunLight.castShadow = true
  sunLight.shadow.mapSize.set(1024, 1024)
  sunLight.shadow.camera.left = -9
  sunLight.shadow.camera.right = 9
  sunLight.shadow.camera.top = 9
  sunLight.shadow.camera.bottom = -7
  sunLight.shadow.camera.near = 1
  sunLight.shadow.camera.far = 40
  sunLight.shadow.bias = -0.0009
  sunLight.shadow.normalBias = 0.025
  scene.add(sunLight, sunLight.target)
  const skyFill = new DirectionalLight('#bcd8ff', 0.32)
  skyFill.position.set(3, 6, 8)
  skyFill.target.position.set(0, 1, 0.4)
  scene.add(skyFill, skyFill.target)
  const beamSpot = new SpotLight('#fff2cc', 0, 22, 0.55, 0.75, 2)
  beamSpot.position.set(-2.6, 5.6, 0.2)
  beamSpot.target.position.set(0.05, 0.7, -5.2)
  scene.add(beamSpot, beamSpot.target)

  return {
    addPlayer(avatar) {
      scene.add(avatar.root)
    },
    update(state, elapsed, dawn, reducedMotion) {
      const t = state.nowMs / 1000
      const shimmer = reducedMotion ? 0 : Math.sin(t * 1.7) * 0.05 + Math.sin(t * 3.3 + 0.6) * 0.035

      doorRotation(doors, dawn * 1.18)
      for (const [index, entry] of beams.entries()) {
        const material = entry.beam.material as MeshBasicMaterial
        material.opacity =
          entry.spec.opacity *
          (0.35 + dawn * 1.2) *
          (reducedMotion ? 1 : 0.9 + Math.sin(elapsed * 0.8 + index) * 0.1)
      }
      beamSpot.intensity = dawn * 34
      dawnLight.intensity = dawn * 40
      dawnFill.intensity = dawn * 14
      sunLight.intensity = 2.3 + dawn * 0.9
      hemisphere.intensity = 1.02 + dawn * 0.24
      skyFill.intensity = 0.32 + dawn * 0.14
      sunGlowMat.opacity = 0.82 + shimmer * 0.3 + dawn * 0.12
      sunHaloMat.opacity = 0.56 + dawn * 0.2
      sunCoreMat.opacity = 0.95 + dawn * 0.05
      sunGroup.scale.setScalar(1 + dawn * 0.08)
      sunRaysMat.opacity = dawn * (reducedMotion ? 0.45 : 0.4 + Math.sin(t * 0.7) * 0.07)
      sunRays.rotation.z = reducedMotion ? 0 : t * 0.03

      for (const cloud of clouds) {
        cloud.mesh.position.x = cloud.baseX + (reducedMotion ? 0 : Math.sin(t * cloud.drift * 2.2) * 1.6)
      }
      for (const bird of birds) {
        bird.group.position.x = bird.baseX + (reducedMotion ? 0 : Math.sin(t * 0.22 + bird.phase) * 1.4)
        bird.group.position.y = bird.baseY + (reducedMotion ? 0 : Math.sin(t * 0.5 + bird.phase * 1.3) * 0.22)
        const flap = reducedMotion ? 0.3 : 0.3 + Math.sin(t * 7.2 + bird.phase) * 0.34
        bird.wingL.rotation.z = flap
        bird.wingR.rotation.z = -flap
      }

      for (const tree of oliveTrees) {
        for (const leaf of tree.foliage) {
          leaf.mesh.position.y = leaf.baseY + (reducedMotion ? 0 : Math.sin(elapsed * 1.15 + leaf.phase) * 0.035)
          leaf.mesh.rotation.z = reducedMotion ? 0 : Math.sin(elapsed * 0.9 + leaf.phase) * 0.035
        }
      }

      const posAttr = motes.points.geometry.getAttribute('position') as { array: Float32Array; needsUpdate: boolean }
      if (!reducedMotion) {
        for (let i = 0; i < motes.phases.length; i++) {
          const phase = motes.phases[i] as number
          posAttr.array[i * 3] = (motes.base[i * 3] as number) + Math.sin(elapsed * 0.5 + phase) * 0.28
          posAttr.array[i * 3 + 1] = (motes.base[i * 3 + 1] as number) + Math.sin(elapsed * 0.68 + phase * 1.3) * 0.2
          posAttr.array[i * 3 + 2] = (motes.base[i * 3 + 2] as number) + Math.cos(elapsed * 0.4 + phase) * 0.22
        }
        posAttr.needsUpdate = true
      }
      motes.material.opacity = 0.5 + dawn * 0.3

      const ring = state.ring ?? null
      ringView.group.visible = Boolean(ring)
      if (ring) {
        ringView.group.position.set(ring.x, 0, ring.z)
        const pulse = reducedMotion ? 0 : Math.sin(elapsed * 2.1) * 0.16
        ringView.edgeMaterial.opacity = 0.78 + pulse
        ringView.outerMaterial.opacity = 0.26 + pulse * 0.5
        ringView.discMaterial.opacity = 0.34 + pulse
      }
    },
    dispose() {
      oliveTrees.forEach((tree) => tree.dispose())
    },
  }
}
