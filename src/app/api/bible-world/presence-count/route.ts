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
 * GET /api/bible-world/presence-count — PUBLIC, numbers only.
 *
 * Approved 2026-12-30: signed-out guests of the Bible World may read the same
 * head-count as members, so there is no auth gate here any more. The response
 * is identical for everyone and carries no personal data.
 *
 * Returns only `{ total, chapel, village }` — integer head-counts of eligible
 * members whose `prayer_room_presence` row is fresh (same 15-second window as
 * exchange_prayer_room_state_v3) and who are in the current world version (3):
 *   chapel  = chapel_z is not null (예배당)
 *   village = chapel_z is null     (예루살렘 마을)
 * total is the sum of the two, so the three numbers can never disagree.
 * Guests themselves are not counted: only signed-in members have a presence
 * row (written by the v3 RPC), which is why a room with only guests can read 0.
 *
 * `prayer_room_presence` revokes SELECT from anon/authenticated, so the count
 * runs with the service client — the smallest possible scope:
 * `select('user_id', { count: 'exact', head: true })` asks PostgREST for a HEAD
 * request, so only Content-Range counts come back. No row (nickname, position,
 * visit id, user id) is ever transferred, serialized or logged.
 *
 * `Cache-Control: private, max-age=15` keeps the response short-lived and out
 * of shared caches; the client polls at most once per 40 s while visible.
 */
export async function GET() {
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
    // Quiet zero fallback: the tab bar, picker and 3D HUD must never break over a badge.
    console.error('Bible world presence count unavailable:', errorCode(error))
    return Response.json(EMPTY_BIBLE_WORLD_PRESENCE, { headers: noStore })
  }
}
