import { once } from 'node:events'
import assert from 'node:assert/strict'
import test from 'node:test'
import { WebSocket } from 'ws'
import { createRacingServer } from './server.mjs'
import { COURSE, getCourse, RACE_MULTIPLIERS } from '../../src/lib/bibleRacing/course.mjs'
import { makeRacer, rankRacers, stepRacer, STEP_MS } from '../../src/lib/bibleRacing/physics.mjs'

test('fixed simulation can finish and never credits a skipped checkpoint', () => {
  const racers = [makeRacer(0, 2, 'racing'), makeRacer(1, 2, 'racing')]
  for (let i = 1; i < 4000; i++) {
    const now = i * STEP_MS
    for (const r of racers) {
      stepRacer(r, { active: true, receivedAt: now, steer: 0, boost: false, brake: false }, now, now)
    }
  }
  assert.ok(racers.every((r) => r.checkpoint === COURSE.checkpoints.length && r.status === 'finished'))
  assert.ok(racers.every((r) => r.finishMs > 20000 && r.finishMs < 42000))
  const bad = makeRacer(0, 1, 'racing')
  bad.s = COURSE.length - .01
  stepRacer(bad, { active: true, receivedAt: 0, steer: 0, boost: false, brake: false }, 0, STEP_MS)
  assert.equal(bad.finishMs, null)
  assert.equal(bad.event, 'fall')
})

test('each distance has a smooth full-length track and requires its own finish and all gates', () => {
  for (const multiplier of RACE_MULTIPLIERS) {
    const course = getCourse(multiplier)
    assert.equal(course.length, 540 * multiplier)
    assert.equal(course.checkpoints.length, 4 * multiplier)
    assert.deepEqual(course.checkpoints.slice(0, 4), COURSE.checkpoints)
    for (const section of [540, 1080].filter((m) => m < course.length)) {
      for (const sample of [course.centerAt, course.groundAt, course.halfWidthAt]) {
        assert.ok(Math.abs(sample(section - .001) - sample(section + .001)) < .02)
      }
    }
    const racers = Array.from({ length: 4 }, (_, i) => makeRacer(i, 4, 'racing'))
    let tick = 0
    while (racers.some((r) => r.status === 'racing') && tick++ < 65000 * multiplier / STEP_MS) {
      const now = tick * STEP_MS
      for (const r of racers) stepRacer(r, { active: true, receivedAt: now, steer: 0, boost: false, brake: false }, now, now, course)
    }
    assert.ok(racers.every((r) => r.status === 'finished' && r.s === course.length && r.checkpoint === 4 * multiplier))
    assert.ok(racers.every((r) => r.finishMs > 19000 * multiplier))

    const partial = makeRacer(0, 1, 'racing')
    Object.assign(partial, { s: course.length - .01, checkpoint: course.checkpoints.length - 1 })
    stepRacer(partial, null, 0, STEP_MS, course)
    assert.equal(partial.finishMs, null)
    assert.equal(partial.event, 'fall')

    if (multiplier > 1) {
      const pastBase = makeRacer(0, 1, 'racing')
      Object.assign(pastBase, { s: 539.99, checkpoint: 4 })
      stepRacer(pastBase, null, 0, STEP_MS, course)
      assert.ok(pastBase.s > 540)
      assert.equal(pastBase.status, 'racing')
    }
  }
})

