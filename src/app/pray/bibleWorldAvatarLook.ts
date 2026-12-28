import {
  CanvasTexture, Color, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshPhysicalMaterial, MeshStandardMaterial,
  NoColorSpace, RepeatWrapping,
  type Material, type Object3D, type Texture,
} from 'three'
import type { BibleWorldCharacter } from '@/lib/bibleWorld'

// Bible World's two authored GLBs (paul-v1.glb / mary-pixel-v2.glb) are
// exported from Blender with KHR_materials_specular, so GLTFLoader builds a
// MeshPhysicalMaterial for every one of their 36 slots. Their only texture is
// a 96–128 px weave normal (and one 128 px linen albedo on Mary). This module
// layers a crisp, procedural PBR look on top of those authored materials
// without requesting a single extra byte from the network.

export const BIBLE_WORLD_AVATAR_LOOK_RESOLUTION = 256
const DETAIL_RESOLUTION = 128
const TAU = Math.PI * 2

export type BibleWorldAvatarLookPart =
  | 'cloth' | 'skin' | 'lips' | 'hair' | 'eyeWhite' | 'eyeIris' | 'eyePupil' | 'eyeDark' | 'catchlight'
  | 'leather' | 'sole' | 'paper' | 'metal'

export type BibleWorldAvatarLookMapKey =
  | 'weaveNormal' | 'weaveRoughness' | 'strandNormal' | 'strandRoughness'
  | 'leatherNormal' | 'leatherRoughness' | 'paperRoughness'

export type BibleWorldAvatarLookMaps = {
  resolution: { weave: number; detail: number }
  weaveNormal: CanvasTexture
  weaveRoughness: CanvasTexture
  strandNormal: CanvasTexture
  strandRoughness: CanvasTexture
  leatherNormal: CanvasTexture
  leatherRoughness: CanvasTexture
  paperRoughness: CanvasTexture
}

type LookProfile = {
  /** Base roughness factor. A roughnessMap multiplies it per thread/grain. */
  roughness: number
  roughnessMap?: 'weave' | 'strand' | 'leather' | 'paper'
  /** 'weave' upgrades the authored cloth normal; the others add cloth-state detail. */
  normalMap?: 'weave' | 'strand' | 'leather'
  normalScale?: number
  sheen?: number
  sheenRoughness?: number
  sheenTint?: string
  sheenMix?: number
  clearcoat?: number
  clearcoatRoughness?: number
  specularIntensity?: number
  specularColor?: string
  metalness?: number
  emissive?: string
  emissiveIntensity?: number
  /** Small multiplicative warm shift in linear space for living skin. */
  colorGain?: readonly [number, number, number]
  /** Fresnel silhouette lift (zero extra lights, one dot + pow per fragment). */
  rim: number
  rimColor: string
  rimPower: number
  envMapIntensity?: number
}

/** Material-name classifier driven by the actual names in both GLBs. */
const partRules: readonly (readonly [RegExp, (name: string) => BibleWorldAvatarLookPart])[] = [
  [/catchlight/i, () => 'catchlight'],
  [/pupil/i, (name) => /brows|lashes/i.test(name) ? 'eyeDark' : 'eyePupil'],
  [/brows|lashes/i, () => 'eyeDark'],
  [/sclera|warm ivory/i, () => 'eyeWhite'],
  [/iris|limbal|chestnut rim|toasted chestnut/i, () => 'eyeIris'],
  [/papyrus|scroll|parchment|paper/i, () => 'paper'],
  [/sole/i, () => 'sole'],
  [/leather|sandal|cord/i, () => 'leather'],
  [/brass|bronze|buckle|metal|gold|copper/i, () => 'metal'],
  [/lip|smile|mouth/i, () => 'lips'],
  [/hair|cocoa|chestnut tips|curl|wave|beard|lock/i, () => 'hair'],
  [/linen|mantle|veil|wrap|cloth|tunic|fabric|silk|wool|sash|fold|rim|rolled|edge|trim/i, () => 'cloth'],
  [/skin|peach|apricot|ear|cheek|tone|flesh/i, () => 'skin'],
]

export function classifyBibleWorldAvatarMaterial(name: string | null | undefined): BibleWorldAvatarLookPart {
  const label = name ?? ''
  for (const [pattern, part] of partRules) if (pattern.test(label)) return part(label)
  // Unnamed materials only exist in the rig-only Node tests; dress them as fabric.
  return 'cloth'
}

