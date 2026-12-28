import assert from 'node:assert/strict'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'

// Offline lossless packing only. Textures and rendered geometry are not resized
// or changed. meshoptimizer is already pinned in the Three.js type dependency.
const extension = 'EXT_meshopt_compression'
const jsonChunk = 0x4e4f534a
const binChunk = 0x004e4942
const aligned = (n) => Math.ceil(n / 4) * 4
const byteSize = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }
const types = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready])

function chunk(payload, type) {
  const bytes = Buffer.alloc(8 + aligned(payload.length), type === jsonChunk ? 32 : 0)
  bytes.writeUInt32LE(bytes.length - 8, 0)
  bytes.writeUInt32LE(type, 4)
  payload.copy(bytes, 8)
  return bytes
}

export async function packGlb(name) {
  assert.ok(['chapel', 'mary', 'mary-pixel-v2', 'paul-v1', 'village-church-v2'].includes(name), 'Unknown Bible World art asset')
  const url = new URL(`../../public/bible-world/art-v1/${name}.glb`, import.meta.url)
  const source = await readFile(url)
  assert.equal(source.toString('ascii', 0, 4), 'glTF')
  assert.equal(source.readUInt32LE(8), source.length)
  const boundary = 20 + source.readUInt32LE(12)
  const json = JSON.parse(source.toString('utf8', 20, boundary))
  if (json.extensionsUsed?.includes(extension)) {
    console.log(`${name}: already packed (${source.length.toLocaleString()} bytes)`)
    return
  }
  assert.equal(source.readUInt32LE(boundary + 4), binChunk)
  assert.equal(json.buffers.length, 1)
  assert.equal(json.buffers[0].uri, undefined)
  const data = source.subarray(boundary + 8)
  const layout = new Map()
  const images = new Set((json.images ?? []).map(({ bufferView }) => bufferView))
  const indices = new Set(json.meshes.flatMap(({ primitives }) => primitives.map((primitive) => primitive.indices)))
  for (const [index, accessor] of json.accessors.entries()) {
    if (images.has(accessor.bufferView) || accessor.bufferView === undefined || accessor.sparse) continue
    const ref = accessor.bufferView
    const view = json.bufferViews[ref]
    const stride = view.byteStride ?? (byteSize[accessor.componentType] * types[accessor.type])
    const mode = indices.has(index) ? 'INDICES' : 'ATTRIBUTES'
    const valid = stride * accessor.count === view.byteLength &&
      (mode === 'INDICES' ? [2, 4].includes(stride) : stride > 0 && stride <= 256 && stride % 4 === 0)
    // Leave shared or unusual accessor layouts alone. This intentionally only
    // compresses the simple contiguous attribute streams exported by Blender.
    layout.set(ref, !layout.has(ref) && valid ? { count: accessor.count, stride, mode } : null)
  }

  const payloads = []
  let byteOffset = 0
  let fallbackSize = 0
  function append(bytes) {
    const start = byteOffset
    payloads.push(bytes, Buffer.alloc(aligned(bytes.length) - bytes.length))
    byteOffset += aligned(bytes.length)
    return start
  }

  for (const [i, view] of json.bufferViews.entries()) {
    const oldOffset = view.byteOffset ?? 0
    const bytes = data.subarray(oldOffset, oldOffset + view.byteLength)
    const entry = layout.get(i)
    if (entry) {
      const { count, mode, stride } = entry
      const compressed = Buffer.from(MeshoptEncoder.encodeGltfBuffer(bytes, count, stride, mode))
      if (compressed.length < bytes.length) {
        const decoded = new Uint8Array(bytes.length)
        MeshoptDecoder.decodeGltfBuffer(decoded, count, stride, compressed, mode)
        assert.deepEqual(Buffer.from(decoded), bytes, `${name} bufferView ${i} must be bit-exact`)
        view.extensions = { ...view.extensions, [extension]: {
          buffer: 0, byteOffset: append(compressed), byteLength: compressed.length, byteStride: stride, count, mode,
        } }
        view.buffer = 1
        view.byteOffset = fallbackSize
        fallbackSize += aligned(bytes.length)
        continue
      }
    }
    view.byteOffset = append(bytes)
  }
  if (!fallbackSize) return
  json.buffers = [
    { byteLength: byteOffset },
    { byteLength: fallbackSize, extensions: { [extension]: { fallback: true } } },
  ]
  json.extensionsUsed = [...(json.extensionsUsed ?? []), extension]
  json.extensionsRequired = [...(json.extensionsRequired ?? []), extension]
  const header = Buffer.from(source.subarray(0, 12))
  const parts = [chunk(Buffer.from(JSON.stringify(json)), jsonChunk), chunk(Buffer.concat(payloads), binChunk)]
  header.writeUInt32LE(12 + parts.reduce((sum, block) => sum + block.length, 0), 8)
  const result = Buffer.concat([header, ...parts])
  assert.ok(result.length < source.length, 'Packing should save space')
  const temporary = new URL(`${url.href}.tmp`)
  await writeFile(temporary, result)
  await rename(temporary, url)
  console.log(`${name}: ${source.length.toLocaleString()} → ${result.length.toLocaleString()} bytes (lossless)`)
}

const names = process.argv.slice(2)
for (const name of names.length ? names : ['chapel', 'mary']) await packGlb(name)
