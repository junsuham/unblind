import { describe, expect, it } from 'vitest'
import {
  WORLD_BOUNDS, WORLD_BUILDINGS, WORLD_CHAPEL_ROUTE, WORLD_TEMPLE, WORLD_COURT_APPROACH, WORLD_SOUTH_GATE, WORLD_COURT_RETURN, WORLD_RETURN_ROUTE,
  WORLD_LANDMARK, WORLD_MARKET, WORLD_PLAYER_RADIUS, WORLD_RUN_SPEED, WORLD_SPAWN, WORLD_TREES, WORLD_WALK_SPEED,
  atTempleCourt, blocksWorldView, canCrossWorldSegment, createWorldPlayer, isWorldWalkable, planWorldWalk, stepWorldPlayer, stepWorldWalk,
  worldDistance, type WorldMovementInput, type WorldPlayer,
} from '../src/lib/unblindWorld'

function hold(player: WorldPlayer, input: WorldMovementInput, ticks = 60, yaw = 0) {
  for (let tick = 0; tick < ticks; tick++) player = stepWorldPlayer(player, input, yaw, 1 / 60)
  return player
}

describe('Unblind World layout', () => {
  it('keeps the lens away from trunks, roofs and the raised fountain without blocking the central aisle', () => {
    const tree = WORLD_TREES[0]
    expect(blocksWorldView(tree.x, 1.30, tree.z)).toBe(true)
    expect(blocksWorldView(WORLD_LANDMARK.x + 1.2, 1.05, WORLD_LANDMARK.z)).toBe(true)
    expect(blocksWorldView(WORLD_LANDMARK.x + 1.2, 2.5, WORLD_LANDMARK.z)).toBe(false)
    expect(blocksWorldView(WORLD_MARKET.side - .7, 2.64, WORLD_MARKET.laneZ)).toBe(true)
    for (let z = -18; z <= 18; z++) expect(blocksWorldView(0, 2, z, .29)).toBe(false)
  })

  it('spawns visitors in a central street with a walkable approach, not through the precinct wall', () => {
    const spawn = createWorldPlayer()
    expect(spawn).toMatchObject({ ...WORLD_SPAWN, speed: 0, gait: 'idle', heading: Math.PI })
    expect(WORLD_BUILDINGS.filter(({ kind }) => kind === 'temple')).toEqual([WORLD_TEMPLE])
    expect(WORLD_BUILDINGS.filter(({ kind }) => kind === 'shop')).toHaveLength(2)
    expect(planWorldWalk(spawn, WORLD_COURT_APPROACH)).toEqual([WORLD_COURT_APPROACH])
    expect(isWorldWalkable(WORLD_SOUTH_GATE)).toBe(false)
    expect(planWorldWalk(spawn, WORLD_SOUTH_GATE)).toEqual([])
  })

  it('opens an interaction at the temple court only and returns facing the village without moving', () => {
    expect(WORLD_CHAPEL_ROUTE).toBe('/pray/chapel')
    expect(WORLD_RETURN_ROUTE).toBe('/pray?from=chapel')
    expect(atTempleCourt(WORLD_SPAWN)).toBe(false)
    expect(atTempleCourt(WORLD_SOUTH_GATE)).toBe(false)
    expect(atTempleCourt({ x: -7, z: WORLD_TEMPLE.z })).toBe(false)
    expect(atTempleCourt({ x: 2.5, z: WORLD_SOUTH_GATE.z + 1.1 })).toBe(false)
    expect(atTempleCourt({ x: 2.5, z: WORLD_SOUTH_GATE.z + 1.1 }, true)).toBe(true)
    expect(atTempleCourt(WORLD_COURT_APPROACH)).toBe(true)
    const outdoor = createWorldPlayer('chapel')
    expect(outdoor).toMatchObject({ ...WORLD_COURT_RETURN, speed: 0, heading: 0, gait: 'idle' })
    expect(atTempleCourt(outdoor)).toBe(true)
    expect(stepWorldPlayer(outdoor, { x: 0, z: 0 }, Math.PI, 1 / 60)).toEqual(outdoor)
    expect(hold(outdoor, { x: 0, z: 1 }, 60, Math.PI).z).toBeGreaterThan(outdoor.z + 3)
  })

  it('keeps both sides of the square accessible and checks tree trunks and the fountain', () => {
    expect(canCrossWorldSegment({ x: -8, z: -7.45 }, { x: 7.8, z: -7.45 })).toBe(true)
    expect(planWorldWalk({ x: -22, z: -8.5 }, { x: 22, z: -8.5 }).at(-1)).toEqual({ x: 22, z: -8.5 })
    expect(isWorldWalkable(WORLD_LANDMARK)).toBe(false)
    expect(isWorldWalkable(WORLD_MARKET.counter)).toBe(false)
    expect(WORLD_MARKET.posts.every(post=>!isWorldWalkable(post))).toBe(true)
    expect(WORLD_MARKET.pots.every(pot=>!isWorldWalkable(pot))).toBe(true)
    const shop = WORLD_BUILDINGS.find(({ id }) => id === 'west-shop')!
    expect(isWorldWalkable({ x: shop.x + shop.width * .278, z: shop.z + shop.depth / 2 + .57 })).toBe(false)
    expect(isWorldWalkable({ x: 0, z: WORLD_SOUTH_GATE.z + .48 })).toBe(false)
    expect(isWorldWalkable(WORLD_TREES[0])).toBe(false)
    expect(isWorldWalkable({ x: WORLD_BOUNDS.maxX - WORLD_PLAYER_RADIUS / 2, z: 0 })).toBe(false)
    expect(isWorldWalkable({ x: Infinity, z: 0 })).toBe(false)
  })

  it('uses a round fountain rather than invisible square corners, with a legal route around the basin', () => {
    const { x, z } = WORLD_LANDMARK
    const a = { x: x + 1.9, z: z + 1.9 }, b = { x: x + 1.9, z: z - 1.9 }
    expect(isWorldWalkable(a)).toBe(true)
    expect(isWorldWalkable(b)).toBe(true)
    expect(canCrossWorldSegment(a, b)).toBe(false)
    const path = planWorldWalk(a, b)
    expect(path.length).toBeGreaterThan(1)
    expect(path.at(-1)).toEqual(b)
    for (const [i, point] of path.entries()) expect(canCrossWorldSegment(i ? path[i - 1] : a, point)).toBe(true)
    const tangentX = x + WORLD_LANDMARK.radius + WORLD_PLAYER_RADIUS + .001
    expect(canCrossWorldSegment({ x: tangentX, z: z + 2.5 }, { x: tangentX, z: z - 2.5 })).toBe(true)
  })
})

