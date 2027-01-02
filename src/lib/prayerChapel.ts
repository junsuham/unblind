import { createWalkSurface } from './worldCollision'

export type ChapelDirection = 'left' | 'right' | 'up' | 'down'
export type ChapelPoint = { x: number; z: number }
export type ChapelPlayer = ChapelPoint & { facing: 'left' | 'right'; heading: number; praying: boolean; seatId: number | null }
export type ChapelSeat = ChapelPoint & { id: number; pew: number; approach: ChapelPoint; height: number }

export const chapelBounds = { x: 5.4, front: 5, back: -5.65 } as const
export const chapelPews = [-2.6, -.25, 2.1].flatMap((z) => [-3.25, 3.25].map((x) => ({ x, z })))
export const chapelSeatHeight = .475
export const chapelSeats: readonly ChapelSeat[] = chapelPews.flatMap(({ x, z }, pew) => [-.62, .62].map(
  (offset, slot) => ({ id: pew * 2 + slot + 1, pew, x: x + offset, z: z - .105, approach: { x: x + offset, z: z - .99 }, height: chapelSeatHeight }),
))
const radius = .27
export const chapelWalkSpeed = 3.15
export const chapelRunSpeed = 5.1
export const chapelStickDeadZone = .075
const routeCornerMargin = .035
const seatReach = 1.04
const liveSeatBase = 64
const headingSteps = 16
const TAU = Math.PI * 2
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const chapel = createWalkSurface({
  minX: -chapelBounds.x + radius, maxX: chapelBounds.x - radius,
  minZ: chapelBounds.back + radius, maxZ: chapelBounds.front - radius,
}, [
  // Rolled communion tabletop in build_chapel.py: 2.56 × .876, centered at z=-4.99.
  { minX: -1.28 - radius, maxX: 1.28 + radius, minZ: -Infinity, maxZ: -4.99 + .438 + radius },
  ...chapelPews.map(({ x, z }) => ({
    minX: x - 1.45 - radius, maxX: x + 1.45 + radius,
    minZ: z - .48 - radius, maxZ: z + .48 + radius,
  })),
])

export function startChapel(): ChapelPlayer {
  return { x: 0, z: 3.12, facing: 'right', heading: Math.PI, praying: false, seatId: null }
}

/**
 * The open parchment scroll on the bima reading desk is the doorway to Bible Escape.
 * Its centre is measured from the walkable floor: the bima collider's front edge is
 * z = -4.99 + .438 + .27 = -4.282, so a visitor stands about .27 m in front of the scroll.
 */
export const chapelScrollCenter: ChapelPoint = { x: 0, z: -4.55 }
/** Greets the visitor only at the bima: the entrance (z = 3.12) and every seat approach stay far outside. */
export const chapelScrollNearRadius = 1.45
/** After 둘러보기 the visitor must step out past near + 0.7 m before the question may return. */
export const chapelScrollExitRadius = 2.15

export function chapelScrollDistance(point: ChapelPoint) {
  return Math.hypot(point.x - chapelScrollCenter.x, point.z - chapelScrollCenter.z)
}

export type ChapelScrollPromptState = 'hidden' | 'open' | 'dismissed'

/** World-space tap box of the open scroll, its rollers and the reading desk top. */
export const chapelScrollTapBox = { maxX: 0.67, minY: 0.9, maxY: 1.34, minZ: -5.4, maxZ: -4.62 } as const

export function chapelScrollTapped(point: { x: number; y: number; z: number }) {
  const box = chapelScrollTapBox
  return Math.abs(point.x) <= box.maxX && point.y >= box.minY && point.y <= box.maxY
    && point.z >= box.minZ && point.z <= box.maxZ
}

/**
 * Proximity state for the scroll's question.
 * - hidden → open once the visitor is inside the near radius (≤ 1.45 m from the bima scroll)
 * - open stays open until the visitor is beyond the exit radius
 * - dismissed (둘러보기) re-arms only after leaving the exit radius (hysteresis + 0.7 m),
 *   then the next approach inside the near radius opens the question again.
 */
export function stepChapelScrollPrompt(point: ChapelPoint, state: ChapelScrollPromptState): ChapelScrollPromptState {
  const gap = chapelScrollDistance(point)
  if (state === 'dismissed') return gap >= chapelScrollExitRadius ? 'hidden' : 'dismissed'
  if (state === 'open') return gap > chapelScrollExitRadius ? 'hidden' : 'open'
  return gap <= chapelScrollNearRadius ? 'open' : 'hidden'
}

export const chapelSeat = (seatId: number | null) => seatId !== null && Number.isInteger(seatId) ? chapelSeats[seatId - 1] : undefined

