// BIBLE_QA_PGLITE=/absolute/path/to/@electric-sql/pglite/dist/index.js node --test tests/worldChatSafetyPostgres.mjs
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { createEpisodeDatabase } from '../scripts/bible-world-art/episode-db.mjs'

const a = '00000000-0000-4000-8000-000000000001'
const b = '00000000-0000-4000-8000-000000000002'
const c = '00000000-0000-4000-8000-000000000003'

test('world chat safety: actual exchange + reporting + blocking RPCs, ephemeral accounts', async t => {
  const db = await createEpisodeDatabase(a)
  t.after(() => db.close())
  // Minimal external dependencies. All room tables, visibility, safety,
  // evidence, and moderation logic are installed from the real migrations.
  await db.exec(`
    create table public.user_profiles (user_id uuid primary key references auth.users(id) on delete cascade, nickname text unique);
    create table public.user_blocks (
      blocker_user_id uuid, blocked_user_id uuid, created_at timestamptz default now(),
      primary key (blocker_user_id,blocked_user_id));
    create table public.reports (
      id uuid primary key default gen_random_uuid(), target_type text check (target_type in ('post','comment')),
      target_id uuid, reporter_user_id uuid, reporter_actor_key text, reason text, detail text,
      status text default 'pending', resolved_at timestamptz, resolution_note text,
      unique (target_type,target_id,reporter_actor_key));
    create table public.admin_actions (action_type text, target_type text, target_id uuid, report_id uuid, memo text, admin_email text);
    grant select on public.user_profiles, public.user_blocks to service_role;
  `)
  await db.query('insert into auth.users(id) values ($1),($2)', [b, c])
  await db.query("insert into public.user_profiles values ($1,'바울A'),($2,'마리아B'),($3,'마가C')", [a, b, c])
  for (const name of [
    '20261125050000_add_prayer_room_live', '20261125060000_prayer_room_ascent_v2',
    '20261212090000_prayer_room_chapel_v3', '20261217120000_world_chat_safety',
  ]) await db.exec(await readFile(new URL('../supabase/migrations/' + name + '.sql', import.meta.url), 'utf8'))

  const result = async (statement, args = []) => (await db.query(statement, args)).rows[0].result
  const live = (user, text = null, z = null) => result(`
    select public.exchange_prayer_room_state_v3($1, 4::smallint, 4::smallint, 'left', 'paul', $2, $1, false, $3)
      as result`, [user, text, z])
  const call = (user, action, item = null, reason = null) =>
    result('select public.world_chat_safety($1,$2,$3,$4) as result', [user, action, item, reason])
  const review = (action, message, report) =>
    result("select public.moderate_world_chat($1,$2,$3,'조치 사유','test-admin') as result", [action, message, report])
  const evidence = () => result('select count(*)::int as result from public.world_chat_evidence')
  const denied = { code: '42501' }
  const missing = { code: 'P0002' }
  const ok = { ok: true, duplicate: false }
  const retry = { ok: true, duplicate: true }
  await t.test('no Data API role can list evidence, resolve ids or invoke privileged actions', async () => {
    for (const role of ['anon', 'authenticated']) {
      await db.exec('set role ' + role)
      await assert.rejects(evidence(), denied)
      await assert.rejects(db.exec('select * from public.world_chat_blocks'), denied)
      await assert.rejects(db.query('select * from public.visible_world_chat($1)', [a]), denied)
      await assert.rejects(call(a, 'list'), denied)
      await assert.rejects(review('delete', a, b), denied)
      await db.exec('reset role')
    }
  })
  await db.exec('set role service_role')
  const initial = await live(a, '첫 번째 대화')
  const id = initial.messages[0].id
  await t.test('server-derived ownership; no private account ids; invalid/self actions rejected', async () => {
    assert.equal(initial.messages[0].mine, true)
    const viewer = await live(b, '다른 대화')
    assert.equal(viewer.messages.find(m => m.id === id).mine, false)
    assert.equal(viewer.peers.length, 1)
    assert.ok(!JSON.stringify(viewer).includes(a))
    await assert.rejects(call(a, 'block', id), missing)
    await assert.rejects(call(a, 'report', id, 'spam'), missing)
    await assert.rejects(call(c, 'block', a), missing)
    await assert.rejects(call(b, 'report', id, 'bad'), { code: '22023' })
  })
  await t.test('separate and idempotent reports, one isolated body, no automatic block', async () => {
    assert.deepEqual(await call(b, 'report', id, 'spam'), ok)
    assert.deepEqual(await call(b, 'report', id, 'other'), retry)
    assert.deepEqual(await call(c, 'report', id, 'attack'), ok)
    assert.equal(await evidence(), 1)
    assert.equal((await live(b)).peers.length, 1)
    assert.deepEqual((await call(b, 'list')).blocks, [])
  })
  await t.test('block without reporting; both worlds hide both directions, only owner can undo', async () => {
    const other = (await live(b)).messages.find(m => m.mine).id
    assert.deepEqual(await call(a, 'block', other), ok)
    assert.deepEqual(await call(a, 'block', other), retry)
    const { blocks } = await call(a, 'list')
    assert.equal(blocks.length, 1)
    assert.deepEqual(blocks[0], { blockId: blocks[0].blockId, nickname: '마리아B' })
    assert.notEqual(blocks[0].blockId, b)
    for (const z of [null, 77]) {
      for (const user of [a, b]) {
        const state = await live(user, null, z)
        assert.deepEqual(state.peers, [])
        assert.deepEqual(state.messages.map(m => m.mine), [true])
      }
    }
    await assert.rejects(call(a, 'report', other, 'spam'), missing)
    await call(c, 'unblock', blocks[0].blockId)
    assert.equal((await call(a, 'list')).blocks.length, 1)
    await call(a, 'unblock', blocks[0].blockId)
    await call(a, 'unblock', blocks[0].blockId)
    assert.equal((await live(a, null, 77)).peers.length, 1)
    assert.equal((await live(a, null, 77)).messages.length, 2)
    assert.equal(await evidence(), 1)
  })
  await t.test('moderator verifies exact pending report, resolves duplicates and removes evidence', async () => {
    await db.exec('reset role')
    const reports = (await db.query('select * from public.reports')).rows
    assert.equal(reports.length, 2)
    assert.ok(reports.every(r => r.detail === null && r.target_type === 'world_chat'))
    assert.equal(reports.find(r => r.reporter_user_id === b).reason, 'spam')
    await db.exec('set role service_role')
    const report = reports[0].id
    await assert.rejects(review('delete', a, report), missing)
    await assert.rejects(review('hide', id, report), { code: '22023' })
    await review('delete', id, report)
    assert.equal(await evidence(), 0)
    await assert.rejects(review('delete', id, report), missing)
    assert.deepEqual(await call(b, 'report', id, 'spam'), retry)
    assert.ok(!(await live(a)).messages.some(m => m.id === id))
    await db.exec('reset role')
    assert.equal(await result("select count(*)::int as result from public.reports where status='reviewed'"), 2)
    assert.equal(await result('select count(*)::int as result from public.admin_actions'), 1)
  })
  await t.test('time window, latest 24 messages, revoked access and evidence cleanup', async () => {
    const old = await result("insert into public.prayer_room_messages(user_id,body,created_at) values ($1,'old',now()-interval '16 minutes') returning id as result", [a])
    await assert.rejects(call(b, 'report', old, 'other'), missing)
    const shifted = await result("insert into public.prayer_room_messages(user_id,body,created_at) values ($1,'evicted',now()-interval '1 minute') returning id as result", [a])
    await db.query("insert into public.prayer_room_messages(user_id,body) select $1,'entry' from generate_series(1,24)", [a])
    await assert.rejects(call(b, 'block', shifted), missing)
    const msg = (await live(b)).messages[0].id
    await call(b, 'report', msg, 'other')
    await db.exec("update public.world_chat_evidence set expires_at = now()-interval '1 hour'")
    await db.query('update auth.users set eligible = false where id = $1', [b])
    await db.exec('set role service_role')
    await assert.rejects(call(b, 'list'), denied)
    await db.exec('delete from public.world_chat_evidence where expires_at <= now()')
    assert.equal(await evidence(), 0)
  })
})
