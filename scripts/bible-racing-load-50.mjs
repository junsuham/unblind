// 50-player Bible Racing load test against the real server over real WebSockets.
//
// Runs the production server (`server/bible-racing/server.mjs`) as a separate
// child process with production-like settings, then drives N real phone clients
// plus a host from this machine (all through 127.0.0.1, i.e. one NAT IP like a
// church Wi-Fi): simultaneous join burst -> ready -> countdown -> 60 Hz race with
// 20 Hz phone input, mid-race disconnects + resumes, one intentional leave,
// malformed-message probes -> results -> rematch -> close.
//
// Usage: node scripts/bible-racing-load-50.mjs [--players=50] [--rooms=1]
//        [--drop=3] [--leave=1] [--out=/path/result.json]
import { spawn, execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { createServer as createNetServer } from 'node:net'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { performance } from 'node:perf_hooks'
import { WebSocket } from 'ws'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const [key, ...rest] = arg.replace(/^--/, '').split('=')
  return [key, rest.length ? rest.join('=') : '1']
}))
const playersPerRoom = Number(args.players ?? 50)
const roomCount = Number(args.rooms ?? 1)
const dropCount = Math.min(Number(args.drop ?? Math.min(3, playersPerRoom - 2)), playersPerRoom - 2)
const leaveCount = Math.min(Number(args.leave ?? 1), Math.max(0, playersPerRoom - dropCount - 1))
const origin = 'https://unbd.vercel.app'
const countdownMs = 1500

const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms))
const pingStoppers = []
const percentile = (sorted, ratio) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(ratio * (sorted.length - 1)))] : null
const round = (value, places = 2) => value == null ? null : Math.round(value * 10 ** places) / 10 ** places

function freePort() {
  return new Promise((resolvePort, reject) => {
    const probe = createNetServer()
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close(() => resolvePort(port))
    })
  })
}

function childRssMb(pid) {
  try {
    const status = readFileSync(`/proc/${pid}/status`, 'utf8')
    const match = status.match(/VmRSS:\s+(\d+)\s+kB/)
    if (match) return Number(match[1]) / 1024
  } catch { /* not Linux or process gone */ }
  try {
    const kb = Number(execFileSync('ps', ['-o', 'rss=', '-p', String(pid)], { encoding: 'utf8' }).trim())
    if (Number.isFinite(kb)) return kb / 1024
  } catch { /* unavailable */ }
  return null
}

function childCpuSeconds(pid) {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8')
    const rest = stat.slice(stat.lastIndexOf(')') + 2).split(' ')
    // Fields after ") ": [0]=state ... [11]=utime, [12]=stime (1-based fields 14/15).
    return (Number(rest[11]) + Number(rest[12])) / 100
  } catch { return null }
}

