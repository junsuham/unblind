import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { isIP } from 'node:net'
import { pathToFileURL } from 'node:url'
import { WebSocket, WebSocketServer } from 'ws'
import { getCourse, RACE_MAPS, RACE_MULTIPLIERS } from '../../src/lib/bibleRacing/course.mjs'
import { clamp, makeRacer, PHYSICS, rankRacers, stepRacer, STEP_MS } from '../../src/lib/bibleRacing/physics.mjs'
import { addPing, livePings, neighborSummary, PING_RULES, rankedOrder } from '../../src/lib/bibleRacing/racePulse.mjs'

const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const codePattern = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/
const tokenPattern = /^[A-Za-z0-9_-]{43}$/
const clockOffset = Date.now() - performance.now()
const clock = () => clockOffset + performance.now()
const zeroInput = { steer: 0, boost: false, brake: false, active: false, receivedAt: -Infinity }
const mapIds = new Set(RACE_MAPS.map((map) => map.id))
const createFields = new Set(['type', 'multiplier', 'mapId'])
const errors = {
  'invalid-code': '방 코드는 영문·숫자 6자리입니다.',
  'room-not-found': '방을 찾을 수 없어요. 진행자의 화면에서 코드를 확인해 주세요.',
  'room-expired': '종료됐거나 만료된 방이에요. 새 QR로 입장해 주세요.',
  'name-invalid': '별명은 2~16자의 문자·숫자로 입력해 주세요. 부적절한 표현은 사용할 수 없어요.',
  'name-taken': '이미 같은 별명을 쓰는 참가자가 있어요.',
  'room-full': '방이 가득 찼어요.',
  'room-busy': '이미 경기가 진행 중이에요. 다음 경기에 참여해 주세요.',
  'session-invalid': '다시 연결할 수 없어요. 방 코드를 확인해 다시 입장해 주세요.',
  forbidden: '이 기능은 권한이 있는 참가자만 사용할 수 있어요.',
  'not-ready': '입장한 모든 참가자가 연결되어 있고 준비해야 시작할 수 있어요.',
  'need-players': '시작하려면 최소 2명이 필요해요.',
  'rate-limited': '요청이 너무 빨라요. 잠시 기다렸다가 다시 시도해 주세요.',
  'bad-message': '처리할 수 없는 게임 요청이에요.',
  'course-invalid': '레이싱 거리와 맵을 다시 선택해 주세요.',
  'ping-unavailable': '지금은 여기! 핑을 보낼 수 없어요.',
  'server-full': '열려 있는 방이 너무 많아요. 잠시 후 다시 시도해 주세요.',
}

const MAX_CAPACITY = 50
// A whole youth group scans the QR on one church Wi-Fi (a single NAT IP), so
// join/create, resume and websocket upgrades are limited in separate buckets
// that still leave room for 50 phones plus a host and a few reconnect rounds.
const RATE_WINDOW_MS = 20_000
const RATE_JOIN_LIMIT = 120
const RATE_RESUME_LIMIT = 300
const RATE_UPGRADE_WINDOW_MS = 60_000
const RATE_UPGRADE_LIMIT = 300
// Hard cap on rate-limit map entries so spoofed IPs cannot grow memory forever.
const RATE_MAP_LIMIT = 4096
const DIAGNOSTIC_SAMPLES = 2048

function numberOption(value, fallback, min, max) {
  const parsed = Number(value)
  return value != null && value !== '' && Number.isFinite(parsed) ? clamp(Math.floor(parsed), min, max) : fallback
}

function session() {
  const token = randomBytes(32).toString('base64url')
  return { token, hash: hashToken(token), socket: null, disconnectedAt: null }
}

const hashToken = (secret) => createHash('sha256').update(secret).digest('base64url')
const rounded = (value, places = 100) => Math.round(value * places) / places

function cleanName(value) {
  if (typeof value !== 'string' || value.length > 64) return null
  const name = value.normalize('NFKC').trim().replace(/ +/g, ' ')
  if (![...name].length || [...name].length > 16 || [...name].length < 2) return null
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(name) || !/[\p{L}\p{N}]$/u.test(name)) return null
  const key = name.toLowerCase().replace(/[ ._-]/g, '')
  if (/(씨발|시발|병신|씹새|개새끼|좆|fuck|shit|bitch|nigger)/iu.test(key)) return null
  return { name, key }
}

