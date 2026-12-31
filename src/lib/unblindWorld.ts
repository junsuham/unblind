import { JERUSALEM_SOLIDS, TOMB_VIEW, jerusalemHeight } from './jerusalem'
import { createWalkSurface, type FloorBox } from './worldCollision'

export type WorldPoint = { x: number; z: number }
export type WorldBuilding = WorldPoint & {
  id: string
  kind: 'home' | 'shop' | 'temple'
  width: number
  depth: number
  height: number
  roof: 'terracotta' | 'slate' | 'olive'
  wall: 'cream' | 'rose' | 'sage'
}
export type WorldTree = WorldPoint & { size: number; shade: 'olive' | 'amber' | 'pine' }

export const WORLD_BOUNDS = { minX: -30, maxX: 43, minZ: -49, maxZ: 30 } as const
export const WORLD_SPAWN = { x: 0, z: 12.4 } as const
export const WORLD_TEMPLE = {
  // The legacy chapel shortcut is outside the double gate, not inside the sanctuary.
  id: 'temple-mount', kind: 'temple', x: 2.9, z: -27.5,
  width: 19.8, depth: 16, height: 11.58, roof: 'slate', wall: 'cream',
} as const satisfies WorldBuilding
export const WORLD_SOUTH_GATE = { x: WORLD_TEMPLE.x - 2.9, z: WORLD_TEMPLE.z + WORLD_TEMPLE.depth / 2 } as const
export const WORLD_COURT_APPROACH = { x: WORLD_SOUTH_GATE.x, z: WORLD_SOUTH_GATE.z + 1.9 } as const
export const WORLD_COURT_RETURN = { x: WORLD_SOUTH_GATE.x, z: WORLD_SOUTH_GATE.z + 2.7 } as const
export const WORLD_CHAPEL_ROUTE = '/pray/chapel'
export const WORLD_GOLGOTHA_ROUTE = '/pray/golgotha'
export const WORLD_RETURN_ROUTE = '/pray?from=chapel'
export type WorldArrival = 'village' | 'chapel' | 'tomb'
// Outer stone course of the lathed fountain, before player clearance.
export const WORLD_LANDMARK = { id: 'fountain', x: -3.34, z: 1.65, radius: 1.81 } as const
// 2027 말씀카드함: 입장 직후 눈앞 오른쪽 남쪽 광장에 놓되, 중앙 길(x=0)은 그대로 비워 둔다.
export const WORLD_VERSE_CHEST = { x: 1.3, z: 9.0, radius: .7, reach: 3.4, nearReach: 3.85 } as const
export const WORLD_PAVING = {
  main: { x: 0, z: -1.45, width: 6.3, depth: 63 },
  square: { x: 0, z: -4.55, width: 32, depth: 8.9 },
  fountainCourt: { x: -5.6, z: 3.68, width: 7.8, depth: 8.5 },
  marketCourt: { x: 4.92, z: -4.55, width: 7.6, depth: 14.7 },
  southLane: { x: 0, z: 8.65, width: 48, depth: 2.8 },
  northLane: { x: 0, z: -18.25, width: 29, depth: 2.35 },
  forecourt: { x: 0, z: -16.25, width: 12.6, depth: 5.25 },
} as const
const EAST_SHOP = {
  id: 'east-shop', kind: 'shop', x: 8.25, z: -2.95, width: 7.2, depth: 6.8, height: 4.45, roof: 'terracotta', wall: 'cream',
} as const satisfies WorldBuilding
const marketWall = EAST_SHOP.x-EAST_SHOP.width*.5
const marketLane = EAST_SHOP.z+.23
export const WORLD_MARKET = {
  side: marketWall,
  laneZ: marketLane,
  canopyDepth: 1.64,
  canopyWidth: 5.67,
  counter: { x: marketWall-.49,z: marketLane+.62,width:.80,depth:2.59 },
  pots: [
    { x: marketWall - .49, z: marketLane + 2.06, radius: .31 },
    { x: marketWall - .45, z: marketLane - 1.51, radius: .24 },
  ],
  posts: [
    { x: marketWall-1.07,z: marketLane-2.62,width:.24,depth:.23 },
    { x: marketWall-1.07,z: marketLane+2.62,width:.24,depth:.23 },
  ],
} as const

