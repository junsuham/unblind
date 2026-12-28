import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { isIP } from 'node:net'
import { pathToFileURL } from 'node:url'
import { WebSocket, WebSocketServer } from 'ws'
import { getCourse, RACE_MAPS, RACE_MULTIPLIERS } from '../../src/lib/bibleRacing/course.mjs'
import { clamp, makeRacer, rankRacers, stepRacer, STEP_MS } from '../../src/lib/bibleRacing/physics.mjs'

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
  'server-full': '열려 있는 방이 너무 많아요. 잠시 후 다시 시도해 주세요.',
}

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

function withinBucket(map, key, now, limit, windowMs) {
  const bucket = map.get(key)
  if (!bucket || now >= bucket.until) {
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

export function createRacingServer(options = {}) {
  const capacity = numberOption(options.capacity ?? process.env.RACING_CAPACITY, 16, 2, 24)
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
  const attempts = new Map()
  const upgrades = new Map()
  const clients = new Map()
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false })

  const server = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if ((req.method === 'GET' || req.method === 'HEAD') && req.url === '/health') {
      res.end(JSON.stringify({ ok: true, service: 'bible-racing', protocol: 1 }))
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
    ws.send(typeof message === 'string' ? message : JSON.stringify(message))
  }

  const fail = (ws, code) => send(ws, { type: 'error', code, message: errors[code] })
  const connected = (owner) => owner.socket?.readyState === WebSocket.OPEN

  function view(room, now) {
    return JSON.stringify({
      type: 'state', room: {
        code: room.code, phase: room.phase, round: room.round, capacity, minimum,
        multiplier: room.multiplier, mapId: room.mapId, courseLength: room.course.length,
        hostConnected: connected(room.host), startsAt: room.startsAt, endsAt: room.endsAt,
        serverMs: Math.floor(now),
        players: [...room.players.values()].map((player) => {
          const r = player.racer
          const snapshot = {
            id: player.id, name: player.name, slot: player.slot, ready: player.ready,
            connected: connected(player), x: rounded(r.x), s: rounded(r.s), height: rounded(r.height),
            speed: rounded(r.speed), steer: rounded(r.steer, 1000), checkpoint: r.checkpoint,
            finishMs: r.finishMs, status: r.status, rank: r.rank, event: r.event, eventId: r.eventId,
            boost: rounded(r.boost),
          }
          // Party state is sent only when active to keep 24-player snapshots small.
          if (r.drafting) snapshot.drafting = true
          if (r.item) snapshot.item = r.item
          if (r.shield) snapshot.shield = true
          if (r.goldenTime > 0) snapshot.effect = 'golden'
          else if (r.windTime > 0) snapshot.effect = 'wind'
          if (r.boostTime > 0) snapshot.boostTime = rounded(r.boostTime, 100)
          if (r.rubberband !== 1) snapshot.rubberband = rounded(r.rubberband, 1000)
          return snapshot
        }),
      },
    })
  }

  function announce(room, now = clock()) {
    if (room.phase === 'racing' || room.phase === 'results') rankRacers(room.players.values())
    const message = view(room, now)
    send(room.host.socket, message)
    for (const p of room.players.values()) send(p.socket, message)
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
    for (const p of room.players.values()) {
      p.racer = makeRacer()
      p.input = zeroInput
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
      lastPhoneSnapshot: 0, lastHostSnapshot: 0, simElapsed: 0, simClock: now,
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
      racer: makeRacer(), lastSequence: -1, input: zeroInput,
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
    if (json.type === 'ping') {
      if (now - ctx.lastPing >= 350 && Number.isFinite(json.clientMs) && json.clientMs >= 0) {
        ctx.lastPing = now
        send(ws, { type: 'pong', clientMs: json.clientMs, serverMs: Math.floor(now) })
      }
      return
    }
    if (!room || !owner) {
      const kind = json.type
      if (kind !== 'join' && kind !== 'create' && kind !== 'resume') return fail(ws, 'forbidden')
      if (!withinBucket(attempts, ctx.ip, now, 35, 20_000)) return fail(ws, 'rate-limited')
      if (kind === 'create') return create(ctx, json, now)
      if (kind === 'join') return join(ctx, json, now)
      return resume(ctx, json, now)
    }
    if (owner.socket !== ws || rooms.get(room.code) !== room) return fail(ws, 'session-invalid')
    if (json.type === 'input') return consumeInput(ctx, json, now)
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
      room.simClock += STEP_MS
      room.simElapsed += STEP_MS
      const active = []
      let leadS = 0
      for (const p of room.players.values()) {
        if (p.racer.status !== 'racing') continue
        active.push(p.racer)
        if (p.racer.s > leadS) leadS = p.racer.s
      }
      const count = active.length
      for (const p of room.players.values()) {
        const racer = p.racer
        if (racer.status !== 'racing') continue
        let ahead = 0
        if (count > 1) {
          for (const other of active) {
            if (other === racer) continue
            if (other.checkpoint > racer.checkpoint || (other.checkpoint === racer.checkpoint && other.s > racer.s)) ahead++
          }
        }
        const context = count > 1 ? { racers: active, rankRatio: ahead / (count - 1), leadS, count } : null
        const was = racer.status
        stepRacer(racer, p.input, now, room.simElapsed, room.course, context)
        if (was === 'racing' && racer.status === 'finished') {
          const grace = finisherGraceMs * (1 + (room.multiplier - 1) / 2)
          room.endsAt = Math.min(room.endsAt, Math.round(now + grace))
        }
      }
    }
    if (now >= room.endsAt || [...room.players.values()].every((p) => p.racer.status !== 'racing')) {
      for (const p of room.players.values()) if (p.racer.status === 'racing') p.racer.status = 'dnf'
      room.phase = 'results'
      room.lastActivity = now
      room.endsAt = Math.floor(now)
      announce(room, now)
      return
    }
    const hostDue = now - room.lastHostSnapshot >= 1000 / 15 - 3
    const phonesDue = now - room.lastPhoneSnapshot >= 200 - 4
    if (!hostDue && !phonesDue) return
    rankRacers(room.players.values())
    const message = view(room, now)
    if (hostDue) {
      send(room.host.socket, message, { dropIfBacklogged: true })
      room.lastHostSnapshot = now
    }
    if (phonesDue) {
      for (const p of room.players.values()) send(p.socket, message, { dropIfBacklogged: true })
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
      clients.size >= (capacity + 1) * maxRooms + 48 || !withinBucket(upgrades, ip, clock(), 100, 60_000) ? '429 Too Many Requests' : null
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
      ws.on('message', (data, binary) => handle(ctx, data, binary))
      ws.on('close', () => { clients.delete(ws); disconnect(ctx, ws) })
    })
  })

  const timer = setInterval(() => {
    const now = clock()
    for (const room of rooms.values()) runRoom(room, now)
  }, 8)
  const cleanup = setInterval(() => {
    const now = clock()
    expire(now)
    for (const [code, until] of tombstones) if (now >= until) tombstones.delete(code)
    for (const map of [attempts, upgrades]) {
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
