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
        : new Fog('#e0b184', 22, 60)
  const builder = createBuilder(scene)
  let disposed = false

  const internal =
    config.kind === 'gethsemane'
      ? buildGethsemane(builder)
      : config.kind === 'galilee'
        ? buildGalilee(builder)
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