// The central approach is always open. Side streets and the square provide loops,
// rather than a single corridor and dead ends inside each parcel.
export const WORLD_BUILDINGS: readonly WorldBuilding[] = [
  { id: 'west-home', kind: 'home', x: -9.2, z: 15, width: 6.3, depth: 6.1, height: 3.8, roof: 'terracotta', wall: 'cream' },
  { id: 'east-home', kind: 'home', x: 9.1, z: 12.8, width: 6.7, depth: 6.2, height: 4.3, roof: 'olive', wall: 'sage' },
  { id: 'west-shop', kind: 'shop', x: -9.2, z: 3.4, width: 6.8, depth: 6.2, height: 4.15, roof: 'slate', wall: 'rose' },
  EAST_SHOP,
  { id: 'west-north-home', kind: 'home', x: -12.7, z: -13.4, width: 6.6, depth: 6.1, height: 4.25, roof: 'olive', wall: 'cream' },
  WORLD_TEMPLE,
]

export const WORLD_TREES: readonly WorldTree[] = [
  { x: -5.4, z: 23.1, size: 1.22, shade: 'amber' }, { x: 6.2, z: 22.5, size: 1.18, shade: 'olive' },
  { x: -17.9, z: 18.7, size: 1.48, shade: 'olive' }, { x: 18.3, z: 15.9, size: 1.35, shade: 'amber' },
  { x: -16.6, z: 6.3, size: 1.12, shade: 'pine' }, { x: 6.5, z: 9.1, size: .95, shade: 'amber' },
  { x: 16.4, z: 4.9, size: 1.04, shade: 'olive' }, { x: 8.2, z: -5.5, size: .91, shade: 'amber' },
  { x: -18.8, z: -5.65, size: 1.5, shade: 'olive' }, { x: 23.3, z: -3, size: 1.36, shade: 'pine' },
  { x: -17.9, z: -16.4, size: 1.33, shade: 'amber' }, { x: 19, z: -12, size: 1.32, shade: 'olive' },
  { x: -7.95, z: -16.5, size: 1.05, shade: 'olive' }, { x: 6.5, z: -16.7, size: 1.05, shade: 'olive' },
  { x: -12, z: -29, size: 1.33, shade: 'olive' }, { x: -28.2, z: -30.4, size: 1.27, shade: 'amber' },
  { x: -17.4, z: -28.7, size: 1.07, shade: 'olive' }, { x: 23.1, z: -29.5, size: 1.19, shade: 'olive' },
  { x: 26, z: -14.4, size: 1.32, shade: 'olive' }, { x: 33.4, z: -13.6, size: 1.37, shade: 'olive' },
  { x: 28.5, z: -18.7, size: 1.4, shade: 'olive' }, { x: 31.6, z: -18.2, size: 1.29, shade: 'olive' },
  { x: 25.2, z: -9.3, size: 1.25, shade: 'olive' }, { x: 34.2, z: -6.9, size: 1.2, shade: 'olive' },
  { x: 37.5, z: -25.6, size: 1.1, shade: 'olive' }, { x: -25.6, z: -10.2, size: 1.28, shade: 'olive' },
  { x: -4.25, z: 7.45, size: 1.41, shade: 'olive' },
]

export type WorldGait = 'idle' | 'walk' | 'run'
export type WorldPlayer = WorldPoint & { vx: number; vz: number; heading: number; speed: number; gait: WorldGait }
export type WorldMovementInput = WorldPoint & { sprint?: boolean }
export const WORLD_PLAYER_RADIUS = .4
export const WORLD_WALK_SPEED = 4.1
export const WORLD_RUN_SPEED = 6.85

const acceleration = 17
const braking = 22
const maxFrameTime = .05
const routeMargin = .075
const tolerance = 1e-7

function footprint(center: WorldPoint, halfWidth: number, halfDepth: number): FloorBox {
  return {
    minX: center.x - halfWidth - WORLD_PLAYER_RADIUS, maxX: center.x + halfWidth + WORLD_PLAYER_RADIUS,
    minZ: center.z - halfDepth - WORLD_PLAYER_RADIUS, maxZ: center.z + halfDepth + WORLD_PLAYER_RADIUS,
  }
}

