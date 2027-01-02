import { getCourse } from './course.mjs'

export const PHYSICS = Object.freeze({
  hz: 60, baseAccel: 1.25, gravityGradeGain: 9, maxSpeed: 24, boostMaxSpeed: 32,
  launchSpeed: 7.5, maxSteerDeg: 24, lateralResponse: 7.8, cornerInertia: .16,
  airSteer: .42, airGravity: 12, jumpVelocity: 5.9, brakeDecel: 9.5,
  brakeFloor: 2.5, boostAccel: 12, boostSeconds: 1.3, collisionScale: .47,
  collisionImmunitySec: .65, playerRadius: .64, edgeGraceSec: .21,
  fallPenaltySec: .85, shoulderDrag: 3.5, cornerLineMaxGain: .07, staleNeutralMs: 250, staleBrakeMs: 650,
  // Party balance: trailing racers catch up (rubberband), close followers draft,
  // and blessing orbs give ranked catch-up items.
  rubberbandSlow: .025, rubberbandSwing: .145,
  gapBonusStart: 20, gapBonusPerMeter: .0012, gapBonusMax: .06,
  draftBehind: 3, draftAhead: 16, draftWidth: 2.4, draftAccel: 3.2, draftChargePerSec: .28,
  boostRegenPerSec: .035, gapChargePerSec: .08,
  windAccel: 7, windSeconds: 1.8, windMaxSpeed: 29,
  goldenAccel: 14, goldenSeconds: 1.9, goldenMaxSpeed: 34,
  itemPickupReach: 1.25, itemAutoUseMs: 600,
  // Staggered grid: six lanes inside the 12 m half-width start straight.
  // Nine rows fit 50 racers: the back row starts at s = 19.2 m, well before the
  // first obstacle (s = 52 m), jump (154 m) and checkpoint (118 m).
  gridColumns: 6, gridColumnGap: 3, gridRowGap: 2.4, gridStagger: 1.5, gridMaxRacers: 50,
})

export const ITEMS = Object.freeze(['shield', 'wind', 'golden'])

export const STEP_MS = 1000 / PHYSICS.hz
export const clamp = (value, low, high) => Math.min(high, Math.max(low, value))

// Staggered grid positions shared by makeRacer, the server and the tests.
// Every slot stays on the track (s >= 0, |x| within the start straight) and at
// least ~2.83 m from its neighbours even with 50 racers on a 6 x 9 grid.
export function gridSlot(index = 0, count = 1) {
  const total = Math.max(1, Math.min(count, PHYSICS.gridMaxRacers))
  const slot = clamp(Math.floor(index), 0, total - 1)
  const cols = Math.min(total, PHYSICS.gridColumns)
  const rows = Math.ceil(total / cols)
  const row = Math.floor(slot / cols)
  const lane = slot % cols
  const rowCount = Math.min(cols, total - row * cols)
  const stagger = row % 2 === 1 ? PHYSICS.gridStagger : 0
  return {
    row,
    x: (lane - (rowCount - 1) / 2) * PHYSICS.gridColumnGap + stagger,
    s: Math.max(0, (rows - 1 - row) * PHYSICS.gridRowGap),
  }
}

export function makeRacer(index = 0, count = 1, status = 'waiting') {
  const slot = gridSlot(index, count)
  return {
    x: slot.x, s: slot.s, height: 0,
    speed: status === 'racing' ? PHYSICS.launchSpeed : 0, steer: 0,
    checkpoint: 0, finishMs: null, status, rank: 0, event: null, eventId: 0, boost: 1,
    lateral: 0, vertical: 0, edgeSec: 0, recoverySec: 0, immunity: 0,
    boostTime: 0, lastBoost: false, lastPad: -1, lastJump: -1,
    item: null, itemAt: 0, itemCount: 0, shield: false, windTime: 0, goldenTime: 0,
    drafting: false, rubberband: 1, seedIndex: index,
  }
}

function mark(racer, event) {
  racer.event = event
  racer.eventId++
}

function controlAt(input, serverMs) {
  if (!input || !input.active || serverMs - input.receivedAt > PHYSICS.staleBrakeMs) return { steer: 0, boost: false, brake: true }
  if (serverMs - input.receivedAt > PHYSICS.staleNeutralMs) return { steer: 0, boost: false, brake: false }
  return input
}

