import { readFileSync } from 'node:fs'
import { Box3, Matrix4, SkinnedMesh, Vector3 } from 'three'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  bibleWorldAvatarFiles, loadBibleWorldAvatarSource, type AuthoredBibleWorldAvatar,
} from '../src/app/pray/chapelArtAssets'
import { WORLD_RUN_SPEED, WORLD_WALK_SPEED } from '../src/lib/unblindWorld'
import { CARRY_SHAFT_BASE, CARRY_SHAFT_HALF_WIDTH, CARRY_SHAFT_HALF_DEPTH } from '../src/app/pray/golgothaCrossAsset'
import { GOLGOTHA_WALK_SPEED } from '../src/lib/golgothaTrail'
import { chapelRunSpeed, chapelWalkSpeed } from '../src/lib/prayerChapel'

type Avatar = AuthoredBibleWorldAvatar
type Frame = Parameters<Avatar['update']>[0]
type Source = Awaited<ReturnType<typeof loadBibleWorldAvatarSource>>

// Keep the real bones, animation tracks and meshopt buffers. Strip only texture
// references in memory so Node does not need a browser image decoder or GPU.
async function loadRig(character: keyof typeof bibleWorldAvatarFiles) {
  const file = bibleWorldAvatarFiles[character].file
  const bytes = readFileSync(new URL(`../public/bible-world/art-v1/${file}`, import.meta.url))
  const end = 20 + bytes.readUInt32LE(12)
  const doc = JSON.parse(bytes.toString('utf8', 20, end))
  doc.materials = doc.materials.map(() => ({}))
  bytes.fill(32, 20, end)
  bytes.write(JSON.stringify(doc), 20)
  const stub = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(Uint8Array.from(bytes)))
  try {
    return await loadBibleWorldAvatarSource(character, new AbortController().signal)
  } finally {
    stub.mockRestore()
  }
}

function advance(avatar: Avatar, speed: number, seconds: number, extra: Partial<Frame> = {}) {
  const steps = Math.ceil(seconds * 60)
  for (let i = 1; i <= steps; i++) {
    avatar.update({ speed, pose: 'stand', heading: 0, time: i * seconds / steps, delta: seconds / steps, reducedMotion: false, ...extra })
  }
}

function leftFoot(avatar: Avatar) {
  const foot = avatar.root.getObjectByName('FootL') ?? avatar.root.getObjectByName('Foot.L')
  return foot!.getWorldPosition(new Vector3())
}

// Inspect the compressed, posed meshes used in the game rather than the
// dimensions of a studio portrait (which depend on camera angle and padding).
function measurePose(actor: Avatar) {
  const body = new Box3(), skull = new Box3()
  const point = new Vector3()
  const beam = actor.root.getObjectByName('avatar-cross-anchor')!
  actor.root.updateMatrixWorld(true)
  const toBeam = new Matrix4().copy(beam.matrixWorld).invert()
  const base = actor.root.getObjectByName('Head')!.getWorldPosition(new Vector3())
  let clearance = Infinity
  actor.root.traverse(part => {
    if (!(part instanceof SkinnedMesh)) return
    const skin = part.geometry.getAttribute('skinIndex')
    const weight = part.geometry.getAttribute('skinWeight')
    const head = part.skeleton.bones.findIndex(b => b.name === 'Head')
    const veil = part.skeleton.bones.map(b => b.name.startsWith('Veil'))
    for (let i = 0; i < skin.count; i++) {
      part.getVertexPosition(i, point).applyMatrix4(part.matrixWorld)
      body.expandByPoint(point)
      const isCrown = skin.getX(i) === head && weight.getX(i) >= .8
      if (isCrown) skull.expandByPoint(point)
      if (beam.visible && (skin.getX(i) === head || veil[skin.getX(i)] || (weight.getY(i) > .12 && veil[skin.getY(i)]))) {
        point.applyMatrix4(toBeam)
        // The carried shaft is ~21 cm wide and ~20 cm deep. Clear its
        // solid interior, allowing the surface to brush the veil or curls.
        const d = Math.max(Math.abs(point.x) - CARRY_SHAFT_HALF_WIDTH, Math.abs(point.z) - CARRY_SHAFT_HALF_DEPTH)
        clearance = Math.min(clearance, d)
      }
    }
  })
  return {
    height: body.max.y - body.min.y,
    crown: skull.max.y,
    width: skull.max.x - skull.min.x,
    floor: body.min.y,
    heads: (skull.max.y - body.min.y) / (skull.max.y - base.y),
    clearance,
  }
}

