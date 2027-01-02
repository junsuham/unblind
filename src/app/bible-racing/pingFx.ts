import * as T from 'three'
import { RACER_COLORS } from '@/lib/bibleRacing/protocol'
import { PING_RULES } from '@/lib/bibleRacing/racePulse.mjs'

// A fixed pool of "📍 여기!" beacons for the big screen: translucent slot-colour
// light pillar + white-warm core + two expanding ground ripple rings. All
// geometry/materials are created once (8 slots) and reused, so even 50 phones
// pinging every 5 s adds zero allocations per frame and no memory growth.
export type PingBeaconInput = { id: string; slot: number; x: number; y: number; z: number; age: number }

const MAX_BEAMS = PING_RULES.maxActive

function pillarGeometry(topRadius: number, bottomRadius: number, height: number, power: number) {
  const geometry = new T.CylinderGeometry(topRadius, bottomRadius, height, 14, 6, true)
  geometry.translate(0, height / 2, 0)
  const position = geometry.attributes.position
  const colors = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i++) {
    const t = T.MathUtils.clamp(position.getY(i) / height, 0, 1)
    // Additive blending turns the vertex shade into opacity: bright at the
    // ground, fading to black (invisible) toward the top.
    const shade = Math.pow(1 - t, power)
    colors[i * 3] = shade
    colors[i * 3 + 1] = shade
    colors[i * 3 + 2] = shade
  }
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3))
  return geometry
}

export type PingBeacons = { update: (items: PingBeaconInput[], nowMs?: number) => void; dispose: () => void; activeCount: () => number }

export function createPingBeacons(scene: T.Scene, max = MAX_BEAMS): PingBeacons {
  const beamGeometry = pillarGeometry(1.05, 0.5, 19, 1.7)
  const coreGeometry = pillarGeometry(0.2, 0.11, 14, 1.05)
  const ringGeometry = new T.RingGeometry(0.86, 1.06, 40)
  ringGeometry.rotateX(-Math.PI / 2)

  type BeaconEntry = {
    group: T.Group
    beam: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>
    core: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>
    rings: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>[]
  }

  const beacons: BeaconEntry[] = Array.from({ length: max }, () => {
    const group = new T.Group()
    group.visible = false
    const beamMat = new T.MeshBasicMaterial({
      color: 0xffffff, vertexColors: true, transparent: true, opacity: 0.6,
      blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false,
    })
    const coreMat = new T.MeshBasicMaterial({
      color: 0xffd9a8, vertexColors: true, transparent: true, opacity: 0.5,
      blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false,
    })
    const beam = new T.Mesh(beamGeometry, beamMat)
    const core = new T.Mesh(coreGeometry, coreMat)
    beam.renderOrder = core.renderOrder = 4
    const rings = [0, 1].map(() => {
      const material = new T.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0.6,
        blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false,
      })
      const ring = new T.Mesh(ringGeometry, material)
      ring.position.y = 0.16
      ring.renderOrder = 4
      return ring
    })
    group.add(beam, core, ...rings)
    scene.add(group)
    return { group, beam: beam as T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>, core: core as T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>, rings: rings as T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>[] }
  })

  const slotById = new Map<string, number>()
  const tint = new T.Color()
  const warm = new T.Color(0xffb37a)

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
      tint.set(RACER_COLORS[item.slot % RACER_COLORS.length]).lerp(warm, 0.46)

      beacon.group.visible = true
      beacon.group.position.set(item.x, item.y, item.z)
      beacon.beam.material.color.copy(tint)
      beacon.beam.material.opacity = 0.44 * fade * pulse
      beacon.core.material.opacity = 0.46 * fade
      const swell = 1 + 0.06 * Math.sin(nowMs * 0.012 + index)
      beacon.core.scale.set(swell, 1, swell)
      beacon.rings.forEach((ring, k) => {
        const phase = ((age / (ttl / 3)) + k * 0.5) % 1
        ring.material.color.copy(tint)
        ring.material.opacity = (1 - phase) * 0.62 * fade
        const scale = 0.9 + phase * 2.4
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
    slotById.clear()
  }

  return { update, dispose, activeCount: () => beacons.filter((b) => b.group.visible).length }
}
