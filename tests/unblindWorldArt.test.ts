import { DirectionalLight, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, Scene } from 'three'
import { expect, it, vi } from 'vitest'
import {
  BIBLE_WORLD_MASONRY_RESOLUTION, BIBLE_WORLD_MATERIAL_RESOLUTION, buildUnblindWorldScenery, createBibleWorldMaterialTile,
} from '../src/app/pray/unblindWorldScenery'

it('builds smooth high-resolution materials and a directional shadow without fetching a pixel atlas', () => {
  const context = new Proxy({
    createImageData: (width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) }),
    getImageData: (_x: number, _y: number, width: number, height: number) =>
      ({ data: new Uint8ClampedArray(width * height * 4).fill(128) }),
    createLinearGradient: () => ({ addColorStop() {} }),
  }, { get(target, property) { return Reflect.get(target, property) ?? (() => {}) } })
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) })
  const externalImage = vi.fn()
  vi.stubGlobal('Image', externalImage)
  const scene = new Scene()
  try {
    expect(BIBLE_WORLD_MATERIAL_RESOLUTION).toBeGreaterThanOrEqual(256)
    expect(BIBLE_WORLD_MASONRY_RESOLUTION).toBe(512)
    for (const surface of ['stone','wall','grass','timber','cloth','clay'] as const) {
      const { color, relief } = createBibleWorldMaterialTile(surface)
      const resolution=surface==='stone'||surface==='wall'?BIBLE_WORLD_MASONRY_RESOLUTION:BIBLE_WORLD_MATERIAL_RESOLUTION
      expect(color.width).toBe(resolution)
      expect(relief.height).toBe(resolution)
      expect(relief).not.toBe(color)
      expect(createBibleWorldMaterialTile(surface).relief).toBe(relief)
    }
    const world = buildUnblindWorldScenery(scene)
    try {
      let smoothSurfaces = 0
      let directionalShadows = 0
      scene.traverse(object => {
        if (object instanceof DirectionalLight && object.castShadow) directionalShadows++
        if (object instanceof Mesh && object.material instanceof MeshStandardMaterial && object.material.bumpMap) {
          smoothSurfaces++
          expect(object.material.map?.magFilter).toBe(LinearFilter)
          expect(object.material.bumpMap.minFilter).toBe(LinearMipmapLinearFilter)
        }
      })
      expect(smoothSurfaces).toBeGreaterThan(8)
      expect(directionalShadows).toBe(1)
      expect(externalImage).not.toHaveBeenCalled()
    } finally {
      world.dispose()
    }
  } finally {
    vi.unstubAllGlobals()
  }
})
