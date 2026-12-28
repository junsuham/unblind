import { AnimationMixer, Bone, Group, Mesh, Quaternion, SkinnedMesh, Texture, type AnimationAction, type Material, type Object3D, type Skeleton } from 'three'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { clone as cloneSkinnedScene } from 'three/addons/utils/SkeletonUtils.js'
import { BIBLE_WORLD_SCENE_REVISION, type BibleWorldCharacter } from '@/lib/bibleWorld'
import type { WorldAvatarFrame } from './unblindWorldAvatar'
import { createCarryRig, type TimberContact } from './bibleWorldCarryRig'
import { applyBibleWorldAvatarLook } from './bibleWorldAvatarLook'

export type ChapelArtMode = 'baseline' | 'review' | 'live'
export type ChapelArtStatus = 'default' | 'loading' | 'ready' | 'fallback'
export type ChapelReviewStats = { calls: number; triangles: number; frames: number }

const artRoot = '/bible-world/art-v1/'
export const chapelArtByteLimits = {
  'chapel.glb': 4_000_000,
  'village-church-v2.glb': 1_500_000,
  'mary.glb': 2_000_000,
  'mary-pixel-v2.glb': 2_000_000,
  'paul-v1.glb': 2_000_000,
} as const
export const bibleWorldAvatarFiles = {
  paul: { file: 'paul-v1.glb', revision: 'paul-v1', markerHeight: 1.81 },
  mary: { file: 'mary-pixel-v2.glb', revision: 'pixel-v2', markerHeight: 1.78 },
} as const satisfies Record<BibleWorldCharacter, { file: keyof typeof chapelArtByteLimits; revision: string; markerHeight: number }>
export type BibleWorldAvatarRevision = (typeof bibleWorldAvatarFiles)[BibleWorldCharacter]['revision']
export const maryActions = ['Idle', 'Walk', 'Run', 'Sit', 'Pray'] as const
type BasicAction = typeof maryActions[number]
const carryActions = ['CarryIdle', 'CarryWalk'] as const
type RigAction = BasicAction | typeof carryActions[number]
export type BibleWorldMotion = { walkSpeed: number; runThreshold: number; runSpeed?: number; timber?: TimberContact }
const chapelMotion: BibleWorldMotion = { walkSpeed: 3.15, runThreshold: 3.9, runSpeed: 5.1 }

export function maryActionForFrame({ pose, speed }: Pick<WorldAvatarFrame, 'pose' | 'speed'>, motion = chapelMotion): BasicAction {
  return pose === 'pray' ? 'Pray' : pose === 'sit' ? 'Sit' : speed > motion.runThreshold ? 'Run' : speed > .13 ? 'Walk' : 'Idle'
}

export function bibleWorldActionForFrame(
  frame: Pick<WorldAvatarFrame, 'pose' | 'speed'>, motion: BibleWorldMotion, hasCarryClips: boolean,
): RigAction {
  return frame.pose === 'carry'
    ? frame.speed > .13 ? (hasCarryClips ? 'CarryWalk' : 'Walk') : (hasCarryClips ? 'CarryIdle' : 'Idle')
    : maryActionForFrame(frame, motion)
}

async function loadAsset(name: keyof typeof chapelArtByteLimits, signal: AbortSignal) {
  const response = await fetch(`${artRoot}${name}?v=${BIBLE_WORLD_SCENE_REVISION}`, { signal })
  if (!response.ok) throw new Error(`Missing chapel model: ${name}`)
  const bytes = await response.arrayBuffer()
  // Sources are self-contained GLB, so no URL resolution to external
  // resources or a second set of requests is necessary.
  if (bytes.byteLength < 20 || bytes.byteLength > chapelArtByteLimits[name]) {
    throw new Error(`Chapel model size is outside the review budget: ${name}`)
  }
  const info = new DataView(bytes)
  const jsonLength = info.getUint32(12, true)
  if (info.getUint32(0, true) !== 0x46546c67 || info.getUint32(8, true) !== bytes.byteLength ||
    info.getUint32(16, true) !== 0x4e4f534a || 20 + jsonLength > bytes.byteLength) {
    throw new Error(`Invalid chapel model: ${name}`)
  }
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, jsonLength))) as {
    images?: { uri?: string }[]; buffers?: { uri?: string }[]
  }
  if ([...(json.images ?? []), ...(json.buffers ?? [])].some(({ uri }) => uri !== undefined)) {
    throw new Error(`Chapel model contains a non-embedded resource: ${name}`)
  }
  signal.throwIfAborted()
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, artRoot)
  if (signal.aborted) {
    disposeAsset(gltf.scene)
    signal.throwIfAborted()
  }
  return gltf
}