test('ties share a rank; stale input neutralizes and brakes; edge fall restores the last gate', () => {
  const a = makeRacer(0, 1, 'racing')
  const b = makeRacer(0, 1, 'racing')
  a.finishMs = b.finishMs = 24001
  rankRacers([{ slot: 0, racer: a }, { slot: 1, racer: b }])
  assert.equal(a.rank, 1)
  assert.equal(b.rank, 1)

  const r = makeRacer(0, 1, 'racing')
  const input = { active: true, receivedAt: 0, steer: 1, boost: false, brake: false }
  for (let i = 0; i < 12; i++) stepRacer(r, input, i * STEP_MS, i * STEP_MS)
  assert.ok(r.x > 0 && r.steer > .7)
  const before = r.speed
  for (let i = 60; i < 125; i++) stepRacer(r, input, i * STEP_MS, i * STEP_MS)
  assert.ok(r.speed < before && r.steer < .01)

  r.s = 130
  r.checkpoint = 1
  r.x = 25
  for (let i = 0; i < 70; i++) stepRacer(r, null, i * STEP_MS, i * STEP_MS)
  assert.equal(r.event, 'respawn')
  assert.ok(r.s >= COURSE.checkpoints[0] && r.s < 125)
})

test('an inside line advances farther at the same speed without skipping gates', () => {
  const inside = makeRacer(0, 1, 'racing')
  const outside = makeRacer(0, 1, 'racing')
  Object.assign(inside, { s: 55, x: -6, speed: 15 })
  Object.assign(outside, { s: 55, x: 6, speed: 15 })
  const input = { active: true, receivedAt: 0, steer: 0, boost: false, brake: false }
  stepRacer(inside, input, 0, STEP_MS)
  stepRacer(outside, input, 0, STEP_MS)
  assert.equal(inside.speed, outside.speed)
  assert.ok(inside.s > outside.s)
  assert.equal(inside.checkpoint, 0)
})

test('authoritative pads and manual charge, jump and landing, and collision slowdown', () => {
  const drive = { active: true, receivedAt: 0, steer: 0, boost: false, brake: false }
  const [pad] = COURSE.boosts
  const paced = makeRacer(0, 1, 'racing')
  Object.assign(paced, { x: pad.x, s: pad.s, speed: 15, boost: 0 })
  stepRacer(paced, drive, 0, STEP_MS)
  assert.equal(paced.event, 'boost')
  assert.equal(paced.boost, 1)
  const previousSpeed = paced.speed
  stepRacer(paced, { ...drive, boost: true }, STEP_MS, 2 * STEP_MS)
  assert.ok(paced.speed > previousSpeed)
  assert.equal(paced.boost, 0)

  const [jump] = COURSE.jumps
  const airborne = makeRacer(0, 1, 'racing')
  Object.assign(airborne, { x: jump.x, s: jump.s - jump.length / 2, speed: 14, checkpoint: 1 })
  stepRacer(airborne, drive, 0, STEP_MS)
  assert.equal(airborne.event, 'jump')
  assert.ok(airborne.height > 0)
  for (let i = 1; i <= 60; i++) stepRacer(airborne, { ...drive, receivedAt: i * STEP_MS }, i * STEP_MS, (i + 1) * STEP_MS)
  assert.equal(airborne.event, 'land')
  assert.equal(airborne.height, 0)

  const [rock] = COURSE.obstacles
  const collided = makeRacer(0, 1, 'racing')
  Object.assign(collided, { x: rock.x, s: rock.s - .05, speed: 14 })
  stepRacer(collided, drive, 0, STEP_MS)
  assert.equal(collided.event, 'collision')
  assert.ok(collided.speed < 8 && collided.immunity > .5)
})

class Peer {
  constructor(url, origin) {
    this.ws = new WebSocket(url, origin ? { origin } : undefined)
    this.items = []
    this.waiters = new Set()
    this.ws.on('message', (data) => {
      const message = JSON.parse(data.toString())
      this.items.push(message)
      for (const wake of this.waiters) wake()
    })
  }
  send(type, rest = {}) { this.ws.send(JSON.stringify({ type, ...rest })) }
  expect(fn, timeout = 1500) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters.delete(poll)
        reject(new Error('No matching message: ' + JSON.stringify(this.items.slice(-2))))
      }, timeout)
      const poll = () => {
        const i = this.items.findIndex(fn)
        if (i < 0) return
        clearTimeout(timer)
        this.waiters.delete(poll)
        const item = this.items[i]
        this.items = this.items.slice(i + 1)
        resolve(item)
      }
      this.waiters.add(poll)
      poll()
    })
  }
  forState(fn, timeout) { return this.expect((m) => m.type === 'state' && fn(m.room), timeout).then((m) => m.room) }
  of(type) { return this.expect((m) => m.type === type) }
}

