import { describe, expect, it } from 'vitest'
import {
  canWalkChapelSegment, chapelFromPresence, chapelSeats, chapelToPresence, decodeChapelPresence, encodeChapelPresence,
  nearbyChapelSeat, planChapelWalk, sitInChapel, standInChapel, startChapel, stepChapel,
  stepChapelMovement, stepChapelWalk, type ChapelDirection, type ChapelPlayer,
} from '../src/lib/prayerChapel'

function hold(player: ChapelPlayer, input: ChapelDirection[], ticks: number) {
  const directions = new Set(input)
  for (let i = 0; i < ticks; i++) player = stepChapel(player, directions, false, 1 / 60)
  return player
}

describe('walkable prayer chapel', () => {
  it('walks toward and away from the altar with an appropriate 3D heading and kneeling state', () => {
    const entrance = startChapel()
    const forward = hold(entrance, ['up'], 42)
    expect(forward.z).toBeLessThan(entrance.z - 2)
    expect(forward.heading).toBeCloseTo(Math.PI)
    expect(hold(forward, ['down'], 42).z).toBeCloseTo(entrance.z)
    expect(hold(forward, ['down'], 42).heading).toBeCloseTo(0)
    const kneeling = stepChapel(forward, new Set(), true, 1 / 60)
    expect(kneeling).toEqual({ ...forward, praying: true })
    expect(hold(kneeling, ['left'], 1)).toMatchObject({ facing: 'left', praying: false })
  })

  it('prevents walking through the pews, walls or altar while leaving the aisle open', () => {
    const aisle = { ...startChapel(), z: -.25 }
    expect(hold(aisle, ['right'], 240).x).toBeLessThan(1.54)
    const front = hold(startChapel(), ['up'], 240)
    expect(front.z).toBeGreaterThan(-4.36)
    expect(front.z).toBeLessThan(-4.26)
    expect(hold(startChapel(), ['right'], 240).x).toBeLessThan(5.14)
  })

  it('slides along the first pew edge instead of clipping its corner on a diagonal run', () => {
    const start = { ...startChapel(), x: 1.58, z: 1.34 }
    const player = stepChapelMovement(start, { x: -1, z: -1 }, 0, 1 / 30, true)
    expect(canWalkChapelSegment(start, player)).toBe(true)
    expect(player.x).toBeLessThan(1.53)
    expect(player.z).toBeCloseTo(1.35, 5)
    expect(canWalkChapelSegment(start, { x: 1.46, z: 1.46 })).toBe(false)
  })

  it('keeps visitors beside the pew after network rounding without accepting positions inside it', () => {
    const point = { ...startChapel(), x: 3.25, z: 1.349999 }
    const encoded = encodeChapelPresence(point)
    const visitor = decodeChapelPresence({ ...encoded, x: Math.round(encoded.x), chapelZ: Math.round(encoded.chapelZ) })
    expect(Math.hypot(visitor.x - point.x, visitor.z - point.z)).toBeLessThan(.025)
    expect(canWalkChapelSegment(point, visitor)).toBe(true)
    const inPew = decodeChapelPresence(encodeChapelPresence({ ...startChapel(), x: 3.25, z: 2.1 }))
    expect(inPew).toMatchObject({ x: startChapel().x, z: startChapel().z, seatId: null })
  })

  it('obeys village-style analog axes, camera yaw, a dead zone, and running without a diagonal speed boost', () => {
    const start = startChapel()
    const frame = 1 / 60
    const normal = stepChapelMovement(start, { x: 0, z: 1 }, 0, frame)
    expect(normal.z).toBeLessThan(start.z)
    expect(normal.x).toBe(start.x)
    const yaw = stepChapelMovement(start, { x: 0, z: 1 }, Math.PI / 2, frame)
    expect(yaw.x).toBeLessThan(start.x)
    expect(yaw.z).toBeCloseTo(start.z)
    const slow = stepChapelMovement(start, { x: 0, z: .4 }, 0, frame)
    expect(slow.z).toBeGreaterThan(normal.z)
    expect(slow.z).toBeLessThan(start.z)
    expect(stepChapelMovement(start, { x: .03, z: .03 }, 0, frame)).toBe(start)
    expect(stepChapelMovement(start, { x: 0, z: 1 }, 0, frame, true).z).toBeLessThan(normal.z)
    const diagonal = stepChapelMovement(start, { x: 1, z: 1 }, 0, frame)
    expect(Math.hypot(diagonal.x - start.x, diagonal.z - start.z)).toBeCloseTo(start.z - normal.z)
  })

  it('preserves both floor axes across the existing normalized position scale', () => {
    const chapel = { x: -3.72, z: -2.11 }
    const packed = chapelToPresence(chapel)
    const unpacked = chapelFromPresence(Math.round(packed.x), Math.round(packed.chapelZ))
    expect(Math.abs(unpacked.x - chapel.x)).toBeLessThan(.02)
    expect(Math.abs(unpacked.z - chapel.z)).toBeLessThan(.02)
  })

  it('takes a direct path to an unobstructed tap and rejects furniture or off-floor taps', () => {
    const entrance = startChapel()
    const target = { x: 0, z: -3.9 }
    expect(planChapelWalk(entrance, target)).toEqual([target])
    for (const blocked of [{ x: 3.25, z: 2.1 }, { x: 0, z: -5 }, { x: -6, z: 0 }, { x: NaN, z: 0 }]) {
      expect(planChapelWalk(entrance, blocked)).toEqual([])
    }
  })

  it('walks around the rows of pews to the exact touch point without cutting a corner or teleporting', () => {
    let actor = { ...startChapel(), x: 3.25, praying: true }
    const target = { x: 3.25, z: -3.65 }
    let route = planChapelWalk(actor, target)
    expect(canWalkChapelSegment(actor, target)).toBe(false)
    expect(route.length).toBeGreaterThan(2)
    expect(route.at(-1)).toEqual(target)
    for (let tick = 0; tick < 400 && route.length; tick++) {
      // Long frames are capped so foreground returns cannot advance the
      // avatar by more than a normal frame of movement.
      const next = stepChapelWalk(actor, route, .2)
      expect(Math.hypot(next.player.x - actor.x, next.player.z - actor.z)).toBeLessThanOrEqual(.106)
      expect(canWalkChapelSegment(actor, next.player)).toBe(true)
      actor = next.player
      route = next.route
    }
    expect(route).toEqual([])
    expect(actor).toMatchObject({ ...target, praying: false })
  })

  it('routes to every seat from the entrance, and sits only at a nearby unoccupied approach', () => {
    const empty = new Set<number>()
    const entrance = startChapel()
    expect(nearbyChapelSeat(entrance, empty)).toBeUndefined()
    expect(chapelSeats).toHaveLength(12)
    for (const seat of chapelSeats) {
      expect(planChapelWalk(entrance, seat.approach).at(-1)).toEqual(seat.approach)
      expect(sitInChapel(entrance, seat.id, empty)).toBe(entrance)
      const besidePew = { ...entrance, ...seat.approach }
      expect(nearbyChapelSeat(besidePew, empty)?.id).toBe(seat.id)
      expect(sitInChapel(besidePew, seat.id, new Set([seat.id]))).toBe(besidePew)
      const seated = sitInChapel(besidePew, seat.id, empty)
      expect(seated).toMatchObject({ x: seat.x, z: seat.z, seatId: seat.id, heading: Math.PI })
      expect(stepChapel(seated, new Set(), true, .016)).toMatchObject({ seatId: seat.id, praying: true })
      expect(standInChapel(seated)).toMatchObject({ ...seat.approach, praying: false, seatId: null })
      expect(hold(seated, ['up'], 1)).toMatchObject({ seatId: null })
    }
  })

  it('round-trips seat and heading through v3 coordinates and ignores an unrelated or inconsistent pose code', () => {
    const active = { ...startChapel(), x: -.75, z: -.75, heading: Math.PI / 4 }
    const direction = encodeChapelPresence(active)
    const decode = (position: ReturnType<typeof encodeChapelPresence>) => decodeChapelPresence({ ...position, x: Math.round(position.x), chapelZ: Math.round(position.chapelZ) })
    expect(decode(direction)).toMatchObject({ heading: Math.PI / 4, seatId: null })
    const seat = chapelSeats[4]
    const seated = sitInChapel({ ...active, ...seat.approach }, seat.id, new Set())
    const roundTrip = encodeChapelPresence({ ...seated, praying: true })
    expect(decode(roundTrip)).toMatchObject({ x: seat.x, z: seat.z, seatId: seat.id, heading: Math.PI, praying: true })
    expect(decode({ ...direction, y: roundTrip.y })).toMatchObject({ seatId: null })
    expect(decode({ ...direction, y: 0 })).toMatchObject({ seatId: null, heading: Math.PI })
  })
})
