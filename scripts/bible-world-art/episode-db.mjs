// Test-only PostgREST adapter for qa.mjs. No production credentials, network
// connections or persistent data: run the *real* episode SQL on in-memory PG.
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

export async function createEpisodeDatabase(ownerId) {
  const entry = process.env.BIBLE_QA_PGLITE
  if (!entry) throw new Error('Set BIBLE_QA_PGLITE to the local @electric-sql/pglite/dist/index.js file')
  const { PGlite } = await import(pathToFileURL(entry).href)
  const db = new PGlite()
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key, eligible boolean default true);
    create function public.community_member_is_eligible(actor uuid) returns boolean
      language sql security definer set search_path = ''
      as $$ select exists (select 1 from auth.users where id = actor and eligible) $$;
  `)
  await db.query('insert into auth.users(id) values ($1)', [ownerId])
  const migration = new URL('../../supabase/migrations/20261216100000_bible_episode.sql', import.meta.url)
  await db.exec(await readFile(migration, 'utf8'))
  return db
}

export async function createEpisodeDb(ownerId) {
  const db = await createEpisodeDatabase(ownerId)
  await db.exec('set role service_role')
  async function handle(req, res) {
    const send = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(data))
    }
    const path = new URL(req.url ?? '/', 'http://127.0.0.1').pathname
    if (req.method !== 'POST') return send(404, { message: 'No such fixture route' })
    try {
      let raw = ''
      for await (const chunk of req) raw += chunk
      const body = JSON.parse(raw)
      // Membership and watch limits are stand-ins; the episode migration is not.
      if (path === '/rest/v1/rpc/consume_rate_limit') {
        return send(200, [{ allowed: true, remaining: 29, retry_after: 0 }])
      }
      if (body.p_user_id !== ownerId) return send(403, { code: '42501' })
      if (path === '/rest/v1/rpc/community_member_is_eligible') return send(200, true)
      if (path !== '/rest/v1/rpc/bible_episode_progress_v1') return send(404, { message: 'No such fixture RPC' })
      const result = await db.query('select public.bible_episode_progress_v1($1, $2, $3, $4) as data',
        [ownerId, body.p_version, body.p_action, body.p_proof])
      send(200, result.rows[0].data)
    } catch (error) {
      send(500, { code: error.code ?? 'fixture-error', message: 'Local episode RPC failed' })
    }
  }
  return { handle, close: () => db.close() }
}