test('real WS host and phones: lobby errors, countdown, input, finishing, results, rematch and expiry', { timeout: 52_000 }, async (t) => {
  const origin = 'https://unblind.example'
  const { server, close } = createRacingServer({ countdownMs: 180, origins: [origin], capacity: 2 })
  t.after(close)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = `ws://127.0.0.1:${server.address().port}/race`
  const health = await fetch(`http://127.0.0.1:${server.address().port}/health`).then((response) => response.json())
  assert.equal(health.protocol, 1)
  assert.equal(health.ok, true)
  assert.equal(health.service, 'bible-racing')
  assert.equal(health.capacity, 2)
  assert.ok(health.maxRooms >= 1)
  assert.equal(health.activeRooms, 0)
  assert.equal(health.activeClients, 0)
  assert.equal(health.tick.samples, 0)
  assert.equal(typeof health.tick.stepP95Ms, 'number')
  const rejected = new WebSocket(url, { origin: 'https://different.example' })
  const [err] = await once(rejected, 'error')
  assert.match(err.message, /403/)
  const open = async () => {
    const peer = new Peer(url, origin)
    await once(peer.ws, 'open')
    return peer
  }
  const [host, one, two, extra] = await Promise.all(Array.from({ length: 4 }, open))
  host.send('create')
  const { code, token: hostToken } = await host.of('session')
  assert.match(code, /^[A-Z2-9]{6}$/)
  const defaultRoom = await host.forState((r) => r.phase === 'lobby')
  assert.deepEqual([defaultRoom.multiplier, defaultRoom.mapId, defaultRoom.courseLength], [1, 'ararat', 540])
  host.send('start')
  assert.equal((await host.of('error')).code, 'need-players')
  one.send('join', { code: '------', name: '다윗' })
  assert.equal((await one.of('error')).code, 'invalid-code')
  one.send('join', { code, name: '다윗' })
  const oneSession = await one.of('session')
  assert.notEqual(oneSession.token, hostToken)
  two.send('join', { code, name: '다윗' })
  assert.equal((await two.of('error')).code, 'name-taken')
  two.send('join', { code, name: '룻 선수' })
  const twoSession = await two.of('session')
  extra.send('join', { code, name: '세 번째' })
  assert.equal((await extra.of('error')).code, 'room-full')
  host.send('start')
  assert.equal((await host.of('error')).code, 'not-ready')
  one.send('start')
  assert.equal((await one.of('error')).code, 'forbidden')
  one.send('ready', { ready: true })
  two.send('ready', { ready: true })
  await host.forState((r) => r.players.length === 2 && r.players.every((p) => p.ready))
  host.send('start')
  await host.forState((r) => r.phase === 'countdown')
  await host.forState((r) => r.phase === 'racing')

  let seq1 = 0
  let seq2 = 0
  let resumed
  const base = performance.now()
  const sendInterval = setInterval(() => {
    const time = performance.now() - base
    const peer = resumed ?? one
    if (peer.ws.readyState === WebSocket.OPEN) peer.send('input', {
      seq: ++seq1, steer: time < 700 ? .5 : time < 1200 ? -.5 : 0, boost: time < 200,
      brake: false, active: true, clientMs: time,
    })
    if (two.ws.readyState === WebSocket.OPEN) two.send('input', {
      seq: ++seq2, steer: 0, boost: false, brake: false, active: true, clientMs: time,
    })
  }, 65)
  t.after(() => clearInterval(sendInterval))
  const steer = await host.forState((r) => r.players.find((p) => p.id === oneSession.playerId)?.steer > .25)
  assert.ok(steer.players.some((p) => p.s > 0))
  // Host snapshots carry the whole field; phone snapshots carry only the owner
  // plus totalRacers/leadS so a 50-player room stays tiny on 50 phones.
  assert.equal(steer.players.length, 2)
  const slim = await one.forState((r) => r.phase === 'racing' && r.totalRacers === 2 && r.leadS > 0)
  assert.equal(slim.players.length, 1)
  assert.equal(slim.players[0].id, oneSession.playerId)
  assert.equal(typeof slim.players[0].boost, 'number')
  assert.equal(slim.players[0].ready, true)
  const newPeer = await open()
  newPeer.send('resume', { code, token: oneSession.token })
  assert.equal((await newPeer.of('session')).playerId, oneSession.playerId)
  assert.equal((await one.of('closed')).reason, 'replaced')
  seq1 = 0
  resumed = newPeer
  assert.notEqual(twoSession.playerId, oneSession.playerId)

  const results = await host.forState((r) => r.phase === 'results', 42_000)
  clearInterval(sendInterval)
  assert.equal(results.players.length, 2)
  assert.ok(results.players.every((p) => p.status === 'finished' && p.finishMs && p.checkpoint === COURSE.checkpoints.length))
  host.send('rematch')
  const next = await host.forState((r) => r.phase === 'lobby' && r.round === 2)
  assert.ok(next.players.every((p) => !p.ready && p.finishMs === null))
  host.send('close')
  assert.equal((await newPeer.of('closed')).reason, 'host-closed')
  extra.send('join', { code, name: '세 번째' })
  assert.equal((await extra.of('error')).code, 'room-expired')
})