function privateDevelopmentOrigin(origin) {
  try {
    const url = new URL(origin)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false
    const host = url.hostname
    if (['localhost', '127.0.0.1', '[::1]'].includes(host)) return true
    return isIP(host) === 4 && /^(10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(host)
  } catch { return false }
}

function withinBucket(map, key, now, limit, windowMs, maxKeys = RATE_MAP_LIMIT) {
  const bucket = map.get(key)
  if (!bucket || now >= bucket.until) {
    if (!bucket && map.size >= maxKeys) {
      for (const [entryKey, entry] of map) if (now >= entry.until) map.delete(entryKey)
      while (map.size >= maxKeys) map.delete(map.keys().next().value)
    }
    map.set(key, { count: 1, until: now + windowMs })
    return true
  }
  return ++bucket.count <= limit
}

function takeToken(bucket, max, perSecond, now) {
  bucket.count = Math.min(max, bucket.count + Math.max(0, now - bucket.last) * perSecond / 1000)
  bucket.last = now
  if (bucket.count < 1) return false
  bucket.count--
  return true
}

// Pre-computes the strictly-ahead count (rank ratio) and slipstream drafting for
// every racing racer in O(N log N) per 60 Hz step: one sort by progress, one
// two-pointer sweep along s. Replaces the per-racer O(N) scans that turned a
// 50-player room into O(N^2) work every tick.
function raceContexts(active) {
  const count = active.length
  const order = active.slice().sort((a, b) => b.checkpoint - a.checkpoint || b.s - a.s || a.slot - b.slot)
  let leadS = 0
  for (const racer of active) if (racer.s > leadS) leadS = racer.s
  const ratios = new Map()
  let ahead = 0
  for (let i = 0; i < count; i++) {
    const racer = order[i]
    if (i > 0) {
      const prev = order[i - 1]
      if (prev.checkpoint !== racer.checkpoint || prev.s !== racer.s) ahead = i
    }
    ratios.set(racer, ahead / (count - 1))
  }
  const byS = active.slice().sort((a, b) => a.s - b.s || a.slot - b.slot)
  const contexts = new Map()
  let low = 0
  let high = 0
  for (let i = 0; i < count; i++) {
    const racer = byS[i]
    if (low < i + 1) low = i + 1
    while (low < count && byS[low].s - racer.s < PHYSICS.draftBehind) low++
    if (high < low) high = low
    while (high < count && byS[high].s - racer.s <= PHYSICS.draftAhead) high++
    let draft = false
    for (let j = low; j < high; j++) {
      if (Math.abs(byS[j].x - racer.x) <= PHYSICS.draftWidth) { draft = true; break }
    }
    contexts.set(racer, { racers: byS, rankRatio: ratios.get(racer), leadS, count, draft })
  }
  return contexts
}

export function createRacingServer(options = {}) {
  const capacity = numberOption(options.capacity ?? process.env.RACING_CAPACITY, 16, 2, MAX_CAPACITY)
  const minimum = numberOption(options.minimum, 2, 2, capacity)
  const maxRooms = numberOption(options.maxRooms ?? process.env.RACING_MAX_ROOMS, 100, 1, 1000)
  const countdownMs = options.countdownMs ?? 3000
  const raceMs = options.raceMs ?? 65000
  const finisherGraceMs = options.finisherGraceMs ?? 20000
  const playerGraceMs = options.playerGraceMs ?? 20000
  const hostGraceMs = options.hostGraceMs ?? 60000
  const idleMs = options.idleMs ?? 30 * 60 * 1000
  const lifetimeMs = options.lifetimeMs ?? 3 * 60 * 60 * 1000
  const rawOrigins = options.origins ?? process.env.RACING_ALLOWED_ORIGINS ?? ''
  const allowed = new Set((Array.isArray(rawOrigins) ? rawOrigins : rawOrigins.split(',')).map((value) => value.trim()).filter(Boolean))
  const devOrigins = options.devOrigins ?? (!allowed.size && process.env.NODE_ENV !== 'production')
  const trustProxy = options.trustProxy ?? process.env.RACING_TRUST_PROXY === '1'
  const rooms = new Map()
  const tombstones = new Map()
  const joinAttempts = new Map()
  const resumeAttempts = new Map()
  const upgrades = new Map()
  const clients = new Map()
  // Recent timing samples for /health diagnostics only (no room data, names or IPs).
  const loopSamples = new Float64Array(DIAGNOSTIC_SAMPLES)
  const stepSamples = new Float64Array(DIAGNOSTIC_SAMPLES)
  let loopSampleCount = 0
  let stepSampleCount = 0
  const recordLoopMs = (value) => { loopSamples[loopSampleCount++ % DIAGNOSTIC_SAMPLES] = value }
  const recordStepMs = (value) => { stepSamples[stepSampleCount++ % DIAGNOSTIC_SAMPLES] = value }
  const percentile = (samples, count, ratio) => {
    const size = Math.min(count, samples.length)
    if (!size) return 0
    const sorted = Array.from(samples.subarray(0, size)).sort((a, b) => a - b)
    return rounded(sorted[Math.min(size - 1, Math.floor(ratio * (size - 1)))], 1000)
  }
  const tickDiagnostics = () => ({
    samples: Math.min(loopSampleCount, DIAGNOSTIC_SAMPLES),
    steps: Math.min(stepSampleCount, DIAGNOSTIC_SAMPLES),
    loopP50Ms: percentile(loopSamples, loopSampleCount, .5),
    loopP95Ms: percentile(loopSamples, loopSampleCount, .95),
    loopMaxMs: percentile(loopSamples, loopSampleCount, 1),
    stepP50Ms: percentile(stepSamples, stepSampleCount, .5),
    stepP95Ms: percentile(stepSamples, stepSampleCount, .95),
    stepMaxMs: percentile(stepSamples, stepSampleCount, 1),
  })
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false })

  const server = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if ((req.method === 'GET' || req.method === 'HEAD') && req.url === '/health') {
      // Public, non-sensitive diagnostics: the original keys stay unchanged.
      res.end(JSON.stringify({
        ok: true, service: 'bible-racing', protocol: 1,
        capacity, maxRooms, activeRooms: rooms.size, activeClients: clients.size,
        tick: tickDiagnostics(),
      }))
      return
    }
    if (options.serveHttp?.(req, res)) return
    res.writeHead(404).end(JSON.stringify({ ok: false }))
  })
  server.headersTimeout = 5000
  server.requestTimeout = 8000

  function send(ws, message, { dropIfBacklogged = false } = {}) {
    if (ws?.readyState !== WebSocket.OPEN) return
    // A phone on a slow hall network must never build an unbounded queue; a
    // skipped snapshot is replaced by the next one 200 ms later.
    if (ws.bufferedAmount > 256 * 1024) return ws.terminate()
    if (dropIfBacklogged && ws.bufferedAmount > 48 * 1024) return
    try { ws.send(typeof message === 'string' ? message : JSON.stringify(message)) } catch { /* socket closed between the check and send */ }
  }

  const fail = (ws, code) => send(ws, { type: 'error', code, message: errors[code] })
  const connected = (owner) => owner.socket?.readyState === WebSocket.OPEN

  function roomMeta(room, now) {
    return {
      code: room.code, phase: room.phase, round: room.round, capacity, minimum,
      multiplier: room.multiplier, mapId: room.mapId, courseLength: room.course.length,
      hostConnected: connected(room.host), startsAt: room.startsAt, endsAt: room.endsAt,
      serverMs: Math.floor(now),
    }
  }

  // Compact racer snapshot: active party effects are added only while present,
  // and lobby-only (ready) / owner-only (boost) fields are trimmed per viewer.
  function racerSnapshot(player, { lobby = true, boost = false } = {}) {
    const r = player.racer
    const snapshot = {
      id: player.id, name: player.name, slot: player.slot,
      connected: connected(player), x: rounded(r.x), s: rounded(r.s), height: rounded(r.height),
      speed: rounded(r.speed), steer: rounded(r.steer, 1000), checkpoint: r.checkpoint,
      finishMs: r.finishMs, status: r.status, rank: r.rank, event: r.event, eventId: r.eventId,
    }
    if (lobby) snapshot.ready = player.ready
    if (boost) snapshot.boost = rounded(r.boost)
    if (r.drafting) snapshot.drafting = true
    if (r.item) snapshot.item = r.item
    if (r.shield) snapshot.shield = true
    if (r.goldenTime > 0) snapshot.effect = 'golden'
    else if (r.windTime > 0) snapshot.effect = 'wind'
    if (r.boostTime > 0) snapshot.boostTime = rounded(r.boostTime, 100)
    if (r.rubberband !== 1) snapshot.rubberband = rounded(r.rubberband, 1000)
    // Owner-only: the phone mirrors the server's 5 s ping cooldown across reconnects.
    // Floor like serverMs (same fractional clock), so the remaining cooldown is never > 5000 ms.
    if (boost) snapshot.pingReadyAt = Math.floor(player.pingReadyAt ?? 0)
    return snapshot
  }

  function raceSummary(room) {
    let totalRacers = 0
    let leadS = 0
    for (const p of room.players.values()) {
      const r = p.racer
      if (r.status === 'left') continue
      totalRacers++
      if (r.status === 'racing' && r.s > leadS) leadS = r.s
    }
    return { totalRacers, leadS }
  }

  // Keeps only still-visible pings in the room list (max 8, newest last).
  function trimPings(room, now) {
    const active = room.activePings?.length ? livePings(room.activePings, now) : []
    if (active.length !== (room.activePings?.length ?? 0)) room.activePings = active
    return active
  }

  function hostView(room, now) {
    const lobby = room.phase === 'lobby' || room.phase === 'countdown'
    const players = []
    for (const p of room.players.values()) players.push(racerSnapshot(p, { lobby, boost: false }))
    const state = { ...roomMeta(room, now), players }
    if (room.phase === 'racing') {
      const pings = trimPings(room, now)
      if (pings.length) state.activePings = pings
    }
    return JSON.stringify({ type: 'state', room: state })
  }

  // Phones only need their own racer plus the race-wide count, leader
  // distance and (while racing) the single racer directly ahead and behind.
  // Sending 50 full racer objects to 50 phones at 5 Hz was the main bandwidth
  // bottleneck; a phone snapshot is ~0.5 KB (~0.8 KB with the mini lane)
  // instead of ~12 KB.
  function phoneView(room, player, now, meta, summary, neighbors) {
    const state = {
      ...(meta ?? roomMeta(room, now)), ...(summary ?? raceSummary(room)),
      players: [racerSnapshot(player, { lobby: true, boost: true })],
    }
    if (neighbors) {
      state.ahead = neighbors.ahead
      state.behind = neighbors.behind
      state.leadGapMeters = Math.max(0, Math.round((state.leadS ?? 0) - player.racer.s))
    }
    return JSON.stringify({ type: 'state', room: state })
  }

  // Builds one phone snapshot per player from a single ranking pass (O(N log N)
  // once per broadcast instead of a full roster per phone).
  function phoneViews(room, now, { dropIfBacklogged = false } = {}) {
    const meta = roomMeta(room, now)
    const summary = raceSummary(room)
    const racing = room.phase === 'racing'
    const order = racing ? rankedOrder(room.players.values()) : null
    const indexById = order ? new Map(order.map((p, i) => [p.id, i])) : null
    for (const p of room.players.values()) {
      const index = indexById?.get(p.id)
      const neighbors = index === undefined ? null : neighborSummary(order, index)
      send(p.socket, phoneView(room, p, now, meta, summary, neighbors), { dropIfBacklogged })
    }
  }

  function announce(room, now = clock()) {
    if (room.phase === 'racing' || room.phase === 'results') rankRacers(room.players.values())
    send(room.host.socket, hostView(room, now))
    phoneViews(room, now)
    room.lastHostSnapshot = room.lastPhoneSnapshot = now
  }

  function endRoom(room, reason, now) {
    if (!rooms.delete(room.code)) return
    tombstones.set(room.code, now + 10 * 60 * 1000)
    if (tombstones.size > 4096) tombstones.delete(tombstones.keys().next().value)
    for (const owner of [room.host, ...room.players.values()]) {
      const ws = owner.socket
      if (!ws) continue
      const ctx = clients.get(ws)
      if (ctx) { ctx.room = null; ctx.owner = null }
      send(ws, { type: 'closed', reason })
      ws.close(4000, reason)
      owner.socket = null
    }
  }

  function moveToLobby(room) {
    room.phase = 'lobby'
    room.startsAt = room.endsAt = null
    room.activePings = []
    for (const p of room.players.values()) {
      p.racer = makeRacer()
      p.input = zeroInput
      p.pingReadyAt = 0
    }
  }

  function disconnect(ctx, ws) {
    const { room, owner } = ctx
    ctx.room = ctx.owner = null
    if (!room || !owner || owner.socket !== ws || rooms.get(room.code) !== room) return
    owner.socket = null
    owner.disconnectedAt = clock()
    if (owner.role === 'player') {
      owner.input = zeroInput
      owner.ready = false
    }
    if (room.phase === 'countdown') moveToLobby(room)
    announce(room)
  }

  function attach(ctx, room, owner, token) {
    if (owner.socket && owner.socket !== ctx.ws) {
      const replaced = owner.socket
      const old = clients.get(replaced)
      if (old) { old.room = null; old.owner = null }
      send(replaced, { type: 'closed', reason: 'replaced' })
      replaced.close(4001, 'replaced')
    }
    ctx.room = room
    ctx.owner = owner
    owner.socket = ctx.ws
    owner.disconnectedAt = null
    if (owner.role === 'player') {
      owner.lastSequence = -1
      owner.input = zeroInput
    }
    room.lastActivity = clock()
    send(ctx.ws, { type: 'session', code: room.code, token, role: owner.role, playerId: owner.id ?? null })
    announce(room)
  }

  function create(ctx, json, now) {
    const { multiplier = 1, mapId = 'ararat' } = json
    if (Object.keys(json).some((key) => !createFields.has(key)) || !RACE_MULTIPLIERS.includes(multiplier) || !mapIds.has(mapId)) {
      return fail(ctx.ws, 'course-invalid')
    }
    if (rooms.size >= maxRooms) return fail(ctx.ws, 'server-full')
    let code
    do {
      code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('')
    } while (rooms.has(code) || tombstones.has(code))
    const { token, ...secret } = session()
    const host = { ...secret, role: 'host' }
    const room = {
      code, host, players: new Map(), phase: 'lobby', round: 1,
      multiplier, mapId, course: getCourse(multiplier),
      createdAt: now, lastActivity: now, startsAt: null, endsAt: null,
      lastPhoneSnapshot: 0, lastHostSnapshot: 0, simElapsed: 0, simClock: now, errors: 0,
      activePings: [],
    }
    rooms.set(code, room)
    attach(ctx, room, host, token)
  }

  function getRoom(ctx, raw) {
    const code = typeof raw === 'string' && raw.length < 24 ? raw.trim().toUpperCase() : ''
    if (!codePattern.test(code)) { fail(ctx.ws, 'invalid-code'); return null }
    const room = rooms.get(code)
    if (!room) { fail(ctx.ws, tombstones.has(code) ? 'room-expired' : 'room-not-found'); return null }
    return room
  }

  function join(ctx, json, now) {
    const room = getRoom(ctx, json.code)
    if (!room) return
    if (room.phase !== 'lobby') return fail(ctx.ws, 'room-busy')
    if (room.players.size >= capacity) return fail(ctx.ws, 'room-full')
    const safe = cleanName(json.name)
    if (!safe) return fail(ctx.ws, 'name-invalid')
    if ([...room.players.values()].some((p) => p.key === safe.key)) return fail(ctx.ws, 'name-taken')
    const used = new Set([...room.players.values()].map((p) => p.slot))
    const slot = Array.from({ length: capacity }, (_, i) => i).find((i) => !used.has(i))
    const { token, ...secret } = session()
    const player = {
      ...safe, ...secret, id: randomUUID(), slot, role: 'player', ready: false,
      racer: makeRacer(), lastSequence: -1, input: zeroInput, pingReadyAt: 0,
    }
    room.players.set(player.id, player)
    room.lastActivity = now
    attach(ctx, room, player, token)
  }

  function resume(ctx, json, now) {
    const room = getRoom(ctx, json.code)
    if (!room) return
    if (typeof json.token !== 'string' || !tokenPattern.test(json.token)) return fail(ctx.ws, 'session-invalid')
    const hash = hashToken(json.token)
    const owner = room.host.hash === hash ? room.host :
      [...room.players.values()].find((p) => p.hash === hash && p.racer.status !== 'left')
    if (!owner || (owner.disconnectedAt != null && now - owner.disconnectedAt >= (owner.role === 'host' ? hostGraceMs : playerGraceMs))) {
      return fail(ctx.ws, 'session-invalid')
    }
    attach(ctx, room, owner, json.token)
  }

  function leave(ctx, now) {
    const { room, owner, ws } = ctx
    if (owner.role === 'host') return endRoom(room, 'host-closed', now)
    if (room.phase === 'countdown') moveToLobby(room)
    if (room.phase === 'lobby') room.players.delete(owner.id)
    else if (room.phase === 'racing' && owner.racer.status !== 'finished') owner.racer.status = 'left'
    owner.hash = null
    owner.socket = null
    owner.ready = false
    owner.input = zeroInput
    owner.disconnectedAt = now
    ctx.room = ctx.owner = null
    send(ws, { type: 'closed', reason: 'left' })
    ws.close(4000, 'left')
    announce(room, now)
  }

  function consumeInput(ctx, json, now) {
    const { owner, room } = ctx
    if (owner.role !== 'player') return fail(ctx.ws, 'forbidden')
    if (!takeToken(ctx.input, 12, 25, now)) return // Drop excess without reflection/amplification.
    if (!Number.isSafeInteger(json.seq) || json.seq <= owner.lastSequence || json.seq > 2_147_483_647 ||
      typeof json.steer !== 'number' || !Number.isFinite(json.steer) || Math.abs(json.steer) > 1 ||
      typeof json.boost !== 'boolean' || typeof json.brake !== 'boolean' || typeof json.active !== 'boolean' ||
      !Number.isFinite(json.clientMs) || json.clientMs < 0) return
    owner.lastSequence = json.seq
    owner.input = {
      steer: json.active ? json.steer : 0, boost: json.active && json.boost, brake: json.active && json.brake,
      active: json.active, receivedAt: now,
    }
    if (room.phase === 'racing') room.lastActivity = now
  }

  // "📍 여기!" cheer: racing players only, 5 s cooldown per racer enforced on
  // the server. A too-fast repeat is silently ignored (never a disconnect) and
  // never broadcasts, so spamming cannot amplify traffic.
  function consumePing(ctx, now) {
    const { owner, room } = ctx
    if (owner.role !== 'player') return fail(ctx.ws, 'forbidden')
    if (room.phase !== 'racing' || owner.racer.status !== 'racing') return fail(ctx.ws, 'ping-unavailable')
    if (now < (owner.pingReadyAt ?? 0)) return
    owner.pingReadyAt = now + PING_RULES.cooldownMs
    room.activePings = addPing(trimPings(room, now), owner.id, now)
    room.lastActivity = now
    rankRacers(room.players.values())
    // The host's next regular 15 Hz snapshot (≤66 ms away) already carries
    // `activePings`, so no extra 14 KB host frame is pushed per ping. Only the
    // pinging phone gets an immediate snapshot to confirm its 5 s cooldown.
    const order = rankedOrder(room.players.values())
    const index = order.findIndex((p) => p.id === owner.id)
    send(owner.socket, phoneView(room, owner, now, roomMeta(room, now), raceSummary(room), neighborSummary(order, index)))
  }

  function handle(ctx, payload, binary) {
    const now = clock(), { ws, room, owner } = ctx
    if (!takeToken(ctx.messages, 45, 45, now)) {
      if (++ctx.overflows >= 6) ws.close(1008, 'rate-limited')
      return
    }
    ctx.overflows = Math.max(0, ctx.overflows - 1)
    if (binary) return fail(ws, 'bad-message')
    let json
    try { json = JSON.parse(payload.toString()) } catch { return fail(ws, 'bad-message') }
    if (!json || typeof json !== 'object' || Array.isArray(json) || typeof json.type !== 'string') return fail(ws, 'bad-message')
    // Latency probe: { type: 'ping', clientMs } → pong. A ping without clientMs
    // falls through to the "여기!" cheer handled below.
    if (json.type === 'ping' && json.clientMs !== undefined) {
      if (now - ctx.lastPing >= 350 && Number.isFinite(json.clientMs) && json.clientMs >= 0) {
        ctx.lastPing = now
        send(ws, { type: 'pong', clientMs: json.clientMs, serverMs: Math.floor(now) })
      }
      return
    }
    if (!room || !owner) {
      const kind = json.type
      if (kind !== 'join' && kind !== 'create' && kind !== 'resume') return fail(ws, 'forbidden')
      if (kind === 'resume') {
        // Reconnect bursts after a Wi-Fi blip use their own bucket so they never
        // consume the admission budget that new phones need to join.
        if (!withinBucket(resumeAttempts, ctx.ip, now, RATE_RESUME_LIMIT, RATE_WINDOW_MS)) return fail(ws, 'rate-limited')
        return resume(ctx, json, now)
      }
      if (!withinBucket(joinAttempts, ctx.ip, now, RATE_JOIN_LIMIT, RATE_WINDOW_MS)) return fail(ws, 'rate-limited')
      if (kind === 'create') return create(ctx, json, now)
      return join(ctx, json, now)
    }
    if (owner.socket !== ws || rooms.get(room.code) !== room) return fail(ws, 'session-invalid')
    if (json.type === 'input') return consumeInput(ctx, json, now)
    if (json.type === 'ping') return consumePing(ctx, now)
    if (json.type === 'leave') return leave(ctx, now)
    if (json.type === 'ready') {
      if (owner.role !== 'player' || (room.phase !== 'lobby' && room.phase !== 'countdown')) return fail(ws, 'forbidden')
      if (typeof json.ready !== 'boolean') return fail(ws, 'bad-message')
      if (owner.ready === json.ready) return
      owner.ready = json.ready
      room.lastActivity = now
      if (!owner.ready && room.phase === 'countdown') moveToLobby(room)
      return announce(room, now)
    }
    if (owner.role !== 'host') return fail(ws, 'forbidden')
    if (json.type === 'close') return endRoom(room, 'host-closed', now)
    if (json.type === 'start') {
      if (room.phase !== 'lobby') return fail(ws, 'room-busy')
      if (room.players.size < minimum) return fail(ws, 'need-players')
      if ([...room.players.values()].some((p) => !connected(p) || !p.ready)) return fail(ws, 'not-ready')
      room.phase = 'countdown'
      room.lastActivity = now
      room.startsAt = Math.round(now + countdownMs)
      room.endsAt = room.startsAt + raceMs * room.multiplier
      const players = [...room.players.values()].sort((a, b) => a.slot - b.slot)
      for (const [i, p] of players.entries()) p.racer = makeRacer(i, players.length)
      return announce(room, now)
    }
    if (json.type === 'rematch') {
      if (room.phase !== 'results') return fail(ws, 'room-busy')
      for (const p of room.players.values()) {
        if (!connected(p)) room.players.delete(p.id)
        else p.ready = false
      }
      moveToLobby(room)
      room.round++
      room.lastActivity = now
      return announce(room, now)
    }
    fail(ws, 'bad-message')
  }

  function expire(now) {
    for (const room of rooms.values()) {
      const hostAway = room.host.disconnectedAt != null && now - room.host.disconnectedAt > hostGraceMs
      if (hostAway || now - room.lastActivity > idleMs || now - room.createdAt > lifetimeMs) {
        endRoom(room, hostAway ? 'host-timeout' : 'expired', now)
        continue
      }
      let changed = false
      for (const p of room.players.values()) {
        if (p.disconnectedAt == null || now - p.disconnectedAt < playerGraceMs || p.expiredAt === p.disconnectedAt) continue
        p.expiredAt = p.disconnectedAt
        if (room.phase === 'lobby') { room.players.delete(p.id); changed = true }
        if (room.phase === 'racing' && p.racer.status === 'racing') { p.racer.status = 'dnf'; changed = true }
      }
      if (changed) announce(room, now)
    }
  }

  function runRoom(room, now) {
    if (room.phase === 'countdown' && now >= room.startsAt) {
      room.phase = 'racing'
      const players = [...room.players.values()].sort((a, b) => a.slot - b.slot)
      for (const [i,p] of players.entries()) p.racer = makeRacer(i, players.length, 'racing')
      room.simClock = now
      room.simElapsed = 0
      announce(room, now)
    }
    if (room.phase !== 'racing') return
    if (now - room.simClock > 200) room.simClock = now - 200
    while (room.simClock + STEP_MS <= now) {
      const stepStarted = performance.now()
      room.simClock += STEP_MS
      room.simElapsed += STEP_MS
      const active = []
      for (const p of room.players.values()) if (p.racer.status === 'racing') active.push(p.racer)
      const contexts = active.length > 1 ? raceContexts(active) : null
      for (const p of room.players.values()) {
        const racer = p.racer
        if (racer.status !== 'racing') continue
        const was = racer.status
        stepRacer(racer, p.input, now, room.simElapsed, room.course, contexts ? contexts.get(racer) : null)
        if (was === 'racing' && racer.status === 'finished') {
          const grace = finisherGraceMs * (1 + (room.multiplier - 1) / 2)
          room.endsAt = Math.min(room.endsAt, Math.round(now + grace))
        }
      }
      recordStepMs(performance.now() - stepStarted)
    }
    if (now >= room.endsAt || [...room.players.values()].every((p) => p.racer.status !== 'racing')) {
      for (const p of room.players.values()) if (p.racer.status === 'racing') p.racer.status = 'dnf'
      room.phase = 'results'
      room.activePings = []
      room.lastActivity = now
      room.endsAt = Math.floor(now)
      announce(room, now)
      return
    }
    // A projector laptop with a slow socket gets fewer host snapshots instead
    // of an unbounded queue; phones stay at 5 Hz because their payload is tiny.
    const hostBacklogged = (room.host.socket?.bufferedAmount ?? 0) > 16 * 1024
    const hostDue = now - room.lastHostSnapshot >= (hostBacklogged ? 100 : 1000 / 15) - 3
    const phonesDue = now - room.lastPhoneSnapshot >= 200 - 4
    if (!hostDue && !phonesDue) return
    rankRacers(room.players.values())
    if (hostDue) {
      send(room.host.socket, hostView(room, now), { dropIfBacklogged: true })
      room.lastHostSnapshot = now
    }
    if (phonesDue) {
      phoneViews(room, now, { dropIfBacklogged: true })
      room.lastPhoneSnapshot = now
    }
  }

  server.on('upgrade', (req, socket, head) => {
    const origin = req.headers.origin
    const fromProxy = typeof req.headers['x-forwarded-for'] === 'string' ?
      req.headers['x-forwarded-for'].split(',').at(-1)?.trim() : null
    const ip = trustProxy && fromProxy && isIP(fromProxy) ? fromProxy : (req.socket.remoteAddress ?? 'unknown')
    const originOk = allowed.has(origin) || (devOrigins && (!origin || privateDevelopmentOrigin(origin)))
    const status = req.url !== '/race' ? '404 Not Found' : !originOk ? '403 Forbidden' :
      clients.size >= (capacity + 1) * maxRooms + 48 || !withinBucket(upgrades, ip, clock(), RATE_UPGRADE_LIMIT, RATE_UPGRADE_WINDOW_MS) ? '429 Too Many Requests' : null
    if (status) return socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
    wss.handleUpgrade(req, socket, head, (ws) => {
      const now = clock()
      const ctx = {
        ws, ip, room: null, owner: null, lastPing: -Infinity, pulse: true, openedAt: now,
        input: { count: 12, last: now }, messages: { count: 45, last: now }, overflows: 0,
      }
      clients.set(ws, ctx)
      ws.on('error', () => {})
      ws.on('pong', () => { ctx.pulse = true })
      ws.on('message', (data, binary) => {
        try { handle(ctx, data, binary) } catch (error) {
          console.error('[bible-racing] message handler failed:', error)
          try { ws.close(1011, 'error') } catch { /* already closing */ }
        }
      })
      ws.on('close', () => { clients.delete(ws); disconnect(ctx, ws) })
    })
  })

  const timer = setInterval(() => {
    const now = clock()
    for (const room of rooms.values()) {
      const wasRacing = room.phase === 'racing'
      const started = performance.now()
      try {
        runRoom(room, now)
      } catch (error) {
        // One broken room must never stop the tick loop for every other room.
        room.errors = (room.errors ?? 0) + 1
        if (room.errors === 1 || room.errors === 10) console.error(`[bible-racing] room tick failed (${room.errors}):`, error)
        if (room.errors >= 10) { try { endRoom(room, 'server-error', now) } catch { /* room already gone */ } }
        continue
      }
      if (wasRacing) recordLoopMs(performance.now() - started)
    }
  }, 8)
  const cleanup = setInterval(() => {
    const now = clock()
    try { expire(now) } catch (error) { console.error('[bible-racing] expire failed:', error) }
    for (const [code, until] of tombstones) if (now >= until) tombstones.delete(code)
    for (const map of [joinAttempts, resumeAttempts, upgrades]) {
      for (const [ip, item] of map) if (now >= item.until) map.delete(ip)
    }
  }, 500)
  const heartbeat = setInterval(() => {
    const now = clock()
    for (const [ws, ctx] of clients) {
      if ((!ctx.owner && now - ctx.openedAt > 90_000) || !ctx.pulse) ws.terminate()
      else if (ws.readyState === WebSocket.OPEN) { ctx.pulse = false; ws.ping() }
    }
  }, 12000)
  for (const interval of [timer, cleanup, heartbeat]) interval.unref()

  return {
    server,
    close: () => new Promise((resolve, reject) => {
      for (const interval of [timer, cleanup, heartbeat]) clearInterval(interval)
      const now = clock()
      for (const room of rooms.values()) endRoom(room, 'server-closed', now)
      for (const ws of clients.keys()) ws.terminate()
      wss.close()
      server.close((error) => error && error.code !== 'ERR_SERVER_NOT_RUNNING' ? reject(error) : resolve())
    }),
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.env.NODE_ENV === 'production' && !process.env.RACING_ALLOWED_ORIGINS?.trim()) {
    throw new Error('Set RACING_ALLOWED_ORIGINS before starting the production racing server.')
  }
  const port = numberOption(process.env.RACING_PORT ?? process.env.PORT, 8787, 1, 65535)
  const game = createRacingServer()
  game.server.listen(port, '0.0.0.0', () => console.log(`Bible Racing WS listening on port ${port} (/race)`))
  process.once('SIGTERM', () => { void game.close() })
  process.once('SIGINT', () => { void game.close() })
}
