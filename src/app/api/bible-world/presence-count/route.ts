import { getCommunityRequestUser } from '@/lib/communityRequestUser'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { prayerRoomLiveVersion } from '@/lib/prayerRoomLive'
import {
  BIBLE_WORLD_PRESENCE_CACHE_CONTROL,
  BIBLE_WORLD_PRESENCE_WINDOW_SECONDS,
  EMPTY_BIBLE_WORLD_PRESENCE,
  presenceCountOrZero,
  type BibleWorldPresenceCount,
} from '@/lib/bibleWorldPresence'

const noStore = { 'Cache-Control': 'private, no-store' }
const cached = { 'Cache-Control': BIBLE_WORLD_PRESENCE_CACHE_CONTROL }

function errorCode(error: unknown): string {
  return typeof error === 'object' && error && 'code' in error && typeof error.code === 'string'
    ? error.code
    : 'unknown'
}

/**
 * GET /api/bible-world/presence-count
 *
 * Returns only `{ total, chapel, village }` — integer head-counts of eligible
 * members whose `prayer_room_presence` row is fresh (same 15-second window as
 * exchange_prayer_room_state_v3) and who are in the current world version (3):
 *   chapel  = chapel_z is not null (예배당)
 *   village = chapel_z is null     (예루살렘 마을)
 * total is the sum of the two, so the three numbers can never disagree.
 *
 * `select(..., { count: 'exact', head: true })` asks PostgREST for a HEAD
 * request: only Content-Range counts come back, no row (nickname, position,
 * visit id, user id) is ever transferred or serialized.
 */
export async function GET(request: Request) {
  const user = await getCommunityRequestUser(request)
  if (!user) {
    return Response.json({ error: '승인된 계정으로 로그인해주세요.' }, { status: 401, headers: noStore })
  }

  const since = new Date(Date.now() - BIBLE_WORLD_PRESENCE_WINDOW_SECONDS * 1000).toISOString()
  const freshPresence = () => supabaseAdmin
    .from('prayer_room_presence')
    .select('user_id', { count: 'exact', head: true })
    .eq('world_version', prayerRoomLiveVersion)
    .gt('last_seen', since)

  try {
    const [chapel, village] = await Promise.all([
      freshPresence().not('chapel_z', 'is', null),
      freshPresence().is('chapel_z', null),
    ])
    if (chapel.error || village.error) throw chapel.error ?? village.error
    const chapelCount = presenceCountOrZero(chapel.count)
    const villageCount = presenceCountOrZero(village.count)
    const body: BibleWorldPresenceCount = {
      total: chapelCount + villageCount,
      chapel: chapelCount,
      village: villageCount,
    }
    return Response.json(body, { headers: cached })
  } catch (error) {
    // Quiet zero fallback: the tab bar and picker must never break over a badge.
    console.error('Bible world presence count unavailable:', errorCode(error))
    return Response.json(EMPTY_BIBLE_WORLD_PRESENCE, { headers: noStore })
  }
}
