import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { POST } from '../src/app/api/prayer-room/safety/route'
import { POST as moderate } from '../src/app/api/admin/moderate/route'
import { worldViewer } from '../src/lib/worldViewer'

const { user, admin, rpc, guard, from } = vi.hoisted(() => ({
  user: vi.fn(), admin: vi.fn(), rpc: vi.fn(), guard: vi.fn(), from: vi.fn(),
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/communityRequestUser', () => ({ getCommunityRequestUser: user }))
vi.mock('@/lib/mutationGuard', () => ({ guardMutation: guard }))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: { rpc, from } }))
vi.mock('@/lib/adminAuth', () => ({ isAdminRequest: admin }))
vi.mock('@/lib/requestUser', () => ({ getRequestUser: user }))

const owner = '00000000-0000-4000-8000-000000000001'
const messageId = '00000000-0000-4000-8000-000000000002'
const reportId = '00000000-0000-4000-8000-000000000003'
const report = { action: 'report', messageId, reason: 'attack' }
const request = (body: unknown, viewer: string | null = worldViewer(owner)) =>
  new Request('https://app.example/api/prayer-room/safety', {
    method: 'POST', body: JSON.stringify(body), headers: viewer ? { 'X-World-Viewer': viewer } : {},
  })
const review = (changes = {}) => moderate(new NextRequest('https://app.example/api/admin/moderate', {
  method: 'POST', body: JSON.stringify({
    action: 'delete', targetType: 'world_chat', reportId, targetId: messageId, ...changes,
  }),
}))

beforeEach(() => {
  vi.resetAllMocks()
  user.mockResolvedValue({ id: owner })
  guard.mockResolvedValue(null)
  rpc.mockResolvedValue({ data: { ok: true }, error: null })
})

describe('world chat member boundary', () => {
  it('rejects missing, stale or revoked sessions before querying message data', async () => {
    user.mockResolvedValueOnce(null)
    expect((await POST(request(report))).status).toBe(401)
    expect((await POST(request(report, null))).status).toBe(403)
    expect((await POST(request(report, worldViewer(messageId)))).status).toBe(403)
    expect(rpc).not.toHaveBeenCalled()
  })
  it('rejects invalid ids, inherited property names, and unknown reasons', async () => {
    for (const body of [{}, { action: 'block', blockedUserId: owner }, { ...report, messageId: 'invalid' },
      { ...report, reason: 'constructor' }, { ...report, reason: 'private' }, { action: 'unblock', messageId }]) {
      expect((await POST(request(body))).status).toBe(400)
    }
    expect(rpc).not.toHaveBeenCalled()
  })
  it('passes only authenticated identity, id and reason; never echoes other user data', async () => {
    rpc.mockResolvedValueOnce({ data: { ok: true, duplicate: true, author_user_id: owner } })
    const response = await POST(request({ ...report, text: 'forged', userId: messageId, nickname: 'forged' }))
    expect(rpc).toHaveBeenCalledWith('world_chat_safety', {
      p_user_id: owner, p_item_id: messageId, p_action: 'report', p_reason: 'attack',
    })
    expect(guard).toHaveBeenCalledWith(expect.anything(), {
      bucket: 'report-create', identity: owner, limit: 10, windowSeconds: 3600,
    })
    expect(response.headers.get('Cache-Control')).toContain('no-store')
    expect(await response.json()).toEqual({ ok: true, duplicate: true })
  })
  it('returns only opaque block handles and nicknames; limits mutations separately', async () => {
    rpc.mockResolvedValueOnce({ data: { ok: true, blocks: [{ blockId: reportId, nickname: '가명', blocked_user_id: owner }] } })
    expect(await (await POST(request({ action: 'list' }))).json()).toEqual({
      ok: true, blocks: [{ blockId: reportId, nickname: '가명' }],
    })
    await POST(request({ action: 'unblock', blockId: reportId }))
    expect(rpc).toHaveBeenLastCalledWith('world_chat_safety', {
      p_user_id: owner, p_item_id: reportId, p_action: 'unblock', p_reason: null,
    })
    guard.mockResolvedValueOnce(new Response(null, { status: 429 }))
    expect((await POST(request({ action: 'block', messageId }))).status).toBe(429)
    expect(rpc).toHaveBeenCalledTimes(2)
  })
  it('does not disclose hidden, expired or unauthorized target data', async () => {
    for (const [code, status] of [['42501', 403], ['P0002', 404]]) {
      rpc.mockResolvedValueOnce({ data: null, error: { code, message: 'private' } })
      const response = await POST(request(report))
      expect(response.status).toBe(status)
      expect(await response.text()).not.toContain('private')
    }
  })
})

describe('world chat admin approval', () => {
  it('requires admin rights, matching report id and an allowed action', async () => {
    expect((await review()).status).toBe(401)
    admin.mockResolvedValue(true)
    expect((await review({ reportId: null })).status).toBe(400)
    expect((await review({ action: 'restore' })).status).toBe(400)
    expect(rpc).not.toHaveBeenCalled()
  })
  it('cannot use board actions to resolve an unrelated chat report', async () => {
    admin.mockResolvedValue(true)
    const q = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: null }) }
    from.mockReturnValue(q)
    expect((await review({ targetType: 'post', memo: '신고 검토' })).status).toBe(400)
    expect(q.eq).toHaveBeenCalledWith('target_type', 'post')
    expect(rpc).not.toHaveBeenCalled()
  })
  it('does not persist arbitrary chat contents in admin notes', async () => {
    admin.mockResolvedValue(true)
    expect((await review({ memo: 'private' })).status).toBe(200)
    expect(rpc).toHaveBeenCalledWith('moderate_world_chat', {
      p_report_id: reportId, p_target_id: messageId, p_action: 'delete', p_admin_email: 'admin-session',
      p_memo: expect.not.stringContaining('private'),
    })
  })
})