export const bibleWorldAvatarLookProfiles: Readonly<Record<BibleWorldAvatarLookPart, LookProfile>> = {
  cloth: {
    roughness: .9, roughnessMap: 'weave', normalMap: 'weave', normalScale: .62,
    sheen: .44, sheenRoughness: .7, sheenTint: '#fff0d8', sheenMix: .58,
    specularIntensity: .44, specularColor: '#fff1de',
    rim: .16, rimColor: '#ffe2bd', rimPower: 2.25, envMapIntensity: 1.05,
  },
  skin: {
    roughness: .59, sheen: .24, sheenRoughness: .86, sheenTint: '#ffc7a8', sheenMix: .78,
    specularIntensity: .46, specularColor: '#ffd8bf', colorGain: [1.025, .992, .968],
    rim: .12, rimColor: '#ffd4ae', rimPower: 2.5, envMapIntensity: .9,
  },
  lips: {
    roughness: .48,
    clearcoat: .18, clearcoatRoughness: .4, specularIntensity: .55, specularColor: '#ffd1b8',
    rim: .06, rimColor: '#ffd2b8', rimPower: 2.6,
  },
  hair: {
    roughness: .55, roughnessMap: 'strand', normalMap: 'strand', normalScale: .5,
    sheen: .36, sheenRoughness: .46, sheenTint: '#c8926a', sheenMix: .52,
    clearcoat: .14, clearcoatRoughness: .34, specularIntensity: .72, specularColor: '#f2c7a0',
    rim: .15, rimColor: '#ffd0a0', rimPower: 2.2, envMapIntensity: 1.1,
  },
  eyeWhite: {
    roughness: .16, clearcoat: .8, clearcoatRoughness: .05, specularIntensity: .85, specularColor: '#fff6ec',
    rim: .04, rimColor: '#fff3e0', rimPower: 2.8,
  },
  eyeIris: {
    roughness: .1, clearcoat: 1, clearcoatRoughness: .035, specularIntensity: .9, specularColor: '#fff0d8',
    rim: .05, rimColor: '#ffe6c4', rimPower: 2.7,
  },
  eyePupil: {
    roughness: .06, clearcoat: 1, clearcoatRoughness: .025, specularIntensity: .9, specularColor: '#ffffff',
    rim: .03, rimColor: '#fff0dc', rimPower: 2.9,
  },
  eyeDark: {
    roughness: .22, clearcoat: .5, clearcoatRoughness: .16, specularIntensity: .7, specularColor: '#ffe2c8',
    rim: .05, rimColor: '#ffd9b8', rimPower: 2.6,
  },
  catchlight: {
    roughness: .05, clearcoat: 1, clearcoatRoughness: .02, specularIntensity: .9,
    emissive: '#fff2dc', emissiveIntensity: .55, rim: 0, rimColor: '#fff6e6', rimPower: 2.8,
  },
  leather: {
    roughness: .62, roughnessMap: 'leather', normalMap: 'leather', normalScale: .6,
    specularIntensity: .52, specularColor: '#ffe0c0', metalness: 0,
    rim: .1, rimColor: '#ffcf9f', rimPower: 2.4,
  },
  sole: {
    roughness: .86, roughnessMap: 'leather', normalMap: 'leather', normalScale: .38,
    specularIntensity: .28, specularColor: '#f4d6b4', metalness: 0,
    rim: .07, rimColor: '#ffd2a8', rimPower: 2.5,
  },
  paper: {
    roughness: .95, roughnessMap: 'paper', normalMap: 'weave', normalScale: .18,
    specularIntensity: .22, specularColor: '#fff3dc',
    rim: .09, rimColor: '#ffe3bc', rimPower: 2.5,
  },
  metal: {
    roughness: .34, metalness: .88, clearcoat: .25, clearcoatRoughness: .2,
    specularIntensity: 1, specularColor: '#fff2d6',
    rim: .14, rimColor: '#ffe7c0', rimPower: 2.3,
  },
}

// Mary's authored weave was deliberately gentler (normalTexture scale 0.37
// against Paul's 0.76), so keep her thread relief a touch softer.
const characterNormalGain: Readonly<Record<BibleWorldCharacter, number>> = { paul: 1, mary: .86 }

