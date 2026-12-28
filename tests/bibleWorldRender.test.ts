import { describe, expect, it } from 'vitest'
import { bibleWorldRenderSize, createWorldFrameBudget } from '../src/lib/bibleWorldRender'

describe('Bible World non-pixel drawing budget', () => {
  it('keeps 60 movement draws on rounded 60 Hz and 120 Hz clocks, but saves idle power', () => {
    for (const hz of [60, 120]) {
      const cadence = createWorldFrameBudget()
      const tick = (i: number, moving: boolean) => cadence.draw(Math.round(i * 1000 / hz), moving, false)
      const frames = Array.from({ length: hz * 2 }, (_, i) => tick(i, true))
      expect(frames.filter(Boolean)).toHaveLength(120)
      const idle = Array.from({ length: hz * 2 }, (_, i) => tick(i + hz * 2, false))
      expect(idle.filter(Boolean).length).toBeLessThan(55)
      expect(tick(hz * 4, true)).toBe(true)
      expect(cadence.quality).toBe(1)
    }
  })

  it('does not turn ordinary 4 ms browser jitter into a visible skipped frame', () => {
    const clock = createWorldFrameBudget()
    for (let i = 0; i < 300; i++) {
      const due = i * 1000 / 60
      expect(clock.draw(due - (i % 4 === 1 ? 4 : 0), true, false)).toBe(true)
    }
    expect(clock.quality).toBe(1)
  })

  it('reacts to sustained pressure, not an app resume or a single slow frame, then recovers gradually', () => {
    const clock = createWorldFrameBudget()
    for (let ms = 0; ms < 450; ms += 32) clock.draw(ms, true, false)
    expect(clock.draw(58000, true, false)).toBe(true)
    expect(clock.quality).toBe(1)
    for (let i = 1; i <= 80; i++) clock.draw(58000 + i * 33, true, false)
    expect(clock.quality).toBe(.74)
    const raster = bibleWorldRenderSize(390, 844, 'world', clock.quality)
    expect(raster.width / raster.height).toBeCloseTo(390 / 844)
    for (let i = 1; i <= 800; i++) clock.draw(60640 + i * 1000 / 60, true, false)
    expect(clock.quality).toBe(1)
  })

  it('also adapts when rendering is slower than 7 fps, excluding app suspension', () => {
    const clock = createWorldFrameBudget()
    for (let i = 0; i <= 15; i++) clock.draw(i * 180, true, false)
    expect(clock.quality).toBe(.86)
    clock.draw(8000, true, false)
    expect(clock.quality).toBe(.86)
  })

  it('draws both scenes at or above CSS resolution on a portrait phone', () => {
    for (const target of ['world', 'chapel'] as const) {
      const render = bibleWorldRenderSize(390, 844, target)
      expect(render.width).toBeGreaterThanOrEqual(390)
      expect(render.height).toBeGreaterThanOrEqual(844)
      expect(render.width / render.height).toBeCloseTo(390 / 844)
    }
  })

  it('preserves aspect while limiting very large surfaces', () => {
    const world = bibleWorldRenderSize(3840, 2160, 'world')
    const chapel = bibleWorldRenderSize(3840, 2160, 'chapel')
    expect(world.width * world.height).toBeLessThanOrEqual(1_225_000)
    expect(chapel.width * chapel.height).toBeLessThanOrEqual(1_000_000)
    expect(chapel.width).toBeLessThanOrEqual(world.width)
    expect(world.width / world.height).toBeCloseTo(3840 / 2160)
    expect(bibleWorldRenderSize(NaN, -1, 'world')).toEqual({ width: 1, height: 1 })
  })
})
