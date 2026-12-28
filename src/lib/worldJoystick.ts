export type WorldJoystickInput = { x: number; z: number }

export const IDLE_WORLD_JOYSTICK: Readonly<WorldJoystickInput> = Object.freeze({ x: 0, z: 0 })
export const WORLD_JOYSTICK_RADIUS = .34

/** Convert pointer displacement into camera-relative movement on a unit disk. */
export function worldJoystickInput(dx: number, dy: number, radius: number): WorldJoystickInput {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(radius) || radius <= 0 || (!dx && !dy)) {
    return IDLE_WORLD_JOYSTICK
  }
  const scale = Math.max(radius, Math.hypot(dx, dy))
  return { x: dx / scale, z: -dy / scale }
}
