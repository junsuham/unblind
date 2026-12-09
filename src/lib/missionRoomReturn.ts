export const MISSION_ROOM_CREATION_PATH = '/recreation/mission'
export type MissionRoomReturn = typeof MISSION_ROOM_CREATION_PATH

export function getMissionRoomReturn(value: unknown): MissionRoomReturn | undefined {
  return value === MISSION_ROOM_CREATION_PATH ? MISSION_ROOM_CREATION_PATH : undefined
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
  if (getMissionRoomReturn(next)) params.set('next', MISSION_ROOM_CREATION_PATH)
  if (error) params.set('error', error)
  return params.size ? `${pathname}?${params}` : pathname
}