// ---------------------------------------------------------------------------
// Procedural, seamlessly tileable pixel fields (pure math, no image requests)
// ---------------------------------------------------------------------------

function hash2(x: number, y: number, seed = 0): number {
  const n = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 2147483647)
  const m = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((m ^ (m >>> 16)) >>> 0) / 4294967295
}

function periodicNoise(x: number, y: number, cells: number, seed: number): number {
  const u = x * cells, v = y * cells, i = Math.floor(u), j = Math.floor(v)
  const s = u - i, t = v - j, p = s * s * (3 - 2 * s), q = t * t * (3 - 2 * t)
  const wrap = (n: number) => ((n % cells) + cells) % cells
  const a = hash2(wrap(i), wrap(j), seed), b = hash2(wrap(i + 1), wrap(j), seed)
  const c = hash2(wrap(i), wrap(j + 1), seed), d = hash2(wrap(i + 1), wrap(j + 1), seed)
  return (a + (b - a) * p) * (1 - q) + (c + (d - c) * p) * q
}

/** Plain-weave linen/wool height in [0, 1], periodic across the tile. */
export function sampleAvatarWeaveHeight(u: number, v: number): number {
  const threads = 24
  const tx = u * threads, ty = v * threads
  const ix = Math.floor(tx), iy = Math.floor(ty)
  const fx = tx - ix, fy = ty - iy
  const column = ((ix % threads) + threads) % threads
  const row = ((iy % threads) + threads) % threads
  // Rounded thread cross-sections with per-thread slub and thickness variation.
  const warpWidth = .33 + .06 * hash2(column, 7, 11)
  const weftWidth = .33 + .06 * hash2(row, 19, 23)
  const warpProfile = Math.exp(-(((fx - .5) / warpWidth) ** 2))
  const weftProfile = Math.exp(-(((fy - .5) / weftWidth) ** 2))
  // A warp thread floats over alternate rows of weft, and vice versa. Keep
  // the over/under relief gentle so linen reads as cloth, not gingham.
  const warpUndulation = Math.cos(TAU * (ty - .5 - (column & 1)))
  const weftUndulation = Math.cos(TAU * (tx - .5 - ((row + 1) & 1)))
  const warpHeight = warpProfile * (.87 + .13 * (.5 + .5 * warpUndulation)) * (.95 + .05 * hash2(column, 3, 5))
  const weftHeight = weftProfile * (.87 + .13 * (.5 + .5 * weftUndulation)) * (.95 + .05 * hash2(row, 13, 17))
  // Fine fibre striations run along each thread, plus a little fuzz.
  const warpFibre = warpProfile * Math.sin(TAU * (fx * 2.2)) * .018
  const weftFibre = weftProfile * Math.sin(TAU * (fy * 2.2)) * .018
  const fuzz = (hash2(((u * 256) | 0) % 256, ((v * 256) | 0) % 256, 31) - .5) * .018
  return Math.max(warpHeight, weftHeight) + warpFibre + weftFibre + fuzz
}

export function sampleAvatarStrandHeight(u: number, v: number): number {
  const strands = 10
  const sx = u * strands
  const index = Math.floor(sx)
  const strand = ((index % strands) + strands) % strands
  const fx = sx - index
  // Gentle wave so the highlight ribbon flows like combed curls.
  const wave = .16 * Math.sin(TAU * (v * 2 + strand * .37)) + .05 * Math.sin(TAU * (v * 4 + strand * .71))
  const across = Math.cos(Math.min(1, Math.abs(fx - .5 + wave * .1) / .5) * Math.PI * .5)
  const along = .82 + .18 * Math.sin(TAU * (v * 1 + hash2(strand, 5, 43)))
  return across ** 1.4 * along * (.86 + .14 * hash2(strand, 9, 47))
}

export function sampleAvatarLeatherHeight(u: number, v: number): number {
  const broad = periodicNoise(u, v, 9, 61)
  const grain = periodicNoise(u, v, 19, 67)
  const pores = periodicNoise(u, v, 43, 71)
  // Raised pebbles separated by thin creases.
  const pebble = Math.abs(grain - .5) * 2
  return Math.max(0, Math.min(1, .42 * broad + .34 * pebble + .24 * pores))
}