describe.each(['paul', 'mary'] as const)('%s live avatar mixer', (character) => {
  let source: Source
  beforeAll(async () => { source = await loadRig(character) })
  afterAll(() => source?.dispose())

  it('keeps the three-head Bible sprite proportions and a readable nameplate', () => {
    const actor = source.create()
    try {
      advance(actor, 0, .32)
      const metrics = measurePose(actor)
      expect(metrics.heads).toBeGreaterThan(2.63)
      expect(metrics.heads).toBeLessThan(3.45)
      expect(metrics.width / metrics.height).toBeGreaterThan(.265)
      expect(Math.abs(metrics.floor)).toBeLessThan(.025)
      expect(actor.markerHeight - metrics.crown).toBeGreaterThan(.09)
    } finally { actor.dispose() }
  })

  it('carries the beam beside the enlarged head when standing and walking', () => {
    const actor = source.create({
      walkSpeed: GOLGOTHA_WALK_SPEED, runThreshold: Infinity,
      timber: { bottom: CARRY_SHAFT_BASE, floor: () => 0 },
    })
    try {
      const veil = actor.root.getObjectByName('VeilA')
      const originalScale = veil?.scale.x
      const poses = [0, 1, 2, 3, 4].map(i => {
        advance(actor, i ? GOLGOTHA_WALK_SPEED : 0, .25, { pose: 'carry' })
        return measurePose(actor).clearance
      })
      expect(poses.every(Number.isFinite)).toBe(true)
      expect(Math.min(...poses)).toBeGreaterThan(-.012)
      advance(actor, 0, .45)
      if (veil) expect(veil.scale.x).toBeCloseTo(originalScale!, 3)
    } finally { actor.dispose() }
  })

  it.each([
    { scene: 'village', walk: WORLD_WALK_SPEED, run: WORLD_RUN_SPEED, motion: { walkSpeed: WORLD_WALK_SPEED, runSpeed: WORLD_RUN_SPEED, runThreshold: WORLD_WALK_SPEED + .35 } },
    { scene: 'chapel', walk: chapelWalkSpeed, run: chapelRunSpeed, motion: undefined },
  ])('keeps the same foot forward across both gait changes in $scene', ({ walk, run, motion }) => {
    const actor = source.create(motion), reference = source.create(motion)
    try {
      // The authored walk and run loops are respectively 1.0 and 0.8 seconds.
      // Halfway between speeds, cadence should be 1.125 cycles per second.
      advance(actor, walk, .37)
      advance(actor, (walk + run) / 2, .28)
      const phase = .37 + .28 * 1.125
      advance(reference, run, phase * .8)
      expect(leftFoot(actor).distanceTo(leftFoot(reference))).toBeLessThan(.001)
      advance(actor, walk, .25)
      const steady = source.create(motion)
      try {
        advance(steady, walk, phase + .25)
        expect(leftFoot(actor).distanceTo(leftFoot(steady))).toBeLessThan(.001)
      } finally { steady.dispose() }
      // Sample inside each fade as well. The left foot swings forward during
      // phase .18–.43 and travels back under the body at phase .60–.80.
      advance(actor, walk, 1 + .18 - (phase + .25))
      for (const [target, sign] of [[run, 1], [walk, -1]]) {
        if (sign < 0) advance(actor, run, (.60 - .43) * .8)
        for (let i = 0; i < 12; i++) {
          const before = leftFoot(actor).z
          advance(actor, target, 1 / 60)
          expect((leftFoot(actor).z - before) * sign).toBeGreaterThan(-.002)
        }
      }
    } finally { actor.dispose(); reference.dispose() }
  })

  it('leads a turn across ±π on the shortest arc and restores the exact authored pose', () => {
    const actor = source.create(), reference = source.create()
    const difference = (name: string) => actor.root.getObjectByName(name)!.quaternion
      .angleTo(reference.root.getObjectByName(name)!.quaternion)
    try {
      advance(actor, chapelWalkSpeed, .3, { heading: Math.PI - .025 })
      advance(reference, chapelWalkSpeed, .3)
      advance(actor, chapelWalkSpeed, 1 / 60, { heading: -Math.PI + .025 })
      advance(reference, chapelWalkSpeed, 1 / 60)
      expect(difference('Head')).toBeGreaterThan(.005)
      expect(difference('Head')).toBeLessThan(.015)
      expect(difference('Spine')).toBeLessThan(difference('Head'))
      advance(actor, chapelWalkSpeed, 1, { heading: -Math.PI + .025 })
      advance(reference, chapelWalkSpeed, 1)
      expect(difference('Head')).toBeLessThan(.0001)
      expect(difference('Spine')).toBeLessThan(.0001)
      for (const options of [{ pose: 'sit' }, { pose: 'pray' }, { pose: 'carry' }, { reducedMotion: true }] as const) {
        advance(actor, chapelWalkSpeed, .2, { heading: 0 })
        advance(reference, chapelWalkSpeed, .2)
        advance(actor, chapelWalkSpeed, .04, { heading: .5 })
        advance(reference, chapelWalkSpeed, .04)
        advance(actor, 0, 1 / 60, { ...options, heading: 1 })
        advance(reference, 0, 1 / 60, options)
        expect(difference('Head')).toBeLessThan(.0001)
        expect(difference('Spine')).toBeLessThan(.0001)
      }
    } finally { actor.dispose(); reference.dispose() }
  })
})
