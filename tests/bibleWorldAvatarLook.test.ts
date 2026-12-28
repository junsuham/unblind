import { readFileSync } from 'node:fs'
import {
  CanvasTexture, Color, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshPhysicalMaterial, MeshStandardMaterial,
  NoColorSpace, RepeatWrapping, ShaderLib, Texture, Vector2,
  type BufferGeometry,
} from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  BIBLE_WORLD_AVATAR_LOOK_RESOLUTION, BIBLE_WORLD_AVATAR_RIM_KEY, applyBibleWorldAvatarLook, bibleWorldAvatarLookCacheState,
  bibleWorldAvatarLookProfiles, classifyBibleWorldAvatarMaterial, createBibleWorldAvatarLookMaps, injectBibleWorldAvatarRim,
  sampleAvatarLeatherHeight, sampleAvatarPaperHeight, sampleAvatarStrandHeight, sampleAvatarWeaveHeight,
  type BibleWorldAvatarLookPart,
} from '../src/app/pray/bibleWorldAvatarLook'

// Every material slot in the two shipped GLBs, read straight from their JSON
// chunks. The explicit expectations below are what the classifier must return.
const expectedParts: Record<string, BibleWorldAvatarLookPart> = {
  // paul-v1.glb — 19 materials
  'Paul sprite | cream linen': 'cloth',
  'Rolled linen edge and leg wrap': 'cloth',
  'Paul sprite | warm peach skin': 'skin',
  'Paul sprite | mulberry mantle': 'cloth',
  'Chestnut | cord and sandals': 'leather',
  'Plum | raised rim': 'cloth',
  'Plum | deep fold': 'cloth',
  'Warm contact tone | ear and cheek': 'skin',
  'Warm ivory | sclera': 'eyeWhite',
  'Deep umber | brows, lashes and pupil': 'eyeDark',
  'Chestnut brown | lower iris': 'eyeIris',
  'Eye catchlight': 'catchlight',
  'Cocoa | deep brown hair shadow': 'hair',
  'Dark cocoa | brushed waves': 'hair',
  'Cocoa | chestnut tips': 'hair',
  'Soft clay | smile': 'lips',
  'Scroll | cream papyrus': 'paper',
  'Scroll | rolled edge': 'paper',
  'Walnut | sandal sole': 'sole',
  // mary-pixel-v2.glb — 17 materials
  'Tunic | warm unbleached linen': 'cloth',
  'Tunic | turned almond edge': 'cloth',
  'Wrap | slate blue folds': 'cloth',
  'Mantle | powder blue veil': 'cloth',
  'Skin | apricot': 'skin',
  'Skin | warm recess': 'skin',
  'Lips | rose clay': 'lips',
  'Eyes | warm ivory': 'eyeWhite',
  'Eyes | chestnut rim': 'eyeIris',
  'Eyes | toasted chestnut': 'eyeIris',
  'Eyes | dark pupil': 'eyePupil',
  'Eyes | soft catchlight': 'catchlight',
  'Hair | chestnut shadow': 'hair',
  'Hair | chestnut waves': 'hair',
  'Hair | soft chestnut highlight': 'hair',
  'Sandals | walnut sole': 'sole',
  'Sandals | dark chestnut leather': 'leather',
}

type StubCanvas = { width: number; height: number; pixels?: Uint8ClampedArray }
function installCanvasStub() {
  const created: StubCanvas[] = []
  vi.stubGlobal('document', {
    createElement: (tag: string) => {
      if (tag !== 'canvas') throw new Error(`Unexpected element: ${tag}`)
      const canvas: StubCanvas & { getContext: () => unknown } = {
        width: 0, height: 0,
        getContext: () => ({
          createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
          putImageData: (image: { data: Uint8ClampedArray }) => { canvas.pixels = image.data },
        }),
      }
      created.push(canvas)
      return canvas
    },
  })
  return created
}

function glbMaterialNames(file: string): string[] {
  const bytes = readFileSync(new URL(`../public/bible-world/art-v1/${file}`, import.meta.url))
  const json = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12))) as { materials: { name: string }[] }
  return json.materials.map(({ name }) => name)
}

function physical(name: string, rotation: Partial<{ normalMap: Texture; normalScale: Vector2 }> = {}) {
  return new MeshPhysicalMaterial({
    name, roughness: .9, metalness: 0, specularIntensity: .5, color: new Color(1, 1, 1),
    ...rotation,
  })
}

