import { beforeEach, describe, expect, it, vi } from 'vitest'
import { requireBetaUser } from '../src/lib/betaAuth'
import {
  getMissionRoomGatePath,
  getMissionRoomReturn,
  getSafeWebAuthReturn,
  MISSION_ROOM_CREATION_PATH,
} from '../src/lib/missionRoomReturn'

const { getUser, from } = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn() }))

vi.mock('@/lib/supabaseServer', () => ({
  createServerSupabase: async () => ({ auth: { getUser }, from }),
}))
vi.mock('next/navigation', () => ({
  redirect: (location: string) => { throw new Error(location) },
}))

const verifiedUser = {
  id: 'organizer',
  email: 'organizer@example.com',
  app_metadata: { provider: 'google' },
}
const completedProfile = { completed_at: '2026-12-01', reference_age: 29, nickname: '청년' }
const approvedUser = { status: 'active', agreed_at: '2026-12-02' }

function setSession(profile: unknown, allowed: unknown) {
  getUser.mockResolvedValue({ data: { user: verifiedUser }, error: null })
  from.mockImplementation((table: string) => {
    const query = {
      select: () => query,
      eq: () => query,
      ilike: () => query,
      maybeSingle: async () => ({ data: table === 'user_profiles' ? profile : allowed }),
    }
    return query
  })
}

describe('public kit room creation continuation', () => {
  beforeEach(() => {
    getUser.mockReset()
    from.mockReset()
  })

  it('retains the exact room creation page but does not accept arbitrary return paths', () => {
    expect(getSafeWebAuthReturn(MISSION_ROOM_CREATION_PATH)).toBe(MISSION_ROOM_CREATION_PATH)
    expect(getSafeWebAuthReturn('/admin')).toBe('/admin')
    for (const path of ['https://elsewhere.invalid', '//elsewhere.invalid', '/\\elsewhere.invalid',
      '/recreation/mission/another-room', '/recreation/mission?foo=bar', [MISSION_ROOM_CREATION_PATH]]) {
      expect(getSafeWebAuthReturn(path)).toBe('/')
      expect(getMissionRoomReturn(path)).toBeUndefined()
    }
  })

  it('keeps the return destination in recoverable sign-in errors', () => {
    const url = new URL(getMissionRoomGatePath('/login', MISSION_ROOM_CREATION_PATH, '다시 로그인해주세요.'), 'https://app.example')
    expect(url.pathname).toBe('/login')
    expect(url.searchParams.get('next')).toBe(MISSION_ROOM_CREATION_PATH)
    expect(url.searchParams.get('error')).toBe('다시 로그인해주세요.')
  })

  it('asks a guest to log in and preserves the original behavior of other pages', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null })
    await expect(requireBetaUser(MISSION_ROOM_CREATION_PATH)).rejects.toThrow('/login?next=%2Frecreation%2Fmission')
    await expect(requireBetaUser()).rejects.toThrow(/^\/login$/)
    expect(from).not.toHaveBeenCalled()
  })

  it('does not bypass profile, age, approval or agreement gates', async () => {
    setSession(null, approvedUser)
    await expect(requireBetaUser(MISSION_ROOM_CREATION_PATH)).rejects.toThrow('/profile/setup?next=%2Frecreation%2Fmission')
    setSession({ ...completedProfile, reference_age: 19 }, approvedUser)
    await expect(requireBetaUser(MISSION_ROOM_CREATION_PATH)).rejects.toThrow('/profile/setup?next=%2Frecreation%2Fmission')
    setSession(completedProfile, { ...approvedUser, status: 'blocked' })
    await expect(requireBetaUser(MISSION_ROOM_CREATION_PATH)).rejects.toThrow('/pending?next=%2Frecreation%2Fmission')
    setSession(completedProfile, { ...approvedUser, agreed_at: null })
    await expect(requireBetaUser(MISSION_ROOM_CREATION_PATH)).rejects.toThrow('/onboarding?next=%2Frecreation%2Fmission')
    setSession({ ...completedProfile, reference_age: null }, approvedUser)
    await expect(requireBetaUser(MISSION_ROOM_CREATION_PATH)).rejects.toThrow('/profile/setup?next=%2Frecreation%2Fmission')
    setSession({ ...completedProfile, reference_age: 60 }, approvedUser)
    await expect(requireBetaUser(MISSION_ROOM_CREATION_PATH)).resolves.toMatchObject({ user: verifiedUser })
    setSession(completedProfile, approvedUser)
    await expect(requireBetaUser(MISSION_ROOM_CREATION_PATH)).resolves.toMatchObject({ user: verifiedUser })
  })
})