class Peer {
  constructor(url, label, role, shared) {
    this.url = url
    this.label = label
    this.role = role
    this.shared = shared
    this.items = []
    this.waiters = new Set()
    this.state = null
    this.bytes = 0
    this.frames = 0
    this.maxFrame = 0
    this.wsErrors = []
    this.ws = null
    this.connect()
  }
  connect() {
    const ws = new WebSocket(this.url, { origin })
    this.ws = ws
    ws.on('message', (data) => {
      const size = typeof data === 'string' ? Buffer.byteLength(data) : data.byteLength
      this.bytes += size
      this.frames++
      if (size > this.maxFrame) this.maxFrame = size
      if (this.shared.measuring) {
        const second = Math.floor((performance.now() - this.shared.measuredAt) / 1000)
        this.shared.buckets.set(second, (this.shared.buckets.get(second) ?? 0) + size)
        this.shared.bytes += size
        this.shared.frames++
        if (this.role === 'host') this.shared.hostBytes += size
        else { this.shared.phoneBytes += size; this.shared.phoneFrames++ }
      }
      let message
      try { message = JSON.parse(data.toString()) } catch { return }
      if (message.type === 'state') {
        this.state = message.room
        if (this.role === 'phone' && message.room.players?.length === 1) this.ownStatus = message.room.players[0].status
        if (this.shared.measuring && message.room.phase === 'racing') {
          if (this.role === 'host') {
            const pings = message.room.activePings?.length ?? 0
            if (pings) {
              this.shared.hostPingFrames++
              if (pings > this.shared.maxActivePings) this.shared.maxActivePings = pings
            }
          } else if ('ahead' in message.room && 'behind' in message.room) {
            this.shared.phoneNeighborFrames++
          }
        }
      } else {
        this.items.push(message)
        if (message.type === 'error' && message.code === 'ping-unavailable') this.shared.pingErrors++
      }
      for (const wake of [...this.waiters]) wake()
    })
    ws.on('error', (error) => this.wsErrors.push(String(error.message ?? error)))
    return this
  }
  opened() {
    const ws = this.ws
    if (ws.readyState === WebSocket.OPEN) return Promise.resolve()
    return new Promise((resolveOpen, reject) => {
      const timer = setTimeout(() => reject(new Error(`${this.label} open timeout`)), 15_000)
      ws.once('open', () => { clearTimeout(timer); resolveOpen() })
      ws.once('error', (error) => { clearTimeout(timer); reject(error) })
    })
  }
  send(message, { binary = false } = {}) {
    if (this.ws.readyState !== WebSocket.OPEN) return false
    this.ws.send(binary ? message : JSON.stringify(message))
    return true
  }
  expect(fn, timeout = 10_000) {
    return new Promise((resolveExpect, reject) => {
      const timer = setTimeout(() => {
        this.waiters.delete(poll)
        reject(new Error(`${this.label}: no matching message (last ${JSON.stringify(this.items.slice(-2))})`))
      }, timeout)
      const poll = () => {
        const index = this.items.findIndex(fn)
        if (index < 0) return
        clearTimeout(timer)
        this.waiters.delete(poll)
        resolveExpect(this.items.splice(index, 1)[0])
      }
      this.waiters.add(poll)
      poll()
    })
  }
  of(type, timeout) { return this.expect((message) => message.type === type, timeout) }
  forState(fn, timeout = 10_000) {
    return new Promise((resolveState, reject) => {
      const timer = setTimeout(() => {
        this.waiters.delete(check)
        reject(new Error(`${this.label}: state timeout (phase ${this.state?.phase}, players ${this.state?.players?.length})`))
      }, timeout)
      const check = () => {
        if (!this.state || !fn(this.state)) return
        clearTimeout(timer)
        this.waiters.delete(check)
        resolveState(this.state)
      }
      this.waiters.add(check)
      check()
    })
  }
}

