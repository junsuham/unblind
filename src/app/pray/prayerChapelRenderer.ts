import {
  AdditiveBlending, BoxGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight, ExtrudeGeometry, HemisphereLight, LinearFilter,
  LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial, NeutralToneMapping, NoColorSpace, PCFShadowMap, PerspectiveCamera, Plane, PlaneGeometry,
  Raycaster, RepeatWrapping, Scene, Shape, ShapeGeometry, SphereGeometry, SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
  type BufferGeometry, type Texture,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { BibleWorldCharacter } from '@/lib/bibleWorld'
import { bibleWorldRenderSize, createWorldFrameBudget } from '@/lib/bibleWorldRender'
import {
  chapelBounds, chapelPews, chapelSeat, chapelSeatHeight, chapelSeatInPew,
  type ChapelPlayer, type ChapelPoint, type ChapelProjection,
} from '@/lib/prayerChapel'
import type { AuthoredBibleWorldAvatar, ChapelArtMode, ChapelArtStatus, ChapelReviewStats } from './chapelArtAssets'
import { createBibleWorldAvatarPool } from './bibleWorldAvatarPool'

export type ChapelCameraView = { yaw: number; pitch: number; zoom: number }
export type ChapelWorldActor = { id: string; player: ChapelPlayer; avatar: BibleWorldCharacter; speed: number }

type Surface = 'stone' | 'walnut' | 'plaster' | 'cloth'
type ChapelMaterial = MeshBasicMaterial | MeshStandardMaterial
const TAU = Math.PI * 2

function smoothTexture<T extends Texture>(texture: T): T {
  texture.colorSpace = SRGBColorSpace
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  return texture
}

function paintSurface(surface: Surface) {
  const square = document.createElement('canvas')
  const relief = document.createElement('canvas')
  const size = square.width = square.height = relief.width = relief.height = 256
  const ctx = square.getContext('2d')!
  const height = relief.getContext('2d')!
  const image = ctx.createImageData(size, size)
  const depths = height.createImageData(size, size)
  let random = 709
  for (let j = 0; j < size; j++) {
    const v = j / size * TAU
    for (let i = 0; i < size; i++) {
      const u = i / size * TAU
      random = (Math.imul(random, 1664525) + 1013904223) >>> 0
      const grainNoise = (random >>> 16) / 0xffff - .5
      const mottling = Math.sin(u * 2 + Math.cos(v * 3)) * Math.sin(v * 2 - u * 3)
      const curls = Math.sin(u * 8 + Math.sin(v * 12)) * Math.sin(v * 7 - u * 6)
      let tone = 239 + grainNoise * 7 + mottling * 7 + curls * 3
      let raised = 170 + grainNoise * 20 + mottling * 24 + curls * 20
      if (surface === 'walnut') {
        // Silky but irregular end-to-end walnut fibres with a few wide rings.
        const grain = 24 * v + Math.sin(u) * 2.1 + Math.cos(u * 2 + v) * 1.2 + Math.cos(u * 3 - v * 4) * .8
        const rings = 24 * Math.pow(Math.abs(Math.cos(grain / 2)), 11) + 12 * Math.pow(Math.abs(Math.cos(grain * 5 / 3)), 14)
        tone -= rings + Math.sin(v * 4 + Math.sin(u)) * 4
        raised -= rings * 1.9
      } else if (surface === 'cloth') {
        const weave = Math.sin(u * 56) * Math.sin(v * 52)
        tone += weave * 9 + grainNoise * 9
        raised += weave * 31
      } else if (surface === 'stone') {
        const staggeredY = j + 1.35 * Math.sin(u * 5) + .65 * Math.cos(u * 11 + v * 3)
        const row = Math.floor(staggeredY / 64)
        const rowLocal = (staggeredY % 64 + 64) % 64
        const staggeredX = i + (row % 2 ? 32 : 0) + 1.2 * Math.sin(v * 7) + .75 * Math.sin(u * 4 + v * 13)
        const column = (staggeredX % 64 + 64) % 64
        const corner = Math.max(0, 3 - Math.min(column, 64 - column)) * Math.max(0, 3 - Math.min(rowLocal, 64 - rowLocal)) / 3
        const edge = Math.min(rowLocal, column, 64 - rowLocal, 64 - column) - corner * .58
        const shade = Math.sin((Math.floor(staggeredX / 64) + 4) % 4 * 3.1 + ((row + 4) % 4) * 5)
        const bevel = Math.min(1, Math.max(0, (edge - .7) / 2.75))
        const vein = Math.pow(Math.abs(Math.sin(u * 4 + v - 1.7 * Math.sin(v * 2 + u))), 21) * (1 + mottling)
        tone *= .83 + bevel * (.133 + .038 * shade)
        tone += vein * 3.2 + (edge >= 1.6 && edge < 3.6 ? (rowLocal < 5 || column < 5 ? 6 : -3) : 0)
        raised = 93 + bevel * (81 + curls * 12 + mottling * 12) + vein * 8 + grainNoise * 9
      } else {
        const plasterVein = Math.sin(u * 7 + Math.cos(v * 5)) * Math.cos(v * 8 + Math.sin(u * 5))
        tone = 243 + grainNoise * 7.1 + mottling * 3.3 + plasterVein * 1.4
        raised = 170 + grainNoise * 19 + plasterVein * 7 + mottling * 6
      }
      const p = (j * size + i) * 4
      image.data[p] = tone
      image.data[p + 1] = tone * .975 + 3
      image.data[p + 2] = tone * .935 + 8
      image.data[p + 3] = 255
      depths.data[p] = depths.data[p + 1] = depths.data[p + 2] = raised
      depths.data[p + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  height.putImageData(depths, 0, 0)
  return { square, relief }
}

function chapelFloorLight(windows: readonly number[]) {
  const square = document.createElement('canvas')
  square.width = square.height = 384
  const ctx = square.getContext('2d')!
  const px = (x: number) => (x + 5.575) / 11.15 * square.width
  const py = (z: number) => (z + 5.875) / 11.15 * square.height
  function contact(x: number, z: number, wide: number, deep: number, opacity: number) {
    ctx.save()
    ctx.translate(px(x), py(z))
    ctx.scale(px(wide) - px(0), py(deep) - py(0))
    const falloff = ctx.createRadialGradient(0, 0, .04, 0, 0, 1)
    falloff.addColorStop(0, `rgba(48,28,21,${opacity})`)
    falloff.addColorStop(.56, `rgba(48,28,21,${opacity * .66})`)
    falloff.addColorStop(1, '#301c1500')
    ctx.fillStyle = falloff
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  for (const { x, z } of chapelPews) {
    contact(x + .14, z + .08, 1.82, .66, .31)
    for (const dx of [-1.28, 1.28]) contact(x + dx, z, .36, .62, .32)
  }
  contact(0, -4.96, 1.62, .65, .35)
  // Project the glazing onto the walkable floor in a single smooth alpha layer.
  for (const windowZ of windows) {
    for (const [edgeNear, edgeFar] of [[-.59, -.055], [.055, .59]]) {
      for (const [xA, xB] of [[-4.83, -3.62], [-3.45, -2.24], [-2.08, -.73]]) {
        const hue = ctx.createLinearGradient(px(-5.3), 0, px(.12), 0)
        hue.addColorStop(0, '#ffe0a9ad')
        hue.addColorStop(.6, '#ffd9985e')
        hue.addColorStop(1, '#ffe7b300')
        ctx.fillStyle = hue
        const slant = (x: number, offset: number) => py(windowZ + .465 * (x + 5.33) + offset)
        ctx.beginPath()
        ctx.moveTo(px(xA), slant(xA, edgeNear))
        ctx.lineTo(px(xB), slant(xB, edgeNear * .76))
        ctx.lineTo(px(xB), slant(xB, edgeFar * .76))
        ctx.lineTo(px(xA), slant(xA, edgeFar))
        ctx.closePath()
        ctx.fill()
      }
    }
  }
  return square
}

function chapelWallLight() {
  const square = document.createElement('canvas')
  square.width = 768
  square.height = 384
  const ctx = square.getContext('2d')!
  // The side window is out of the narrow camera frame. Its warm wash still
  // reads on the wall, fading behind the altar and blending into the plaster.
  const glow = ctx.createRadialGradient(195, 201, 12, 195, 201, 260)
  glow.addColorStop(0, '#fff1c54f')
  glow.addColorStop(.52, '#ffe1aa2a')
  glow.addColorStop(1, '#ffdfa400')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, square.width, square.height)
  for (const [offset, opacity] of [[0, .33], [91, .28]] as const) {
    ctx.save()
    ctx.translate(29 + offset, 86 + offset * .23)
    ctx.transform(1, .60, .90, 1, 0, 0)
    const beam = ctx.createLinearGradient(0, 0, 222, 0)
    beam.addColorStop(0, `rgba(255,235,189,${opacity * .55})`)
    beam.addColorStop(.11, `rgba(255,235,189,${opacity})`)
    beam.addColorStop(.5, `rgba(255,222,161,${opacity * .53})`)
    beam.addColorStop(1, '#ffdfa400')
    ctx.fillStyle = beam
    ctx.beginPath()
    ctx.moveTo(0, 12)
    ctx.quadraticCurveTo(14, -5, 54, -4)
    ctx.lineTo(256, 4)
    ctx.lineTo(256, 35)
    ctx.lineTo(37, 44)
    ctx.quadraticCurveTo(10, 43, 0, 34)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }
  return smoothTexture(new CanvasTexture(square))
}

function arch(width: number, spring: number) {
  const radius = width / 2
  const shape = new Shape()
  shape.moveTo(-radius, 0)
  shape.lineTo(radius, 0)
  shape.lineTo(radius, spring)
  shape.absarc(0, spring, radius, 0, Math.PI, false)
  shape.lineTo(-radius, 0)
  return shape
}

function amberLightMap() {
  const square = document.createElement('canvas')
  square.width = 16
  square.height = 128
  const ctx = square.getContext('2d')!
  const glow = ctx.createLinearGradient(0, 0, 0, square.height)
  glow.addColorStop(0, '#fff8e6')
  glow.addColorStop(.25, '#fff0d0')
  glow.addColorStop(.59, '#fad298')
  glow.addColorStop(1, '#fff0be')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, square.width, square.height)
  return smoothTexture(new CanvasTexture(square))
}

function radialMap(size: number, tones: readonly [number, string][]) {
  const square = document.createElement('canvas')
  square.width = square.height = size
  const ctx = square.getContext('2d')!
  const middle = size * .5
  const glow = ctx.createRadialGradient(middle, middle, 0, middle, middle, middle)
  for (const [weight, shade] of tones) glow.addColorStop(weight, shade)
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, size, size)
  return smoothTexture(new CanvasTexture(square))
}

export function createPrayerChapelRenderer(canvas: HTMLCanvasElement, art: ChapelArtMode = 'baseline') {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.toneMapping = NeutralToneMapping
  renderer.toneMappingExposure = 1.15
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  const scene = new Scene()
  scene.background = new Color('#735640')
  const camera = new PerspectiveCamera(44, 1, .22, 75)
  scene.add(new HemisphereLight('#fff3dd', '#af8b70', 1.48))
  const sun = new DirectionalLight('#ffe1b6', 2.33)
  sun.position.set(-6.8, 5.6, 3.6)
  sun.target.position.set(.2, 0, -2.9)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.camera.left = sun.shadow.camera.bottom = -8
  sun.shadow.camera.right = sun.shadow.camera.top = 8
  sun.shadow.camera.near = .3
  sun.shadow.camera.far = 24
  sun.shadow.normalBias = .026
  sun.shadow.bias = -.00012
  sun.shadow.radius = 2.3
  scene.add(sun.target)
  scene.add(sun)
  const bounce = new DirectionalLight('#ffecd4', .92)
  bounce.position.set(4.4, 4.8, -4.7)
  scene.add(bounce)

  const box = new BoxGeometry(1, 1, 1)
  const roundedDetails = new Map<string, RoundedBoxGeometry>()
  const plane = new PlaneGeometry(1, 1)
  const extraGeometries = new Set<BufferGeometry>()
  const textures = new Set<Texture>()
  const materials = new Set<ChapelMaterial>()
  const surfaces = new Map<Surface, ReturnType<typeof paintSurface>>()
  const sharedMaterials = new Map<string, MeshStandardMaterial>()
  const occluders: Mesh[] = []
  const pewVolumes = new Map<Mesh, number>()
  let width = 0
  let height = 0
  let dirty = true
  let disposed = false

  function textured(surface: Surface, tint: string, repeatX = 1, repeatY = 1, grainTurn = 0) {
    const key = `${surface}/${tint}/${repeatX}/${repeatY}/${grainTurn}`
    const cached = sharedMaterials.get(key)
    if (cached) return cached
    const atlas = surfaces.get(surface) ?? paintSurface(surface)
    surfaces.set(surface, atlas)
    function wrap(source: HTMLCanvasElement) {
      const map = smoothTexture(new CanvasTexture(source))
      map.wrapS = map.wrapT = RepeatWrapping
      map.repeat.set(repeatX, repeatY)
      map.center.set(.5, .5)
      map.rotation = grainTurn
      map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
      textures.add(map)
      return map
    }
    const map = wrap(atlas.square)
    const bumpMap = wrap(atlas.relief)
    bumpMap.colorSpace = NoColorSpace
    const mat = new MeshStandardMaterial({
      color: tint, map, bumpMap,
      bumpScale: surface === 'stone' ? .018 : surface === 'plaster' ? .008 : surface === 'walnut' ? .012 : .013,
      roughness: surface === 'walnut' ? .73 : .94,
    })
    sharedMaterials.set(key, mat)
    materials.add(mat)
    return mat
  }

  function block(x: number, y: number, z: number, w: number, h: number, d: number,
    material: ChapelMaterial, opaqueToTap = false, bevel = 0, cast = false) {
    const key = `${w}/${h}/${d}/${bevel}`
    const geometry = bevel ? roundedDetails.get(key) ?? new RoundedBoxGeometry(w, h, d, 2, bevel) : box
    if (bevel && geometry instanceof RoundedBoxGeometry) roundedDetails.set(key, geometry)
    const mesh = new Mesh(geometry, material)
    mesh.position.set(x, y, z)
    if (!bevel) mesh.scale.set(w, h, d)
    mesh.castShadow = cast
    mesh.receiveShadow = material instanceof MeshStandardMaterial
    scene.add(mesh)
    if (opaqueToTap) occluders.push(mesh)
    return mesh
  }

  function mesh(geometry: BufferGeometry, mat: ChapelMaterial, x: number, y: number, z: number) {
    const object = new Mesh(geometry, mat)
    object.receiveShadow = mat instanceof MeshStandardMaterial
    object.position.set(x, y, z)
    scene.add(object)
    return object
  }

  function flat(mat: ChapelMaterial, x: number, y: number, z: number, w: number, h: number) {
    const planeMesh = mesh(plane, mat, x, y, z)
    planeMesh.scale.set(w, h, 1)
    return planeMesh
  }

  function glowing(color: string) {
    const mat = new MeshBasicMaterial({ color })
    materials.add(mat)
    return mat
  }

  function ownGeometry<T extends BufferGeometry>(geometry: T): T {
    extraGeometries.add(geometry)
    return geometry
  }

  const deepWalnut = textured('walnut', '#68503e', .85, 1.3)
  const walnut = textured('walnut', '#8d6247', .85, 1.3)
  const finishedWalnut = textured('walnut', '#977050', 1.05, 1.35)
  const timberUpright = textured('walnut', '#95694d', .8, 1.1, Math.PI / 2)
  const oak = textured('walnut', '#9b7153', .9, 1.12)
  const plaster = textured('plaster', '#ebd7bb', 4, 2)
  const sidePlaster = textured('plaster', '#d3bba0', 3, 2)
  const sand = textured('plaster', '#bb9c77')
  const rug = textured('cloth', '#784345', 4, 8)
  const brass = textured('plaster', '#ae8955')
  const paleStone = textured('stone', '#d4bba2', 3.5, 3.5)
  const stone = flat(paleStone, 0, -.031, -.3, 11.15, 11.15)
  stone.rotation.x = -Math.PI / 2
  flat(textured('stone', '#a1836c', 4, 2), 0, -.055, 7.3, 13, 5).rotation.x = -Math.PI / 2
  block(0, -.17, -.37, 11.2, .25, 11.18, deepWalnut)
  flat(rug, 0, -.013, -.34, 2.16, 10.5).rotation.x = -Math.PI / 2
  for (const x of [-1.05, 1.05]) {
    block(x, -.009, -.34, .042, .013, 10.5, brass)
    block(x * .936, -.009, -.34, .020, .013, 10.42, brass)
  }
  const windows = [-3.7, -.35]
  const lightMap = smoothTexture(new CanvasTexture(chapelFloorLight(windows)))
  const lightMaterial = new MeshBasicMaterial({ map: lightMap, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 })
  textures.add(lightMap)
  materials.add(lightMaterial)
  flat(lightMaterial, 0, .001, -.3, 11.15, 11.15).rotation.x = -Math.PI / 2

  const wallLight = chapelWallLight()
  const softFill = new MeshBasicMaterial({ map: wallLight, transparent: true, depthWrite: false, toneMapped: false })
  materials.add(softFill)
  textures.add(wallLight)
  const shadowMap = radialMap(96, [[0, '#160f0ee5'], [.34, '#22120fba'], [.67, '#2b140f4a'], [1, '#24150d00']])
  const shadowMaterial = new MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false })
  materials.add(shadowMaterial)
  textures.add(shadowMap)

  // Architecture stays inside the original floor and pew footprint; ray-tap
  // occluders still match the walkable model, independently of the decoration.
  block(0, 2.94, -5.96, 11.24, 5.88, .25, plaster, true)
  flat(softFill, 0, 2.95, -5.819, 11.24, 5.88)
  for (const x of [-5.55, 5.55]) block(x, 2.94, -1.35, .24, 5.88, 9.15, sidePlaster, true)
  block(0, 5.85, -.78, 11.35, .32, 10.6, deepWalnut)
  for (const z of [-5.56, -3.15, -.79, 1.53, 3.94]) block(0, 5.58, z, 10.89, .31, .27, deepWalnut, false, .042)
  block(0, .49, -5.79, 10.86, .98, .105, deepWalnut)
  const backPanel = textured('walnut', '#8c5c43', .75, 1)
  for (let i = -5; i <= 5; i++) {
    block(i * .975, .48, -5.728, .91, .76, .052, backPanel, false, .016)
    block(i * .975, .48, -5.694, .76, .61, .030, timberUpright, false, .019)
  }
  for (const x of [-5.42, 5.42]) {
    block(x, .49, -1.35, .115, .98, 9.12, deepWalnut)
    block(x * .991, .995, -1.35, .12, .12, 9.18, finishedWalnut, false, .024)
    block(x * .993, .091, -1.35, .10, .14, 9.17, walnut)
  }
  block(0, .995, -5.70, 10.92, .12, .17, finishedWalnut, false, .025)
  block(0, .091, -5.71, 10.92, .14, .17, walnut)
  for (const x of [-5.25, -1.88, 1.88, 5.25]) {
    block(x, 2.74, -5.69, .23, 5.49, .26, timberUpright, false, .036)
    block(x, 5.29, -5.54, .27, .78, .30, finishedWalnut, false, .037).rotation.x = -.21
  }
  for (const x of [-5.28, 5.28]) {
    block(x, 5.44, -1.35, .23, .22, 9.1, walnut, false, .044)
    for (const z of [2.18, -1.94]) {
      block(x, 2.76, z, .23, 5.49, .2, timberUpright, false, .027)
      block(x * .965, 5.17, z, .18, .73, .2, finishedWalnut, false, .035).rotation.z = Math.sign(x) * .36
    }
  }

  const windowWidth = 1.35
  const spring = 1.62
  const frame = ownGeometry(new ExtrudeGeometry(arch(windowWidth + .28, spring + .06), { depth: .1, curveSegments: 20, bevelEnabled: false }))
  const jamb = ownGeometry(new ExtrudeGeometry(arch(windowWidth + .08, spring), { depth: .05, curveSegments: 20, bevelEnabled: false }))
  const glass = ownGeometry(new ShapeGeometry(arch(windowWidth, spring), 20))
  const glassPosition = glass.getAttribute('position')
  const glassUV = glass.getAttribute('uv')
  for (let i = 0; i < glassUV.count; i++) glassUV.setXY(i, .5 + glassPosition.getX(i) / windowWidth, glassPosition.getY(i) / (spring + windowWidth / 2))
  const glassMap = amberLightMap()
  const glassShade = new MeshBasicMaterial({ map: glassMap })
  textures.add(glassMap)
  materials.add(glassShade)

  function archedWindow(x: number, z: number, facing: 0 | 1, base: number) {
    const angle = facing * Math.PI / 2
    const place = (geometry: BufferGeometry, material: ChapelMaterial, height: number, depth: number) => {
      const object = mesh(geometry, material, x + facing * depth, height, z + (1 - facing) * depth)
      object.rotation.y = angle
    }
    place(frame, sand, base - .075, 0)
    place(jamb, walnut, base - .023, .095)
    place(glass, glassShade, base, .150)
    const trim = (height: number, length: number, tall: number, thickness = .073, depth = .172, material = walnut) => facing
      ? block(x + depth, height, z, thickness, tall, length, material, false, .019)
      : block(x, height, z + depth, length, tall, thickness, material, false, .019)
    for (const offset of [.48, 1.12, spring]) trim(base + offset, windowWidth, .046)
    trim(base + (spring + windowWidth / 2) / 2, .057, spring + windowWidth / 2 - .05)
    trim(base - .053, windowWidth + .39, .11, .34, .18, finishedWalnut)
  }
  for (const z of windows) archedWindow(-5.428, z, 1, 1.42)
  archedWindow(-2.98, -5.83, 0, 1.42)

  // Simple altar silhouette with rounded pieces, a two-part open book and
  // candle flames; small static accents avoid adding per-frame light passes.
  const crossStain = textured('walnut', '#815339')
  const crossUpright = textured('walnut', '#815339', 1, 1, Math.PI / 2)
  block(0, 3.20, -5.68, .20, 1.88, .225, crossUpright, false, .034, true)
  block(0, 3.60, -5.62, 1.24, .18, .153, crossStain, false, .023, true)
  block(0, .81, -5.00, 2.54, .15, .86, finishedWalnut, true, .042, true)
  block(0, .682, -5.00, 2.35, .14, .67, deepWalnut, false, .025, true)
  block(0, .365, -5.23, 2.09, .68, .19, deepWalnut, false, .017, true)
  block(0, .387, -5.12, 1.53, .40, .048, timberUpright, false, .021)
  block(0, .088, -5.00, 2.52, .15, .76, deepWalnut, false, .037, true)
  for (const x of [-1.03, 1.03]) {
    block(x, .394, -4.79, .20, .66, .36, timberUpright, false, .030, true)
    block(x, .173, -4.79, .253, .096, .39, walnut, false, .016)
  }
  const page = textured('plaster', '#f7dfab')
  const leather = textured('cloth', '#653e37')
  block(0, .897, -4.91, .80, .041, .40, leather, false, .012)
  for (const x of [-.19, .19]) {
    block(x, .934, -4.91, .385, .062, .366, page, false, .022).rotation.z = x > 0 ? .085 : -.085
  }
  block(0, .948, -4.91, .018, .008, .340, brass)
  const wax = textured('plaster', '#e8c890')
  const standStem = ownGeometry(new CylinderGeometry(.058, .103, .10, 20))
  const standPlate = ownGeometry(new CylinderGeometry(.112, .092, .037, 20))
  const candleBody = ownGeometry(new CylinderGeometry(.052, .061, .227, 20))
  const flame = ownGeometry(new SphereGeometry(1, 12, 10))
  const flameAmber = glowing('#ffcf75')
  const flameBright = glowing('#fff2c7')
  for (const x of [-.87, .87]) {
    mesh(standStem, brass, x, .928, -4.96)
    mesh(standPlate, brass, x, .998, -4.96)
    mesh(candleBody, wax, x, 1.127, -4.96)
    mesh(flame, flameAmber, x, 1.278, -4.96).scale.set(.029, .052, .028)
    mesh(flame, flameBright, x, 1.268, -4.947).scale.set(.016, .029, .017)
  }

  const endProfile = new Shape()
  endProfile.moveTo(-.410, .052)
  endProfile.quadraticCurveTo(-.445, -.010, -.357, -.004)
  endProfile.lineTo(-.169, -.004)
  endProfile.quadraticCurveTo(-.122, .007, -.105, .114)
  endProfile.quadraticCurveTo(-.089, .228, .030, .221)
  endProfile.quadraticCurveTo(.144, .224, .202, .031)
  endProfile.quadraticCurveTo(.211, -.004, .261, -.004)
  endProfile.lineTo(.376, -.004)
  endProfile.quadraticCurveTo(.402, -.006, .410, .059)
  endProfile.lineTo(.392, .471)
  endProfile.quadraticCurveTo(.391, .571, .307, .600)
  endProfile.lineTo(.020, .622)
  endProfile.quadraticCurveTo(-.131, .626, -.169, .845)
  endProfile.quadraticCurveTo(-.181, .983, -.263, .991)
  endProfile.quadraticCurveTo(-.368, 1.007, -.402, .885)
  endProfile.lineTo(-.410, .052)
  const pewEnd = ownGeometry(new ExtrudeGeometry(endProfile, {
    depth: .124, steps: 1, bevelEnabled: true, bevelThickness: .025, bevelSize: .029, bevelSegments: 3, curveSegments: 8,
  }))
  pewEnd.translate(0, 0, -.062)

  // All twelve seat anchors retain the existing walkable approach and sitting height.
  for (const [index, { x, z }] of chapelPews.entries()) {
    pewVolumes.set(block(x, chapelSeatHeight - .071, z, 2.87, .142, .81, finishedWalnut, true, .045, true), index)
    const back = block(x, .703, z + .318, 2.80, .475, .144, walnut, true, .047, true)
    back.rotation.x = -.13
    pewVolumes.set(back, index)
    const recessed = block(x, .688, z + .399, 2.48, .243, .027, oak, false, .012)
    recessed.rotation.x = -.13
    pewVolumes.set(block(x, .923, z + .289, 2.83, .109, .175, finishedWalnut, true, .046, true), index)
    for (const offset of [-1.36, 1.36]) {
      const end = mesh(pewEnd, timberUpright, x + offset, 0, z)
      end.rotation.y = Math.PI / 2
      end.castShadow = true
      occluders.push(end)
      pewVolumes.set(end, index)
    }
  }

  // Merge static layers sharing a material into a single draw call. Retain the
  // transformed original seat/wall meshes for raycasting without rendering them.
  const batches = new Map<ChapelMaterial, [Mesh<BufferGeometry, ChapelMaterial>[], Mesh<BufferGeometry, ChapelMaterial>[]]>()
  for (const node of scene.children) {
    if (!(node instanceof Mesh) || Array.isArray(node.material) || node.material.transparent) continue
    const material: ChapelMaterial = node.material
    const batch = batches.get(material) ?? [[], []]
    batch[node.castShadow ? 1 : 0].push(node)
    batches.set(material, batch)
  }
  scene.updateMatrixWorld(true)
  for (const [material, both] of batches) for (const objects of both) {
    if (objects.length < 2) continue
    const parts = objects.map(({ geometry, matrixWorld }) =>
      (geometry.index ? geometry.toNonIndexed() : geometry.clone()).applyMatrix4(matrixWorld))
    const merged = mergeGeometries(parts)
    parts.forEach((part) => part.dispose())
    if (!merged) continue
    scene.remove(...objects)
    mesh(ownGeometry(merged), material, 0, 0, 0).castShadow = objects[0].castShadow
  }

  type ReviewArt = Awaited<ReturnType<typeof import('./chapelArtAssets')['loadChapelRoomArt']>>
  let reviewArt: ReviewArt | null = null
  let artStatus: ChapelArtStatus = art === 'baseline' ? 'default' : 'loading'
  const stats: ChapelReviewStats = { calls: 0, triangles: 0, frames: 0 }
  const artRequest = art !== 'baseline' ? new AbortController() : null
  let artTimer = 0
  if (artRequest) {
    const staticMeshes = scene.children.filter((piece) => piece instanceof Mesh)
    artTimer = window.setTimeout(() => {
      artRequest.abort()
      artStatus = 'fallback'
      dirty = true
    }, 9_500)
    void import('./chapelArtAssets').then(({ loadChapelRoomArt }) => loadChapelRoomArt(artRequest.signal)).then((bundle) => {
      if (disposed || artRequest.signal.aborted) { bundle.dispose(); return }
      window.clearTimeout(artTimer)
      reviewArt = bundle
      // Ray targets are still the original gameplay geometry, even though the
      // authored, baked GLB replaces every visible static mesh.
      scene.remove(...staticMeshes)
      scene.add(bundle.room)
      // A low-contrast shaft inside the west window and two local candle
      // coronas supplement the baked diffuse pass without extra light passes.
      const shaft = new MeshBasicMaterial({
        map: wallLight, transparent: true, opacity: .85, depthWrite: false, toneMapped: false,
        blending: AdditiveBlending,
      })
      materials.add(shaft)
      flat(shaft, -.61, 2.52, -5.49, 5.98, 3.96)
      const corona = radialMap(96, [[0, '#fff8bdf0'], [.12, '#ffed9f6e'], [.40, '#ffb65823'], [1, '#ff9a2d00']])
      const warmth = new MeshBasicMaterial({ map: corona, transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false })
      textures.add(corona)
      materials.add(warmth)
      for (const x of [-.91, .91]) flat(warmth, x, 1.294, -4.94, .50, .50)
      renderer.shadowMap.enabled = false
      artStatus = 'ready'
      dirty = true
    }).catch(() => {
      window.clearTimeout(artTimer)
      if (!disposed) { artStatus = 'fallback'; dirty = true }
    })
  }

  type ChapelMesh = { preset: BibleWorldCharacter; model: AuthoredBibleWorldAvatar; shadow: Mesh; lastSignature: string }
  const avatars = createBibleWorldAvatarPool(() => { dirty = true })
  let localCharacter: BibleWorldCharacter | undefined
  const figures = new Map<string, ChapelMesh>()
  function removeFigure(id: string, figure: ChapelMesh) {
    scene.remove(figure.model.root)
    scene.remove(figure.shadow)
    figure.model.dispose()
    figures.delete(id)
    dirty = true
  }

  const focalPoint = new Vector3()
  const idealFocal = new Vector3()
  const idealCamera = new Vector3()
  const offset = new Vector3()
  const projectedGround = new Vector3()
  const projectedTop = new Vector3()
  const normal = new Vector2()
  const floorPlane = new Plane(new Vector3(0, 1, 0), 0)
  const ray = new Raycaster()
  const hit = new Vector3()
  let hasCamera = false
  const budget = createWorldFrameBudget()
  let density = 1
  function fitRaster() {
    density = budget.quality
    const raster = bibleWorldRenderSize(width, height, 'chapel', density)
    if (canvas.width !== raster.width || canvas.height !== raster.height) renderer.setSize(raster.width, raster.height, false)
  }

  function cast(left: number, top: number) {
    normal.set(left / width * 2 - 1, 1 - top / height * 2)
    ray.setFromCamera(normal, camera)
  }

  return {
    artStatus: () => artStatus,
    localAvatarStatus: () => localCharacter ? avatars.status(localCharacter) : 'loading' as const,
    localAvatar: () => {
      const figure = figures.get('self')
      return figure && { preset: figure.preset, revision: figure.model.revision }
    },
    hasAvatar: (id: string) => figures.has(id),
    reviewStats: () => stats,

    resize(w: number, h: number) {
      width = w
      height = h
      if (disposed || !width || !height) return false
      if (renderer.getContext().isContextLost()) throw new Error('Chapel WebGL context lost')
      camera.aspect = w / h
      const compactWide = w > h && h <= 510
      camera.fov = art !== 'baseline'
        ? Math.max(compactWide ? 59 : 47, Math.min(66, 49 + (1 - camera.aspect) * 27))
        : Math.max(45, Math.min(59, 41 + (1 - camera.aspect) * 22))
      // Keep avatar nameplates above the chat dock while preserving canvas
      // coverage, the rendered FOV and the same projection for pointer rays.
      camera.setViewOffset(w, h, 0, Math.round(h * (art === 'baseline' ? .048 : compactWide ? .046 : -.008)), w, h)
      camera.updateProjectionMatrix()
      fitRaster()
      dirty = true
    },

    render(player: ChapelPlayer, view: ChapelCameraView, actors: readonly ChapelWorldActor[], now: number, dt: number, reduce: boolean) {
      if (disposed) return false
      localCharacter = actors.find(({ id }) => id === 'self')?.avatar
      if (localCharacter) avatars.ensure(localCharacter)
      if (!width || !height || (art === 'review' && artStatus === 'loading')) return false
      if (renderer.getContext().isContextLost()) throw new Error('Chapel WebGL context lost')
      const nearAltar = reviewArt ? Math.min(1, Math.max(0, (-player.z - .7) / 3.6)) : 0
      const distance = (reviewArt ? 5.76 + nearAltar * .72 : 6.85) / view.zoom
      // Keep the low, trailing camera pointed a little ahead of the avatar.
      // In portrait, keep the window, top of the cross and the full character
      // in view at once. As the player leaves the aisle, ease out this bias.
      const windowBias = reviewArt ? -.05 * Math.max(0, 1 - Math.abs(player.x) / 2.6) : 0
      idealFocal.set(player.x * .86 + windowBias, reviewArt ? 1.30 + .28 * nearAltar : 1.37, player.z - (reviewArt ? 1.53 : 1.88))
      offset.set(Math.sin(view.yaw) * distance - windowBias * 1.25, Math.tan(view.pitch) * distance, Math.cos(view.yaw) * distance)
      if (reviewArt && player.praying && player.seatId === null) {
        // A shorter boom off the left shoulder separates the palms from
        // the head. Aim between the kneeler and altar, not at the floor.
        const aisle = Math.max(0, 1 - Math.abs(player.x) / 2.3)
        // Ease across the room instead of snapping left at a pew boundary.
        const angle = view.yaw - Math.max(-1, Math.min(1, (1.65 + player.x) * 1.8)) * (.18 + .02 * aisle)
        const radius = (3.68 + nearAltar * .48) / view.zoom
        idealFocal.set(player.x * .91, .87 + nearAltar * .37, player.z - .62)
        offset.set(Math.sin(angle) * radius, Math.tan(view.pitch - .16) * radius, Math.cos(angle) * radius)
      } else if (player.seatId !== null && reviewArt) {
        // Approach a seated figure from the aisle, above the pew back. Keep
        // manual orbit / pinch active and ease back to follow on standing.
        const angle = view.yaw - Math.sign(player.x) * 2.10
        const radius = 3.15 / view.zoom
        idealFocal.set(player.x, 1.03, player.z - .15)
        offset.set(Math.sin(angle) * radius, (Math.tan(view.pitch) + .13) * radius, Math.cos(angle) * radius)
      }
      idealCamera.copy(idealFocal).add(offset)
      // Keep the trailing viewpoint on the inner side of the left and right walls.
      idealCamera.x = Math.min(5.19, Math.max(-5.19, idealCamera.x))
      // A turn at the end of a pew can otherwise put the lens inside a
      // rafter. Account for both the near plane and the low transverse beams.
      idealCamera.y = Math.min(4.80, idealCamera.y)
      const easing = reduce || !hasCamera ? 1 : 1 - Math.exp(-Math.max(dt, 0) * 10)
      if (!hasCamera || idealCamera.distanceToSquared(camera.position) > .000006 || idealFocal.distanceToSquared(focalPoint) > .000006) {
        camera.position.lerp(idealCamera, easing)
        focalPoint.lerp(idealFocal, easing)
        camera.lookAt(focalPoint)
        camera.updateMatrixWorld()
        hasCamera = true
        dirty = true
      }

      // Cap rendered skins, not room occupancy or chat. Reuse the two source
      // meshes for the nearest peers, with the local avatar always first.
      const distanceToPlayer = ({ id, player: actor }: ChapelWorldActor) =>
        id === 'self' ? -Infinity : Math.hypot(actor.x - player.x, actor.z - player.z) - (figures.has(id) ? .65 : 0)
      const skinBudget = width < 540 ? 6 : 10
      const shown = actors.length <= skinBudget ? actors : [...actors]
        .sort((a, b) => distanceToPlayer(a) - distanceToPlayer(b) || a.id.localeCompare(b.id)).slice(0, skinBudget)
      const activeIds = new Set(shown.map((actor) => actor.id))
      for (const [id, figure] of figures) if (!activeIds.has(id)) removeFigure(id, figure)
      let moving = false
      for (const actor of shown) {
        const { player: position, avatar, speed } = actor
        let figure = figures.get(actor.id)
        if (figure && figure.preset !== avatar) {
          removeFigure(actor.id, figure)
          figure = undefined
        }
        if (!figure) {
          const model = avatars.create(avatar)
          if (!model) continue
          const floorY = reviewArt ? .018 : .007
          const shadow = flat(shadowMaterial, position.x, floorY, position.z, .88, .46)
          shadow.rotation.x = -Math.PI / 2
          shadow.renderOrder = 2
          figure = { preset: avatar, model, shadow, lastSignature: '' }
          // A stationary baked map keeps mobile GPU cost predictable; avatars
          // cast their own moving soft contact shadow instead of baking a pose.
          figures.set(actor.id, figure)
          scene.add(figure.model.root)
        }
        const seat = chapelSeat(position.seatId)
        const pose = seat ? 'sit' : position.praying ? 'pray' : 'stand'
        const signature = `${position.x}/${position.z}/${position.heading}/${pose}`
        if (figure.lastSignature !== signature) {
          dirty = true
          figure.lastSignature = signature
        }
        // Keep the network seat anchor unchanged; place the hips forward of
        // the backrest so the shins clear the rounded front edge of the pew.
        figure.model.root.position.set(position.x, !seat && Math.abs(position.x) < 1.04 ? .011 : 0, position.z - (seat ? .092 : 0))
        figure.shadow.visible = !seat
        figure.model.update({ heading: position.heading, pose, seatY: seat?.height, speed, time: now / 1000, delta: dt, reducedMotion: reduce })
        const yaw = figure.model.root.rotation.y
        const behind = position.praying ? .11 : 0
        figure.shadow.position.set(position.x - Math.sin(yaw) * behind, reviewArt ? .018 : .007, position.z - Math.cos(yaw) * behind)
        figure.shadow.rotation.set(-Math.PI / 2, 0, yaw)
        figure.shadow.scale.set(position.praying ? 1.16 : .96, position.praying ? 1.89 : .96, 1)
        moving ||= speed > .07
      }
      // Keep a short pose transition/breathing alive without redrawing an idle
      // packed chapel at a 60 Hz render rate on a phone.
      if ((dirty || figures.size > 0) && budget.draw(now, dirty || moving, reduce)) {
        if (density !== budget.quality) fitRaster()
        renderer.render(scene, camera)
        if (renderer.getContext().isContextLost()) throw new Error('Chapel WebGL context lost during draw')
        dirty = false
        stats.calls = renderer.info.render.calls
        stats.triangles = renderer.info.render.triangles
        stats.frames++
        return renderer.info.render.calls > 0
      }
      return false
    },

    project(id: string, { x, z, seatId, praying }: ChapelPlayer): ChapelProjection {
      const actorHeight = (figures.get(id)?.model.markerHeight ?? 1.75) - (seatId !== null ? .14 : praying ? .35 : 0)
      projectedGround.set(x, .035, z).project(camera)
      projectedTop.set(x, actorHeight, z).project(camera)
      return { left: (projectedGround.x + 1) * width / 2, ground: (1 - projectedGround.y) * height / 2, size: Math.max(22, (projectedTop.y - projectedGround.y) * height / 2) }
    },

    projectFloor({ x, z }: ChapelPoint) {
      projectedGround.set(x, .017, z).project(camera)
      return { left: (projectedGround.x + 1) * width / 2, ground: (1 - projectedGround.y) * height / 2 }
    },

    seatTarget(left: number, top: number) {
      if (!width || !height || !hasCamera) return undefined
      cast(left, top)
      const first = ray.intersectObjects(occluders, false)[0]
      if (!first) return undefined
      const pew = pewVolumes.get(first.object as Mesh)
      return pew === undefined ? undefined : chapelSeatInPew(pew, first.point.x)
    },

    floorTarget(left: number, top: number): ChapelPoint | null {
      if (!width || !height || !hasCamera) return null
      cast(left, top)
      if (!ray.ray.intersectPlane(floorPlane, hit)) return null
      if (Math.abs(hit.x) > chapelBounds.x || hit.z < chapelBounds.back || hit.z > chapelBounds.front) return null
      const obstruction = ray.intersectObjects(occluders, false)[0]
      return obstruction && obstruction.distance + .035 < ray.ray.origin.distanceTo(hit) ? null : { x: hit.x, z: hit.z }
    },

    dispose() {
      if (disposed) return
      disposed = true
      artRequest?.abort()
      window.clearTimeout(artTimer)
      for (const [id, figure] of figures) removeFigure(id, figure)
      avatars.dispose()
      box.dispose()
      roundedDetails.forEach((geometry) => geometry.dispose())
      extraGeometries.forEach((geometry) => geometry.dispose())
      plane.dispose()
      materials.forEach((item) => item.dispose())
      textures.forEach((item) => item.dispose())
      reviewArt?.dispose()
      sun.shadow.dispose()
      renderer.dispose()
      if (!renderer.getContext().isContextLost()) renderer.forceContextLoss()
    },
  }
}
