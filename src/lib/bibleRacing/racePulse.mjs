// Shared "here!" ping rules and per-phone neighbour summaries for Bible Racing.
// Plain ESM so the WebSocket server (`server/bible-racing/server.mjs`) and the
// Next.js client agree on the numbers without a build step.

export const PING_RULES = Object.freeze({
  // One "📍 여기!" ping per racer every 5 s, each shown on the big screen 2.5 s.
  cooldownMs: 5000,
  ttlMs: 2500,
  // At most this many beams/pin labels at once, even if 50 racers all ping.
  maxActive: 8,
})

// Rank order used by the phone's ahead/behind lane: left racers are gone, the
// rest keep their race rank (ties broken by distance, then grid slot).
export function rankedOrder(players) {
  return [...players]
    .filter((player) => player.racer.status !== 'left')
    .sort((a, b) => (a.racer.rank || 999) - (b.racer.rank || 999) ||
      b.racer.s - a.racer.s || a.slot - b.slot)
}

// Summarises only the racers directly ahead (rank - 1) and behind (rank + 1)
// of `ordered[index]`, so a phone never receives the other 47–49 racers.
// gapMeters is measured from the viewer: negative = ahead (further down the
// course), positive = behind. Boundary racers (1st / last) get null.
export function neighborSummary(ordered, index) {
  const self = ordered[index]
  if (!self) return { ahead: null, behind: null }
  const summarize = (other) => {
    if (!other) return null
    return {
      id: other.id,
      name: other.name,
      rank: other.racer.rank,
      slot: other.slot,
      gapMeters: Math.round((self.racer.s - other.racer.s) * 10) / 10,
      s: Math.round(other.racer.s * 10) / 10,
    }
  }
  return { ahead: summarize(ordered[index - 1] ?? null), behind: summarize(ordered[index + 1] ?? null) }
}

// Adds one active ping, dropping expired entries, any previous entry from the
// same racer and the oldest entry beyond `maxActive`. Pure: returns a new list.
export function addPing(active, id, now, maxActive = PING_RULES.maxActive) {
  const live = (active ?? []).filter((ping) => ping.expiresAt > now && ping.id !== id)
  live.push({ id, expiresAt: Math.round(now + PING_RULES.ttlMs) })
  return live.slice(-maxActive)
}

// Filters a ping list down to the entries still visible at `now`.
export function livePings(active, now) {
  if (!active?.length) return []
  return active.filter((ping) => ping.expiresAt > now)
}
