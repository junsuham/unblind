export const MISSION_ROOM_CREATION_PATH = '/recreation/mission'
/**
 * The public 바이블 월드 share page sends guests to /pray. Keeping '/pray' in
 * the same exact allowlist lets /login, the OAuth callback, onboarding,
 * profile setup and pending approval bring guests straight back to it.
 */
export const BIBLE_WORLD_PRAY_PATH = '/pray'

export type MissionRoomReturn = typeof MISSION_ROOM_CREATION_PATH | typeof BIBLE_WORLD_PRAY_PATH

const SAFE_GATED_RETURN_PATHS: readonly MissionRoomReturn[] = [
  MISSION_ROOM_CREATION_PATH,
  BIBLE_WORLD_PRAY_PATH,
]

/** Exact allowlist lookup: anything other than the two gated destinations is dropped. */
export function getMissionRoomReturn(value: unknown): MissionRoomReturn | undefined {
  return typeof value === 'string' && (SAFE_GATED_RETURN_PATHS as readonly string[]).includes(value)
    ? (value as MissionRoomReturn)
    : undefined
}

export function getSafeWebAuthReturn(value: unknown): '/' | '/admin' | MissionRoomReturn {
  return getMissionRoomReturn(value) ?? (value === '/admin' ? '/admin' : '/')
}

export function getMissionRoomGatePath(
  pathname: '/login' | '/profile/setup' | '/pending' | '/onboarding',
  next?: MissionRoomReturn,
  error?: string,
) {
  const params = new URLSearchParams()
  const safeNext = getMissionRoomReturn(next)
  if (safeNext) params.set('next', safeNext)
  if (error) params.set('error', error)
  return params.size ? `${pathname}?${params}` : pathname
}
