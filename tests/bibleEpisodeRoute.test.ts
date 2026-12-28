import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GET, POST } from '@/app/api/bible-world/episode/route'
import { parseBibleEpisodeProgress } from '@/lib/bibleEpisodeState'
import { worldViewer } from '@/lib/worldViewer'

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), rpc: vi.fn(), limit: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/communityRequestUser', () => ({ getCommunityRequestUser: mocks.getUser }))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: { rpc: mocks.rpc } }))
vi.mock('@/lib/rateLimit', () => ({ consumeRequestRateLimit: mocks.limit }))

const base = 'https://world.test'
const url = base + '/api/bible-world/episode'
const send = (body: unknown, origin = base) => POST(new Request(url, {
  method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body),
}))
const read = () => GET(new Request(url))
const progress = { started: true, sites: ['bethesda'], complete: false, version: 2 }

describe('Bible World episode API', () => {
  beforeEach(() => {
    mocks.getUser.mockReset().mockResolvedValue({ id: 'member-a' })
    mocks.limit.mockReset().mockResolvedValue({ allowed: true, unavailable: false })
    mocks.rpc.mockReset().mockResolvedValue({ data: { status: 200, progress }, error: null })
  })

  it('returns only the authenticated account’s snapshot without shared caching', async () => {
    const response = await read()
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(await response.json()).toEqual({ progress })
    expect(mocks.rpc).toHaveBeenCalledWith('bible_episode_progress_v1', {
      p_user_id: 'member-a', p_version: null, p_action: 'read', p_proof: null,
    })
    expect(mocks.limit).not.toHaveBeenCalled()
  })

  it('denies guests, cross-origin form submissions, and exhausted write limits before mutation', async () => {
    mocks.getUser.mockResolvedValueOnce(null).mockResolvedValueOnce(null)
    expect((await read()).status).toBe(401)
    expect((await send({ action: 'start', version: 0 })).status).toBe(401)
    expect((await send({ action: 'start', version: 0 }, 'https://other.test')).status).toBe(403)
    mocks.limit.mockResolvedValueOnce({ allowed: false, unavailable: false, retryAfter: 16 })
    expect((await send({ action: 'start', version: 0 })).status).toBe(429)
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('rejects stale tab reads and saves before consuming the new account’s limits', async () => {
    const headers = { origin: base, 'X-World-Viewer': worldViewer('member-b') }
    const denied = [
      await GET(new Request(url, { headers })),
      await POST(new Request(url, { method: 'POST', headers, body: JSON.stringify({ version: 0, action: 'start' }) })),
    ]
    for (const result of denied) {
      expect(result.status).toBe(403)
      expect(await result.json()).not.toHaveProperty('progress')
    }
    expect(mocks.limit).not.toHaveBeenCalled()
    expect(mocks.rpc).not.toHaveBeenCalled()
    const viewer = worldViewer('member-a')
    expect(viewer).not.toContain('member-a')
    const current = await GET(new Request(url, { headers: { 'X-World-Viewer': viewer } }))
    expect(current.status).toBe(200)
    expect(mocks.rpc).toHaveBeenCalledWith('bible_episode_progress_v1', expect.objectContaining({ p_user_id: 'member-a' }))
  })

  it('rejects supplied identity, forged snapshots, invalid commands and malformed proof', async () => {
    for (const command of [
      { version: 0, action: 'start', user_id: 'member-b' }, { version: 0, action: 'read' },
      { ...progress, action: 'house', proof: '231' }, { action: 'reset' },
      { version: -1, action: 'start' }, { version: '1', action: 'start' },
      { version: 1, action: 'temple', proof: '222' }, { version: 1, action: 'temple', proof: 132 },
      { version: 3, action: 'finish' }, { version: 0, action: 'start', proof: '132' },
    ]) expect((await send(command)).status).toBe(400)
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('forwards only commands; preserves current progress on competing or invalid actions', async () => {
    await send({ version: 0, action: 'start' })
    expect(mocks.rpc).toHaveBeenLastCalledWith('bible_episode_progress_v1', {
      p_user_id: 'member-a', p_version: 0, p_action: 'start', p_proof: null,
    })
    for (const status of [409, 422]) {
      mocks.rpc.mockResolvedValueOnce({ data: { status, progress }, error: null })
      const response = await send({ version: 1, action: 'house', proof: '231' })
      expect(response.status).toBe(status)
      expect(await response.json()).toMatchObject({ progress, error: expect.any(String) })
      expect(mocks.rpc).toHaveBeenLastCalledWith('bible_episode_progress_v1', {
        p_user_id: 'member-a', p_version: 1, p_action: 'house', p_proof: '231',
      })
    }
  })

  it('fails closed on outages, authorization changes, and inconsistent snapshots', async () => {
    mocks.rpc.mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce({ data: null, error: { code: 'PGRST202' } })
      .mockResolvedValueOnce({ data: { status: 200, progress: { ...progress, complete: true } } })
      .mockResolvedValueOnce({ data: null, error: { code: '42501' } })
    for (const status of [503, 503, 503, 403]) {
      const response = await read()
      expect(response.status).toBe(status)
      expect(await response.json()).not.toHaveProperty('progress')
    }
    expect(parseBibleEpisodeProgress({ ...progress, sites: ['house', 'house'], version: 3 })).toBeNull()
    expect(parseBibleEpisodeProgress({ ...progress, sites: ['missing'] })).toBeNull()
    expect(parseBibleEpisodeProgress({ ...progress, started: false, version: 1 })).toBeNull()
  })
})