export function sampleAvatarPaperHeight(u: number, v: number): number {
  const fibre = Math.abs(Math.sin(TAU * (u * 9 + v * 2 + .3 * Math.sin(TAU * v * 3))))
  return Math.max(0, Math.min(1, .5 * periodicNoise(u, v, 22, 83) + .32 * fibre + .18 * periodicNoise(u, v, 51, 89)))
}

function normalFromHeight(size: number, sample: (u: number, v: number) => number, slopeGain: number): Uint8Array {
  const heights = new Float32Array(size * size)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    heights[y * size + x] = sample(x / size, y / size)
  }
  const pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const left = heights[y * size + ((x + size - 1) % size)]
    const right = heights[y * size + ((x + 1) % size)]
    const back = heights[((y + size - 1) % size) * size + x]
    const front = heights[((y + 1) % size) * size + x]
    // Central differences over two texels, in +U / +V (glTF top-left UV) axes.
    const dx = (right - left) * slopeGain
    const dy = (front - back) * slopeGain
    const inverse = 1 / Math.hypot(dx, dy, 1)
    const i = (y * size + x) * 4
    pixels[i] = Math.round(((-dx * inverse) * .5 + .5) * 255)
    pixels[i + 1] = Math.round(((-dy * inverse) * .5 + .5) * 255)
    pixels[i + 2] = Math.round((inverse * .5 + .5) * 255)
    pixels[i + 3] = 255
  }
  return pixels
}

function roughnessFromHeight(
  size: number, sample: (u: number, v: number) => number, floor: number, seed: number,
): Uint8Array {
  const values = new Float32Array(size * size)
  let lo = Infinity, hi = -Infinity
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const value = sample(x / size, y / size)
    values[y * size + x] = value
    if (value < lo) lo = value
    if (value > hi) hi = value
  }
  const span = Math.max(1e-6, hi - lo)
  const pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const raised = (values[y * size + x] - lo) / span
    const fuzz = (hash2(x, y, seed) - .5) * .05
    // Raised thread crowns / pebble tops polish slightly smoother; crevices stay dull.
    const rough = Math.max(.55, Math.min(1, floor + (1 - floor) * (1 - raised * .85) + fuzz))
    const byte = Math.round(rough * 255)
    const i = (y * size + x) * 4
    pixels[i] = byte
    pixels[i + 1] = byte
    pixels[i + 2] = byte
    pixels[i + 3] = 255
  }
  return pixels
}

function paintTexture(
  canvas: HTMLCanvasElement, size: number, pixels: Uint8Array, name: string, colorSpace: string,
): CanvasTexture {
  canvas.width = canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) throw new Error(`Bible World avatar look: 2D canvas unavailable for ${name}`)
  const image = context.createImageData(size, size)
  image.data.set(pixels)
  context.putImageData(image, 0, 0)
  const texture = new CanvasTexture(canvas)
  texture.name = name
  texture.colorSpace = colorSpace
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 4
  // glTF UVs put (0, 0) at the image's top-left; matching that keeps the
  // tangent-space green channel pointing along +V of the authored UVs.
  texture.flipY = false
  texture.userData.bibleWorldAvatarLook = true
  texture.needsUpdate = true
  return texture
}

/** Builds one fresh set of maps. Callers share it through the cache below. */
export function createBibleWorldAvatarLookMaps(): BibleWorldAvatarLookMaps {
  const weave = BIBLE_WORLD_AVATAR_LOOK_RESOLUTION
  const detail = DETAIL_RESOLUTION
  const canvas = () => document.createElement('canvas')
  const weaveNormal = paintTexture(
    canvas(), weave,
    normalFromHeight(weave, sampleAvatarWeaveHeight, .42),
    'Bible World · avatar woven linen normal (256)', NoColorSpace,
  )
  const weaveRoughness = paintTexture(
    canvas(), weave,
    roughnessFromHeight(weave, sampleAvatarWeaveHeight, .9, 101),
    'Bible World · avatar woven linen roughness (256)', NoColorSpace,
  )
  const strandNormal = paintTexture(
    canvas(), detail,
    normalFromHeight(detail, sampleAvatarStrandHeight, 1.8),
    'Bible World · avatar hair strand normal (128)', NoColorSpace,
  )
  const strandRoughness = paintTexture(
    canvas(), detail,
    roughnessFromHeight(detail, sampleAvatarStrandHeight, .74, 111),
    'Bible World · avatar hair strand roughness (128)', NoColorSpace,
  )
  const leatherNormal = paintTexture(
    canvas(), detail,
    normalFromHeight(detail, sampleAvatarLeatherHeight, 1.7),
    'Bible World · avatar leather grain normal (128)', NoColorSpace,
  )
  const leatherRoughness = paintTexture(
    canvas(), detail,
    roughnessFromHeight(detail, sampleAvatarLeatherHeight, .72, 121),
    'Bible World · avatar leather grain roughness (128)', NoColorSpace,
  )
  const paperRoughness = paintTexture(
    canvas(), detail,
    roughnessFromHeight(detail, sampleAvatarPaperHeight, .84, 131),
    'Bible World · avatar papyrus fibre roughness (128)', NoColorSpace,
  )
  return {
    resolution: { weave, detail },
    weaveNormal, weaveRoughness, strandNormal, strandRoughness,
    leatherNormal, leatherRoughness, paperRoughness,
  }
}