function disposeAsset(root: Object3D) {
  const geometries = new Set<Mesh['geometry']>()
  const materials = new Set<Material>()
  const textures = new Set<Texture>()
  const skeletons = new Set<Skeleton>()
  const pixels = new Set<ImageBitmap>()
  root.traverse((piece) => {
    if (!(piece instanceof Mesh)) return
    if (piece instanceof SkinnedMesh) skeletons.add(piece.skeleton)
    geometries.add(piece.geometry)
    for (const material of Array.isArray(piece.material) ? piece.material : [piece.material]) {
      materials.add(material)
      for (const value of Object.values(material)) {
        if (!(value instanceof Texture)) continue
        // The shared procedural avatar look maps are owned by their own ref-counted cache.
        if (value.userData?.bibleWorldAvatarLook === true) continue
        textures.add(value)
        if (typeof ImageBitmap !== 'undefined' && value.source.data instanceof ImageBitmap) pixels.add(value.source.data)
      }
    }
  })
  root.removeFromParent()
  geometries.forEach((geometry) => geometry.dispose())
  materials.forEach((material) => material.dispose())
  textures.forEach((texture) => texture.dispose())
  skeletons.forEach((skeleton) => skeleton.dispose())
  pixels.forEach((image) => image.close())
}

function validateActions(character: BibleWorldCharacter, animations: GLTF['animations']) {
  for (const name of maryActions) {
    if (!animations.some(({ name: label, duration, tracks }) => label === name && duration > 0 && tracks.length > 0)) {
      throw new Error(`Missing ${character} animation: ${name}`)
    }
  }
}

// Both authored rigs use local +Y along the spine and head. Layer a small
// glance into a turn without baking it into the next mixer or carry-IK pose.
function createTurnLead(mesh: Object3D) {
  const spine = mesh.getObjectByName('Spine'), head = mesh.getObjectByName('Head')
  if (!(spine instanceof Bone) || !(head instanceof Bone) || head.parent !== spine) return
  const baseSpine = new Quaternion(), baseHead = new Quaternion()
  let lastHeading: number | undefined
  let yaw = 0
  return {
    restore() {
      if (yaw === 0) return
      spine.quaternion.copy(baseSpine)
      head.quaternion.copy(baseHead)
    },
    apply(heading: number, dt: number, enabled: boolean) {
      const diff = heading - (lastHeading ?? heading)
      lastHeading = heading
      if (!enabled) {
        yaw = 0
        return
      }
      const angularVelocity = Math.atan2(Math.sin(diff), Math.cos(diff)) / Math.max(.008, dt)
      const lead = Math.min(.16, Math.max(-.16, angularVelocity * .022))
      yaw += (lead - yaw) * (1 - Math.exp(-dt * 14))
      if (Math.abs(yaw) < .0001) {
        yaw = 0
        return
      }
      baseSpine.copy(spine.quaternion)
      baseHead.copy(head.quaternion)
      spine.rotateY(yaw * .3)
      head.rotateY(yaw * .7)
    },
  }
}

