import { Group, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { fitTimberToGround } from '../src/app/pray/bibleWorldCarryRig'
import { GOLGOTHA_CARRIED_CROSS_BOTTOM } from '../src/app/pray/golgothaCrossAsset'

it('maintains shoulder contact and tail clearance through a turn on both grades', () => {
  const player = new Group(), anchor = new Group()
  player.add(anchor)
  player.position.set(3, 2, -13)
  const axis = new Vector3(.035, .52, .86).normalize()
  const scratch = new Vector3()
  for (const grade of [0, .08, -.18, .22]) {
    const floor = (x: number, z: number) => 2 + grade * (z + 13) + .025 * (x - 3)
    const bottom = GOLGOTHA_CARRIED_CROSS_BOTTOM - .32
    for (let frame = 0; frame < 80; frame++) {
      player.rotation.y = frame * Math.PI / 40
      const shoulder = new Vector3(.255, 1.16 + .06 * Math.sin(frame / 5), .15)
      anchor.position.copy(shoulder)
      player.updateMatrixWorld(true)
      fitTimberToGround(anchor, axis, { floor, bottom }, scratch)
      expect(axis.length()).toBeCloseTo(1)
      expect(anchor.position).toEqual(shoulder)
      const end = player.localToWorld(shoulder.addScaledVector(axis, bottom))
      const gap = end.y - floor(end.x, end.z) - .10 * Math.hypot(axis.x, axis.z)
      expect(gap).toBeGreaterThan(-.003)
      expect(gap).toBeLessThan(.039)
    }
  }
})