test('WS validates room options, publishes the selected extended course, and preserves it on rematch', { timeout: 6500 }, async (t) => {
  const service = createRacingServer({ countdownMs: 120, raceMs: 220 })
  t.after(service.close)
  service.server.listen(0, '127.0.0.1')
  await once(service.server, 'listening')
  const url = `ws://127.0.0.1:${service.server.address().port}/race`
  const open = async () => {
    const p = new Peer(url)
    await once(p.ws, 'open')
    return p
  }
  const [host, player1, player2, anotherHost] = await Promise.all([open(), open(), open(), open()])
  for (const bad of [{ multiplier: 4 }, { multiplier: '2' }, { multiplier: null }, { mapId: 'unknown' }, { mapId: ['ararat'] }, { courseLength: 250 }]) {
    host.send('create', bad)
    assert.equal((await host.of('error')).code, 'course-invalid')
  }
  anotherHost.send('create', { multiplier: 2, mapId: 'red-sea' })
  const room2 = await anotherHost.forState((r) => r.phase === 'lobby')
  assert.deepEqual([room2.multiplier, room2.mapId, room2.courseLength], [2, 'red-sea', 1080])

  host.send('create', { multiplier: 3, mapId: 'sinai' })
  const { code } = await host.of('session')
  const selected = [3, 'sinai', 1620]
  const details = (r) => [r.multiplier, r.mapId, r.courseLength]
  assert.deepEqual(details(await host.forState((r) => r.phase === 'lobby')), selected)
  player1.send('join', { code, name: '은혜' })
  player2.send('join', { code, name: '새싹' })
  await Promise.all([player1.of('session'), player2.of('session')])
  assert.deepEqual(details(await player2.forState((r) => r.phase === 'lobby')), selected)
  player1.send('ready', { ready: true })
  player2.send('ready', { ready: true })
  await host.forState((r) => r.players.length === 2 && r.players.every((p) => p.ready))
  host.send('start')
  const countdown = await host.forState((r) => r.phase === 'countdown')
  assert.equal(countdown.endsAt - countdown.startsAt, 660)
  const results = await host.forState((r) => r.phase === 'results')
  assert.deepEqual(details(results), selected)
  host.send('rematch')
  const next = await host.forState((r) => r.phase === 'lobby' && r.round === 2)
  assert.deepEqual(details(next), selected)
})

