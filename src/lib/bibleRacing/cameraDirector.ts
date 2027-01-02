import type { RaceRoom, Racer } from './protocol'

// The camera never locks onto 1st place by default. A pure director chooses the
// subject with four transparent, testable priorities:
//   1. overtake  — a lead change / dash / jump / collision within the last 3.2 s
//   2. pack      — the densest cluster inside a 20 m window (1st–2nd within 10 m wins)
//   3. spotlight — periodic broadcast rotation: leader → pack → chaser every 5.5 s
//   4. manual    — the host pins auto / leader / pack / one racer from the rank list
// A highlight story lasts 3.2 s from its event, then the camera returns to the
// pack for at least 2.6 s so a 16–24 player race does not become an endless
// flip between random collisions.
// Two party additions run only in auto mode (a manual pin still wins):
//   • ping — a phone's "📍 여기!" is tracked for 2.5 s so the crowd can find them
//   • tail — in fields of 10+, roughly every 6.5 s a short 2.4 s cut shows the
//            rear-battle pack, alternating with the leader/top shots
export type CameraMode = 'auto' | 'leader' | 'pack' | (string & {})
export type CameraReason = 'overtake' | 'pack' | 'spotlight' | 'leader' | 'manual' | 'ping' | 'tail' | 'none'
export type HighlightKind = 'lead' | 'boost' | 'golden' | 'wind' | 'jump' | 'collision'
export type CameraEvent = { id: string; kind: HighlightKind; at: number }

export type CameraState = {
  focusId: string | null
  reason: CameraReason
  groupIds: string[]
  label: string
  since: number
  changedAt: number
  highlightUntil: number
  highlightPriority: number
  breakUntil: number
  // Tail-shot schedule: `tailAt` = start of the last rear-battle cut,
  // `tailUntil` = when the current one ends.
  tailAt?: number
  tailUntil?: number
}

export const CAMERA_TIMING = Object.freeze({
  highlightMs: 3200,
  highlightCooldownMs: 2600,
  minDwellMs: 2600,
  spotlightMs: 5500,
  packWindow: 20,
  leadBattleGap: 10,
  maxSceneLabels: 8,
  pingMs: 2500,
  tailShotIntervalMs: 6500,
  tailShotMs: 2400,
  tailMinRacers: 10,
  tailShare: 0.45,
})

const HIGHLIGHT_PRIORITY: Record<HighlightKind, number> = {
  lead: 5, golden: 4, wind: 4, boost: 3, jump: 2, collision: 1,
}

const READY_LABEL = '🏁 레이스 준비'
const COUNTDOWN_LABEL = '🏁 출발 준비'

const byRank = (a: Racer, b: Racer) => (a.rank || 99) - (b.rank || 99) || b.s - a.s || a.slot - b.slot
const leaderLabel = (r: Racer) => `👑 선두 · ${r.name}`
const packLabel = (group: Racer[]) => group.length > 1 ? `🔥 접전 · ${group[0].name} 외 ${group.length - 1}명` : `🔥 접전 · ${group[0].name}`
const overtakeLabel = (r: Racer) => `⚡ 역전! · ${r.name}`
const spotlightLabel = (r: Racer) => `🎯 집중 · ${r.name}`
const pingLabel = (r: Racer) => `📍 ${r.name} 핑 추적`
const tailLabel = (group: Racer[]) => group.length > 1 ? `🔄 후미 접전 샷 · ${group[0].name} 외 ${group.length - 1}명` : `🔄 후미 접전 샷 · ${group[0].name}`

type Timing = { highlightUntil?: number; highlightPriority?: number; breakUntil?: number; tailAt?: number; tailUntil?: number }

function eligible(racers: Racer[], phase: RaceRoom['phase']) {
  const pool = phase === 'racing'
    ? racers.filter((p) => p.status === 'racing' || p.status === 'finished')
    : phase === 'countdown'
      ? racers.filter((p) => p.status === 'waiting' || p.status === 'racing')
      : racers.filter((p) => p.status !== 'left')
  return pool.slice().sort(byRank)
}

