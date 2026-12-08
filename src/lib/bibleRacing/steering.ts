export const STEERING_HZ = 20
export const DEADZONE_DEGREES = 3
export const FULL_STEER_DEGREES = 30
export const STEER_SMOOTH_MS = 90

const rad = Math.PI / 180
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n))

// Project gravity onto the current screen's x axis. This keeps the meaning of
// left/right across portrait, either landscape direction and inverted portrait.
export function screenRoll(beta: number, gamma: number, screenAngle: number) {
  const x = Math.sin(gamma * rad) * Math.cos(beta * rad)
  const y = Math.sin(beta * rad)
  const angle = ((screenAngle % 360) + 360) % 360 * rad
  return Math.asin(clamp(x * Math.cos(angle) + y * Math.sin(angle), -1, 1)) / rad
}

export function smoothRoll(previous: number | null, sample: number, dtMs: number) {
  return previous === null ? sample : previous + (sample - previous) * (1 - Math.exp(-clamp(dtMs, 1, 250) / STEER_SMOOTH_MS))
}

export function normalizeSteer(angle: number, center: number, sensitivity: number, reverse = false) {
  const offset = angle - center
  const magnitude = clamp((Math.abs(offset) - DEADZONE_DEGREES) / (FULL_STEER_DEGREES - DEADZONE_DEGREES) * sensitivity, 0, 1)
  return Math.round((reverse ? -1 : 1) * Math.sign(offset) * magnitude * 1000) / 1000 || 0
}