test('countdown cancels on loss; a nonreturning player is DNF; lost host invalidates room', { timeout: 7000 }, async (t) => {
  const service = createRacingServer({ countdownMs: 170, raceMs: 1000, playerGraceMs: 160, hostGraceMs: 280 })
  t.after(service.close)
  service.server.listen(0, '127.0.0.1')
  await once(service.server, 'listening')
  const url = `ws://127.0.0.1:${service.server.address().port}/race`
  const open = async () => {
    const peer = new Peer(url)
    await once(peer.ws, 'open')
    return peer
  }
  const [host, a, dropped] = await Promise.all([open(), open(), open()])
  host.send('create')
  const { code } = await host.of('session')
  a.send('join', { code, name: '아론' })
  dropped.send('join', { code, name: '수산나' })
  await a.of('session')
  const s = await dropped.of('session')
  a.send('ready', { ready: true })
  dropped.send('ready', { ready: true })
  await host.forState((r) => r.players.length === 2 && r.players.every((p) => p.ready))
  host.send('start')
  await host.forState((r) => r.phase === 'countdown')
  dropped.ws.terminate()
  await host.forState((r) => r.phase === 'lobby' && r.players.some((p) => !p.connected))
  const b = await open()
  b.send('resume', { code, token: s.token })
  assert.equal((await b.of('session')).playerId, s.playerId)
  b.send('ready', { ready: true })
  await host.forState((r) => r.players.length === 2 && r.players.every((p) => p.ready))
  host.send('start')
  await host.forState((r) => r.phase === 'racing')
  b.ws.terminate()
  const results = await host.forState((r) => r.phase === 'results')
  assert.equal(results.players.find((p) => p.id === s.playerId)?.status, 'dnf')
  assert.ok(results.players.every((p) => p.finishMs === null))
  host.ws.terminate()
  const closed = await a.of('closed')
  assert.equal(closed.reason, 'host-timeout')
})

test('party capacity defaults to 16, grows to 50, and turns the next phone away', { timeout: 20_000 }, async (t) => {
  const origin = 'https://unblind.example'
  const start = async (options) => {
    const service = createRacingServer({ origins: [origin], countdownMs: 80, raceMs: 500, ...options })
    t.after(service.close)
    service.server.listen(0, '127.0.0.1')
    await once(service.server, 'listening')
    const url = `ws://127.0.0.1:${service.server.address().port}/race`
    const open = async () => { const peer = new Peer(url, origin); await once(peer.ws, 'open'); return peer }
    return { open }
  }
  // Default: 16 players fit and the 17th hears room-full.
  {
    const { open } = await start({})
    const host = await open()
    host.send('create')
    const { code } = await host.of('session')
    const lobby = await host.forState((r) => r.phase === 'lobby')
    assert.equal(lobby.capacity, 16)
    for (let i = 1; i <= 16; i++) {
      const phone = await open()
      phone.send('join', { code, name: `선수${String(i).padStart(2, '0')}` })
      const session = await phone.of('session')
      assert.ok(session.playerId)
    }
    const full = await host.forState((r) => r.players.length === 16)
    assert.equal(new Set(full.players.map((p) => p.slot)).size, 16)
    const extra = await open()
    extra.send('join', { code, name: '열일곱번째' })
    assert.equal((await extra.of('error')).code, 'room-full')
    host.send('close')
  }
  // Options capacity is clamped to 50; all 50 phones join from the same IP in
  // one burst without rate-limiting, get unique slots, and the 51st is refused.
  {
    const { open } = await start({ capacity: 999 })
    const host = await open()
    host.send('create')
    const { code } = await host.of('session')
    const lobby = await host.forState((r) => r.phase === 'lobby')
    assert.equal(lobby.capacity, 50)
    const phones = []
    for (let i = 1; i <= 50; i++) {
      const phone = await open()
      phone.send('join', { code, name: `주자${String(i).padStart(2, '0')}` })
      const session = await phone.of('session')
      assert.ok(session.playerId)
      phones.push(phone)
    }
    const full = await host.forState((r) => r.players.length === 50)
    assert.equal(new Set(full.players.map((p) => p.slot)).size, 50)
    assert.equal(new Set(full.players.map((p) => p.id)).size, 50)
    assert.deepEqual(phones.map((p) => p.items.filter((m) => m.type === 'error').length), Array(50).fill(0))
    const extra = await open()
    extra.send('join', { code, name: '쉰한번째' })
    assert.equal((await extra.of('error')).code, 'room-full')
    host.send('close')
  }
})