function meshTree(materials: MeshStandardMaterial[]) {
  const root = new Group()
  root.add(new Mesh(undefined as unknown as BufferGeometry, materials))
  return root
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Bible World avatar material look', () => {
  it('classifies every authored material slot in both GLBs, plus buckle metal and unnamed fallback', () => {
    const paul = glbMaterialNames('paul-v1.glb')
    const mary = glbMaterialNames('mary-pixel-v2.glb')
    expect(paul).toHaveLength(19)
    expect(mary).toHaveLength(17)
    expect(new Set([...paul, ...mary])).toEqual(new Set(Object.keys(expectedParts)))
    for (const [name, part] of Object.entries(expectedParts)) {
      expect(classifyBibleWorldAvatarMaterial(name), name).toBe(part)
    }
    expect(classifyBibleWorldAvatarMaterial('Brass buckle | engraved')).toBe('metal')
    expect(classifyBibleWorldAvatarMaterial('')).toBe('cloth')
    expect(classifyBibleWorldAvatarMaterial(undefined)).toBe('cloth')
    // Every part has a tuned profile with a warm rim.
    for (const part of Object.values(expectedParts)) {
      const profile = bibleWorldAvatarLookProfiles[part]
      expect(profile.roughness, part).toBeGreaterThan(0)
      expect(profile.roughness, part).toBeLessThanOrEqual(1)
      expect(profile.rimColor, part).toMatch(/^#[0-9a-f]{6}$/i)
    }
  })

  it('builds tileable 256 px weave and 128 px cloth-state maps without any network image', () => {
    const canvases = installCanvasStub()
    const maps = createBibleWorldAvatarLookMaps()
    expect(BIBLE_WORLD_AVATAR_LOOK_RESOLUTION).toBe(256)
    expect(maps.resolution).toEqual({ weave: 256, detail: 128 })
    expect(canvases).toHaveLength(7)
    const textures = Object.entries(maps).filter(([key]) => key !== 'resolution') as [string, CanvasTexture][]
    for (const [key, texture] of textures) {
      expect(texture, key).toBeInstanceOf(CanvasTexture)
      expect(texture.colorSpace, key).toBe(NoColorSpace)
      expect(texture.wrapS, key).toBe(RepeatWrapping)
      expect(texture.wrapT, key).toBe(RepeatWrapping)
      expect(texture.magFilter, key).toBe(LinearFilter)
      expect(texture.minFilter, key).toBe(LinearMipmapLinearFilter)
      expect(texture.flipY, key).toBe(false)
      expect(texture.anisotropy).toBe(4)
      expect(texture.userData.bibleWorldAvatarLook, key).toBe(true)
      expect(texture.image.width, key).toBe(key.startsWith('weave') ? 256 : 128)
    }
    expect(maps.weaveNormal.image.width).toBe(256)
    expect(maps.weaveRoughness.image.width).toBe(256)
    expect(maps.strandNormal.image.width).toBe(128)
    expect(maps.leatherNormal.image.width).toBe(128)
    expect(maps.paperRoughness.image.width).toBe(128)

    const weavePixels = (maps.weaveNormal.image as unknown as StubCanvas).pixels!
    expect(weavePixels).toHaveLength(256 * 256 * 4)
    let sumAbsX = 0, sumAbsY = 0, count = 0
    let translucent = 0, badLength = 0, lowZ = 0
    for (let i = 0; i < weavePixels.length; i += 4) {
      if (weavePixels[i + 3] !== 255) translucent++
      const nx = weavePixels[i] / 255 * 2 - 1
      const ny = weavePixels[i + 1] / 255 * 2 - 1
      const nz = weavePixels[i + 2] / 255 * 2 - 1
      const length = Math.hypot(nx, ny, nz)
      if (length < .96 || length > 1.04) badLength++
      if (nz <= .5) lowZ++
      sumAbsX += Math.abs(nx); sumAbsY += Math.abs(ny); count++
    }
    expect(translucent).toBe(0)
    expect(badLength).toBe(0)
    expect(lowZ).toBe(0)
    // The weave is present (not a flat normal) yet stays gentler than the authored 96–128 px maps so cloth never reads as gingham.
    expect(sumAbsX / count).toBeGreaterThan(.02)
    expect(sumAbsX / count).toBeLessThan(.12)
    expect(sumAbsY / count).toBeGreaterThan(.02)
    expect(sumAbsY / count).toBeLessThan(.12)

    const weaveRough = (maps.weaveRoughness.image as unknown as StubCanvas).pixels!
    const grays = new Set<number>()
    let nonGray = 0, tooDark = 0
    for (let i = 0; i < weaveRough.length; i += 4) {
      if (weaveRough[i] !== weaveRough[i + 1] || weaveRough[i] !== weaveRough[i + 2]) nonGray++
      if (weaveRough[i] < 200) tooDark++
      grays.add(weaveRough[i])
    }
    expect(nonGray).toBe(0)
    expect(tooDark).toBe(0)
    expect(grays.size).toBeGreaterThan(8)

    // Height fields must wrap seamlessly across the 0/1 tile edge.
    for (const t of [0, .13, .37, .62, .91]) {
      expect(sampleAvatarWeaveHeight(0, t)).toBeCloseTo(sampleAvatarWeaveHeight(1, t), 10)
      expect(sampleAvatarWeaveHeight(t, 0)).toBeCloseTo(sampleAvatarWeaveHeight(t, 1), 10)
      expect(sampleAvatarStrandHeight(0, t)).toBeCloseTo(sampleAvatarStrandHeight(1, t), 10)
      expect(sampleAvatarStrandHeight(t, 0)).toBeCloseTo(sampleAvatarStrandHeight(t, 1), 10)
      expect(sampleAvatarLeatherHeight(0, t)).toBeCloseTo(sampleAvatarLeatherHeight(1, t), 10)
      expect(sampleAvatarLeatherHeight(t, 0)).toBeCloseTo(sampleAvatarLeatherHeight(t, 1), 10)
      expect(sampleAvatarPaperHeight(0, t)).toBeCloseTo(sampleAvatarPaperHeight(1, t), 10)
      expect(sampleAvatarPaperHeight(t, 0)).toBeCloseTo(sampleAvatarPaperHeight(t, 1), 10)
    }
  })

  it('injects a warm Fresnel rim into the stock physical shader without touching scene lights', () => {
    const source = ShaderLib.physical.fragmentShader
    const injected = injectBibleWorldAvatarRim(source)
    expect(injected).toContain('uniform vec3 uBibleRimColor;')
    expect(injected).toContain('uniform float uBibleRimStrength;')
    expect(injected).toContain('dot( geometryNormal, geometryViewDir )')
    expect(injected).toContain('outgoingLight += uBibleRimColor')
    expect(injected).toContain('#include <opaque_fragment>')
    expect(injected.match(/void main\(\) \{/g)).toHaveLength(1)
    expect(injected.match(/#include <opaque_fragment>/g)).toHaveLength(1)
    expect(injected.indexOf('outgoingLight += uBibleRimColor')).toBeLessThan(injected.indexOf('#include <opaque_fragment>'))
  })

  it('upgrades each part in place, replaces low-res cloth normals, and is idempotent per root', () => {
    installCanvasStub()
    const authoredNormal = Object.assign(new Texture(), { name: 'Paul | embedded tileable linen normal' })
    const authoredDispose = vi.spyOn(authoredNormal, 'dispose')
    const cloth = physical('Paul sprite | cream linen', { normalMap: authoredNormal, normalScale: new Vector2(.76, .76) })
    const skin = physical('Paul sprite | warm peach skin')
    const hair = physical('Dark cocoa | brushed waves')
    const iris = physical('Chestnut brown | lower iris')
    const catchlight = physical('Eye catchlight')
    const leather = physical('Chestnut | cord and sandals')
    const root = meshTree([cloth, skin, hair, iris, catchlight, leather])

    expect(bibleWorldAvatarLookCacheState()).toEqual({ sources: 0, textures: 0 })
    const handle = applyBibleWorldAvatarLook(root, 'paul')
    expect(bibleWorldAvatarLookCacheState()).toEqual({ sources: 1, textures: 7 })
    expect(handle.parts.get(cloth)).toBe('cloth')
    expect(handle.counts.cloth).toBe(1)
    expect(handle.counts.skin).toBe(1)
    expect(handle.counts.catchlight).toBe(1)

    // Cloth: crisp weave normal + roughness variation + woven sheen.
    expect(cloth.roughness).toBe(bibleWorldAvatarLookProfiles.cloth.roughness)
    expect(cloth.normalMap?.name).toContain('woven linen normal (256)')
    expect(cloth.normalScale.toArray()).toEqual([.62, .62])
    expect(cloth.roughnessMap?.name).toContain('woven linen roughness (256)')
    expect(cloth.sheen).toBeGreaterThan(0)
    expect(cloth.sheenColor.getHex()).not.toBe(0)
    expect(cloth.sheenRoughness).toBeLessThan(1)
    expect(authoredDispose).not.toHaveBeenCalled()

    // Skin: softer highlight + warm sheen and colour gain.
    expect(skin.roughness).toBeLessThan(.65)
    expect(skin.sheen).toBeGreaterThan(0)
    expect(skin.color.r).toBeGreaterThan(skin.color.b)
    expect(skin.userData.bibleWorldAvatarLook).toBe('skin')

    // Hair: satin sheen + strand maps + mild clearcoat.
    expect(hair.roughness).toBeLessThan(.6)
    expect(hair.roughnessMap?.name).toContain('hair strand roughness')
    expect(hair.normalMap?.name).toContain('hair strand normal')
    expect(hair.sheen).toBeGreaterThan(0)
    expect(hair.clearcoat).toBeGreaterThan(0)

    // Eyes: hydrated gloss via clearcoat, catchlight glows softly.
    expect(iris.roughness).toBeLessThan(.2)
    expect(iris.clearcoat).toBe(1)
    expect(iris.clearcoatRoughness).toBeLessThan(.1)
    expect(catchlight.emissiveIntensity).toBeGreaterThan(.3)
    expect(catchlight.clearcoat).toBe(1)
    expect(leather.metalness).toBe(0)
    expect(leather.normalMap?.name).toContain('leather grain normal')

    // Rim hook: uniform per material, shared program cache key, injection both lines present.
    expect(cloth.onBeforeCompile).toBeTypeOf('function')
    expect(cloth.customProgramCacheKey()).toBe(BIBLE_WORLD_AVATAR_RIM_KEY)
    const shader = { uniforms: {}, fragmentShader: ShaderLib.physical.fragmentShader, vertexShader: ShaderLib.physical.vertexShader }
    cloth.onBeforeCompile(shader as never, undefined as never)
    expect(shader.fragmentShader).toContain('uBibleRimStrength')
    expect(shader.fragmentShader).toContain('bibleWorldRim')
    expect((shader.uniforms as Record<string, { value: unknown }>).uBibleRimStrength.value)
      .toBeCloseTo(bibleWorldAvatarLookProfiles.cloth.rim, 5)

    // Calling again on the same root returns the live handle and changes nothing.
    const again = applyBibleWorldAvatarLook(root, 'paul')
    expect(again).toBe(handle)
    expect(again.counts.cloth).toBe(1)
    expect(cloth.normalScale.toArray()).toEqual([.62, .62])
    expect(bibleWorldAvatarLookCacheState()).toEqual({ sources: 1, textures: 7 })

    handle.dispose()
    handle.dispose()
    expect(bibleWorldAvatarLookCacheState()).toEqual({ sources: 0, textures: 0 })
    expect(authoredDispose).toHaveBeenCalledTimes(1)
  })

  it('reference-counts the shared maps across characters and allows a fresh application after dispose', () => {
    installCanvasStub()
    const paulRoot = meshTree([physical('Paul sprite | cream linen')])
    const maryRoot = meshTree([physical('Mantle | powder blue veil')])
    const paulLook = applyBibleWorldAvatarLook(paulRoot, 'paul')
    const maryLook = applyBibleWorldAvatarLook(maryRoot, 'mary')
    expect(bibleWorldAvatarLookCacheState()).toEqual({ sources: 2, textures: 7 })
    const sharedMap = (paulRoot.children[0] as Mesh).material as MeshPhysicalMaterial
    const maryMap = ((maryRoot.children[0] as Mesh).material as MeshPhysicalMaterial).normalMap
    expect(sharedMap.normalMap).toBe(maryMap)

    paulLook.dispose()
    expect(bibleWorldAvatarLookCacheState()).toEqual({ sources: 1, textures: 7 })
    maryLook.dispose()
    expect(bibleWorldAvatarLookCacheState()).toEqual({ sources: 0, textures: 0 })

    const fresh = applyBibleWorldAvatarLook(paulRoot, 'paul')
    expect(fresh.counts.cloth).toBe(1)
    expect(bibleWorldAvatarLookCacheState()).toEqual({ sources: 1, textures: 7 })
    fresh.dispose()
    expect(bibleWorldAvatarLookCacheState()).toEqual({ sources: 0, textures: 0 })
  })

  it('still tunes scalar materials in Node without a DOM and never needs a canvas', () => {
    vi.stubGlobal('document', undefined)
    const authoredNormal = new Texture()
    const cloth = physical('Paul sprite | cream linen', { normalMap: authoredNormal })
    const root = meshTree([cloth])
    const handle = applyBibleWorldAvatarLook(root, 'paul')
    expect(cloth.roughness).toBe(bibleWorldAvatarLookProfiles.cloth.roughness)
    expect(cloth.normalMap).toBe(authoredNormal)
    expect(cloth.sheen).toBeGreaterThan(0)
    expect(cloth.onBeforeCompile).toBeTypeOf('function')
    expect(bibleWorldAvatarLookCacheState()).toEqual({ sources: 1, textures: 0 })
    expect(() => handle.dispose()).not.toThrow()
    expect(bibleWorldAvatarLookCacheState()).toEqual({ sources: 0, textures: 0 })
  })
})
