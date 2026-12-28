/** XZ floor navigation. All shapes include the player's clearance once. */
type Point = { x: number; z: number }
export type FloorBox = { minX: number; maxX: number; minZ: number; maxZ: number }
export type FloorCircle = Point & { radius: number }
type Contact = { t: number; nx: number; nz: number }
const skin = 1e-6

export function createWalkSurface(bounds: FloorBox, boxes: readonly FloorBox[], discs: readonly FloorCircle[] = []) {
  function contains({ x, z }: Point) {
    if (!(x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ)) return false
    for (const b of boxes) if (x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ) return false
    for (const c of discs) if ((x - c.x) ** 2 + (z - c.z) ** 2 < c.radius ** 2) return false
    return true
  }

  // Sweep the entire vector instead of trying X and then Z: legal endpoints
  // can still clip a pew corner or cut through the lip of a round fountain.
  function trace(x: number, z: number, dx: number, dz: number): Contact | null {
    let t = 1, nx = 0, nz = 0
    if (x + dx < bounds.minX || x + dx > bounds.maxX) {
      t = ((dx > 0 ? bounds.maxX : bounds.minX) - x) / dx
      nx = -Math.sign(dx)
    }
    if (z + dz < bounds.minZ || z + dz > bounds.maxZ) {
      const edge = ((dz > 0 ? bounds.maxZ : bounds.minZ) - z) / dz
      if (edge < t) { t = edge; nx = 0; nz = -Math.sign(dz) }
    }
    const loX = Math.min(x, x + dx), hiX = Math.max(x, x + dx)
    const loZ = Math.min(z, z + dz), hiZ = Math.max(z, z + dz)
    for (const b of boxes) {
      if (hiX <= b.minX || loX >= b.maxX || hiZ <= b.minZ || loZ >= b.maxZ) continue
      const enterX = dx ? ((dx > 0 ? b.minX : b.maxX) - x) / dx : -Infinity
      const enterZ = dz ? ((dz > 0 ? b.minZ : b.maxZ) - z) / dz : -Infinity
      const leaveX = dx ? ((dx > 0 ? b.maxX : b.minX) - x) / dx : Infinity
      const leaveZ = dz ? ((dz > 0 ? b.maxZ : b.minZ) - z) / dz : Infinity
      const enter = Math.max(enterX, enterZ)
      if (enter < 0 || enter >= t || enter >= Math.min(leaveX, leaveZ)) continue
      t = enter
      nx = enterX >= enterZ ? -Math.sign(dx) : 0
      nz = enterZ > enterX ? -Math.sign(dz) : 0
    }
    const lengthSquared = dx * dx + dz * dz
    for (const c of discs) {
      if (hiX <= c.x - c.radius || loX >= c.x + c.radius || hiZ <= c.z - c.radius || loZ >= c.z + c.radius) continue
      const ox = x - c.x, oz = z - c.z
      const dot = ox * dx + oz * dz
      if (dot >= 0) continue
      const determinant = dot * dot - lengthSquared * (ox * ox + oz * oz - c.radius * c.radius)
      if (determinant <= 0) continue
      const enter = (-dot - Math.sqrt(determinant)) / lengthSquared
      if (enter >= t) continue
      t = Math.max(0, enter)
      nx = (ox + dx * t) / c.radius
      nz = (oz + dz * t) / c.radius
    }
    return t < 1 ? { t, nx, nz } : null
  }

  function clear(from: Point, to: Point) {
    return contains(from) && contains(to) && !trace(from.x, from.z, to.x - from.x, to.z - from.z)
  }

  function move(from: Point, vx: number, vz: number, seconds: number) {
    let { x, z } = from
    // A corner can introduce a second normal. Limit retries even at the
    // intersection of a curved surface and a wall; never skip an unchecked leg.
    for (let i = 0; i < 3 && seconds > 0 && (vx || vz); i++) {
      const dx = vx * seconds, dz = vz * seconds
      const hit = trace(x, z, dx, dz)
      if (!hit) { x += dx; z += dz; break }
      const advance = Math.max(0, hit.t - skin / Math.hypot(dx, dz))
      x += dx * advance
      z += dz * advance
      seconds *= 1 - hit.t
      const normalSpeed = vx * hit.nx + vz * hit.nz
      vx -= normalSpeed * hit.nx
      vz -= normalSpeed * hit.nz
    }
    return { x, z, vx, vz }
  }

  function corners(margin: number) {
    const nodes = boxes.flatMap(({ minX, maxX, minZ, maxZ }) => [
      { x: minX - margin, z: minZ - margin }, { x: maxX + margin, z: minZ - margin },
      { x: minX - margin, z: maxZ + margin }, { x: maxX + margin, z: maxZ + margin },
    ])
    for (const c of discs) {
      // Circumscribe the collider so even the chord between nodes is clear.
      const segments = c.radius > 1 ? 12 : 6
      const r = (c.radius + margin) / Math.cos(Math.PI / segments)
      for (let i = 0; i < segments; i++) {
        const a = (i + .5) * Math.PI * 2 / segments
        nodes.push({ x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r })
      }
    }
    return nodes.filter(contains)
  }

  return { contains, clear, move, corners }
}
