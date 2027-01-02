import * as T from 'three'
import { RACER_COLORS } from '@/lib/bibleRacing/protocol'
import { PING_RULES } from '@/lib/bibleRacing/racePulse.mjs'

// A fixed pool of "📍 여기!" beacons for the big screen: a translucent slot-colour
// light pillar + a warm cream-gold core + two expanding ground ripple rings.
//
// The pillar fades out with a vertical alpha-gradient texture (base ≈ 0.85 →
// tip 0.00) under ordinary alpha blending. The earlier version pushed RGB vertex
// colours to black toward the top and drew with AdditiveBlending: the canvas
// alpha stayed at the material opacity all the way up while the RGB contribution
// fell to nothing, so compositing over the bright sky showed a muddy brown
// column. A real alpha channel lets the light dissolve upward on any backdrop.
//
// All geometry/materials/textures are created once and reused, so even 50 phones
// pinging every 5 s adds zero allocations per frame and no memory growth.
export type PingBeaconInput = { id: string; slot: number; x: number; y: number; z: number; age: number }

const MAX_BEAMS = PING_RULES.maxActive
const BEAM_HEIGHT = 11
const CORE_HEIGHT = 8.5
const BEAM_PEAK_ALPHA = 0.84
const CORE_PEAK_ALPHA = 0.95
const RING_PEAK_ALPHA = 0.82
const WARM_GOLD = 0xffc98a
const WARM_CREAM = 0xfff1d4

function pillarGeometry(topRadius: number, bottomRadius: number, height: number) {
  const geometry = new T.CylinderGeometry(topRadius, bottomRadius, height, 16, 1, true)
  geometry.translate(0, height / 2, 0)
  return geometry
}

// Painted pixel by pixel: `shade(x, y)` returns 0–1 and lands in the RGB
// channels (alphaMap reads the green channel). No colour management: data only.
function paintTexture(width: number, height: number, shade: (x: number, y: number) => number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (context) {
    const image = context.createImageData(width, height)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const luminance = Math.round(255 * T.MathUtils.clamp(shade(x, y), 0, 1))
        const index = (y * width + x) * 4
        image.data[index] = luminance
        image.data[index + 1] = luminance
        image.data[index + 2] = luminance
        image.data[index + 3] = 255
      }
    }
    context.putImageData(image, 0, 0)
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.NoColorSpace
  texture.minFilter = T.LinearFilter
  texture.magFilter = T.LinearFilter
  texture.generateMipmaps = false
  return texture
}

// CylinderGeometry maps uv.y = 1 to the TOP of the pillar and uv.y = 0 to the
// base; with the default flipY upload uv.y = 1 samples the first canvas row.
// So row 0 = tip (alpha 0.00) and the last row = base (opaque 1.0 × material
// opacity 0.84): the beam thins out upward and vanishes into the sky instead of
// ending in a hard edge.
function pillarAlphaMap(power: number) {
  return paintTexture(4, 128, (_, y) => Math.pow(y / 127, power))
}

// RingGeometry maps its uv onto a square centred on the ring, so a radial soft
// band feathers the ripple's inner and outer edges (no hard cut against the
// track). RingGeometry(0.7, 1.1) spans normalised radius 0.64–1.0.
function rippleAlphaMap() {
  const smooth = (edge0: number, edge1: number, value: number) => {
    const t = T.MathUtils.clamp((value - edge0) / (edge1 - edge0), 0, 1)
    return t * t * (3 - 2 * t)
  }
  return paintTexture(128, 128, (x, y) => {
    const dx = (x + 0.5) / 128 - 0.5
    const dy = (y + 0.5) / 128 - 0.5
    const radius = Math.sqrt(dx * dx + dy * dy) * 2
    return smooth(0.58, 0.8, radius) * (1 - smooth(0.86, 1, radius))
  })
}

export type PingBeacons = { update: (items: PingBeaconInput[], nowMs?: number) => void; dispose: () => void; activeCount: () => number }

