import { Mesh, Scene, Vector3 } from 'three'
import { expect, it, vi } from 'vitest'
import { buildGolgothaScenery } from '@/app/pray/golgotha/golgothaScenery'
import { GOLGOTHA_PATH, sampleGolgothaPath } from '@/lib/golgothaTrail'
import { createGolgothaPeople } from '@/app/pray/golgotha/golgothaPeople'

function distanceToTrail(x: number, z: number) {
  return Math.min(...GOLGOTHA_PATH.slice(1).map((end, index) => {
    const start = GOLGOTHA_PATH[index]
    const dx = end.x - start.x, dz = end.z - start.z
    const t = Math.min(1, Math.max(0, ((x - start.x) * dx + (z - start.z) * dz) / (dx * dx + dz * dz)))
    return Math.hypot(x - start.x - t * dx, z - start.z - t * dz)
  }))
}

it('batches the crowd by district and keeps both levels of detail out of the carrying lane', () => {
  const noop = () => {}
  const gradient = () => ({ addColorStop: noop })
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({
    fillRect: noop, beginPath: noop, roundRect: noop, fill: noop, moveTo: noop, lineTo: noop,
    closePath: noop, bezierCurveTo: noop, quadraticCurveTo: noop, stroke: noop,
    createLinearGradient: gradient, createRadialGradient: gradient,
  }) }) })
  const scene = new Scene()
  const scenery = buildGolgothaScenery(scene)
  try {
    const chunks: Mesh[] = []
    scene.traverse((object) => {
      if (object instanceof Mesh && object.name.startsWith('golgotha-crowd:')) chunks.push(object)
    })
    expect(scenery.crowdCount).toBeGreaterThanOrEqual(90)
    expect(chunks).toHaveLength(7)
    expect(chunks.map(chunk => chunk.name.split(':')[1])).toContain('upper-ascent')

    let budget = 0
    let minimumClearance = Infinity
    const horizon = new Vector3(0, 0, 300)
    let nearBudget = 0
    for (const chunk of chunks) {
      const far = chunk.geometry
      scenery.animate(0, true, far.boundingSphere!.center)
      const near = chunk.geometry
      expect(near).not.toBe(far)
      nearBudget += (near.index?.count ?? 0) / 3
      scenery.animate(0, true, horizon)
      expect(chunk.geometry).toBe(far)
      budget += (far.index?.count ?? 0) / 3
      for (const geometry of [near, far]) {
        const position = geometry.getAttribute('position')
        for (let i = 0; i < position.count; i++) {
          minimumClearance = Math.min(minimumClearance, distanceToTrail(position.getX(i), position.getZ(i)))
        }
      }
    }
    expect(nearBudget).toBeLessThan(320_000)
    expect(budget).toBeLessThan(27_000)
    expect(minimumClearance).toBeGreaterThan(2.0)
    const farLevels = chunks.map(mesh => mesh.geometry)
    for (let i = 0; i <= 100; i++) {
      const { x, y, z } = sampleGolgothaPath(i / 100)
      scenery.animate(i, true, new Vector3(x, y + 2, z))
      expect(chunks.filter((mesh, index) => mesh.geometry !== farLevels[index]).length).toBeLessThanOrEqual(3)
      const triangles = chunks.reduce((sum, mesh) => sum + mesh.geometry.index!.count / 3, 0)
      expect(triangles).toBeLessThan(120_000)
    }
  } finally {
    scenery.dispose()
    vi.unstubAllGlobals()
  }
})

it('keeps the same draw call and uses hysteresis and reusable geometry when approaching a crowd', () => {
  const people = createGolgothaPeople()
  const crowd = people.crowdChunk('seat', [{ x: 0, y: 0, z: 0, yaw: 0, scale: 1, build: 1, look: 1 }])!
  const far = crowd.geometry, bounds = far.boundingSphere!
  const approach = (distance: number) => {
    const eye = bounds.center.clone()
    eye.z += bounds.radius + distance
    people.updateCrowds(eye)
    return crowd.geometry
  }
  const near = approach(8)
  expect(near.index!.count).toBeGreaterThan(far.index!.count * 3)
  expect(approach(11)).toBe(near)
  expect(approach(13)).toBe(far)
  expect(approach(11)).toBe(far)
  expect(approach(7)).toBe(near)
  const release = vi.fn()
  near.addEventListener('dispose', release)
  far.addEventListener('dispose', release)
  people.dispose()
  people.dispose()
  expect(release).toHaveBeenCalledTimes(2)
})