test('📍 여기! 핑: 경기 중만 허용, 5초 서버 쿨다운, 2.5초 만료, 폰 슬림 스냅숏 ahead/behind', { timeout: 30_000 }, async (t) => {
  const origin = 'https://unblind.example'
  const service = createRacingServer({ origins: [origin], countdownMs: 180, raceMs: 13_000, capacity: 4 })
  t.after(service.close)
  service.server.listen(0, '127.0.0.1')
  await once(service.server, 'listening')
  const url = `ws://127.0.0.1:${service.server.address().port}/race`
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const open = async () => { const peer = new Peer(url, origin); await once(peer.ws, 'open'); return peer }
  const [host, a, b, c, stranger] = await Promise.all([open(), open(), open(), open(), open()])

  // A ping with no session is refused; the host cannot send one either.
  stranger.send('ping')
  assert.equal((await stranger.of('error')).code, 'forbidden')
  host.send('create')
  const { code } = await host.of('session')
  a.send('join', { code, name: '민지' })
  b.send('join', { code, name: '지훈' })
  c.send('join', { code, name: '청년07' })
  const aSession = await a.of('session')
  await Promise.all([b.of('session'), c.of('session')])
  a.send('ready', { ready: true })
  b.send('ready', { ready: true })
  c.send('ready', { ready: true })
  await host.forState((r) => r.players.length === 3 && r.players.every((p) => p.ready))

  // Lobby: ping is unavailable (error, not a disconnect).
  a.send('ping')
  assert.equal((await a.of('error')).code, 'ping-unavailable')
  host.send('ping')
  assert.equal((await host.of('error')).code, 'forbidden')

  host.send('start')
  await host.forState((r) => r.phase === 'countdown')
  a.send('ping')
  assert.equal((await a.of('error')).code, 'ping-unavailable')
  await host.forState((r) => r.phase === 'racing')
  const clean = await host.forState((r) => r.phase === 'racing')
  assert.equal(clean.activePings, undefined)

  // Phone slim snapshot: own racer only + single ahead/behind + pingReadyAt.
  const slim = await a.forState((r) => r.phase === 'racing' && r.totalRacers === 3 && r.players.length === 1 && 'ahead' in r && 'behind' in r)
  assert.equal(slim.players.length, 1)
  assert.equal(slim.players[0].id, aSession.playerId)
  assert.equal(slim.players[0].pingReadyAt, 0)
  assert.equal(slim.ahead, null) // grid leader has nobody ahead
  assert.equal(slim.behind?.rank, 2)
  assert.ok(slim.behind.gapMeters >= 0)
  assert.ok(slim.leadGapMeters >= 0 && typeof slim.leadGapMeters === 'number')
  assert.ok(JSON.stringify(slim).length < 1600, `phone snapshot too large: ${JSON.stringify(slim).length}`)

  // First ping: host sees it immediately for 2.5 s, the phone gets the 5 s cooldown.
  const sentAt = performance.now()
  a.send('ping')
  const pinged = await host.forState((r) => r.phase === 'racing' && r.activePings?.length === 1, 1500)
  assert.equal(pinged.activePings[0].id, aSession.playerId)
  const ttl = pinged.activePings[0].expiresAt - pinged.serverMs
  assert.ok(ttl > 2000 && ttl <= 2500, `ttl ${ttl}`)
  const firstExpiresAt = pinged.activePings[0].expiresAt
  const cooled = await a.forState((r) => r.players[0].pingReadyAt > r.serverMs + 3500, 1500)
  assert.ok(cooled.players[0].pingReadyAt - cooled.serverMs <= 5000)

  // Spamming during the cooldown is silently ignored: same expiry, no duplicate,
  // and the socket stays open (still receives snapshots).
  a.send('ping')
  a.send('ping')
  const still = await host.forState((r) => r.phase === 'racing' && r.activePings?.length === 1, 1500)
  assert.equal(still.activePings.length, 1)
  assert.equal(still.activePings[0].expiresAt, firstExpiresAt)
  assert.equal(a.ws.readyState, WebSocket.OPEN)

  // The ping disappears from host snapshots after ~2.5 s.
  const expired = await host.forState((r) => r.phase === 'racing' && !(r.activePings?.length), 4000)
  assert.equal(expired.activePings, undefined)
  assert.ok(performance.now() - sentAt >= 2300, 'ping must last its full 2.5 s')

  // Still inside the 5 s cooldown: a new ping is ignored (no activePings).
  a.send('ping')
  await sleep(300)
  const ignored = await host.forState((r) => r.phase === 'racing', 1000)
  assert.equal(ignored.activePings?.length ?? 0, 0)

  // After 5 s the same racer may ping again; the new expiry is later.
  await sleep(Math.max(0, 5250 - (performance.now() - sentAt)))
  a.send('ping')
  const again = await host.forState((r) => r.phase === 'racing' && r.activePings?.length === 1, 2000)
  assert.equal(again.activePings[0].id, aSession.playerId)
  assert.ok(again.activePings[0].expiresAt > firstExpiresAt)

  // Once the race is over (results), ping is unavailable again.
  await host.forState((r) => r.phase === 'results', 15_000)
  a.send('ping')
  assert.equal((await a.of('error')).code, 'ping-unavailable')
  host.send('close')
})

