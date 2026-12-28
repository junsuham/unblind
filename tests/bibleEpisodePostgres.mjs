// BIBLE_QA_PGLITE=/absolute/path/to/@electric-sql/pglite/dist/index.js node --test tests/bibleEpisodePostgres.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { createEpisodeDatabase } from '../scripts/bible-world-art/episode-db.mjs'

const owner = '5774fdd1-31b9-49b9-879c-ddfc795ce001'
const other = '5774fdd1-31b9-49b9-879c-ddfc795ce002'

test('Jerusalem: private, atomic, ordered and recoverable progress in local PostgreSQL', async t => {
  const db = await createEpisodeDatabase(owner)
  t.after(() => db.close())
  const call = async (version = null, action = 'read', proof = null, id = owner) =>
    (await db.query('select public.bible_episode_progress_v1($1,$2,$3,$4) as result',
      [id, version, action, proof])).rows[0].result
  const count = async () => (await db.query('select count(*)::int as n from public.bible_episode_jerusalem_v1')).rows[0].n
  await db.query('insert into auth.users(id) values ($1)', [other])
  const empty = { version: 0, started: false, sites: [], complete: false }
  assert.deepEqual(await call(), { status: 200, progress: empty })
  assert.equal(await count(), 0, 'browsing must not enroll anyone')
  await t.test('browser roles cannot call RPC or read/change rows, even via direct Data API', async () => {
    const meta = await db.query("select relrowsecurity from pg_class where oid = 'public.bible_episode_jerusalem_v1'::regclass")
    assert.equal(meta.rows[0].relrowsecurity, true)
    for (const role of ['anon', 'authenticated']) {
      await db.exec('set role ' + role)
      await assert.rejects(call(), { code: '42501' })
      await assert.rejects(count(), { code: '42501' })
      await assert.rejects(db.exec('update public.bible_episode_jerusalem_v1 set complete=true'), { code: '42501' })
      await db.exec('reset role')
    }
  })
  await db.exec('set role service_role')
  await t.test('wrong phase, invalid answer, replay and stale writes do not advance', async () => {
    assert.deepEqual(await call(0, 'finish', '231'), { status: 422, progress: empty })
    assert.equal((await call(0, 'house', '231')).status, 422)
    const start = await call(0, 'start')
    assert.equal(start.status, 200)
    assert.equal(start.progress.version, 1)
    assert.deepEqual(await call(0, 'start'), { status: 409, progress: start.progress })
    for (const [action, proof] of [['temple', null], ['temple', '231'], ['finish', '231'], ['reset', null]]) {
      assert.deepEqual(await call(1, action, proof), { status: 422, progress: start.progress })
    }
    // PGlite runs a single backend: two clients submit the same snapshot
    // in succession. This checks stale-write rejection, not parallel locks.
    const a = await call(1, 'temple', '132')
    assert.equal(a.status, 200)
    assert.deepEqual(await call(1, 'bethesda', '312'), { status: 409, progress: a.progress })
    assert.deepEqual(await call(1, 'temple', '132'), { status: 409, progress: a.progress })
    assert.deepEqual(await call(2, 'temple', '132'), { status: 422, progress: a.progress })
    assert.deepEqual(await call(), a)
  })
  await t.test('free exploration order, final puzzle, reload and account isolation', async () => {
    assert.equal((await call(2, 'house', '231')).progress.version, 3)
    assert.equal((await call(3, 'bethesda', '312')).progress.version, 4)
    assert.equal((await call(4, 'finish', '132')).status, 422)
    const finish = await call(4, 'finish', '231')
    assert.deepEqual(finish, { status: 200, progress: {
      started: true, sites: ['temple', 'house', 'bethesda'], version: 5, complete: true,
    } })
    assert.deepEqual(await call(), finish)
    assert.deepEqual(await call(4, 'finish', '231'), { status: 409, progress: finish.progress })
    assert.deepEqual(await call(5, 'start'), { status: 422, progress: finish.progress })
    assert.deepEqual(await call(null, 'read', null, other), { status: 200, progress: empty })
  })
  await t.test('membership revocation stops access and account deletion removes progress', async () => {
    await db.exec('reset role')
    assert.equal(await count(), 1)
    await db.query('update auth.users set eligible = false where id = $1', [owner])
    await db.exec('set role service_role')
    await assert.rejects(call(), { code: '42501' })
    await assert.rejects(call(0, 'start'), { code: '42501' })
    await db.exec('reset role')
    await db.query('delete from auth.users where id = $1', [owner])
    assert.equal(await count(), 0)
  })
})