function hitsStrip(strip, s0, s1, x) {
  return s0 <= strip.s + strip.length / 2 &&
    s1 >= strip.s - strip.length / 2 &&
    Math.abs(x - strip.x) <= strip.width / 2
}

// Top ranks get defensive tools, the chasing pack gets the strong dash.
export function pickItem(rankRatio, seed) {
  const roll = ((seed % 1) + 1) % 1
  if (rankRatio <= .35) return roll < .62 ? 'wind' : 'shield'
  return roll < .55 ? 'golden' : 'wind'
}

function itemSeed(racer) {
  const seed = racer.seedIndex ?? racer.slot ?? 0
  const value = Math.sin(seed * 12.9898 + racer.itemCount * 78.233 + racer.s * .137) * 43758.5453
  return value - Math.floor(value)
}

function activateItem(racer, mark_) {
  const item = racer.item
  if (!item) return
  racer.item = null
  racer.itemAt = 0
  if (item === 'wind') {
    racer.windTime = PHYSICS.windSeconds
    mark_(racer, 'wind')
  } else if (item === 'golden') {
    racer.goldenTime = PHYSICS.goldenSeconds
    racer.immunity = Math.max(racer.immunity, PHYSICS.goldenSeconds)
    mark_(racer, 'golden')
  } else if (item === 'shield') {
    racer.shield = true
    mark_(racer, 'shield')
  }
}

