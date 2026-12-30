/**
 * Bible World live presence badge — shared, privacy-free aggregation helpers.
 *
 * The numbers come from the existing `prayer_room_presence` table that
 * `exchange_prayer_room_state_v3` (migration 20261217120000_world_chat_safety.sql)
 * maintains. A presence row is only "active" while
 * `last_seen > now() - interval '15 seconds'` — the exact freshness window the
 * RPC uses for its peers list. Because a row can only be written through that
 * RPC, every fresh row also passed `community_member_is_eligible` within the
 * last 15 seconds.
 *
 * Nothing here (or in the API route) ever handles a nickname, position, visit
 * or chat body: only three non-negative integers leave the server, and since
 * 2026-12-30 those three numbers are public — guests read the same head-count
 * with no sign-in, while every other prayer-room API still rejects guests.
 *
 * Only signed-in members who are inside the v3 world have a presence row, so a
 * guest sees the member head-count (possibly 0) rather than other guests.
 */

export const BIBLE_WORLD_PRESENCE_ENDPOINT = '/api/bible-world/presence-count'
/** Active presence freshness, identical to exchange_prayer_room_state_v3's 15-second peer window. */
export const BIBLE_WORLD_PRESENCE_WINDOW_SECONDS = 15
/** Short private browser cache so remounting the tab bar does not hit the DB again. */
export const BIBLE_WORLD_PRESENCE_CACHE_CONTROL = 'private, max-age=15'
/** Poll at most every 40 seconds while the tab is visible (30–45 s budget). */
export const BIBLE_WORLD_PRESENCE_POLL_MS = 40_000
/** Counts above this collapse to "9+" in the tiny tab badge. */
export const BIBLE_WORLD_PRESENCE_BADGE_CAP = 9

export type BibleWorldPresenceCount = {
  total: number
  chapel: number
  village: number
}

export const EMPTY_BIBLE_WORLD_PRESENCE: BibleWorldPresenceCount = {
  total: 0,
  chapel: 0,
  village: 0,
}

function integerOrZero(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0
}

/** Turns a DB count (possibly null on error) into a safe non-negative integer. */
export function presenceCountOrZero(value: unknown): number {
  return integerOrZero(value)
}

/**
 * Validates an API payload. Only the three integer fields are kept; any other
 * property an upstream response might carry is dropped before it reaches state
 * or the DOM. An inconsistent total is raised to chapel + village, never lowered.
 */
export function parseBibleWorldPresenceCount(value: unknown): BibleWorldPresenceCount | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const { total, chapel, village } = value as Record<string, unknown>
  if (![total, chapel, village].every((field) => typeof field === 'number' && Number.isSafeInteger(field) && field >= 0)) {
    return null
  }
  const chapelCount = chapel as number
  const villageCount = village as number
  return {
    total: Math.max(total as number, chapelCount + villageCount),
    chapel: chapelCount,
    village: villageCount,
  }
}

/** Tab badge text: hidden at 0, 1–9 as-is, 10+ as "9+". */
export function bibleWorldPresenceBadgeText(total: number): string | null {
  if (!Number.isSafeInteger(total) || total < 1) return null
  return total > BIBLE_WORLD_PRESENCE_BADGE_CAP ? `${BIBLE_WORLD_PRESENCE_BADGE_CAP}+` : String(total)
}

/** Screen-reader label for the Bible World tab; null while nobody is connected. */
export function bibleWorldPresenceAriaLabel(total: number): string | null {
  if (!Number.isSafeInteger(total) || total < 1) return null
  return `지금 ${total}명 접속 중`
}

/**
 * Calm one-line pill for the character picker:
 * "지금 예배당 2명 · 마을 1명 함께 있어요" (only the rooms with people are named).
 * At 0 it still answers so a visitor can tell the badge is live: "지금 0명 함께 있어요".
 */
export function bibleWorldPresencePillText(count: Pick<BibleWorldPresenceCount, 'chapel' | 'village'>): string {
  const chapel = integerOrZero(count.chapel)
  const village = integerOrZero(count.village)
  const rooms: string[] = []
  if (chapel > 0) rooms.push(`예배당 ${chapel}명`)
  if (village > 0) rooms.push(`마을 ${village}명`)
  return rooms.length ? `지금 ${rooms.join(' · ')} 함께 있어요` : '지금 0명 함께 있어요'
}

/** Compact in-world HUD badge text: "지금 3명" (also "지금 0명" so it never vanishes). */
export function bibleWorldPresenceHudText(total: unknown): string {
  return `지금 ${integerOrZero(total)}명`
}

/** Assistive label for the compact in-world HUD badge. */
export function bibleWorldPresenceHudAriaLabel(total: unknown): string {
  return `지금 ${integerOrZero(total)}명 접속 중`
}

export type BibleWorldPresenceControllerOptions = {
  fetchCount: () => Promise<BibleWorldPresenceCount | null>
  onChange: (count: BibleWorldPresenceCount) => void
  isVisible: () => boolean
  intervalMs?: number
  setIntervalFn?: (handler: () => void, ms: number) => number
  clearIntervalFn?: (id: number) => void
}

export type BibleWorldPresenceController = {
  poll: () => Promise<void>
  stop: () => void
}

/**
 * Polls the count endpoint on a fixed interval, only while the page is visible.
 * Overlapping requests are skipped, responses after stop() are ignored, and any
 * failure or malformed payload falls back to zero (which hides every badge).
 * The hook wires visibilitychange/pageshow into poll(); this controller stays
 * framework-free so it can be unit tested with fake timers in Node.
 */
export function createBibleWorldPresenceController({
  fetchCount,
  onChange,
  isVisible,
  intervalMs = BIBLE_WORLD_PRESENCE_POLL_MS,
  setIntervalFn = (handler, ms) => globalThis.setInterval(handler, ms) as unknown as number,
  clearIntervalFn = (id) => globalThis.clearInterval(id),
}: BibleWorldPresenceControllerOptions): BibleWorldPresenceController {
  let stopped = false
  let inFlight = false
  let sequence = 0

  async function poll() {
    if (stopped || inFlight || !isVisible()) return
    inFlight = true
    const run = sequence + 1
    sequence = run
    try {
      const next = await fetchCount()
      if (stopped || run !== sequence) return
      onChange(next ?? EMPTY_BIBLE_WORLD_PRESENCE)
    } catch {
      if (!stopped && run === sequence) onChange(EMPTY_BIBLE_WORLD_PRESENCE)
    } finally {
      if (run === sequence) inFlight = false
    }
  }

  const timer = setIntervalFn(() => { void poll() }, intervalMs)

  return {
    poll,
    stop() {
      stopped = true
      inFlight = false
      sequence += 1
      clearIntervalFn(timer)
    },
  }
}

/** Fetches and validates the count; null on any HTTP, network or parse failure. */
export async function fetchBibleWorldPresenceCount(
  fetcher: typeof fetch = fetch,
): Promise<BibleWorldPresenceCount | null> {
  try {
    // Default cache mode lets the 15-second private Cache-Control absorb quick remounts.
    const response = await fetcher(BIBLE_WORLD_PRESENCE_ENDPOINT, { signal: AbortSignal.timeout(8000) })
    if (!response.ok) return null
    return parseBibleWorldPresenceCount(await response.json())
  } catch {
    return null
  }
}