// ---------------------------------------------------------------------------
// Shared cache with reference counting (most devices hold one or two sources)
// ---------------------------------------------------------------------------

let cachedMaps: BibleWorldAvatarLookMaps | undefined
let cachedSources = 0

export function bibleWorldAvatarLookCacheState() {
  return {
    sources: cachedSources,
    textures: cachedMaps ? Object.values(cachedMaps).filter((value): value is CanvasTexture => value instanceof CanvasTexture).length : 0,
  }
}

export function acquireBibleWorldAvatarLookMaps(): BibleWorldAvatarLookMaps | null {
  cachedSources++
  if (!cachedMaps && typeof document !== 'undefined') cachedMaps = createBibleWorldAvatarLookMaps()
  return cachedMaps ?? null
}

export function releaseBibleWorldAvatarLookMaps() {
  if (cachedSources > 0) cachedSources--
  if (cachedSources > 0 || !cachedMaps) return
  for (const value of Object.values(cachedMaps)) {
    if (value instanceof CanvasTexture) value.dispose()
  }
  cachedMaps = undefined
}

// ---------------------------------------------------------------------------
// Fresnel rim: warm, view-dependent back light without adding scene lights
// ---------------------------------------------------------------------------

export const BIBLE_WORLD_AVATAR_RIM_KEY = 'bible-world-avatar-look-rim-v1'
const RIM_DECLARATION = 'uniform vec3 uBibleRimColor;\nuniform float uBibleRimStrength;\nuniform float uBibleRimPower;\n\nvoid main() {'
const RIM_APPLY = [
  'float bibleWorldRim = pow( 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), uBibleRimPower );',
  'outgoingLight += uBibleRimColor * ( bibleWorldRim * uBibleRimStrength );',
  '#include <opaque_fragment>',
].join('\n')

export function injectBibleWorldAvatarRim(source: string): string {
  return source
    .replace('void main() {', RIM_DECLARATION)
    .replace('#include <opaque_fragment>', RIM_APPLY)
}

function installRim(material: MeshStandardMaterial, profile: LookProfile, rimStrengthScale: number) {
  const uniforms = {
    uBibleRimColor: { value: new Color(profile.rimColor) },
    uBibleRimStrength: { value: profile.rim * rimStrengthScale },
    uBibleRimPower: { value: profile.rimPower },
  }
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.fragmentShader = injectBibleWorldAvatarRim(shader.fragmentShader)
  }
  material.customProgramCacheKey = () => BIBLE_WORLD_AVATAR_RIM_KEY
  material.userData.bibleWorldAvatarRim = uniforms
}

// ---------------------------------------------------------------------------
// Application
// ---------------------------------------------------------------------------

const appliedMaterials = new WeakMap<Material, BibleWorldAvatarLookPart>()
const activeHandles = new WeakMap<Object3D, BibleWorldAvatarLookHandle>()

export type BibleWorldAvatarLookHandle = {
  readonly character: BibleWorldCharacter
  readonly parts: ReadonlyMap<Material, BibleWorldAvatarLookPart>
  readonly counts: Readonly<Record<BibleWorldAvatarLookPart, number>>
  dispose(): void
}

function isLookMap(texture: Texture | null): boolean {
  return Boolean(texture && texture.userData?.bibleWorldAvatarLook === true)
}

function disposeReplacedTexture(texture: Texture) {
  texture.dispose()
  const pixels = texture.source?.data
  if (typeof ImageBitmap !== 'undefined' && pixels instanceof ImageBitmap) pixels.close()
}

