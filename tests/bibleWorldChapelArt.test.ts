import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { expect, it } from 'vitest'
import { bibleWorldActionForFrame, bibleWorldAvatarFiles, chapelArtByteLimits, maryActionForFrame, maryActions } from '../src/app/pray/chapelArtAssets'
import { WORLD_RUN_SPEED, WORLD_WALK_SPEED } from '../src/lib/unblindWorld'

type PackedScene = {
  asset: { version: string }
  meshes: { primitives: { attributes: Record<string, number>; indices?: number }[] }[]
  images?: { bufferView?: number; uri?: string }[]
  buffers: { uri?: string }[]
  bufferViews: { buffer: number; byteOffset?: number; byteLength: number }[]
  skins?: { joints: number[] }[]
  accessors: { count: number }[]
  extensionsUsed?: string[]
  animations?: { name: string; channels: unknown[] }[]
  materials?: { name: string; pbrMetallicRoughness?: { baseColorFactor?: number[] } }[]
  nodes?: { name?: string; extras?: Record<string, unknown> }[]
}

function read(file: string) {
  return readFileSync(new URL(file, import.meta.url), 'utf8')
}

function glb(file: keyof typeof chapelArtByteLimits): { json: PackedScene; binary: Buffer } {
  const bytes = readFileSync(new URL(`../public/bible-world/art-v1/${file}`, import.meta.url))
  expect(bytes.length).toBeLessThanOrEqual(chapelArtByteLimits[file])
  expect(bytes.toString('ascii', 0, 4)).toBe('glTF')
  expect(bytes.readUInt32LE(4)).toBe(2)
  expect(bytes.readUInt32LE(8)).toBe(bytes.length)
  const json = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12))) as PackedScene
  expect(json.buffers.every(({ uri }) => uri === undefined)).toBe(true)
  expect((json.images ?? []).every(({ bufferView, uri }) => Number.isInteger(bufferView) && uri === undefined)).toBe(true)
  return { json, binary: bytes.subarray(28 + bytes.readUInt32LE(12)) }
}

function triangleCount(scene: PackedScene) {
  return scene.meshes.flatMap((mesh) => mesh.primitives).reduce(
    (total, { indices, attributes }) => total + scene.accessors[indices ?? attributes.POSITION].count / 3, 0,
  )
}

it('packs a lit static chapel as a self-contained mobile mesh without runtime lighting dependency', async () => {
  const { json: room, binary } = glb('chapel.glb')
  expect(room.extensionsUsed).toContain('KHR_materials_unlit')
  expect(room.images?.length).toBeGreaterThan(0)
  expect(triangleCount(room)).toBeLessThan(100_000)
  const images = await Promise.all((room.images ?? []).map(({ bufferView }) => {
    const span = room.bufferViews[bufferView!]
    expect(span.buffer).toBe(0)
    const start = span.byteOffset ?? 0
    return sharp(binary.subarray(start, start + span.byteLength)).stats()
  }))
  // An export can have a structurally valid GLB and still contain a black bake.
  expect(images.some(({ channels }) => channels[0].max > 170 && channels[0].mean > 18 && channels[0].stdev > 20)).toBe(true)
})

it('ships a single usable skin for Mary and every live pose', () => {
  const { json: mary } = glb('mary.glb')
  expect(mary.skins).toHaveLength(1)
  expect(mary.skins![0].joints.length).toBeGreaterThanOrEqual(10)
  expect(mary.meshes.some((mesh) => mesh.primitives.some(({ attributes }) => 'JOINTS_0' in attributes && 'WEIGHTS_0' in attributes))).toBe(true)
  for (const clip of maryActions) {
    expect(mary.animations?.find(({ name }) => name === clip)?.channels.length).toBeGreaterThan(0)
  }
  const robeColor = mary.materials?.find(({ name }) => name.startsWith('Robe |'))?.pbrMetallicRoughness?.baseColorFactor
  expect(robeColor).toBeDefined()
  expect(robeColor![0]).toBeLessThan(robeColor![1])
  expect(robeColor![1]).toBeLessThan(.25)
  expect(triangleCount(mary)).toBeLessThan(60_000)
})

it('links the new Mary mesh to the original dot sprite and its reference turnaround', () => {
  const { json: mary } = glb('mary-pixel-v2.glb')
  const digest = (path: string) => createHash('sha256').update(readFileSync(new URL(path, import.meta.url))).digest('hex')
  expect(mary.nodes?.some(({ extras }) => extras?.sourceSpriteSha256 === digest('../public/avatars/bible-v1/mary.webp')
    && extras?.turnaroundSha256 === digest('../output/bible-world-art/mary-pixel-v2-turnaround.png'))).toBe(true)
  expect(mary.skins).toHaveLength(1)
  expect(mary.skins![0].joints.length).toBeGreaterThan(12)
  expect(mary.meshes.some(({ primitives }) => primitives.some(({ attributes }) => 'JOINTS_0' in attributes && 'WEIGHTS_0' in attributes))).toBe(true)
  expect(mary.animations?.map(({ name }) => name).toSorted()).toEqual([...maryActions].sort())
  expect(mary.animations?.every(({ channels }) => channels.length > 10)).toBe(true)
  expect(triangleCount(mary)).toBeLessThan(65_000)

  const tint = (prefix: string) => {
    const factor = mary.materials?.find(({ name }) => name.startsWith(prefix))?.pbrMetallicRoughness?.baseColorFactor
    expect(factor, prefix).toHaveLength(4)
    return factor!
  }
  const hair = tint('Hair | chestnut waves'), wrap = tint('Wrap | slate'), tunic = tint('Tunic | warm')
  expect(hair[0]).toBeGreaterThan(hair[2])
  expect(tint('Hair | soft chestnut highlight')[0]).toBeGreaterThan(hair[0])
  expect(wrap[2]).toBeGreaterThan(wrap[0])
  expect(tunic[0]).toBeGreaterThan(tunic[2])
  expect(mary.nodes?.map(node => node.name)).toEqual(expect.arrayContaining(['Blink','Drape','DrapeBack','Hand.L','Hand.R']))
})

