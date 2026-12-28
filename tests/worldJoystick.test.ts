import { describe, expect, it } from 'vitest'
import { IDLE_WORLD_JOYSTICK, worldJoystickInput } from '../src/lib/worldJoystick'

describe('shared world joystick', () => {
  it('maps up, down and sides to camera-relative controls', () => {
    expect(worldJoystickInput(0, -15, 30)).toEqual({ x: 0, z: .5 })
    expect(worldJoystickInput(0, 18, 30)).toEqual({ x: 0, z: -.6 })
    expect(worldJoystickInput(-12, 0, 30).x).toBe(-.4)
    expect(worldJoystickInput(24, 0, 30).x).toBe(.8)
  })

  it('keeps diagonal input within the same top speed as holding straight', () => {
    const { x, z } = worldJoystickInput(30, -30, 24)
    expect(Math.hypot(x, z)).toBeCloseTo(1)
    expect(x).toBeCloseTo(z)
    expect(worldJoystickInput(14, -12, 24)).toEqual({ x: 14 / 24, z: .5 })
  })

  it('does not move from a centered or unavailable control', () => {
    expect(worldJoystickInput(0, 0, 30)).toBe(IDLE_WORLD_JOYSTICK)
    expect(worldJoystickInput(16, 2, 0)).toBe(IDLE_WORLD_JOYSTICK)
    expect(worldJoystickInput(Infinity, 2, 30)).toBe(IDLE_WORLD_JOYSTICK)
  })
})