function applyProfile(
  material: MeshStandardMaterial, part: BibleWorldAvatarLookPart, maps: BibleWorldAvatarLookMaps | null,
  character: BibleWorldCharacter, replaced: Set<Texture>,
) {
  const profile = bibleWorldAvatarLookProfiles[part]
  const physical = material instanceof MeshPhysicalMaterial
  material.roughness = profile.roughness
  material.metalness = profile.metalness ?? 0
  material.envMapIntensity = profile.envMapIntensity ?? 1

  if (maps) {
    if (profile.roughnessMap) {
      const key = `${profile.roughnessMap}Roughness` as keyof BibleWorldAvatarLookMaps
      const map = maps[key]
      if (map instanceof CanvasTexture) material.roughnessMap = map
    }
    if (profile.normalMap) {
      const key = `${profile.normalMap}Normal` as keyof BibleWorldAvatarLookMaps
      const map = maps[key]
      if (map instanceof CanvasTexture) {
        if (material.normalMap && material.normalMap !== map && !isLookMap(material.normalMap)) {
          replaced.add(material.normalMap)
        }
        material.normalMap = map
        const scale = (profile.normalScale ?? 1) * characterNormalGain[character]
        material.normalScale.set(scale, scale)
      }
    }
  }

  if (profile.colorGain) {
    material.color.setRGB(
      material.color.r * profile.colorGain[0],
      material.color.g * profile.colorGain[1],
      material.color.b * profile.colorGain[2],
    )
  }
  if (profile.emissive) {
    material.emissive.set(profile.emissive)
    material.emissiveIntensity = profile.emissiveIntensity ?? 1
  }
  if (physical) {
    if (profile.sheen !== undefined) {
      material.sheen = profile.sheen
      material.sheenRoughness = profile.sheenRoughness ?? .6
      material.sheenColor.copy(material.color.clone().lerp(new Color(profile.sheenTint ?? '#ffffff'), profile.sheenMix ?? .6))
    }
    if (profile.clearcoat !== undefined) {
      material.clearcoat = profile.clearcoat
      material.clearcoatRoughness = profile.clearcoatRoughness ?? .1
    }
    if (profile.specularIntensity !== undefined) material.specularIntensity = profile.specularIntensity
    if (profile.specularColor) material.specularColor.set(profile.specularColor)
  }
  if (profile.rim > 0) installRim(material, profile, 1)
  material.userData.bibleWorldAvatarLook = part
  material.needsUpdate = true
}

/**
 * Upgrades every paul/mary GLB material below `root` in place. Safe to call
 * twice on the same root (returns the live handle) and in Node tests without
 * a DOM, where the scalar material tuning still applies but maps are skipped.
 */
export function applyBibleWorldAvatarLook(root: Object3D, character: BibleWorldCharacter): BibleWorldAvatarLookHandle {
  const live = activeHandles.get(root)
  if (live) return live

  const maps = acquireBibleWorldAvatarLookMaps()
  const parts = new Map<Material, BibleWorldAvatarLookPart>()
  const counts = Object.fromEntries(
    Object.keys(bibleWorldAvatarLookProfiles).map((part) => [part, 0]),
  ) as Record<BibleWorldAvatarLookPart, number>
  const replaced = new Set<Texture>()

  root.traverse((piece) => {
    if (!(piece instanceof Mesh)) return
    const list = Array.isArray(piece.material) ? piece.material : [piece.material]
    for (const material of list) {
      if (!(material instanceof MeshStandardMaterial)) continue
      if (appliedMaterials.has(material)) continue
      const part = classifyBibleWorldAvatarMaterial(material.name)
      applyProfile(material, part, maps, character, replaced)
      appliedMaterials.set(material, part)
      parts.set(material, part)
      counts[part]++
    }
  })

  let disposed = false
  const handle: BibleWorldAvatarLookHandle = {
    character,
    parts,
    counts,
    dispose() {
      if (disposed) return
      disposed = true
      activeHandles.delete(root)
      for (const material of parts.keys()) appliedMaterials.delete(material)
      for (const texture of replaced) disposeReplacedTexture(texture)
      replaced.clear()
      releaseBibleWorldAvatarLookMaps()
    },
  }
  activeHandles.set(root, handle)
  return handle
}
