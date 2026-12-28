import { readFileSync } from 'node:fs'
import { MeshoptDecoder } from 'meshoptimizer/decoder'
import { expect, it } from 'vitest'
import { chapelArtByteLimits } from '../src/app/pray/chapelArtAssets'
import { WORLD_PLAYER_RADIUS } from '../src/lib/unblindWorld'

// The former bell tower remains an archived asset; its footprint isn't the Temple Mount.
const WORLD_CHURCH = { width: 10, depth: 9, height: 6.8 }
const file = 'village-church-v2.glb'
const bytes = readFileSync(new URL('../public/bible-world/art-v1/' + file, import.meta.url))
const end = 20 + bytes.readUInt32LE(12)
const scene = JSON.parse(bytes.toString('utf8', 20, end)) as {
  nodes: { extras?: { footprint: number[]; portal: number[] } }[]
  meshes: { primitives: { attributes: Record<string, number>; indices: number }[] }[]
  accessors: { count: number; min: number[]; max: number[] }[]
  images: { uri?: string; bufferView: number }[]
  buffers: { uri?: string }[]
  bufferViews: { byteLength: number; extensions?: { EXT_meshopt_compression?: {
    byteLength: number; byteOffset: number; byteStride: number; count: number; mode: string
  } } }[]
  materials: { emissiveFactor?: number[]; pbrMetallicRoughness: { metallicFactor?: number; baseColorTexture?: object } }[]
}
const primitives = scene.meshes.flatMap(mesh => mesh.primitives)

it('keeps the self-contained village church within four draws and the mobile mesh budget', async () => {
  expect(bytes.toString('ascii', 0, 4)).toBe('glTF')
  expect(bytes.readUInt32LE(8)).toBe(bytes.length)
  expect(bytes.length).toBeLessThanOrEqual(chapelArtByteLimits[file])
  expect(scene.buffers.every(buffer => !buffer.uri)).toBe(true)
  expect(scene.images).toHaveLength(1)
  expect(scene.images.every(image => !image.uri && Number.isInteger(image.bufferView))).toBe(true)
  expect(scene.materials.some(m => m.pbrMetallicRoughness.baseColorTexture)).toBe(true)
  expect(scene.materials.some(m => m.emissiveFactor?.some(channel => channel > 0))).toBe(true)
  expect(scene.materials.some(m => (m.pbrMetallicRoughness.metallicFactor ?? 0) > .25)).toBe(true)
  expect(primitives).toHaveLength(4)
  expect(primitives.every(p => 'COLOR_0' in p.attributes && 'NORMAL' in p.attributes)).toBe(true)
  expect(primitives.reduce((count, p) => count + scene.accessors[p.indices].count / 3, 0)).toBeLessThanOrEqual(18_000)
  await MeshoptDecoder.ready
  const packed = scene.bufferViews.filter(view => view.extensions?.EXT_meshopt_compression)
  expect(packed.length).toBeGreaterThan(0)
  for (const view of packed) {
    const section = view.extensions!.EXT_meshopt_compression!
    const start = end + 8 + section.byteOffset
    expect(start + section.byteLength).toBeLessThanOrEqual(bytes.length)
    MeshoptDecoder.decodeGltfBuffer(new Uint8Array(view.byteLength), section.count, section.byteStride,
      bytes.subarray(start, start + section.byteLength), section.mode)
  }
})

it('centers the archived entry on its facade and keeps trim inside the collision margin', () => {
  const arch = scene.nodes.find(node => node.extras?.portal)?.extras
  expect(arch?.footprint).toEqual([WORLD_CHURCH.width, WORLD_CHURCH.depth])
  expect(arch?.portal).toEqual([0, 0, WORLD_CHURCH.depth / 2])
  const positions = primitives.map(p => scene.accessors[p.attributes.POSITION])
  for (const coordinate of positions.flatMap(p => [p.min, p.max])) {
    expect(Math.abs(coordinate[0])).toBeLessThan(WORLD_CHURCH.width / 2 + WORLD_PLAYER_RADIUS)
    expect(Math.abs(coordinate[2])).toBeLessThan(WORLD_CHURCH.depth / 2 + WORLD_PLAYER_RADIUS)
  }
  expect(Math.max(...positions.map(p => p.max[1]))).toBeGreaterThan(WORLD_CHURCH.height + 4)
})