export function stepChapel(player: ChapelPlayer, input: Pick<ReadonlySet<ChapelDirection>, 'has'>, togglePrayer: boolean, seconds: number): ChapelPlayer {
  if (togglePrayer) return { ...player, praying: !player.praying }
  const x = Number(input.has('right')) - Number(input.has('left'))
  const z = Number(input.has('up')) - Number(input.has('down'))
  return stepChapelMovement(player, { x, z }, 0, seconds)
}

/** Match the outdoor stick convention: +x is screen-right, +z is forward. */
export function stepChapelMovement(
  player: ChapelPlayer, input: ChapelPoint, cameraYaw: number, seconds: number, sprint = false,
): ChapelPlayer {
  const xInput = Number.isFinite(input.x) ? clamp(input.x, -1, 1) : 0
  const zInput = Number.isFinite(input.z) ? clamp(input.z, -1, 1) : 0
  const elapsed = Number.isFinite(seconds) ? clamp(seconds, 0, 1 / 30) : 0
  const length = Math.hypot(xInput, zInput)
  if (!elapsed || length <= chapelStickDeadZone) return player
  const yaw = Number.isFinite(cameraYaw) ? cameraYaw : 0
  const dx = xInput * Math.cos(yaw) - zInput * Math.sin(yaw)
  const dz = -xInput * Math.sin(yaw) - zInput * Math.cos(yaw)
  player = standInChapel(player)
  if (!chapel.contains(player)) return startChapel()
  const stride = Math.min(1, (length - chapelStickDeadZone) / (1 - chapelStickDeadZone))
  const speed = (sprint ? chapelRunSpeed : chapelWalkSpeed) * stride / length
  const { x, z } = chapel.move(player, dx * speed, dz * speed, elapsed)
  return { x, z, facing: dx < -1e-5 ? 'left' : dx > 1e-5 ? 'right' : player.facing, heading: Math.atan2(dx, dz), praying: false, seatId: null }
}

/** A ray on the walkable floor must stay outside each expanded furniture footprint. */
export const canWalkChapelSegment = chapel.clear

const distance = (a: ChapelPoint, b: ChapelPoint) => Math.hypot(b.x - a.x, b.z - a.z)

export function nearbyChapelSeat(
  player: ChapelPlayer, occupied: ReadonlySet<number>, preferred?: number, keepNearby = false,
): ChapelSeat | undefined {
  if (player.seatId !== null) return undefined
  const slots = preferred === undefined ? chapelSeats : [chapelSeat(preferred)].filter((slot): slot is ChapelSeat => Boolean(slot))
  let best: ChapelSeat | undefined
  let bestDistance = seatReach + (keepNearby ? .09 : 0)
  for (const seat of slots) {
    const gap = distance(player, seat.approach)
    if (gap >= bestDistance || occupied.has(seat.id) || !canWalkChapelSegment(player, seat.approach)) continue
    bestDistance = gap
    best = seat
  }
  return best
}

export function sitInChapel(player: ChapelPlayer, seatId: number, occupied: ReadonlySet<number>, keepNearby = false): ChapelPlayer {
  const seat = nearbyChapelSeat(player, occupied, seatId, keepNearby)
  return seat ? { x: seat.x, z: seat.z, seatId, heading: Math.PI, facing: 'right', praying: false } : player
}

export function standInChapel(player: ChapelPlayer): ChapelPlayer {
  const seat = chapelSeat(player.seatId)
  return seat ? { ...player, ...seat.approach, seatId: null, praying: false } : player
}

export function chapelSeatInPew(pew: number, x: number) {
  const row = chapelPews[pew]
  return row ? chapelSeat(pew * 2 + (x > row.x ? 2 : 1)) : undefined
}

const routeCorners = chapel.corners(routeCornerMargin)

/**
 * The only turns in a shortest path around rectangular furniture are its
 * corners. A tiny visibility graph keeps a tap precise without a grid snap,
 * and accounts for the same player radius as directional movement.
 */
export function planChapelWalk(from: ChapelPoint, to: ChapelPoint): readonly ChapelPoint[] {
  if (!chapel.contains(from) || !chapel.contains(to) || distance(from, to) < 1e-5) return []
  if (canWalkChapelSegment(from, to)) return [to]

  const nodes = [from, to, ...routeCorners]
  const costs = nodes.map((_, index) => index === 0 ? 0 : Infinity)
  const previous = nodes.map(() => -1)
  const checked = new Set<number>()
  for (let i = 0; i < nodes.length; i++) {
    const nearest = costs.reduce((best, cost, index) => !checked.has(index) && (best === -1 || cost < costs[best]) ? index : best, -1)
    if (nearest === -1 || !Number.isFinite(costs[nearest])) return []
    if (nearest === 1) {
      const result: ChapelPoint[] = []
      for (let node = 1; node !== 0; node = previous[node]) result.unshift(nodes[node])
      return result
    }
    checked.add(nearest)
    for (let next = 1; next < nodes.length; next++) {
      if (checked.has(next)) continue
      const cost = costs[nearest] + distance(nodes[nearest], nodes[next])
      if (cost >= costs[next] || !canWalkChapelSegment(nodes[nearest], nodes[next])) continue
      costs[next] = cost
      previous[next] = nearest
    }
  }
  return []
}

