type BibleWorldScene = 'world' | 'chapel'

const limits = {
  world: { density: 1.2, width: 1600, height: 1320, area: 1_225_000 },
  chapel: { density: 1.15, width: 1480, height: 1280, area: 1_000_000 },
} as const

/** Keep the backing store crisp on phones without using the device's possibly 3× resolution. */
export function bibleWorldRenderSize(width: number, height: number, scene: BibleWorldScene, quality = 1) {
  const w = Number.isFinite(width) ? Math.max(1, Math.floor(width)) : 1
  const h = Number.isFinite(height) ? Math.max(1, Math.floor(height)) : 1
  const limit = limits[scene]
  const factor = Number.isFinite(quality) ? Math.min(1, Math.max(.72, quality)) : 1
  const scale = factor * Math.min(limit.density, limit.width / w, limit.height / h, Math.sqrt(limit.area / (w * h)))
  return { width: Math.max(1, Math.floor(w * scale)), height: Math.max(1, Math.floor(h * scale)) }
}

const tiers = [1, .86, .74] as const
const stepMs = 1000 / 60

/** Deadline-based pacing. A 16.0 ms WebKit tick must not miss a 16.67 ms
 * deadline and drop a 60 Hz display to 30. Use active draws, not idle sleeps,
 * to govern resolution; simulation and CSS-space pointer rays stay untouched. */
export function createWorldFrameBudget() {
  let deadline = -Infinity
  let last = -Infinity
  let activeUntil = -Infinity
  let wasActive = false
  let tier = 0
  let samples = 0, elapsed = 0, stable = 0
  return {
    get quality() { return tiers[tier] },
    draw(now: number, changed: boolean, reducedMotion: boolean) {
      if (changed) activeUntil = now + (reducedMotion ? 0 : 260)
      const active = changed || now < activeUntil
      const interval = active ? stepMs : 1000 / (reducedMotion ? 10 : 20)
      const gap = now - last
      if (gap < 0 || (active && !wasActive)) deadline = now
      // Safari can deliver a burst of slightly early ticks after a late one.
      // Accept a third of a frame of jitter, still skipping the midpoint on
      // a 120 Hz display. The absolute deadline prevents long-term drift.
      if (now + (active ? stepMs / 3 : 2) < deadline) return false
      if (active && wasActive && gap > 0 && gap < 500) {
        // Don't ignore a run of very slow GPU frames, but one shader compile
        // or a tab switch must not be mistaken for sustained pressure.
        elapsed += Math.min(gap, 80)
        samples++
        if (elapsed >= 1050) {
          const mean = elapsed / samples
          stable = mean < 17.6 ? stable + 1 : 0
          if (mean > 21.5 && tier < tiers.length - 1) tier++
          else if (stable >= 5 && tier > 0) { tier--; stable = 0 }
          elapsed = samples = 0
        }
      } else { elapsed = samples = stable = 0 }
      // Avoid catch-up bursts after a background tab, long GC pause or new cadence.
      deadline = active !== wasActive || now - deadline >= interval
        ? now + interval : deadline + interval
      last = now
      wasActive = active
      return true
    },
  }
}