export function createPingBeacons(scene: T.Scene, max = MAX_BEAMS): PingBeacons {
  // A slim shaft that widens slightly upward (0.48 → 0.65) with a bright core.
  const beamGeometry = pillarGeometry(0.65, 0.48, BEAM_HEIGHT)
  const coreGeometry = pillarGeometry(0.22, 0.14, CORE_HEIGHT)
  const ringGeometry = new T.RingGeometry(0.7, 1.1, 48)
  ringGeometry.rotateX(-Math.PI / 2)
  const beamAlphaMap = pillarAlphaMap(1.6)
  const coreAlphaMap = pillarAlphaMap(1.2)
  const ringAlphaMap = rippleAlphaMap()

  type BeaconEntry = {
    group: T.Group
    beam: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>
    core: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>
    rings: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>[]
  }

  const beacons: BeaconEntry[] = Array.from({ length: max }, () => {
    const group = new T.Group()
    group.visible = false
    // NormalBlending + alphaMap: every transparent pixel carries its own alpha,
    // so the bright sky behind is softly tinted instead of darkened, and depth
    // testing keeps racers in front solid while the light wraps around them.
    const beamMat = new T.MeshBasicMaterial({
      color: 0xffffff, alphaMap: beamAlphaMap, transparent: true, opacity: BEAM_PEAK_ALPHA,
      depthWrite: false, side: T.DoubleSide, fog: false, toneMapped: false,
    })
    const coreMat = new T.MeshBasicMaterial({
      color: 0xfff7e0, alphaMap: coreAlphaMap, transparent: true, opacity: CORE_PEAK_ALPHA,
      depthWrite: false, side: T.DoubleSide, fog: false, toneMapped: false,
    })
    const beam = new T.Mesh(beamGeometry, beamMat)
    const core = new T.Mesh(coreGeometry, coreMat)
    beam.renderOrder = core.renderOrder = 4
    const rings = [0, 1].map(() => {
      const material = new T.MeshBasicMaterial({
        color: 0xffffff, alphaMap: ringAlphaMap, transparent: true, opacity: 0.6,
        depthWrite: false, side: T.DoubleSide, fog: false, toneMapped: false,
      })
      const ring = new T.Mesh(ringGeometry, material)
      ring.position.y = 0.16
      ring.renderOrder = 5
      return ring
    })
    group.add(beam, core, ...rings)
    scene.add(group)
    return { group, beam: beam as T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>, core: core as T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>, rings: rings as T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>[] }
  })

  const slotById = new Map<string, number>()
  const tint = new T.Color()
  const beamTint = new T.Color()
  const ringTint = new T.Color()
  const coreTint = new T.Color()
  const warmGold = new T.Color(WARM_GOLD)
  const warmCream = new T.Color(WARM_CREAM)

  function update(items: PingBeaconInput[], nowMs = 0) {
    const used = new Set<number>()
    // Keep a pinged racer on the same pool slot frame to frame (no colour flash).
    for (const id of slotById.keys()) {
      if (!items.some((item) => item.id === id)) slotById.delete(id)
    }
    for (const item of items) {
      if (used.size >= beacons.length) break
      let index = slotById.get(item.id)
      if (index === undefined || used.has(index)) {
        index = beacons.findIndex((_, i) => !used.has(i) && ![...slotById.values()].includes(i))
        if (index < 0) index = beacons.findIndex((_, i) => !used.has(i))
        if (index < 0) break
        slotById.set(item.id, index)
      }
      used.add(index)
      const beacon = beacons[index]
      const ttl = PING_RULES.ttlMs
      const age = T.MathUtils.clamp(item.age, 0, ttl)
      const fadeIn = Math.min(1, age / 140)
      const fadeOut = Math.min(1, Math.max(0, (ttl - age) / 380))
      const fade = fadeIn * fadeOut
      const pulse = 0.88 + 0.12 * Math.sin(nowMs * 0.014 + index)
      // Light colours: lean the slot colour toward warm cream/gold so the beam
      // reads as a glow against the bright sky rather than paint.
      tint.set(RACER_COLORS[item.slot % RACER_COLORS.length])
      beamTint.copy(tint).lerp(warmCream, 0.46)
      ringTint.copy(tint).lerp(warmGold, 0.28)
      coreTint.copy(warmCream).lerp(tint, 0.12)

      beacon.group.visible = true
      beacon.group.position.set(item.x, item.y, item.z)
      beacon.beam.material.color.copy(beamTint)
      beacon.beam.material.opacity = BEAM_PEAK_ALPHA * fade * pulse
      beacon.core.material.color.copy(coreTint)
      beacon.core.material.opacity = CORE_PEAK_ALPHA * fade * (0.88 + 0.12 * Math.sin(nowMs * 0.02 + index))
      const swell = 1 + 0.06 * Math.sin(nowMs * 0.012 + index)
      beacon.core.scale.set(swell, 1, swell)
      beacon.rings.forEach((ring, k) => {
        const phase = ((age / (ttl / 3)) + k * 0.5) % 1
        ring.material.color.copy(ringTint)
        ring.material.opacity = Math.pow(1 - phase, 1.35) * RING_PEAK_ALPHA * fade
        const scale = 0.95 + phase * 2.5
        ring.scale.set(scale, 1, scale)
      })
    }
    for (let i = 0; i < beacons.length; i++) if (!used.has(i)) beacons[i].group.visible = false
  }

  function dispose() {
    for (const beacon of beacons) {
      scene.remove(beacon.group)
      beacon.beam.material.dispose()
      beacon.core.material.dispose()
      for (const ring of beacon.rings) ring.material.dispose()
    }
    beamGeometry.dispose()
    coreGeometry.dispose()
    ringGeometry.dispose()
    beamAlphaMap.dispose()
    coreAlphaMap.dispose()
    ringAlphaMap.dispose()
    slotById.clear()
  }

  return { update, dispose, activeCount: () => beacons.filter((b) => b.group.visible).length }
}