/** Follow the previously validated route with the same speed/frame cap as manual movement. */
export function stepChapelWalk(player: ChapelPlayer, route: readonly ChapelPoint[], seconds: number, sprint = false) {
  let remaining = (sprint ? chapelRunSpeed : chapelWalkSpeed) * (Number.isFinite(seconds) ? clamp(seconds, 0, 1 / 30) : 0)
  let position = route.length ? standInChapel(player) : player
  let index = 0
  for (; index < route.length && remaining > 0; index++) {
    const target = route[index]
    const length = distance(position, target)
    if (length === 0) continue
    const t = Math.min(1, remaining / length)
    const dx = target.x - position.x
    const dz = target.z - position.z
    const next = {
      x: t === 1 ? target.x : position.x + dx * t,
      z: t === 1 ? target.z : position.z + dz * t,
    }
    if (!canWalkChapelSegment(position, next)) return { player: position, route: [] }
    position = { ...next, facing: Math.abs(dx) < 1e-5 ? position.facing : dx > 0 ? 'right' : 'left', heading: Math.atan2(dx, dz), praying: false, seatId: null }
    if (t < 1) break
    remaining -= length
  }
  return { player: position, route: index > 0 ? route.slice(index) : route }
}

export function chapelToPresence({ x, z }: ChapelPoint) {
  return { x: (x / chapelBounds.x + 1) * 180, chapelZ: (z - chapelBounds.back) / (chapelBounds.front - chapelBounds.back) * 360 }
}

export function chapelFromPresence(x: number, chapelZ: number): ChapelPoint {
  return { x: (clamp(x, 0, 360) / 180 - 1) * chapelBounds.x, z: chapelBounds.back + clamp(chapelZ, 0, 360) / 360 * (chapelBounds.front - chapelBounds.back) }
}

/**
 * The v3 chapel's integer y was always 0; it has no vertical walk axis.
 * The existing exchange stores y unchanged, so reserve small codes for heading
 * (1..16) and aligned pew slots (65..76), without changing the legacy hill field.
 */
export function encodeChapelPresence(player: ChapelPlayer) {
  const seat = chapelSeat(player.seatId)
  const heading = Math.atan2(Math.sin(player.heading), Math.cos(player.heading))
  const headingCode = ((Math.round(heading / TAU * headingSteps) + headingSteps) % headingSteps) + 1
  return { ...chapelToPresence(player), y: seat ? liveSeatBase + seat.id : headingCode, facing: player.facing, isPraying: player.praying }
}

// Presence rounds coordinates to a 360 × 360 grid. A legal position beside a
// pew or wall can round a centimetre into it. Recover within that cell only,
// rather than making a remote visitor jump back to the door on every update.
function unpackChapelFloor(point: ChapelPoint) {
  if (chapel.contains(point)) return point
  const dx = chapelBounds.x / 360 + 1e-8
  const dz = (chapelBounds.front - chapelBounds.back) / 720 + 1e-8
  for (const offset of [-dx, dx]) {
    const candidate = { x: point.x + offset, z: point.z }
    if (chapel.contains(candidate)) return candidate
  }
  for (const offset of [-dz, dz]) {
    for (const side of [0, -dx, dx]) {
      const candidate = { x: point.x + side, z: point.z + offset }
      if (chapel.contains(candidate)) return candidate
    }
  }
  return startChapel()
}

export function decodeChapelPresence(peer: {
  x: number; y: number; chapelZ: number; facing: ChapelPlayer['facing']; isPraying?: boolean
}): ChapelPlayer {
  const point = chapelFromPresence(peer.x, peer.chapelZ)
  const seat = chapelSeat(peer.y - liveSeatBase)
  const fixedSeat = seat && distance(point, seat) < .06 ? seat : undefined
  const heading = fixedSeat ? Math.PI : peer.y >= 1 && peer.y <= headingSteps && Number.isInteger(peer.y)
    ? (peer.y - 1) / headingSteps * TAU : Math.PI
  // An old or malformed packet cannot place a walking avatar inside furniture.
  const sane = fixedSeat ?? unpackChapelFloor(point)
  return {
    x: sane.x, z: sane.z,
    seatId: fixedSeat?.id ?? null, facing: peer.facing, heading, praying: peer.isPraying === true,
  }
}

export type ChapelProjection = { left: number; ground: number; size: number }
