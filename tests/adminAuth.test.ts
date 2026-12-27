import { beforeEach, describe, expect, it, vi } from 'vitest'

const cookiesMock = vi.fn()
const getUserMock = vi.fn()
const isAdminUserMock = vi.fn()

vi.mock('next/headers', () => ({ cookies: () => cookiesMock() }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))
vi.mock('@/lib/adminRole', () => ({ isAdminUser: (...args: unknown[]) => isAdminUserMock(...args) }))
vi.mock('@/lib/requestUser', () => ({ getRequestUser: vi.fn() }))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/supabaseServer', () => ({
  createServerSupabase: async () => ({ auth: { getUser: () => getUserMock() } }),
}))

import { isCurrentUserAdmin } from '../src/lib/adminAuth'

describe('isCurrentUserAdmin', () => {
  beforeEach(() => {
    process.env.ADMIN_SESSION_TOKEN = 'ci-session-token-at-least-24-characters'
    cookiesMock.mockReset()
    getUserMock.mockReset()
    isAdminUserMock.mockReset()
  })

  it('accepts a matching admin_session cookie', async () => {
    cookiesMock.mockResolvedValue({ get: () => ({ value: 'ci-session-token-at-least-24-characters' }) })
    expect(await isCurrentUserAdmin()).toBe(true)
    expect(getUserMock).not.toHaveBeenCalled()
  })

  it('falls back to the signed-in user admin role', async () => {
    cookiesMock.mockResolvedValue({ get: () => ({ value: 'wrong' }) })
    getUserMock.mockResolvedValue({ data: { user: { id: 'u1', email: 'admin@example.com' } } })
    isAdminUserMock.mockResolvedValue(true)
    expect(await isCurrentUserAdmin()).toBe(true)
  })

  it('returns false for regular users and never throws', async () => {
    cookiesMock.mockResolvedValue({ get: () => ({ value: undefined }) })
    getUserMock.mockResolvedValue({ data: { user: { id: 'u2', email: 'member@example.com' } } })
    isAdminUserMock.mockResolvedValue(false)
    expect(await isCurrentUserAdmin()).toBe(false)

    cookiesMock.mockRejectedValue(new Error('outside request'))
    expect(await isCurrentUserAdmin()).toBe(false)

    cookiesMock.mockResolvedValue({ get: () => ({ value: undefined }) })
    getUserMock.mockRejectedValue(new Error('supabase down'))
    expect(await isCurrentUserAdmin()).toBe(false)
  })
})