function makeState(prev: CameraState | null, focus: Racer, reason: CameraReason, group: Racer[], label: string, now: number, timing: Timing = {}): CameraState {
  const kept = prev?.focusId === focus.id
  return {
    focusId: focus.id,
    reason,
    groupIds: group.map((p) => p.id),
    label,
    since: kept ? prev!.since : now,
    changedAt: kept ? prev!.changedAt : now,
    highlightUntil: timing.highlightUntil ?? 0,
    highlightPriority: timing.highlightPriority ?? 0,
    breakUntil: timing.breakUntil ?? prev?.breakUntil ?? 0,
    tailAt: timing.tailAt ?? prev?.tailAt ?? -Infinity,
    tailUntil: timing.tailUntil ?? prev?.tailUntil ?? 0,
  }
}

// Densest cluster of racers inside a `window` metre stretch of the course.
// When the top two are within 10 m their leading battle is always the cluster.
export function findPack(sorted: Racer[], window = CAMERA_TIMING.packWindow): Racer[] {
  if (sorted.length < 2) return []
  const leader = sorted[0]
  const runner = sorted[1]
  const byS = sorted.slice().sort((a, b) => b.s - a.s || a.slot - b.slot)
  if (leader.s - runner.s <= CAMERA_TIMING.leadBattleGap) {
    return byS.filter((p) => p.s <= leader.s + 1e-6 && leader.s - p.s <= window).sort(byRank)
  }
  let best: Racer[] = []
  for (let i = 0; i < byS.length; i++) {
    let j = i
    while (j + 1 < byS.length && byS[i].s - byS[j + 1].s <= window) j++
    if (j - i + 1 > best.length) best = byS.slice(i, j + 1)
  }
  return best.length >= 2 ? best.sort(byRank) : []
}

// Rear-battle pack: the densest cluster (same 20 m window) among the back part
// of the field (ranks beyond `tailShare`), so midfield collisions and overtakes
// get screen time instead of only the top pack. Returns [] when the rear is
// spread out or the field is small.
export function findTailPack(sorted: Racer[], window = CAMERA_TIMING.packWindow): Racer[] {
  if (sorted.length < CAMERA_TIMING.tailMinRacers) return []
  const start = Math.max(1, Math.floor(sorted.length * CAMERA_TIMING.tailShare))
  const rear = sorted.slice(start).sort((a, b) => b.s - a.s || a.slot - b.slot)
  let best: Racer[] = []
  for (let i = 0; i < rear.length; i++) {
    let j = i
    while (j + 1 < rear.length && rear[i].s - rear[j + 1].s <= window) j++
    if (j - i + 1 > best.length) best = rear.slice(i, j + 1)
  }
  if (best.length < 2) {
    // No cluster within the window: still show the closest pair at the rear.
    const pair = rear.slice(0, 2)
    best = pair.length === 2 ? pair : []
  }
  return best.length >= 2 ? best.sort(byRank) : []
}

// A chasing cut prefers a racer who is visibly attacking (dash, draft, stored
// orb) and otherwise follows the last racer still on the course.
function pickChaser(sorted: Racer[]): Racer | null {
  if (!sorted.length) return null
  const pool = sorted.slice(1)
  if (!pool.length) return sorted[0]
  let best: Racer | null = null
  let bestScore = 0
  for (const p of pool) {
    const action = (p.effect ? 300 : 0) + (p.drafting ? 200 : 0) + ((p.boostTime ?? 0) > 0 ? 100 : 0) + (p.item ? 50 : 0)
    const score = action + p.speed
    if (score > bestScore) { bestScore = score; best = p }
  }
  if (best && bestScore >= 100) return best
  return pool[pool.length - 1]
}