describe('Unblind World movement', () => {
  it('moves relative to camera yaw rather than the scene axes', () => {
    const spawn = createWorldPlayer()
    const forward = hold(spawn, { x: 0, z: 1 })
    expect(forward.x).toBeCloseTo(spawn.x)
    expect(forward.z).toBeLessThan(spawn.z - 3)
    expect(hold(spawn, { x: 1, z: 0 }).x).toBeGreaterThan(spawn.x + 3)
    const afterOrbit = hold(spawn, { x: 0, z: 1 }, 60, Math.PI / 2)
    expect(afterOrbit.x).toBeLessThan(spawn.x - 3)
    expect(afterOrbit.z).toBeCloseTo(spawn.z)
    expect(Math.sin(afterOrbit.heading)).toBeCloseTo(-1)
    expect(Math.cos(afterOrbit.heading)).toBeCloseTo(0)
  })

  it('uses analog-speed input and smooth starts/stops without a diagonal speed boost', () => {
    const spawn = createWorldPlayer()
    expect(hold(spawn, { x: .02, z: .03 })).toEqual(spawn)
    expect(hold(spawn, { x: 0, z: .5 }).speed).toBeCloseTo(WORLD_WALK_SPEED * .425 / .925)
    const firstStep = stepWorldPlayer(spawn, { x: 0, z: 1 }, 0, 1 / 60)
    expect(firstStep.speed).toBeGreaterThan(0)
    expect(firstStep.speed).toBeLessThan(WORLD_WALK_SPEED)
    expect(hold(spawn, { x: 1, z: 1 }).speed).toBeCloseTo(WORLD_WALK_SPEED)
    const running = hold(spawn, { x: 0, z: 1, sprint: true })
    expect(running).toMatchObject({ speed: WORLD_RUN_SPEED, gait: 'run' })
    expect(stepWorldPlayer(running, { x: 0, z: 0 }, 0, 1 / 60).speed).toBeLessThan(running.speed)
    expect(hold(running, { x: 0, z: 0 }, 25)).toMatchObject({ speed: 0, gait: 'idle' })
  })

  it('slides along footprints, avoids tunneling after a stalled frame, and stays within the map', () => {
    const straightAtWall = { ...createWorldPlayer(), x: -4, z: 16 }
    const contact = hold(straightAtWall, { x: -1, z: 0 }, 120)
    expect(contact.x).toBeGreaterThan(-5.66)
    expect(contact.x).toBeLessThan(-5.55)
    const slide = hold(contact, { x: -1, z: 1 }, 45)
    expect(slide.x).toBeCloseTo(contact.x, 1)
    expect(slide.z).toBeLessThan(contact.z - 1.35)
    expect(isWorldWalkable(slide)).toBe(true)

    const spawn = createWorldPlayer()
    expect(worldDistance(spawn, stepWorldPlayer(spawn, { x: 0, z: 1, sprint: true }, 0, 5))).toBeLessThan(.1)
    const border = { ...spawn, z: WORLD_BOUNDS.maxZ - WORLD_PLAYER_RADIUS - .1 }
    expect(hold(border, { x: 0, z: -1, sprint: true }, 120).z).toBeLessThanOrEqual(WORLD_BOUNDS.maxZ - WORLD_PLAYER_RADIUS)
  })

  it('contacts the first edge during a diagonal sprint even when the end of the step is open', () => {
    const vx = WORLD_RUN_SPEED / Math.SQRT2
    const corner = { ...createWorldPlayer(), x: -5.69, z: 11.53, vx, vz: vx, speed: WORLD_RUN_SPEED }
    const end = { x: corner.x + vx / 60, z: corner.z + vx / 60 }
    expect(isWorldWalkable(end)).toBe(true)
    expect(canCrossWorldSegment(corner, end)).toBe(false)
    const next = stepWorldPlayer(corner, { x: 1, z: -1, sprint: true }, 0, 1 / 60)
    expect(canCrossWorldSegment(corner, next)).toBe(true)
    expect(next.z).toBeCloseTo(11.55, 5)
    expect(next.vz).toBe(0)
    expect(next.vx).toBeCloseTo(vx)
  })
})