it('uses production artwork without exposing review switches or overriding the selected avatar', () => {
  expect(read('../src/app/pray/chapel/review/page.tsx')).toContain("if (process.env.NODE_ENV !== 'development') notFound()")
  const page = read('../src/app/pray/chapel/page.tsx')
  expect(page).toMatch(/process\.env\.NODE_ENV === 'development' \? params\.art : undefined/)
  expect(page).toContain("choice === 'review' || choice === 'baseline' ? choice : 'live'")
  expect(page).toContain('await getOptionalBetaUser()')
  expect(page).toContain('character={selected}')
  const scene = read('../src/app/pray/PrayerRoomScene.tsx')
  expect(scene).not.toMatch(/useFaithAvatar|suggestedBibleAvatar|bibleAvatarPresets/)
  const review = scene.split('export function PrayerRoomArtReview')[1].split('function PrayerRoomSurface')[0]
  expect(review).toContain('setMessages')
  expect(review).not.toMatch(/fetch\(|usePrayerRoomLive\(|localStorage/)
})

it('uses the correct Mary movement clips at village speeds and keeps chapel poses', () => {
  const village = { walkSpeed: WORLD_WALK_SPEED, runThreshold: WORLD_WALK_SPEED + .35 }
  expect(maryActionForFrame({ speed: 0 }, village)).toBe('Idle')
  expect(maryActionForFrame({ speed: WORLD_WALK_SPEED }, village)).toBe('Walk')
  expect(maryActionForFrame({ speed: WORLD_RUN_SPEED }, village)).toBe('Run')
  expect(maryActionForFrame({ speed: 0, pose: 'pray' })).toBe('Pray')
  expect(maryActionForFrame({ speed: 0, pose: 'sit' })).toBe('Sit')
})

it('ships an independently authored, mobile-size Paul rig, including the carrying animations', () => {
  const { json: paul } = glb(bibleWorldAvatarFiles.paul.file)
  const paulSprite = createHash('sha256').update(readFileSync(new URL('../public/avatars/bible-v1/paul.webp', import.meta.url))).digest('hex')
  expect(paul.nodes?.some(({ extras }) => extras?.sourceSpriteSha256 === paulSprite)).toBe(true)
  expect(paul.skins).toHaveLength(1)
  expect(paul.skins![0].joints.length).toBeGreaterThanOrEqual(15)
  expect(paul.meshes.some(({ primitives }) => primitives.some(({ attributes }) =>
    'JOINTS_0' in attributes && 'WEIGHTS_0' in attributes))).toBe(true)
  expect(paul.nodes?.map(node => node.name)).toEqual(expect.arrayContaining(['Brows','Eyes','ClosedLid','Hand.L','Hand.R']))
  for (const name of [...maryActions, 'CarryIdle', 'CarryWalk']) {
    expect(paul.animations?.find((clip) => clip.name === name)?.channels.length).toBeGreaterThan(10)
  }
  expect(triangleCount(paul)).toBeLessThan(65_000)
  expect(paul.materials?.length).toBeGreaterThan(4)
})

it("chooses a separate carry cycle for Paul and animates the actual Mary mesh without Paul's clips", () => {
  const motion = { walkSpeed: 3.15, runThreshold: 3.9 }
  expect(bibleWorldActionForFrame({ pose: 'carry', speed: 0 }, motion, true)).toBe('CarryIdle')
  expect(bibleWorldActionForFrame({ pose: 'carry', speed: 2.8 }, motion, true)).toBe('CarryWalk')
  expect(bibleWorldActionForFrame({ pose: 'carry', speed: 2.8 }, motion, false)).toBe('Walk')
  expect(bibleWorldActionForFrame({ pose: 'pray', speed: 0 }, motion, true)).toBe('Pray')
  expect(bibleWorldAvatarFiles.mary.file).not.toBe(bibleWorldAvatarFiles.paul.file)
})

it('pairs the two authored characters with compact 2x transparent previews', async () => {
  for (const character of ['paul', 'mary']) {
    const bytes = readFileSync(new URL(`../public/bible-world/art-v1/${character}-preview.webp`, import.meta.url))
    expect(bytes.length).toBeLessThan(160_000)
    const portrait = await sharp(bytes).metadata()
    expect(portrait.format).toBe('webp')
    expect(portrait.hasAlpha).toBe(true)
    expect(portrait.width).toBe(768)
    expect(portrait.height).toBe(960)
    const stats = await sharp(bytes).stats()
    expect(stats.channels[3]?.min).toBe(0)
    expect(stats.channels[3]?.max).toBe(255)
  }
})