export function selectCameraDirector(input: {
  racers: Racer[]
  phase: RaceRoom['phase']
  now: number
  mode?: CameraMode
  events?: CameraEvent[]
  previous?: CameraState | null
  ping?: { id: string } | null
}): CameraState {
  const { racers, phase, now, mode = 'auto', events = [], previous = null, ping = null } = input
  const sorted = eligible(racers, phase)
  if (!sorted.length) {
    return { focusId: null, reason: 'none', groupIds: [], label: READY_LABEL, since: previous?.since ?? now, changedAt: previous?.changedAt ?? now, highlightUntil: 0, highlightPriority: 0, breakUntil: 0 }
  }
  const byId = new Map(sorted.map((p) => [p.id, p]))
  let prev = previous && previous.focusId && byId.has(previous.focusId) ? previous : null
  const dwell = prev ? now - prev.since : Infinity

  if (phase === 'countdown') {
    const front = sorted[0]
    return makeState(prev, front, 'leader', [front], `${COUNTDOWN_LABEL} · ${front.name}`, now)
  }

  // 4. Host camera modes always win over the automatic director.
  if (mode === 'leader') {
    const lead = sorted[0]
    return makeState(prev, lead, 'leader', [lead], leaderLabel(lead), now)
  }
  if (mode === 'pack') {
    const pack = findPack(sorted)
    if (pack.length >= 2) return makeState(prev, pack[0], 'pack', pack, packLabel(pack), now)
    const lead = sorted[0]
    return makeState(prev, lead, 'leader', [lead], leaderLabel(lead), now)
  }
  if (mode !== 'auto') {
    const pinned = byId.get(mode)
    if (pinned) return makeState(prev, pinned, 'manual', [pinned], spotlightLabel(pinned), now)
    // The pinned racer left or finished: fall back to the automatic director.
  }

  // 0. A live "📍 여기!" ping from a phone is tracked for its 2.5 s TTL.
  if (ping) {
    const pinged = byId.get(ping.id)
    if (pinged) return makeState(prev, pinged, 'ping', [pinged], pingLabel(pinged), now)
  }
  // A ping just expired (or its racer left): hand back to the automatic
  // director immediately instead of holding the ping label for a full dwell.
  if (prev?.reason === 'ping') prev = null

  // 1. Highlight: the most important event within the last 3.2 s.
  let candidate: { racer: Racer; at: number; priority: number } | null = null
  for (const event of events) {
    const age = now - event.at
    if (age < 0 || age > CAMERA_TIMING.highlightMs) continue
    const racer = byId.get(event.id)
    if (!racer) continue
    const priority = HIGHLIGHT_PRIORITY[event.kind] ?? 1
    if (!candidate || priority > candidate.priority || (priority === candidate.priority && event.at > candidate.at)) {
      candidate = { racer, at: event.at, priority }
    }
  }
  // Timing survives a focus racer who just finished or left the course.
  const breakUntil = previous?.reason === 'overtake'
    ? Math.max(previous.breakUntil, previous.highlightUntil + CAMERA_TIMING.highlightCooldownMs)
    : (previous?.breakUntil ?? 0)
  const inStory = Boolean(prev && prev.reason === 'overtake' && now < prev.highlightUntil)
  if (inStory && prev) {
    // Stay on the story unless a more important event arrives after the min dwell.
    if (candidate && candidate.racer.id !== prev.focusId && candidate.priority > prev.highlightPriority && dwell >= CAMERA_TIMING.minDwellMs) {
      return makeState(prev, candidate.racer, 'overtake', [candidate.racer], overtakeLabel(candidate.racer), now, {
        highlightUntil: candidate.at + CAMERA_TIMING.highlightMs, highlightPriority: candidate.priority, breakUntil: 0,
      })
    }
    return prev
  }
  if (candidate && now >= breakUntil) {
    if (!prev || prev.focusId === candidate.racer.id || dwell >= CAMERA_TIMING.minDwellMs) {
      return makeState(prev, candidate.racer, 'overtake', [candidate.racer], overtakeLabel(candidate.racer), now, {
        highlightUntil: candidate.at + CAMERA_TIMING.highlightMs, highlightPriority: candidate.priority, breakUntil: 0,
      })
    }
    return prev
  }

  const timing: Timing = { breakUntil, tailAt: prev?.tailAt ?? previous?.tailAt ?? now }

  // 2b. Rear-battle shot every ~6.5 s for ~2.4 s in party-sized fields. A live
  // highlight story above still wins; the cut yields back to leader/top shots
  // once `tailUntil` passes.
  const tailPack = phase === 'racing' ? findTailPack(sorted) : []
  if (tailPack.length >= 2 && now >= breakUntil) {
    if (previous?.reason === 'tail' && now < (previous.tailUntil ?? 0)) {
      return makeState(previous, tailPack[0], 'tail', tailPack, tailLabel(tailPack), now,
        { ...timing, tailUntil: previous.tailUntil ?? 0 })
    }
    if (prev?.reason === 'tail') prev = null
    const lastTailAt = previous?.tailAt ?? now
    const ready = (!prev || now - prev.changedAt >= CAMERA_TIMING.minDwellMs)
    if (now - lastTailAt >= CAMERA_TIMING.tailShotIntervalMs && ready) {
      return makeState(prev, tailPack[0], 'tail', tailPack, tailLabel(tailPack), now, {
        ...timing, tailAt: now, tailUntil: now + CAMERA_TIMING.tailShotMs,
      })
    }
  } else if (prev?.reason === 'tail') {
    prev = null
  }
  // Do not flicker between finishing racers in the last seconds of a race:
  // keep the original dwell clock even when the focused racer crossed the line.
  if (!prev && previous?.focusId && now - previous.changedAt < CAMERA_TIMING.minDwellMs) {
    const lead = sorted[0]
    return {
      focusId: lead.id, reason: 'leader', groupIds: [lead.id], label: leaderLabel(lead),
      since: previous.changedAt, changedAt: previous.changedAt,
      highlightUntil: 0, highlightPriority: 0, breakUntil,
      tailAt: previous.tailAt ?? -Infinity, tailUntil: previous.tailUntil ?? 0,
    }
  }
  const pack = findPack(sorted)
  const topGap = sorted.length > 1 ? sorted[0].s - sorted[1].s : Infinity

  // 2. A 1st–2nd battle within 10 m is the first priority after highlights.
  if (topGap <= CAMERA_TIMING.leadBattleGap && pack.length >= 2) {
    const head = pack[0]
    if (!prev || prev.focusId === head.id || dwell >= CAMERA_TIMING.minDwellMs) {
      return makeState(prev, head, 'pack', pack, packLabel(pack), now, timing)
    }
    return prev
  }

  if (prev && dwell < CAMERA_TIMING.minDwellMs) return prev

  // 3. Keep an active pack, or cut to one from a solo leader / expired highlight.
  if (pack.length >= 2) {
    const head = pack[0]
    if (prev?.reason === 'pack' && prev.focusId === head.id && dwell < CAMERA_TIMING.spotlightMs) {
      return makeState(prev, head, 'pack', pack, packLabel(pack), now, timing)
    }
    if (prev?.reason === 'pack' && prev.focusId !== head.id) {
      return makeState(prev, head, 'pack', pack, packLabel(pack), now, timing)
    }
    if (prev && prev.reason !== 'pack' && prev.reason !== 'spotlight') {
      return makeState(prev, head, 'pack', pack, packLabel(pack), now, timing)
    }
  }
  if (prev?.reason === 'overtake') {
    // The highlight story ended without a pack nearby: keep the same racer a
    // moment longer as a spotlight / leader cut instead of a stale "역전!" badge.
    const kept = byId.get(prev.focusId!)!
    if (kept.id === sorted[0].id) return makeState(prev, sorted[0], 'leader', [sorted[0]], leaderLabel(sorted[0]), now, timing)
    return makeState(prev, kept, 'spotlight', [kept], spotlightLabel(kept), now, timing)
  }
  if (prev?.reason === 'pack' && pack.length < 2 && prev.focusId === sorted[0].id) {
    return makeState(prev, sorted[0], 'leader', [sorted[0]], leaderLabel(sorted[0]), now, timing)
  }

  // 4. Periodic broadcast rotation: leader → pack → chaser.
  if (prev && dwell < CAMERA_TIMING.spotlightMs) return prev

  let next: 'leader' | 'pack' | 'chaser'
  if (!prev) next = 'leader'
  else if (prev.reason === 'leader') next = pack.length >= 2 ? 'pack' : 'chaser'
  else if (prev.reason === 'pack') next = 'chaser'
  else next = 'leader'

  if (next === 'leader') {
    const lead = sorted[0]
    return makeState(prev, lead, 'leader', [lead], leaderLabel(lead), now, timing)
  }
  if (next === 'pack' && pack.length >= 2) {
    return makeState(prev, pack[0], 'pack', pack, packLabel(pack), now, timing)
  }
  const chaser = pickChaser(sorted) ?? sorted[0]
  return makeState(prev, chaser, 'spotlight', [chaser], spotlightLabel(chaser), now, timing)
}