const village = createWalkSurface({
  minX: WORLD_BOUNDS.minX + WORLD_PLAYER_RADIUS, maxX: WORLD_BOUNDS.maxX - WORLD_PLAYER_RADIUS,
  minZ: WORLD_BOUNDS.minZ + WORLD_PLAYER_RADIUS, maxZ: WORLD_BOUNDS.maxZ - WORLD_PLAYER_RADIUS,
}, [
  ...[...WORLD_BUILDINGS, ...JERUSALEM_SOLIDS].map((building) => footprint(building, building.width / 2, building.depth / 2)),
  // Allow for the dressed stone threshold at the foot of the stairs.
  footprint({ x: WORLD_SOUTH_GATE.x, z: WORLD_SOUTH_GATE.z + .14 }, 1.34, .14),
  ...[WORLD_MARKET.counter, ...WORLD_MARKET.posts].map((item) => footprint(item, item.width / 2, item.depth / 2)),
  ...WORLD_BUILDINGS.filter((building) => building.kind === 'shop').flatMap(({ x, z, width, depth }) =>
    [-1, 1].map((side) => footprint({ x: x + side * width * .278, z: z + depth / 2 + .15 }, .82, .15))),
], [
  ...WORLD_TREES.map(({ x, z, size }) => ({ x, z, radius: size * .34 + WORLD_PLAYER_RADIUS })),
  ...[WORLD_LANDMARK, ...WORLD_MARKET.pots].map(({ x, z, radius }) => ({ x, z, radius: radius + WORLD_PLAYER_RADIUS })),
  { x: WORLD_VERSE_CHEST.x, z: WORLD_VERSE_CHEST.z, radius: WORLD_VERSE_CHEST.radius + WORLD_PLAYER_RADIUS },
  ...[-1, 1].map((side) => ({
    x: WORLD_SOUTH_GATE.x + side * 3.19, z: WORLD_SOUTH_GATE.z + .11, radius: .23 + WORLD_PLAYER_RADIUS,
  })),
  ...WORLD_BUILDINGS.filter((building) => building.kind === 'home').map(({ x, z, width, depth }) => ({
    x: x - Math.sign(x) * width * .35, z: z + depth / 2 + .105, radius: .205 + WORLD_PLAYER_RADIUS,
  })),
])

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
export const worldDistance = (a: WorldPoint, b: WorldPoint) => Math.hypot(b.x - a.x, b.z - a.z)
const frameTime = (dt: number) => Number.isFinite(dt) ? clamp(dt, 0, maxFrameTime) : 0

export function createWorldPlayer(arrival: WorldArrival = 'village'): WorldPlayer {
  if (arrival === 'tomb') return { x: TOMB_VIEW.x, z: TOMB_VIEW.z, vx: 0, vz: 0, heading: Math.PI, speed: 0, gait: 'idle' }
  const outsideChapel = arrival === 'chapel'
  return { ...(outsideChapel ? WORLD_COURT_RETURN : WORLD_SPAWN), vx: 0, vz: 0, heading: outsideChapel ? 0 : Math.PI, speed: 0, gait: 'idle' }
}

export function atTempleCourt(point: WorldPoint, alreadyNear = false) {
  const x = Math.abs(point.x - WORLD_SOUTH_GATE.x)
  const z = point.z - WORLD_SOUTH_GATE.z
  return z > 0 && x <= (alreadyNear ? 2.7 : 2.3) && Math.hypot(x, z) <= (alreadyNear ? 3.8 : 3.4) && isWorldWalkable(point)
}

/** 말씀카드함에 다가가면 프롬프트가 열린다. 경계에서 깜빡이지 않게 alreadyNear에 여유를 둔다. */
export function atVerseChest(point: WorldPoint, alreadyNear = false) {
  const reach = alreadyNear ? WORLD_VERSE_CHEST.nearReach : WORLD_VERSE_CHEST.reach
  return Math.hypot(point.x - WORLD_VERSE_CHEST.x, point.z - WORLD_VERSE_CHEST.z) <= reach && isWorldWalkable(point)
}

export const isWorldWalkable = village.contains
export const canCrossWorldSegment = village.clear

/** The camera boom and tap rays share a height-aware obstruction check.
 * Keep this separate from the walk surface: a camera can see over a basin. */