// All callers use the exact same fixed clock; input timestamp from the phone is
// never used here. Ties are based on the interpolated finish time rounded to ms.
// The optional context ({ racers, rankRatio, leadS, count }) enables party
// balance; without it the original single-racer physics is unchanged.
export function stepRacer(racer, input, serverMs, elapsedMs, course = getCourse(), context = null) {
  if (racer.status !== 'racing') return
  const { centerAt, curveAt, groundAt, halfWidthAt } = course
  const dt = STEP_MS / 1000
  if (racer.recoverySec > 0) {
    racer.recoverySec -= dt
    racer.drafting = false
    racer.height = Math.max(-5, racer.height - 11 * dt)
    if (racer.recoverySec > 0) return
    racer.s = racer.checkpoint ? course.checkpoints[racer.checkpoint - 1] + 2.5 : 0
    racer.x = 0
    racer.speed = PHYSICS.launchSpeed
    racer.height = racer.vertical = racer.edgeSec = racer.lateral = racer.steer = 0
    racer.immunity = PHYSICS.collisionImmunitySec
    racer.windTime = racer.goldenTime = 0
    mark(racer, 'respawn')
    return
  }

  const control = controlAt(input, serverMs)
  const s0 = racer.s
  const targetSteer = clamp(control.steer, -1, 1)
  racer.steer += (targetSteer - racer.steer) * Math.min(1, 10 * dt)

  // A held blessing orb fires on the boost button or automatically 0.6 s after
  // pickup, so large party games do not need an extra touch control.
  let usedItem = false
  if (racer.item && !control.brake &&
    (elapsedMs - racer.itemAt >= PHYSICS.itemAutoUseMs || (control.boost && !racer.lastBoost))) {
    activateItem(racer, mark)
    usedItem = true
  }
  if (!usedItem && control.boost && !racer.lastBoost && !control.brake && racer.boost >= .999) {
    racer.boost = 0
    racer.boostTime = PHYSICS.boostSeconds
    mark(racer, 'boost')
  }
  racer.lastBoost = control.boost

  const grade = Math.max(0, (groundAt(s0) - groundAt(s0 + .6)) / .6)
  const boosted = racer.boostTime > 0
  const golden = racer.goldenTime > 0
  const wind = racer.windTime > 0
  racer.boostTime = Math.max(0, racer.boostTime - dt)
  racer.goldenTime = Math.max(0, racer.goldenTime - dt)
  racer.windTime = Math.max(0, racer.windTime - dt)
  if (racer.immunity > 0) racer.immunity = Math.max(0, racer.immunity - dt)

  const party = context && context.count > 1 && Array.isArray(context.racers)
  let speedScale = 1
  let gapBonus = 0
  let draft = false
  if (party) {
    const ratio = clamp(context.rankRatio ?? 0, 0, 1)
    speedScale = 1 - PHYSICS.rubberbandSlow + ratio * PHYSICS.rubberbandSwing
    const gap = Math.max(0, (context.leadS ?? racer.s) - racer.s)
    if (gap > PHYSICS.gapBonusStart) {
      gapBonus = Math.min(PHYSICS.gapBonusMax, (gap - PHYSICS.gapBonusStart) * PHYSICS.gapBonusPerMeter)
      speedScale += gapBonus
    }
    // The server precomputes drafting for all racers in O(N log N) per tick and
    // passes it as `context.draft`; direct callers/tests keep the inline scan.
    if (typeof context.draft === 'boolean') {
      draft = context.draft
    } else {
      for (const other of context.racers) {
        if (other === racer || other.status !== 'racing') continue
        const ahead = other.s - racer.s
        if (ahead >= PHYSICS.draftBehind && ahead <= PHYSICS.draftAhead &&
          Math.abs(other.x - racer.x) <= PHYSICS.draftWidth) { draft = true; break }
      }
    }
    if (racer.boost < 1) {
      const charge = PHYSICS.boostRegenPerSec + (draft ? PHYSICS.draftChargePerSec : 0) + (gapBonus > 0 ? PHYSICS.gapChargePerSec : 0)
      racer.boost = Math.min(1, racer.boost + charge * dt)
    }
  }
  racer.drafting = draft
  racer.rubberband = Math.round(speedScale * 1000) / 1000

  const inShoulder = Math.abs(racer.x) > halfWidthAt(s0) - 1.5
  const accel = PHYSICS.baseAccel + grade * PHYSICS.gravityGradeGain +
    (boosted && !control.brake ? PHYSICS.boostAccel : 0) +
    (golden && !control.brake ? PHYSICS.goldenAccel : 0) +
    (wind && !control.brake ? PHYSICS.windAccel : 0) +
    (draft && !control.brake ? PHYSICS.draftAccel : 0) -
    (control.brake ? PHYSICS.brakeDecel : 0) -
    (inShoulder ? PHYSICS.shoulderDrag : 0)
  // Decay toward the current top speed without a discontinuity after a boost.
  const dashCap = golden ? PHYSICS.goldenMaxSpeed : wind ? PHYSICS.windMaxSpeed : boosted ? PHYSICS.boostMaxSpeed : 0
  const normalCap = PHYSICS.maxSpeed * speedScale
  const cap = Math.max(dashCap || normalCap, racer.speed - 6 * dt)
  racer.speed = clamp(racer.speed + accel * dt, PHYSICS.brakeFloor, cap)
  // Inside the same bend there is less distance to cover; progress changes,
  // not the absolute speed or mandatory checkpoint sequence.
  const lineGain = clamp(curveAt(s0) * racer.x, -PHYSICS.cornerLineMaxGain, PHYSICS.cornerLineMaxGain)
  const progressStep = racer.speed / (1 - lineGain) * dt
  const s1 = Math.min(course.length, s0 + progressStep)
  const air = racer.height > 0.0001 || racer.vertical > 0
  const maxAngle = PHYSICS.maxSteerDeg * Math.PI / 180
  const targetLateral = Math.tan(racer.steer * maxAngle) * racer.speed
  racer.lateral += (targetLateral - racer.lateral) * Math.min(1, PHYSICS.lateralResponse * (air ? PHYSICS.airSteer : 1) * dt)
  racer.x += racer.lateral * dt - (centerAt(s1) - centerAt(s0)) * PHYSICS.cornerInertia
  racer.s = s1

  if (air) {
    racer.vertical -= PHYSICS.airGravity * dt
    racer.height += racer.vertical * dt
    if (racer.height <= 0) {
      racer.height = racer.vertical = 0
      mark(racer, 'land')
    }
  } else {
    const jump = course.jumps.findIndex((strip) => hitsStrip(strip, s0, s1, racer.x))
    if (jump >= 0 && jump !== racer.lastJump && racer.speed >= 9) {
      racer.lastJump = jump
      racer.vertical = PHYSICS.jumpVelocity
      racer.height = .05
      mark(racer, 'jump')
    }
    const pad = course.boosts.findIndex((strip) => hitsStrip(strip, s0, s1, racer.x))
    if (pad >= 0 && pad !== racer.lastPad) {
      racer.lastPad = pad
      racer.boost = 1
      if (!control.brake) {
        racer.boostTime = Math.max(racer.boostTime, PHYSICS.boostSeconds)
        mark(racer, 'boost')
      }
    }
    if (party && !racer.item && racer.height < 1.4 && course.items?.length) {
      const orb = course.items.find((entry) =>
        entry.s >= s0 - .6 && entry.s <= s1 + .6 && Math.abs(entry.x - racer.x) <= PHYSICS.itemPickupReach)
      if (orb) {
        racer.item = pickItem(clamp(context.rankRatio ?? 0, 0, 1), itemSeed(racer))
        racer.itemAt = elapsedMs
        racer.itemCount++
        mark(racer, 'item')
      }
    }
  }

  if (Math.abs(racer.x) > halfWidthAt(s1) - .25) racer.edgeSec += dt
  else racer.edgeSec = Math.max(0, racer.edgeSec - 2 * dt)
  if (racer.edgeSec >= PHYSICS.edgeGraceSec) {
    racer.recoverySec = PHYSICS.fallPenaltySec
    racer.speed = racer.lateral = racer.vertical = racer.boostTime = 0
    racer.windTime = racer.goldenTime = 0
    racer.drafting = false
    mark(racer, 'fall')
    return
  }

  if (racer.immunity === 0 && racer.height < 1.05) {
    const hit = course.obstacles.find((obstacle) =>
      Math.hypot(obstacle.s - clamp(obstacle.s, s0, s1), obstacle.x - racer.x) <
        obstacle.radius + PHYSICS.playerRadius)
    if (hit) {
      if (racer.shield) {
        racer.shield = false
        racer.immunity = PHYSICS.collisionImmunitySec
        racer.lateral = (racer.x >= hit.x ? 1 : -1) * 1.4
        mark(racer, 'block')
      } else {
        racer.speed = Math.max(PHYSICS.brakeFloor, racer.speed * PHYSICS.collisionScale)
        racer.immunity = PHYSICS.collisionImmunitySec
        racer.lateral = (racer.x >= hit.x ? 1 : -1) * 2.4
        racer.boostTime = 0
        mark(racer, 'collision')
      }
    }
  }

  const target = course.checkpoints[racer.checkpoint]
  if (target != null && s0 <= target && s1 >= target) {
    if (Math.abs(racer.x) < halfWidthAt(target) - .25 && racer.edgeSec === 0) {
      racer.checkpoint++
      mark(racer, 'checkpoint')
    } else {
      // A near-edge jump cannot skip a gate and continue toward the finish.
      racer.recoverySec = PHYSICS.fallPenaltySec
      racer.speed = racer.lateral = racer.vertical = racer.boostTime = 0
      racer.windTime = racer.goldenTime = 0
      mark(racer, 'fall')
      return
    }
  }

  if (s1 >= course.length) {
    if (racer.checkpoint !== course.checkpoints.length || racer.edgeSec > 0) {
      racer.recoverySec = PHYSICS.fallPenaltySec
      racer.speed = racer.lateral = racer.vertical = racer.boostTime = 0
      racer.windTime = racer.goldenTime = 0
      mark(racer, 'fall')
      return
    }
    const crossed = clamp((course.length - s0) / Math.max(.001, progressStep), 0, 1)
    racer.finishMs = Math.max(0, Math.round(elapsedMs - STEP_MS + crossed * STEP_MS))
    racer.status = 'finished'
    racer.speed = 0
    racer.drafting = false
    mark(racer, 'finish')
  }
}

export function rankRacers(list) {
  const order = [...list].sort((a, b) => {
    const aa = a.racer, bb = b.racer
    if (aa.finishMs != null || bb.finishMs != null) return (aa.finishMs ?? Infinity) - (bb.finishMs ?? Infinity)
    const active = (bb.status === 'racing') - (aa.status === 'racing')
    return active || bb.checkpoint - aa.checkpoint || bb.s - aa.s || a.slot - b.slot
  })
  let previousTime = null
  let previousRank = 0
  for (const [index, player] of order.entries()) {
    const current = player.racer.finishMs
    const rank = current !== null && current === previousTime ? previousRank : index + 1
    player.racer.rank = rank
    previousRank = rank
    previousTime = current
  }
}
