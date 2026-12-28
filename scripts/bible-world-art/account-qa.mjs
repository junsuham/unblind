/*
 * Never run a migration against an existing cluster. account-stack creates
 * a fresh local cluster for each execution; no production .env or shell
 * credentials are inherited. See account-qa.md for exact tool versions.
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes, createHash, randomUUID } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, unlink, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { once } from 'node:events'
import { createClient } from '@supabase/supabase-js'
import { start } from './account-stack.mjs'

const project = fileURLToPath(new URL('../..', import.meta.url))
const tools = resolve(process.argv[2])
const output = join(project, 'output/bible-world-qa-20261217/account')
const sessionFile = join(tools, 'qa-local-session.json')
const ui = process.argv.includes('--ui')
const production = process.argv.includes('--production')
assert.ok(!production || ui, '--production is only supported with --ui')
const localRelease = 'dpl_ManittoLocalQaCurrent'
const assets = [
  'package.json',
  'package-lock.json',
  'src',
  'next.config.ts',
  'public',
  'postcss.config.mjs',
  'tsconfig.json',
]
const entropy = () => randomBytes(32).toString('hex')
const summary = {
  auth: 'Local Supabase Auth password grant; provider metadata and completed profiles seeded for QA only. No Google/Kakao OAuth.',
  tests: {},
}
const migrations = join(project, 'supabase/migrations')
const filenames = (await readdir(migrations)).filter((n) => /^\d+_\w+\.sql$/.test(n)).sort()
const localAuth = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
let app,
  h,
  tmpApp,
  createdSession = false,
  signal
const halted = new Promise((done) => {
  signal = done
})
for (const name of ['SIGINT', 'SIGTERM']) process.on(name, () => signal(name))

async function schema(db) {
  // Empty, unrelated Storage tables support DDL only. No Storage service or
  // external identity providers are needed for episode + chat verification.
  await db.query(
    'create schema storage; create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]); create table storage.objects (name text, bucket_id text, created_at timestamptz); alter default privileges for role postgres in schema public grant all on tables to service_role;',
  )
  for (const file of filenames) {
    const sql = await readFile(join(migrations, file), 'utf8')
    // Reproduce the older hosted audit check, absent on fresh installs.
    if (file.endsWith('_world_chat_audit_compat.sql')) {
      await db.query(
        "alter table public.admin_actions add constraint admin_actions_target_type_check check (target_type in ('post','comment','report'))",
      )
    }
    // Replace historical administrator seed addresses in this local DB only.
    try {
      await db.query(sql.replace(/[a-z\d._+-]+@[a-z\d.-]+\.[a-z]{2,}/gi, 'admin@example.invalid'))
    } catch (e) {
      throw Error('Migration ' + file + ' ' + e.code + ': ' + e.message)
    }
  }
  summary.migrations = filenames.length
}

async function setupNext() {
  tmpApp = await mkdtemp(join(tools, 'app-'))
  for (const src of assets) await cp(join(project, src), join(tmpApp, src), { recursive: true })
  await symlink(join(project, 'node_modules'), join(tmpApp, 'node_modules'), 'dir')
  const env = {
    // macOS may write Library/Preferences briefly after Next has stopped.
    HOME: tools,
    TMPDIR: tools,
    PATH: process.env.PATH,
    NEXT_TELEMETRY_DISABLED: '1',
    NEXT_PUBLIC_SUPABASE_URL: h.endpoint,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: h.anon,
    SUPABASE_SECRET_KEY: h.service,
    SUPABASE_SERVICE_ROLE_KEY: h.service,
    ADMIN_SESSION_TOKEN: entropy(),
    ...(production ? { VERCEL_DEPLOYMENT_ID: localRelease } : {}),
  }
  const launch = (...args) => spawn(
    process.execPath, ['node_modules/next/dist/bin/next', ...args],
    { cwd: tmpApp, env, stdio: ['ignore', 'pipe', 'pipe'] },
  )

  const collectLogs = (child) => {
    let logs = ''
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', (d) => { logs = (logs + d.toString()).slice(-1600) })
    }
    return () => h.safeLogs(logs)
  }
  if (production) {
    console.log('Building isolated Next production UI…')
    app = launch('build', '--webpack')
    const logs = collectLogs(app)
    const [status] = await Promise.race([once(app, 'close'), halted.then(() => [null])])
    if (status !== 0) throw Error('Isolated Next production build failed: ' + logs())
  }

  const args = production ? ['start'] : ['dev', '--webpack']
  app = launch(...args, '--hostname', '127.0.0.1', '--port', String(h.appPort))
  const logs = collectLogs(app)
  for (let i = 0; i < 120 && app.exitCode === null; i++) {
    const r = await fetch(h.origin + '/api/bible-world/episode', { redirect: 'manual' }).catch(() => null)
    if (r?.status === 401) {
      if (production) {
        const release = await fetch(h.origin + '/api/pwa-release', { redirect: 'error' })
        assert.equal(release.status, 200)
        assert.deepEqual(await release.json(), { release: localRelease })
      }
      return
    }
    if (r && r.status >= 500) break
    await delay(300)
  }
  throw Error('Isolated Next instance did not reach its unauthenticated 401: ' + logs())
}

async function makeAccounts() {
  const admin = createClient(h.endpoint, h.service, localAuth)
  const accounts = {}
  for (const label of ['A', 'B']) {
    const email = 'qa-' + label.toLowerCase() + '@example.invalid'
    const password = entropy()
    const provider = label === 'A' ? 'google' : 'kakao'
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
    if (error || !data.user) throw Error('Local identity creation failed: ' + error?.message)
    const id = data.user.id
    const updated = await admin.auth.admin.updateUserById(id, { app_metadata: { provider } })
    if (updated.error || updated.data.user.app_metadata.provider !== provider)
      throw Error('Provider fixture failed: ' + updated.error?.message)
    await h.db.query(
      "insert into public.user_profiles(user_id,email,nickname,church_place_id,church_name,church_address,occupation,completed_at,church_info_consent_at,agreed_at) values ($1,$2,$3,'qa-place','QA','QA','other',now(),now(),now())",
      [id, email, label === 'A' ? '바울A' : '마리아B'],
    )
    const viewer = createHash('sha256').update('bible-world:viewer:v1:').update(id).digest('base64url')
    accounts[label] = { email, password, id, viewer }
  }
  return accounts
}

async function login(a) {
  const c = createClient(h.endpoint, h.anon, localAuth)
  const { data, error } = await c.auth.signInWithPassword({ email: a.email, password: a.password })
  if (error || data.user?.id !== a.id) throw Error('Local credential grant failed: ' + error?.message)
  return { client: c, token: data.session.access_token, viewer: a.viewer, id: a.id }
}

async function call(a, body, expected = 200, path = '/api/bible-world/episode', viewer = a.viewer) {
  const r = await fetch(h.origin + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      'X-World-Viewer': viewer,
      Authorization: 'Bearer ' + a.token,
    },
    redirect: 'manual',
    body: body ? JSON.stringify(body) : undefined,
  })
  if (r.status !== expected)
    throw Error(path + ' ' + (body?.action ?? 'read') + ' expected ' + expected + ' got ' + r.status)
  return r.json()
}

async function verify(accounts) {
  const [a, b] = await Promise.all([login(accounts.A), login(accounts.B)])
  const clean = { started: false, sites: [], complete: false, version: 0 }
  for (const actor of [a, b]) assert.deepEqual((await call(actor)).progress, clean)
  summary.tests.twoFreshIdentities = true
  if (ui) {
    const expiry = setTimeout(() => signal('QA session expired'), 90 * 60 * 1000)
    expiry.unref()
    await writeFile(
      sessionFile,
      JSON.stringify({ origin: h.origin, endpoint: h.endpoint, key: h.anon, accounts }),
      { mode: 0o600, flag: 'wx' },
    )
    createdSession = true
    console.log('Local QA ready at ' + h.origin + '; A and B are both at version 0.')
    await Promise.race([halted, once(app, 'exit')])
    return
  }
  await verifyEpisode(a, b, accounts)
  assert.ok(
    filenames.some((n) => n.endsWith('_world_chat_safety.sql')),
    'Chat migration required',
  )
  await verifyChat(a, b, accounts)
}
async function verifyEpisode(a, b, accounts) {
  const second = await login(accounts.A)
  assert.notEqual(a.token === second.token, true)
  const start = { version: 0, action: 'start' }
  assert.equal((await call(a, start)).progress.version, 1)
  assert.equal((await call(second, start, 409)).progress.version, 1)
  await call(b, undefined, 403, undefined, a.viewer)
  await call(a, { ...start, user_id: b.id }, 400)
  await call(a, { action: 'finish', proof: '231', version: 1 }, 422)
  await call(a, { action: 'house', proof: '123', version: 1 }, 422)
  const step = { action: 'house', proof: '231', version: 1 }
  const send = (actor) =>
    fetch(h.origin + '/api/bible-world/episode', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + actor.token,
        'X-World-Viewer': actor.viewer,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(step),
    })
  const responses = await Promise.all([send(a), send(second)])
  const statuses = responses.map((r) => r.status).sort()
  assert.deepEqual(statuses, [200, 409])
  for (const r of responses) assert.deepEqual((await r.json()).progress.sites, ['house'])
  await call(a, { ...step, version: 2 }, 422)
  await call(a, { action: 'bethesda', proof: '312', version: 1 }, 409)
  const resumed = await login(accounts.A)
  assert.deepEqual((await call(resumed)).progress.sites, ['house'])
  // An isolated, temporary failure in the actual write path must not be
  // mistaken for a successful save or reset the account's previous state.
  const temple = { action: 'temple', proof: '132', version: 2 }
  await h.db.query(
    "create function public.qa_write_pause() returns trigger language plpgsql as $$ begin raise exception 'local test write unavailable'; end $$; create trigger qa_pause before update on public.bible_episode_jerusalem_v1 for each row execute function public.qa_write_pause()",
  )
  try {
    await call(resumed, temple, 503)
    assert.equal((await call(second)).progress.version, 2)
  } finally {
    await h.db.query(
      'drop trigger qa_pause on public.bible_episode_jerusalem_v1; drop function public.qa_write_pause()',
    )
  }
  assert.equal((await call(resumed, temple)).progress.version, 3)
  await call(second, { action: 'bethesda', proof: '312', version: 3 })
  const final = await call(resumed, { action: 'finish', proof: '231', version: 4 })
  assert.deepEqual(final.progress, {
    started: true,
    sites: ['house', 'temple', 'bethesda'],
    complete: true,
    version: 5,
  })
  assert.equal((await call(b)).progress.version, 0)
  assert.equal((await call(b, start)).progress.version, 1)
  const signedOut = await resumed.client.auth.signOut({ scope: 'local' })
  assert.ifError(signedOut.error)
  assert.equal((await resumed.client.auth.getSession()).data.session, null)
  const fresh = await login(accounts.A)
  assert.deepEqual((await call(fresh)).progress, final.progress)
  assert.equal((await call(b)).progress.version, 1)
  const direct = await b.client.rpc('bible_episode_progress_v1', {
    p_user_id: a.id,
    p_action: 'read',
    p_version: null,
    p_proof: null,
  })
  assert.ok(direct.error && [401, 403, 404].includes(direct.status))
  const directTable = await b.client.from('bible_episode_jerusalem_v1').select('version')
  assert.ok(directTable.error && [403, 404].includes(directTable.status))
  // Withdraw eligibility while a valid session still exists, then verify
  // its progress survives restoration. No user supplied account is involved.
  await h.db.query(
    "insert into public.allowed_users(email,status) values($1,'blocked') on conflict(email) do update set status='blocked'",
    [accounts.B.email],
  )
  await call(b, undefined, 401)
  await call(b, { action: 'house', proof: '231', version: 1 }, 401)
  await h.db.query("update public.allowed_users set status='active' where email=$1", [accounts.B.email])
  assert.equal((await call(b)).progress.version, 1)
  assert.equal(
    (await h.db.query('select count(*) from public.bible_episode_jerusalem_v1')).rows[0].count,
    '2',
  )
  Object.assign(summary.tests, {
    unauthenticated: 401,
    staleViewer: 403,
    userIdInBody: 400,
    earlyCompletion: 422,
    invalidProof: 422,
    duplicateStart: 409,
    concurrentWrites: statuses,
    repeatedSite: 422,
    staleVersion: 409,
    newSessionRecovered: 2,
    writeFailure: 503,
    unchangedAfterFailure: 2,
    retryVersion: 3,
    logoutThenLoginRecovered: 5,
    independentAccountVersion: 1,
    directRpcDenied: direct.status,
    directTableDenied: directTable.status,
    accessRevokedReadAndWrite: 401,
    accessRestoredVersion: 1,
  })
}
async function verifyChat(a, b, accounts) {
  const visits = new Map([
    [a.id, randomUUID()],
    [b.id, randomUUID()],
  ])
  const live = (actor, chat, expected = 200) =>
    call(
      actor,
      {
        visitId: visits.get(actor.id),
        roomVersion: 3,
        chat,
        position: { x: 175, y: 50, facing: 'right', avatarId: actor.id === a.id ? 'paul' : 'mary' },
      },
      expected,
      '/api/prayer-room/live',
    )
  const safety = (actor, body, expected = 200, viewer = actor.viewer) =>
    call(actor, body, expected, '/api/prayer-room/safety', viewer)
  const list = { action: 'list' }
  await safety(a, list, 403, b.viewer)
  await safety(a, list, 403, '')
  await live(a, 'www.example.com', 400)
  const first = await live(a, '안녕하세요. 좋은 하루 보내세요.')
  assert.equal(first.chatSent, true)
  assert.equal(first.messages[0].mine, true)
  const messageId = first.messages[0].id
  assert.equal((await live(a, '다시 만나요')).chatSent, false)
  const other = await live(b, '반가워요.')
  assert.ok(other.messages.some((m) => m.id === messageId && m.mine === false))
  assert.equal(other.peers.length, 1)
  const report = { action: 'report', messageId, reason: 'spam' }
  await safety(a, report, 404)
  await safety(b, { ...report, reason: 'invalid' }, 400)
  const two = await Promise.all([safety(b, report), safety(b, report)])
  assert.deepEqual(two.map((r) => r.duplicate).sort(), [false, true])
  const reports = await h.db.query(
    "select id,detail,status from public.reports where target_type='world_chat' and target_id=$1",
    [messageId],
  )
  assert.equal(reports.rowCount, 1)
  assert.equal(reports.rows[0].detail, null)
  assert.equal(reports.rows[0].status, 'pending')
  const evidence = () =>
    h.db.query('select 1 from public.world_chat_evidence where message_id=$1', [messageId])
  assert.equal((await evidence()).rowCount, 1)
  const inaccessible = await b.client.from('world_chat_evidence').select('body')
  assert.ok(inaccessible.error && [403, 404].includes(inaccessible.status))
  const block = { action: 'block', messageId }
  assert.equal((await safety(b, block)).duplicate, false)
  assert.equal((await safety(b, block)).duplicate, true)
  const blocks = (await safety(b, list)).blocks
  assert.equal(blocks.length, 1)
  assert.deepEqual(Object.keys(blocks[0]).sort(), ['blockId', 'nickname'])
  assert.equal((await safety(a, list)).blocks.length, 0)
  const unblock = { action: 'unblock', blockId: blocks[0].blockId }
  await safety(a, unblock)
  assert.equal((await safety(b, list)).blocks.length, 1)
  const second = await login(accounts.B)
  assert.deepEqual((await safety(second, list)).blocks, blocks)
  for (const actor of [a, b]) {
    const hidden = await live(actor)
    assert.equal(hidden.peers.length, 0)
    assert.ok(hidden.messages.length === 1 && hidden.messages.every((m) => m.mine === true))
  }
  await safety(second, unblock)
  assert.equal((await safety(b, list)).blocks.length, 0)
  const visible = await live(b)
  assert.equal(visible.peers.length, 1)
  assert.ok(visible.messages.some((m) => m.id === messageId))
  const review = {
    action: 'delete',
    targetId: messageId,
    targetType: 'world_chat',
    reportId: reports.rows[0].id,
  }
  await call(b, review, 401, '/api/admin/moderate')
  await h.db.query(
    "insert into public.admin_roles(user_id,email,role) select id,email,'moderator' from auth.users where id=$1",
    [b.id],
  )
  await call(b, review, 200, '/api/admin/moderate')
  assert.equal((await evidence()).rowCount, 0)
  assert.equal(
    (await live(b)).messages.some((m) => m.id === messageId),
    false,
  )
  const result = await h.db.query('select status from public.reports where id=$1', [review.reportId])
  assert.equal(result.rows[0].status, 'reviewed')
  const audit = await h.db.query(
    "select action_type, target_type from public.admin_actions where report_id=$1",
    [review.reportId],
  )
  assert.deepEqual(audit.rows, [{ action_type: 'delete', target_type: 'world_chat' }])
  summary.chat = {
    legacyAuditRecorded: true,
    foreignViewer: 403,
    emptyViewer: 403,
    linkDenied: 400,
    fastRepeatSent: false,
    ownMessageReport: 404,
    invalidReason: 400,
    concurrentReportRows: reports.rowCount,
    evidenceReadDenied: inaccessible.status,
    duplicateBlock: true,
    blockRetainedOnLogin: true,
    foreignUnblockPrevented: true,
    hiddenBothWays: true,
    reappearedOnUnblock: true,
    memberModerationDenied: 401,
    localModeratorReview: 200,
    messageRemoved: true,
    evidenceCleared: true,
  }
}

try {
  h = await start(schema)
  const accounts = await makeAccounts()
  await setupNext()
  await verify(accounts)
} catch (e) {
  console.error('FAILED:', h ? h.safeLogs(e.message) : e.message)
  process.exitCode = 1
} finally {
  if (createdSession) await unlink(sessionFile).catch(() => {})
  if (app && app.exitCode === null && app.signalCode === null) {
    const done = once(app, 'exit')
    app.kill('SIGTERM')
    const timer = setTimeout(() => app.kill('SIGKILL'), 5500)
    await done
    clearTimeout(timer)
  }
  if (h) await h.stop()
  if (tmpApp) await rm(tmpApp, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 })
}
if (!ui && !process.exitCode) {
  await mkdir(output, { recursive: true })
  await writeFile(join(output, 'checks.json'), JSON.stringify(summary, null, 2) + '\n')
  console.log(JSON.stringify(summary))
}