export function blocksWorldView(x: number, y: number, z: number, clearance = 0) {
  const ground = jerusalemHeight(x, z)
  if (y < ground + clearance) return true
  for (const b of JERUSALEM_SOLIDS) {
    if (y < ground + b.height + clearance && Math.abs(x - b.x) < b.width * .5 + clearance &&
        Math.abs(z - b.z) < b.depth * .5 + clearance) return true
  }
  for (const b of WORLD_BUILDINGS) {
    if (y < (b.id === 'west-home' ? 7.23 : b.height + 1.4) && Math.abs(x - b.x) < b.width * .5 + clearance &&
        Math.abs(z - b.z) < b.depth * .5 + clearance) return true
  }
  for (const t of WORLD_TREES) {
    if (y - ground > t.size * 5.1) continue
    const r = (y - ground > t.size * 2.1 ? 1.12 : .34) * t.size + clearance
    if ((x - t.x) ** 2 + (z - t.z) ** 2 < r * r) return true
  }
  // The olive-wood verse chest sits low on the southern square; the camera can pass above it.
  const chest = WORLD_VERSE_CHEST
  if (y < ground + 1.45 + clearance && Math.abs(x - chest.x) < .72 + clearance && Math.abs(z - chest.z) < .56 + clearance) return true
  // Allow for the four arcing streams and their spray above the low rim.
  const fountainRadius = y <= .73 + clearance ? WORLD_LANDMARK.radius : y <= 1.55 + clearance ? 1.21 : .43
  if (y < 1.92 + clearance && (x - WORLD_LANDMARK.x) ** 2 + (z - WORLD_LANDMARK.z) ** 2 <
      (fountainRadius + clearance) ** 2) return true
  return y < 3.22 + clearance && y > 2.16 - clearance && x > WORLD_MARKET.side - WORLD_MARKET.canopyDepth - .11 - clearance &&
    x < WORLD_MARKET.side && Math.abs(z - WORLD_MARKET.laneZ) < WORLD_MARKET.canopyWidth * .5 + clearance
}

function changeHeading(current: number, x: number, z: number, dt: number) {
  if (Math.abs(x) + Math.abs(z) < tolerance) return current
  const target = Math.atan2(x, z)
  const delta = Math.atan2(Math.sin(target - current), Math.cos(target - current))
  return current + delta * (1 - Math.exp(-14 * dt))
}

function gaitAtSpeed(speed: number): WorldGait {
  return speed < .16 ? 'idle' : speed > WORLD_WALK_SPEED + .35 ? 'run' : 'walk'
}

/** Camera yaw zero looks up the main street (toward negative world-z). */
export function stepWorldPlayer(player: WorldPlayer, input: WorldMovementInput, cameraYaw: number, dt: number): WorldPlayer {
  const seconds = frameTime(dt)
  if (!seconds) return player
  if (!isWorldWalkable(player)) return createWorldPlayer()

  const yaw = Number.isFinite(cameraYaw) ? cameraYaw : 0
  const x = Number.isFinite(input.x) ? clamp(input.x, -1, 1) : 0
  const z = Number.isFinite(input.z) ? clamp(input.z, -1, 1) : 0
  const stick = Math.hypot(x, z)
  const speedFraction = stick <= .075 ? 0 : Math.min(1, (stick - .075) / .925)
  if (!speedFraction && !player.vx && !player.vz && player.speed === 0) return player
  const topSpeed = input.sprint ? WORLD_RUN_SPEED : WORLD_WALK_SPEED
  const intentX = stick ? (x * Math.cos(yaw) - z * Math.sin(yaw)) / stick : 0
  const intentZ = stick ? (-x * Math.sin(yaw) - z * Math.cos(yaw)) / stick : 0
  const targetX = intentX * topSpeed * speedFraction
  const targetZ = intentZ * topSpeed * speedFraction
  const deltaX = targetX - player.vx
  const deltaZ = targetZ - player.vz
  const desiredChange = Math.hypot(deltaX, deltaZ)
  const maxChange = (speedFraction ? acceleration : braking) * seconds
  const blend = desiredChange ? Math.min(1, maxChange / desiredChange) : 1
  const point = village.move(player, player.vx + deltaX * blend, player.vz + deltaZ * blend, seconds)
  const { vx, vz } = point

  const speed = Math.hypot(vx, vz)
  return {
    x: point.x, z: point.z, vx, vz, speed, gait: gaitAtSpeed(speed),
    heading: changeHeading(player.heading, speedFraction ? intentX : vx, speedFraction ? intentZ : vz, seconds),
  }
}

