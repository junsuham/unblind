import { describe, expect, it } from 'vitest'
import { GOLGOTHA_LATERAL_LIMIT, GOLGOTHA_LENGTH, GOLGOTHA_PATH, GOLGOTHA_STOPS, sampleGolgothaPath, stepGolgothaTrail } from '../src/lib/golgothaTrail'
import { WORLD_GOLGOTHA_ROUTE, WORLD_RETURN_ROUTE } from '../src/lib/unblindWorld'

describe('walking the Golgotha trail', () => {
  it('leads from a level street to a hillside without a jump or teleport', () => {
    expect(WORLD_GOLGOTHA_ROUTE).toBe('/pray/golgotha')
    expect(WORLD_RETURN_ROUTE).toBe('/pray?from=chapel')
    expect(GOLGOTHA_LENGTH).toBeGreaterThan(70)
    expect(sampleGolgothaPath(0)).toMatchObject(GOLGOTHA_PATH[0])
    expect(sampleGolgothaPath(1)).toMatchObject(GOLGOTHA_PATH.at(-1)!)
    for (let i = 1; i <= 100; i++) {
      const here = sampleGolgothaPath(i / 100)
      const prev = sampleGolgothaPath((i - 1) / 100)
      expect(here.y).toBeGreaterThanOrEqual(prev.y)
      expect(Math.hypot(here.x - prev.x, here.y - prev.y, here.z - prev.z)).toBeLessThanOrEqual(GOLGOTHA_LENGTH / 100 + .000001)
      expect(Number.isFinite(here.heading)).toBe(true)
    }
  })

  it('brings the walker to every first-visit stop in order', () => {
    const seen = new Set([0])
    const visits: number[] = []
    let position = 0
    for (let i = 0; i < 5000 && position < 1; i++) {
      const next = stepGolgothaTrail(position, 1, 1 / 60, seen)
      position = next.progress
      if (next.station !== null) {
        expect(position).toBe(GOLGOTHA_STOPS[next.station].progress)
        visits.push(next.station)
        seen.add(next.station)
      }
    }
    expect(visits).toEqual([1, 2, 3, 4, 5])
    expect(position).toBe(1)
    const reverse = stepGolgothaTrail(.46, -1, .06, seen)
    expect(reverse.progress).toBeLessThan(.46)
    expect(reverse.station).toBeNull()
    expect(stepGolgothaTrail(reverse.progress, 1, .08, seen).station).toBeNull()
  })

  it('keeps movement within the road and slows it on the climb', () => {
    const middle = sampleGolgothaPath(.78)
    const edge = sampleGolgothaPath(.78, 25)
    expect(Math.hypot(edge.x - middle.x, edge.z - middle.z)).toBeCloseTo(GOLGOTHA_LATERAL_LIMIT)
    expect(stepGolgothaTrail(.25, 0, 100, new Set()).progress).toBe(.25)
    expect(stepGolgothaTrail(.25, 1, 100, new Set())).toEqual(stepGolgothaTrail(.25, 1, .08, new Set()))
    expect(stepGolgothaTrail(.81, 1, .08, new Set()).progress - .81).toBeLessThan(stepGolgothaTrail(.25, 1, .08, new Set()).progress - .25)
  })
})
