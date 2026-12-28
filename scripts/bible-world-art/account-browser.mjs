import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createServerClient } from '@supabase/ssr'

// Use in a fresh Playwright context. No account data is returned to the UI
// helper; cookies come directly from a fresh, local GoTrue password grant.
export async function attachAccount(context, toolsDir, label, { persistentCookies = false } = {}) {
  assert.ok(label === 'A' || label === 'B')
  const local = JSON.parse(await readFile(resolve(toolsDir, 'qa-local-session.json'), 'utf8'))
  assert.match(local.origin, /^http:\/\/localhost:\d+$/)
  assert.match(local.endpoint, /^http:\/\/127\.0\.0\.1:\d+$/)
  const { email, password, viewer } = local.accounts[label]
  assert.match(email, /^qa-[ab]@example\.invalid$/)
  const client = createServerClient(local.endpoint, local.key, {
    global: { fetch: (url, options) => fetch(url, { ...options, redirect: 'error' }) },
    cookies: {
      getAll: async () => (await context.cookies(local.origin)).map(({ name, value }) => ({ name, value })),
      setAll: async (values) => {
        await context.addCookies(
          values.map(({ name, value, options }) => ({
            name, value, url: local.origin, sameSite: 'Lax',
            ...(persistentCookies && typeof options?.maxAge === 'number'
              ? { expires: Math.floor(Date.now() / 1000) + options.maxAge }
              : {}),
          })),
        )
      },
    },
  })
  const { data, error } = await client.auth.signInWithPassword({ email, password })
  if (error || !data.session || data.user?.email !== email) throw Error('Local GoTrue browser grant failed')
  return { origin: local.origin, viewer }
}