const corners = village.corners(routeMargin)
// Most links in the visibility graph never change. Cache their visibility
// lazily; taps at arbitrary player/floor positions are never retained.
const paths = new Uint8Array(corners.length * corners.length)
function visible(nodes: readonly WorldPoint[], a: number, b: number) {
  if (a < 2 || b < 2) return canCrossWorldSegment(nodes[a], nodes[b])
  const index = (Math.min(a, b) - 2) * corners.length + Math.max(a, b) - 2
  if (!paths[index]) paths[index] = canCrossWorldSegment(nodes[a], nodes[b]) ? 1 : 2
  return paths[index] === 1
}

/** Small visibility graph; preserves exact tap coordinates without grid rounding. */
export function planWorldWalk(start: WorldPoint, target: WorldPoint): readonly WorldPoint[] {
  if (!isWorldWalkable(start) || !isWorldWalkable(target) || worldDistance(start, target) < tolerance) return []
  if (canCrossWorldSegment(start, target)) return [target]

  const nodes = [start, target, ...corners]
  const costs = nodes.map((_, i) => i === 0 ? 0 : Infinity)
  const heuristics = nodes.map((point) => worldDistance(point, target))
  const previous = nodes.map(() => -1)
  const visited = new Uint8Array(nodes.length)
  for (let step = 0; step < nodes.length; step++) {
    let closest = -1
    let best = Infinity
    for (let i = 0; i < nodes.length; i++) {
      const estimate = costs[i] + heuristics[i]
      if (!visited[i] && estimate < best) { best = estimate; closest = i }
    }
    if (closest < 0) return []
    if (closest === 1) {
      const result: WorldPoint[] = []
      for (let node = closest; node !== 0; node = previous[node]) result.unshift(nodes[node])
      return result
    }
    visited[closest] = 1
    for (let i = 1; i < nodes.length; i++) {
      if (visited[i]) continue
      const estimate = costs[closest] + worldDistance(nodes[closest], nodes[i])
      if (estimate < costs[i] && visible(nodes, closest, i)) {
        costs[i] = estimate
        previous[i] = closest
      }
    }
  }
  return []
}

/** Advance at ground speed along a vetted route, never cutting a building corner. */
export function stepWorldWalk(player: WorldPlayer, route: readonly WorldPoint[], dt: number, sprint = false): {
  player: WorldPlayer
  route: readonly WorldPoint[]
} {
  const seconds = frameTime(dt)
  if (!seconds || !route.length) return { player, route }
  if (!isWorldWalkable(player)) return { player: createWorldPlayer(), route: [] }
  let routeDistance = 0
  let last: WorldPoint = player
  for (const node of route) { routeDistance += worldDistance(last, node); last = node }
  const top = sprint ? WORLD_RUN_SPEED : WORLD_WALK_SPEED
  const cruise = Math.min(top, Math.max(.45, Math.sqrt(2 * braking * routeDistance)))
  const speed = player.speed + clamp(cruise - player.speed, -braking * seconds, acceleration * seconds)
  let budget = Math.max(0, speed * seconds)
  let point: WorldPoint = player
  let direction = { x: 0, z: 0 }
  let i = 0
  for (; i < route.length && budget > tolerance; i++) {
    const target = route[i]
    const distance = worldDistance(point, target)
    if (distance < tolerance) continue
    direction = { x: (target.x - point.x) / distance, z: (target.z - point.z) / distance }
    const advance = Math.min(distance, budget)
    const next = advance === distance ? target : { x: point.x + direction.x * advance, z: point.z + direction.z * advance }
    if (!canCrossWorldSegment(point, next)) return { player: { ...player, ...point, vx: 0, vz: 0, speed: 0, gait: 'idle' }, route: [] }
    point = next
    budget -= advance
    if (advance < distance) break
  }
  const walking = i < route.length
  return {
    player: {
      x: point.x, z: point.z,
      vx: walking ? direction.x * speed : 0, vz: walking ? direction.z * speed : 0,
      heading: changeHeading(player.heading, direction.x, direction.z, seconds),
      speed: walking ? speed : 0, gait: walking ? gaitAtSpeed(speed) : 'idle',
    },
    route: i > 0 ? route.slice(i) : route,
  }
}