test('same-IP join attempts are rate-limited after the admission budget while resume keeps its own bucket', { timeout: 20_000 }, async (t) => {
  const origin = 'https://unblind.example'
  const service = createRacingServer({ origins: [origin], countdownMs: 80, raceMs: 500, capacity: 50 })
  t.after(service.close)
  service.server.listen(0, '127.0.0.1')
  await once(service.server, 'listening')
  const url = `ws://127.0.0.1:${service.server.address().port}/race`
  const open = async () => { const peer = new Peer(url, origin); await once(peer.ws, 'open'); return peer }
  const host = await open()
  host.send('create')
  const { code } = await host.of('session')
  assert.match(code, /^[A-Z2-9]{6}$/)
  const joined = await open()
  joined.send('join', { code, name: '먼저온사람' })
  const session = await joined.of('session')
  // 120 join/create attempts per 20 s per IP: create + valid join used 2, so
  // 120 invalid-code attempts exhaust the remaining 118 and 2 are refused.
  const probes = await Promise.all([open(), open(), open()])
  for (let i = 0; i < 40; i++) for (const probe of probes) probe.send('join', { code: '------', name: `난입${i}` })
  const codes = []
  for (const probe of probes) {
    for (let i = 0; i < 40; i++) codes.push((await probe.of('error', 3000)).code)
  }
  // Ordering between sockets is not guaranteed, so check the outcome counts.
  assert.equal(codes.length, 120)
  assert.ok(codes.includes('invalid-code'))
  assert.ok(codes.includes('rate-limited'))
  assert.ok(codes.filter((c) => c === 'rate-limited').length >= 1)
  assert.ok(codes.filter((c) => c === 'rate-limited').length <= 4)
  // A reconnect (resume) from the same IP still succeeds — its bucket is separate.
  const back = await open()
  back.send('resume', { code, token: session.token })
  assert.equal((await back.of('session')).playerId, session.playerId)
  host.send('close')
})