async function main() {
  const port = await freePort()
  const url = `ws://127.0.0.1:${port}/race`
  const healthUrl = `http://127.0.0.1:${port}/health`
  const child = spawn(process.execPath, ['server/bible-racing/server.mjs'], {
    cwd: root,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      RACING_ALLOWED_ORIGINS: origin,
      RACING_CAPACITY: String(playersPerRoom),
      RACING_MAX_ROOMS: String(Math.max(10, roomCount)),
      RACING_PORT: String(port),
      RACING_TRUST_PROXY: '0',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let stdout = ''
  let stderr = ''
  child.stdout.on('data', (chunk) => { stdout += chunk })
  child.stderr.on('data', (chunk) => { stderr += chunk })
  const failures = []
  const check = (condition, message) => { if (!condition) failures.push(message) }
  let monitor = null

  try {
    // Wait until the server is listening.
    let health = null
    for (let attempt = 0; attempt < 100 && !health; attempt++) {
      try {
        const response = await fetch(healthUrl)
        if (response.ok) health = await response.json()
      } catch { await sleep(100) }
    }
    if (!health) throw new Error(`server did not start: ${stderr || stdout}`)
    const baselineRss = childRssMb(child.pid)

    const shared = { measuring: false, measuredAt: 0, buckets: new Map(), bytes: 0, frames: 0, phoneBytes: 0, phoneFrames: 0, hostBytes: 0, cpuStart: null, cpuEnd: null,
      pingsSent: 0, pingErrors: 0, hostPingFrames: 0, maxActivePings: 0, phoneNeighborFrames: 0 }
    const rooms = []
    const raceStartAt = { value: 0 }
    const raceEndAt = { value: 0 }
    let racingRooms = 0
    const raceMs = 65_000

    // Sample server memory + /health while the load runs.
    const rssSamples = []
    monitor = setInterval(async () => {
      const rss = childRssMb(child.pid)
      if (rss != null) rssSamples.push({ at: performance.now(), rss })
      try { await fetch(healthUrl) } catch { /* server busy or closing */ }
    }, 400)
    monitor.unref?.()

    async function runRoom(index) {
      const host = new Peer(url, `host-${index}`, 'host', shared)
      await host.opened()
      host.send({ type: 'create', multiplier: 1, mapId: 'ararat' })
      const hostSession = await host.of('session')
      const code = hostSession.code
      const lobbyRss = childRssMb(child.pid)

      // 1. Same-IP join burst: open every phone and join as fast as possible.
      const burstStart = performance.now()
      const joins = await Promise.all(Array.from({ length: playersPerRoom }, async (_, i) => {
        const phone = new Peer(url, `p${index}-${i}`, 'phone', shared)
        await phone.opened()
        const sentAt = performance.now()
        phone.send({ type: 'join', code, name: `참가자${String(index * 100 + i + 1).padStart(3, '0')}` })
        const reply = await phone.expect((message) => message.type === 'session' || message.type === 'error', 15_000)
        return { phone, index: i, reply, latencyMs: performance.now() - sentAt }
      }))
      const burstMs = performance.now() - burstStart
      const errorCounts = {}
      const joined = []
      for (const entry of joins) {
        if (entry.reply.type === 'error') errorCounts[entry.reply.code] = (errorCounts[entry.reply.code] ?? 0) + 1
        else joined.push({ ...entry, token: entry.reply.token, playerId: entry.reply.playerId })
      }
      const joinLatencies = joins.map((entry) => entry.latencyMs).sort((a, b) => a - b)
      const room = {
        index, code, host, hostSession, phones: joined, join: {
          requested: playersPerRoom, joined: joined.length, errors: errorCounts,
          rateLimited: errorCounts['rate-limited'] ?? 0,
          burstMs: round(burstMs), latencyP50Ms: round(percentile(joinLatencies, .5)),
          latencyP95Ms: round(percentile(joinLatencies, .95)), latencyMaxMs: round(joinLatencies.at(-1)),
        },
        lobbyRssMb: round(lobbyRss), events: {},
      }
      rooms.push(room)
      check(joined.length === playersPerRoom, `room ${index}: joined ${joined.length}/${playersPerRoom} (${JSON.stringify(errorCounts)})`)
      check((errorCounts['rate-limited'] ?? 0) === 0, `room ${index}: rate-limited joins = ${errorCounts['rate-limited'] ?? 0}`)
      const tokens = new Set(joined.map((entry) => entry.token))
      check(tokens.size === joined.length, `room ${index}: duplicate session tokens`)
      check(hostSession.token && !tokens.has(hostSession.token), `room ${index}: host token collides with a player token`)

      // 2. Every phone marks ready; host must see all N with unique slots.
      for (const entry of joined) entry.phone.send({ type: 'ready', ready: true })
      const lobby = await host.forState((state) => state.phase === 'lobby' && state.players.length === playersPerRoom && state.players.every((p) => p.ready), 15_000)
      const slots = new Set(lobby.players.map((p) => p.slot))
      const ids = new Set(lobby.players.map((p) => p.id))
      check(slots.size === playersPerRoom, `room ${index}: unique slots ${slots.size}/${playersPerRoom}`)
      check(ids.size === playersPerRoom, `room ${index}: unique player ids ${ids.size}/${playersPerRoom}`)
      check(lobby.capacity === playersPerRoom || playersPerRoom < lobby.capacity, `room ${index}: capacity ${lobby.capacity}`)
      const samplePhone = await joined[0].phone.forState((state) => state.phase === 'lobby' && state.players.length === 1 && state.totalRacers === playersPerRoom)
      check(samplePhone.players[0].id === joined[0].playerId, `room ${index}: phone snapshot is not the owner's racer`)
      check(samplePhone.leadS === 0, `room ${index}: lobby leadS should be 0`)

      // 3. Start: countdown -> racing.
      host.send({ type: 'start' })
      host.send({ type: 'rematch' }) // ignored while countdown: must answer room-busy, not crash
      const busy = await host.of('error')
      check(busy.code === 'room-busy', `room ${index}: rematch during countdown -> ${busy.code}`)
      await host.forState((state) => state.phase === 'racing', countdownMs + 8000)
      if (!shared.measuring) {
        shared.measuring = true
        shared.measuredAt = performance.now()
        shared.cpuStart = childCpuSeconds(child.pid)
        raceStartAt.value = shared.measuredAt
      }
      racingRooms++

      // 4. Input loop: 20 Hz steer/boost/brake per phone (matches phone controller).
      const seq = joined.map(() => 0)
      const inputs = { sent: 0 }
      const timers = joined.map((entry, i) => setInterval(() => {
        const phone = entry.phone
        if (phone.ws.readyState !== WebSocket.OPEN) return
        const t = performance.now() - shared.measuredAt
        const steer = Math.sin(t / 1200 + i * 0.7) * 0.22
        const freshBoost = Math.floor(t / 3600 + i * 0.5) !== Math.floor((t - 50) / 3600 + i * 0.5)
        phone.send({ type: 'input', seq: ++seq[i], steer, boost: freshBoost, brake: false, active: true, clientMs: t })
        inputs.sent++
      }, 50))
      room.inputs = inputs

      // 5. Robustness probes from phone 0: binary frame + malformed JSON must not break the room.
      joined[0].phone.send(Buffer.from([1, 2, 3]), { binary: true })
      joined[0].phone.send('{not-json')
      const badBinary = await joined[0].phone.of('error')
      const badJson = await joined[0].phone.of('error')
      check(badBinary.code === 'bad-message' && badJson.code === 'bad-message', `room ${index}: malformed probes -> ${badBinary.code}/${badJson.code}`)

      // 5b. Real "📍 여기!" ping traffic: every racing phone pings every 5.4 s
      // (just past the server's 5 s cooldown), staggered by 100 ms so the
      // 50-phone burst becomes ~10 pings/s spread evenly across the race.
      const pings = { sent: 0 }
      room.pings = pings
      const pingTimers = joined.map((entry, i) => {
        let interval = null
        const fire = () => {
          if (entry.phone.ws.readyState !== WebSocket.OPEN) return
          if (entry.phone.ownStatus && entry.phone.ownStatus !== 'racing') return
          entry.phone.send({ type: 'ping' })
          pings.sent++
          shared.pingsSent++
        }
        const start = setTimeout(() => {
          fire()
          interval = setInterval(fire, 5400)
        }, 400 + i * 100)
        return () => { clearTimeout(start); if (interval) clearInterval(interval) }
      })
      const stopPings = () => { for (const stop of pingTimers) stop() }
      pingStoppers.push(stopPings)
      // Observe the first host ping snapshot once before continuing.
      await host.forState((state) => state.phase === 'racing' && (state.activePings?.length ?? 0) >= 1, 4000)
      check(shared.maxActivePings <= 8, `room ${index}: activePings exceeded cap (${shared.maxActivePings})`)

      // 6. Mid-race disconnects and resumes (within the 20 s player grace).
      const droppers = joined.slice(1, 1 + dropCount)
      await sleep(6000)
      droppers.forEach((entry) => entry.phone.ws.terminate())
      await host.forState((state) => state.players.some((p) => !p.connected), 4000)
      await sleep(1200)
      const resumeResults = await Promise.all(droppers.map(async (entry) => {
        const sentAt = performance.now()
        const phone = entry.phone.connect()
        await phone.opened()
        phone.send({ type: 'resume', code, token: entry.token })
        const reply = await phone.expect((message) => message.type === 'session' || message.type === 'error', 8000)
        return { ok: reply.type === 'session' && reply.playerId === entry.playerId, code: reply.type === 'error' ? reply.code : null, latencyMs: performance.now() - sentAt }
      }))
      const resumeLatencies = resumeResults.map((r) => r.latencyMs).sort((a, b) => a - b)
      await host.forState((state) => state.players.filter((p) => p.connected).length >= playersPerRoom - leaveCount, 5000)
      room.events.resume = {
        attempted: droppers.length, succeeded: resumeResults.filter((r) => r.ok).length,
        errors: resumeResults.filter((r) => !r.ok).map((r) => r.code),
        latencyP50Ms: round(percentile(resumeLatencies, .5)), latencyMaxMs: round(resumeLatencies.at(-1)),
      }
      check(room.events.resume.succeeded === dropCount, `room ${index}: resume ${room.events.resume.succeeded}/${dropCount} ${JSON.stringify(resumeResults)}`)

      // 7. One phone leaves on purpose; the room must record it as 'left', not finish it.
      const leavers = joined.slice(1 + dropCount, 1 + dropCount + leaveCount)
      await sleep(1500)
      const leftReasons = []
      await Promise.all(leavers.map(async (entry) => {
        entry.phone.send({ type: 'leave' })
        const closed = await entry.phone.of('closed', 5000)
        leftReasons.push(closed.reason)
        const timerIndex = joined.indexOf(entry)
        clearInterval(timers[timerIndex])
      }))
      room.events.leave = { count: leaveCount, reasons: leftReasons }
      if (leaveCount) check(leftReasons.every((reason) => reason === 'left'), `room ${index}: leave reasons ${leftReasons}`)

      // 8. Wait for results.
      const results = await host.forState((state) => state.phase === 'results', raceMs + 30_000)
      for (const timer of timers) clearInterval(timer)
      stopPings()
      racingRooms--
      if (racingRooms === 0) {
        shared.measuring = false
        if (!raceEndAt.value) {
          raceEndAt.value = performance.now()
          shared.cpuEnd = childCpuSeconds(child.pid)
        }
      }
      const statusCounts = {}
      for (const p of results.players) statusCounts[p.status] = (statusCounts[p.status] ?? 0) + 1
      const finished = results.players.filter((p) => p.status === 'finished')
      const uniqueIds = new Set(results.players.map((p) => p.id))
      const uniqueSlots = new Set(results.players.map((p) => p.slot))
      check(results.players.length === playersPerRoom, `room ${index}: results players ${results.players.length}/${playersPerRoom}`)
      check(uniqueIds.size === playersPerRoom && uniqueSlots.size === playersPerRoom, `room ${index}: duplicate id/slot in results`)
      check(finished.length + (statusCounts.dnf ?? 0) + (statusCounts.left ?? 0) === playersPerRoom, `room ${index}: status sum mismatch ${JSON.stringify(statusCounts)}`)
      check(finished.every((p) => Number.isFinite(p.finishMs) && p.finishMs > 0 && p.checkpoint === 4), `room ${index}: invalid finisher ${JSON.stringify(finished.find((p) => !(Number.isFinite(p.finishMs) && p.finishMs > 0 && p.checkpoint === 4)))}`)
      check(leftReasons.every(() => results.players.some((p) => p.status === 'left')) || leaveCount === 0, `room ${index}: leaves not recorded as left`)
      check(droppers.every((entry) => {
        const p = results.players.find((racer) => racer.id === entry.playerId)
        return p && p.status === 'finished'
      }), `room ${index}: a resumed phone did not finish`)
      const finishTimes = finished.map((p) => p.finishMs).sort((a, b) => a - b)
      room.results = {
        phase: results.phase, statusCounts, finished: finished.length,
        noFinishMs: finished.filter((p) => !p.finishMs).length,
        finishMinMs: finishTimes[0] ?? null, finishMedianMs: finishTimes[Math.floor(finishTimes.length / 2)] ?? null,
        finishMaxMs: finishTimes.at(-1) ?? null,
        uniqueIds: uniqueIds.size, uniqueSlots: uniqueSlots.size,
      }
      const resultPhone = await joined[0].phone.forState((state) => state.phase === 'results', 5000)
      check(resultPhone.players.length === 1 && resultPhone.totalRacers === playersPerRoom - leaveCount, `room ${index}: results phone summary ${resultPhone.totalRacers}`)

      // 9. Rematch: back to lobby, round 2, reset racers, disconnected leaver dropped.
      host.send({ type: 'rematch' })
      const rematch = await host.forState((state) => state.phase === 'lobby' && state.round === 2, 5000)
      check(rematch.players.length === playersPerRoom - leaveCount, `room ${index}: rematch players ${rematch.players.length}/${playersPerRoom - leaveCount}`)
      check(rematch.players.every((p) => !p.ready && p.finishMs === null && p.status === 'waiting'), `room ${index}: rematch state not reset`)
      room.rematch = { round: rematch.round, players: rematch.players.length, reset: rematch.players.every((p) => !p.ready && p.finishMs === null && p.status === 'waiting') }

      // 10. Close the room.
      host.send({ type: 'close' })
      const closed = await joined[0].phone.of('closed', 5000)
      check(closed.reason === 'host-closed', `room ${index}: close reason ${closed.reason}`)
      room.events.close = closed.reason
      room.hostFrames = host.frames
      room.hostMaxFrameBytes = host.maxFrame
      room.phoneBytesTotal = joined.reduce((sum, entry) => sum + entry.phone.bytes, 0)
      return room
    }

    await Promise.all(Array.from({ length: roomCount }, (_, index) => runRoom(index)))
    clearInterval(monitor)
    await sleep(100)
    check(shared.pingsSent > 0, 'no 📍 ping was sent during the race')
    check(shared.hostPingFrames > 0 && shared.maxActivePings >= 1, `host never saw an active ping (${shared.hostPingFrames}/${shared.maxActivePings})`)
    check(shared.phoneNeighborFrames > 0, 'phone snapshots never carried ahead/behind')

    // Final health snapshot (tick timing covers the racing window).
    const finalHealth = await (await fetch(healthUrl)).json()
    const rssValues = rssSamples.map((sample) => sample.rss)
    const racingWindowSec = Math.max(0.001, ((raceEndAt.value || performance.now()) - (raceStartAt.value || performance.now())) / 1000)
    const buckets = [...shared.buckets.values()]
    const phoneJoined = rooms.reduce((sum, room) => sum + room.phones.length, 0)
    const totalInputs = rooms.reduce((sum, room) => sum + room.inputs.sent, 0)
    const summary = {
      config: { playersPerRoom, rooms: roomCount, clients: playersPerRoom * roomCount + roomCount, dropPerRoom: dropCount, leavePerRoom: leaveCount, origin },
      join: rooms.map((room) => ({ room: room.index, ...room.join })),
      results: rooms.map((room) => ({ room: room.index, ...room.results })),
      events: rooms.map((room) => ({ room: room.index, ...room.events, rematch: room.rematch })),
      bandwidth: {
        racingWindowSec: round(racingWindowSec),
        serverToClientsBytes: shared.bytes,
        serverToClientsAvgKBps: round(shared.bytes / 1024 / racingWindowSec),
        serverToClientsPeak1sKBps: round(Math.max(...buckets, 0) / 1024),
        perPhoneAvgBps: round(shared.phoneBytes / Math.max(1, phoneJoined) / racingWindowSec),
        hostAvgKBps: round(shared.hostBytes / 1024 / racingWindowSec),
        statesPerSec: round(shared.frames / racingWindowSec),
        phoneStatesPerSec: round(shared.phoneFrames / racingWindowSec),
        hostMaxFrameBytes: Math.max(...rooms.map((room) => room.hostMaxFrameBytes)),
        avgPhoneFrameBytes: round(shared.phoneBytes / Math.max(1, shared.phoneFrames)),
        avgHostFrameBytes: round(shared.hostBytes / Math.max(1, shared.frames - shared.phoneFrames)),
        inputsSent: totalInputs,
      },
      server: {
        rssBaselineMb: round(baselineRss), rssLobbyMb: round(Math.max(...rooms.map((room) => room.lobbyRssMb ?? 0))),
        rssAvgMb: round(rssValues.length ? rssValues.reduce((a, b) => a + b, 0) / rssValues.length : null),
        rssPeakMb: round(rssValues.length ? Math.max(...rssValues) : null), rssSamples: rssValues.length,
        cpuSecondsDuringRace: shared.cpuStart != null && shared.cpuEnd != null ? round(shared.cpuEnd - shared.cpuStart) : null,
        cpuCorePctDuringRace: shared.cpuStart != null && shared.cpuEnd != null ? round((shared.cpuEnd - shared.cpuStart) / racingWindowSec * 100, 1) : null,
        finalHealth: {
          ok: finalHealth.ok, protocol: finalHealth.protocol, capacity: finalHealth.capacity, maxRooms: finalHealth.maxRooms,
          activeRooms: finalHealth.activeRooms, activeClients: finalHealth.activeClients, tick: finalHealth.tick,
        },
        childStderrLines: stderr.trim() ? stderr.trim().split('\n').length : 0,
        childStderr: stderr.trim().slice(0, 2000),
        childStdout: stdout.trim().slice(0, 500),
      },
      pings: {
        sent: shared.pingsSent, rejectedOutsideRace: shared.pingErrors, perRoom: rooms.map((room) => ({ room: room.index, sent: room.pings?.sent ?? 0 })),
        hostPingFrames: shared.hostPingFrames, maxActivePings: shared.maxActivePings,
        phoneNeighborFrames: shared.phoneNeighborFrames,
      },
      checks: { passed: failures.length === 0, failures },
    }
    if (args.out) writeFileSync(args.out, JSON.stringify(summary, null, 2))
    console.log(JSON.stringify(summary, null, 2))
    if (failures.length) process.exitCode = 1
  } finally {
    for (const stop of pingStoppers) stop()
    if (monitor) clearInterval(monitor)
    try { child.kill('SIGTERM') } catch { /* already gone */ }
    await sleep(200)
    try { child.kill('SIGKILL') } catch { /* already gone */ }
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1 })