function makeAvatar(character: BibleWorldCharacter, mesh: Object3D, animations: GLTF['animations'], motion = chapelMotion) {
  const info = bibleWorldAvatarFiles[character]
  const root = new Group()
  root.name = `bible-world-${character}-${info.revision}`
  root.add(mesh)
  const mixer = new AnimationMixer(mesh)
  const actions = new Map<RigAction, AnimationAction>()
  for (const name of [...maryActions, ...carryActions]) {
    const clip = animations.find((item) => item.name === name && item.duration > 0 && item.tracks.length > 0)
    if (clip) actions.set(name, mixer.clipAction(clip))
  }
  const hasCarryClips = carryActions.every((name) => actions.has(name))
  // Mary's draped veil extends farther over the shoulder than Paul's curls.
  const carryRig = createCarryRig(root, mesh, character === 'mary' ? .193 : .143)
  const turnLead = createTurnLead(mesh)
  const walk = actions.get('Walk')!, run = actions.get('Run')!
  const walkPeriod = walk.getClip().duration, runPeriod = run.getClip().duration
  const sprintSpeed = motion.runSpeed ?? motion.walkSpeed * (5 / 3)
  let current: RigAction | undefined
  let posed = false
  let prayerTurn = 0
  mesh.traverse((piece) => { piece.castShadow = false })
  return {
    root,
    markerHeight: info.markerHeight,
    revision: info.revision,
    crossAnchor: carryRig.anchor,
    update({ heading, pose, speed, delta, reducedMotion }: WorldAvatarFrame) {
      turnLead?.restore()
      if (posed) carryRig.restore()
      const dt = Math.min(.067, Math.max(0, delta))
      const next = bibleWorldActionForFrame({ pose, speed }, motion, hasCarryClips)
      let transitioning = false
      if (current !== next) {
        const previous = current && actions.get(current)
        const upcoming = actions.get(next)!
        upcoming.reset().setEffectiveWeight(1).play()
        if (previous) {
          if (!posed && pose !== 'carry' && !reducedMotion &&
              ((current === 'Walk' && next === 'Run') || (current === 'Run' && next === 'Walk'))) {
            upcoming.time = previous.time / previous.getClip().duration * upcoming.getClip().duration
          }
          if (reducedMotion || (pose !== 'carry' && posed)) previous.stop()
          else upcoming.crossFadeFrom(previous, .20, false)
        }
        current = next
        transitioning = true
      }
      if (pose !== 'carry' && (next === 'Walk' || next === 'Run')) {
        // The same foot lands at the same normalized time in both clips.
        // Keep their clocks in step during the fade, even while accelerating.
        const fraction = Math.min(1, Math.max(0, (speed - motion.walkSpeed) / Math.max(.01, sprintSpeed - motion.walkSpeed)))
        const cycles = reducedMotion ? 0 : speed < motion.walkSpeed
          ? Math.max(.38, speed / motion.walkSpeed) / walkPeriod
          : (1 - fraction) / walkPeriod + fraction / runPeriod
        walk.setEffectiveTimeScale(cycles * walkPeriod)
        run.setEffectiveTimeScale(cycles * runPeriod)
      } else {
        const carrying = next === 'CarryWalk' || next === 'Walk'
        actions.get(next)!.setEffectiveTimeScale(reducedMotion ? 0 : carrying ? Math.max(.68, Math.min(1.3, speed / motion.walkSpeed)) : 1)
      }
      // Open the silhouette into a three-quarter prayer pose. Ease this
      // with the animation, independently of the player's navigation yaw.
      const turn = pose === 'pray' ? -.98 : 0
      prayerTurn += (turn - prayerTurn) * (reducedMotion ? 1 : 1 - Math.exp(-Math.max(0, delta) * 11))
      root.rotation.y = heading + prayerTurn
      mixer.update(transitioning && reducedMotion ? 0 : dt)
      turnLead?.apply(heading, dt, !reducedMotion && (pose === undefined || pose === 'stand'))
      posed = pose === 'carry'
      carryRig.anchor.visible = posed
      if (posed) carryRig.pose(!hasCarryClips, motion.timber)
    },
    dispose() {
      mixer.stopAllAction()
      mixer.uncacheRoot(mesh)
      // Instances have independent skeletons and actions, but share the source
      // mesh, materials and textures. The bundle owns those shared resources.
      const skeletons = new Set<Skeleton>()
      root.traverse((piece) => { if (piece instanceof SkinnedMesh) skeletons.add(piece.skeleton) })
      skeletons.forEach((skeleton) => skeleton.dispose())
      root.removeFromParent()
    },
  }
}

export type AuthoredBibleWorldAvatar = ReturnType<typeof makeAvatar>

/** All stages share the exact avatar file and clips without needing another stage's scenery. */
export async function loadBibleWorldAvatarSource(character: BibleWorldCharacter, signal: AbortSignal) {
  const gltf = await loadAsset(bibleWorldAvatarFiles[character].file, signal)
  let look: ReturnType<typeof applyBibleWorldAvatarLook> | undefined
  try {
    signal.throwIfAborted()
    validateActions(character, gltf.animations)
    // One shared material pass per authored rig: crisp weave, satin hair,
    // hydrated eyes and a warm Fresnel rim across chapel, village and Golgotha.
    look = applyBibleWorldAvatarLook(gltf.scene, character)
    return {
      create: (motion?: BibleWorldMotion) => makeAvatar(character, cloneSkinnedScene(gltf.scene), gltf.animations, motion),
      dispose() {
        look?.dispose()
        disposeAsset(gltf.scene)
      },
    }
  } catch (error) {
    look?.dispose()
    disposeAsset(gltf.scene)
    throw error
  }
}

export async function loadVillageChurch(signal: AbortSignal) {
  const { scene: church } = await loadAsset('village-church-v2.glb', signal)
  church.name = 'village-church-v2'
  church.traverse((piece) => {
    if (!(piece instanceof Mesh)) return
    piece.castShadow = true
    piece.receiveShadow = true
  })
  return { church, dispose: () => disposeAsset(church) }
}

// Legacy baked chapel (Step 1/2). Step 3 renders the procedural 1st-century
// synagogue from synagogueGeometry.ts, so the live scene no longer fetches
// chapel.glb — the file and loader stay for rollback and the art checks only.
export async function loadChapelRoomArt(signal: AbortSignal) {
  const { scene: room } = await loadAsset('chapel.glb', signal)
  // Combined bake already uses the chosen warm display transform. Applying
  // runtime tone mapping a second time washes out the measured light ratios.
  room.traverse((piece) => {
    if (!(piece instanceof Mesh)) return
    piece.castShadow = false
    piece.receiveShadow = false
    for (const m of Array.isArray(piece.material) ? piece.material : [piece.material]) m.toneMapped = false
  })
  return {
    room,
    dispose: () => disposeAsset(room),
  }
}
