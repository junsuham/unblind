// Ephemeral macOS arm64 QA stack only. See account-qa.md for setup.
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes, createHmac } from 'node:crypto'
import { mkdtemp, writeFile, unlink, rm } from 'node:fs/promises'
import { createServer, request } from 'node:http'
import { createServer as tcp } from 'node:net'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'

import { resolve } from 'node:path'
import { createRequire } from 'node:module'
import { existsSync, realpathSync, statSync } from 'node:fs'

const root = realpathSync(resolve(process.argv[2] ?? '.')) + '/'
const dir = statSync(root)
if (!root.startsWith('/private/tmp/') || dir.uid !== process.getuid() || (dir.mode & 0o077) !== 0) {
  throw Error('Use a private tools directory created with mktemp -d /private/tmp/bible-account-qa.XXXXXXXX')
}
if (
  !existsSync(root + 'auth') ||
  !existsSync(root + 'postgrest') ||
  !existsSync(root + 'node_modules/pg/package.json')
) {
  throw Error(
    'Pass a local tools directory containing auth, postgrest, pg and @embedded-postgres/darwin-arm64',
  )
}
const pg = createRequire(root + 'stack.cjs')('pg')
const native = root + 'node_modules/@embedded-postgres/darwin-arm64/native/'
const host = '127.0.0.1'
const secret = () => randomBytes(36).toString('hex')
const env = { HOME: root, TMPDIR: root, PATH: '/usr/bin:/bin:/usr/sbin:/sbin', LC_ALL: 'C', LANG: 'C' }
const jwt = (role, key) => {
  const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url')
  const iat = Math.floor(Date.now() / 1000)
  const data = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ role, iat, exp: iat + 7200, iss: 'supabase' })
  return data + '.' + createHmac('sha256', key).update(data).digest('base64url')
}
const reserved = new Set()
async function freePort() {
  const s = tcp().listen(0, host)
  await once(s, 'listening')
  const p = s.address().port
  await new Promise((done) => s.close(done))
  if (reserved.has(p)) return freePort()
  reserved.add(p)
  return p
}
const url = (port) => 'http://' + host + ':' + port
export async function start(bootstrap) {
  const children = []
  let db, gateway, dataDir
  const pass = secret(),
    jwtKey = secret(),
    authPass = secret(),
    restPass = secret()
  function safeLogs(str) {
    for (const v of [pass, jwtKey, authPass, restPass]) str = str.replaceAll(v, '[secret]')
    return str
      .replaceAll(/eyJ[A-Za-z0-9_.-]+/g, '[token]')
      .replaceAll(/\b[a-f0-9]{64,}\b/g, '[secret]')
      .slice(-1600)
  }
  async function stop() {
    if (gateway) {
      gateway.closeAllConnections()
      gateway.close()
    }
    if (db) await db.end().catch(() => {})
    for (const child of children.reverse()) {
      if (child.exitCode != null || child.signalCode != null || !child.pid) continue
      const stopped = once(child, 'exit').catch(() => {})
      child.kill(child.pg ? 'SIGINT' : 'SIGTERM')
      const timer = setTimeout(() => child.kill('SIGKILL'), 3500)
      await stopped
      clearTimeout(timer)
    }
    if (dataDir && dataDir.startsWith(root + 'pg-'))
      await rm(dataDir, { recursive: true, force: true, maxRetries: 6 })
  }
  function launch(program, args, conf) {
    const child = spawn(program, args, {
      cwd: root,
      env: { ...env, ...conf },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    children.push(child)
    child.logs = ''
    for (const stream of [child.stdout, child.stderr])
      stream.on('data', (d) => (child.logs = (child.logs + d.toString()).slice(-5000)))
    child.on('error', (e) => (child.logs += e.message))
    return child
  }
  async function wait(child, name, fn) {
    let last = ''
    for (let i = 0; i < 170; i++) {
      if (child.exitCode !== null || child.signalCode !== null) break
      try {
        if (await fn()) return
      } catch (e) {
        last = e.message
      }
      await delay(150)
    }
    throw new Error(name + ' not ready: ' + safeLogs(last + '\n' + child.logs))
  }
  try {
    dataDir = await mkdtemp(root + 'pg-')
    const dbPort = await freePort()
    const pwfile = dataDir + '.key'
    await writeFile(pwfile, pass + '\n', { mode: 0o600, flag: 'wx' })
    const init = spawnSync(
      native + 'bin/initdb',
      [
        '-D',
        dataDir,
        '-U',
        'postgres',
        '-A',
        'scram-sha-256',
        '--no-sync',
        '--pwfile=' + pwfile,
        '--no-locale',
        '-E',
        'UTF8',
      ],
      { env, cwd: root, encoding: 'utf8' },
    )
    await unlink(pwfile)
    if (init.status !== 0) throw Error('initdb: ' + safeLogs(init.stderr))
    const proc = launch(
      native + 'bin/postgres',
      [
        '-D',
        dataDir,
        '-h',
        host,
        '-p',
        String(dbPort),
        '-k',
        dataDir,
        '-c',
        'shared_buffers=24MB',
        '-c',
        'max_connections=36',
        '-c',
        'log_statement=none',
      ],
      {},
    )
    proc.pg = true
    await wait(proc, 'PG', async () => {
      const client = new pg.Client({
        user: 'postgres',
        password: pass,
        port: dbPort,
        database: 'postgres',
        host,
        connectionTimeoutMillis: 1500,
      })
      try {
        await client.connect()
        db = client
        return true
      } catch (e) {
        await client.end().catch(() => {})
        throw e
      }
    })
    await db.query(
      "create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create role supabase_auth_admin login password '" +
        authPass +
        "'; create schema auth authorization supabase_auth_admin; alter role supabase_auth_admin set search_path=auth,public; grant usage on schema auth to anon, authenticated, service_role; create role authenticator noinherit login password '" +
        restPass +
        "'; grant anon, authenticated, service_role to authenticator;",
    )
    const pgUri = (user, pw) =>
      'postgres://' + user + ':' + pw + '@' + host + ':' + dbPort + '/postgres?sslmode=disable'
    const authPort = await freePort(),
      restPort = await freePort(),
      appPort = await freePort()
    const origin = 'http://localhost:' + appPort
    gateway = createServer((req, res) => {
      const prefix = req.url.startsWith('/auth/v1/')
        ? '/auth/v1'
        : req.url.startsWith('/rest/v1/')
          ? '/rest/v1'
          : null
      if (!prefix) {
        res.writeHead(404).end()
        return
      }
      const port = prefix === '/auth/v1' ? authPort : restPort
      const r = request(
        {
          hostname: host,
          port,
          method: req.method,
          path: req.url.slice(prefix.length),
          headers: { ...req.headers, host: host + ':' + port },
        },
        (reply) => {
          res.writeHead(reply.statusCode, reply.headers)
          reply.pipe(res)
        },
      )
      r.on('error', () => res.writeHead(502).end())
      req.pipe(r)
    })
    gateway.listen(0, host)
    await once(gateway, 'listening')
    const endpoint = url(gateway.address().port)
    const auth = launch(root + 'auth', [], {
      API_EXTERNAL_URL: endpoint + '/auth/v1',
      GOTRUE_SITE_URL: origin,
      GOTRUE_DB_DRIVER: 'postgres',
      GOTRUE_DB_NAMESPACE: 'auth',
      GOTRUE_DB_DATABASE_URL: pgUri('supabase_auth_admin', authPass),
      GOTRUE_DB_MAX_POOL_SIZE: '5',
      GOTRUE_JWT_SECRET: jwtKey,
      GOTRUE_JWT_AUD: 'authenticated',
      GOTRUE_JWT_ADMIN_ROLES: 'service_role',
      GOTRUE_JWT_DEFAULT_GROUP_NAME: 'authenticated',
      GOTRUE_JWT_EXP: '3600',
      GOTRUE_EXTERNAL_EMAIL_ENABLED: 'true',
      GOTRUE_MAILER_AUTOCONFIRM: 'true',
      GOTRUE_DISABLE_SIGNUP: 'true',
      GOTRUE_API_HOST: host,
      GOTRUE_API_PORT: String(authPort),
      GOTRUE_DB_MIGRATIONS_PATH: root + 'migrations',
      GOTRUE_LOG_LEVEL: 'warn',
    })
    await wait(
      auth,
      'local auth',
      async () => (await fetch(endpoint + '/auth/v1/health', { signal: AbortSignal.timeout(1500) })).ok,
    )
    if (bootstrap) await bootstrap(db)
    const rest = launch(root + 'postgrest', [], {
      DYLD_LIBRARY_PATH: native + 'lib',
      PGRST_DB_URI: pgUri('authenticator', restPass),
      PGRST_DB_SCHEMAS: 'public',
      PGRST_DB_ANON_ROLE: 'anon',
      PGRST_SERVER_HOST: host,
      PGRST_SERVER_PORT: String(restPort),
      PGRST_JWT_SECRET: jwtKey,
      PGRST_DB_POOL: '5',
      PGRST_LOG_LEVEL: 'warn',
    })
    await wait(
      rest,
      'PostgREST',
      async () => (await fetch(endpoint + '/rest/v1/', { signal: AbortSignal.timeout(1400) })).ok,
    )
    return {
      stop,
      db,
      endpoint,
      appPort,
      origin,
      anon: jwt('anon', jwtKey),
      service: jwt('service_role', jwtKey),
      safeLogs,
    }
  } catch (e) {
    await stop()
    throw Error(safeLogs(e.message))
  }
}