describe('Unblind World click-to-walk', () => {
  it('routes around solid buildings to the exact requested ground point', () => {
    let player = { ...createWorldPlayer(), x: 0, z: 16 }
    const target = { x: -16.175, z: 16.125 }
    let route = planWorldWalk(player, target)
    expect(canCrossWorldSegment(player, target)).toBe(false)
    expect(route.length).toBeGreaterThan(2)
    expect(route.at(-1)).toEqual(target)
    let origin = { x: player.x, z: player.z }
    for (const leg of route) {
      expect(canCrossWorldSegment(origin, leg)).toBe(true)
      origin = leg
    }
    for (let tick = 0; tick < 600 && route.length; tick++) {
      const next = stepWorldWalk(player, route, 1 / 60)
      expect(isWorldWalkable(next.player)).toBe(true)
      expect(worldDistance(player, next.player)).toBeLessThanOrEqual(WORLD_WALK_SPEED / 60 + 1e-9)
      player = next.player
      route = next.route
    }
    expect(route).toEqual([])
    expect(player).toMatchObject({ ...target, speed: 0, gait: 'idle' })
  })

  it('rejects invalid clicks and never passes through an unvetted segment', () => {
    const start = createWorldPlayer()
    const blocked = [{ x: 100, z: 19 }, { x: NaN, z: 19 }, WORLD_TEMPLE, WORLD_LANDMARK, WORLD_TREES[0]]
    for (const point of blocked) expect(planWorldWalk(start, point)).toEqual([])
    const nearCourt = { ...start, x: 0, z: -18.78 }
    expect(isWorldWalkable(nearCourt)).toBe(true)
    const unvetted = stepWorldWalk(nearCourt, [WORLD_SOUTH_GATE], .05)
    expect(unvetted.player.z).toBeGreaterThan(WORLD_SOUTH_GATE.z)
    let current = unvetted
    for (let tick = 0; tick < 30 && current.route.length; tick++) current = stepWorldWalk(current.player, current.route, .05)
    expect(current.route).toEqual([])
    expect(isWorldWalkable(current.player)).toBe(true)
  })
})
