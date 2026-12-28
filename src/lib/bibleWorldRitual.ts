import { bibleVerses, type BibleVerse } from './bibleVerses'

/**
 * 바이블 월드 "오늘의 말씀 두루마리 · 7일 조용한 출석 스탬프" 클라이언트 전용 로직.
 *
 * Everything here is deterministic and localStorage-only: no database rows,
 * no network calls. Braille-free 1st-century imagery (olive-oil lamps and
 * scrolls) is copy-level and lives with the UI, while the pure date/verse
 * selection rules stay unit-testable in the Node test runner.
 */
export const RITUAL_STORAGE_KEY = 'bw:ritual-stamps:v1'
export const RITUAL_RETENTION_DAYS = 35
export const RITUAL_WEEK_DAYS = 7

export type RitualSpace = 'chapel' | 'jerusalem'
export type RitualState = { dates: string[] }
export type RitualStorage = Pick<Storage, 'getItem' | 'setItem'>

const KST_OFFSET_MS = 9 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
const WEEKDAYS_KO = ['일', '월', '화', '수', '목', '금', '토'] as const

const pad2 = (value: number) => String(value).padStart(2, '0')

export function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const match = DATE_KEY_PATTERN.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function dateKeyToUtcMs(dateKey: string): number {
  const [year, month, day] = dateKey.split('-').map(Number)
  return Date.UTC(year, month - 1, day)
}

function utcMsToDateKey(ms: number): string {
  const date = new Date(ms)
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`
}

/** Asia/Seoul (KST, UTC+9) 기준 오늘 날짜 키 YYYY-MM-DD. */
export function getTodayKstKey(now: Date = new Date()): string {
  const kst = new Date(now.getTime() + KST_OFFSET_MS)
  return `${kst.getUTCFullYear()}-${pad2(kst.getUTCMonth() + 1)}-${pad2(kst.getUTCDate())}`
}

/** 달력 날짜 키를 일 단위로 이동한다. 잘못된 키는 그대로 돌려준다. */
export function shiftDateKey(dateKey: string, days: number): string {
  if (!isDateKey(dateKey)) return dateKey
  return utcMsToDateKey(dateKeyToUtcMs(dateKey) + days * DAY_MS)
}

/** 화면 상단용 한국어 날짜: `2026. 12. 28` */
export function formatKoreanDate(dateKey: string): string {
  if (!isDateKey(dateKey)) return dateKey
  const [year, month, day] = dateKey.split('-').map(Number)
  return `${year}. ${month}. ${day}`
}

/** 일요일 시작 요일 라벨(일, 월, …). */
export function getWeekdayKo(dateKey: string): string {
  if (!isDateKey(dateKey)) return ''
  return WEEKDAYS_KO[new Date(dateKeyToUtcMs(dateKey)).getUTCDay()]
}

export function getDayNumber(dateKey: string): string {
  if (!isDateKey(dateKey)) return ''
  return String(Number(dateKey.slice(8, 10)))
}

function hashDateKey(dateKey: string): number {
  // FNV-1a 32-bit: stable across runtimes so the same date always selects the same verse.
  let hash = 2166136261
  for (let index = 0; index < dateKey.length; index += 1) {
    hash ^= dateKey.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export function getDailyVerseIndex(dateKey: string): number {
  return hashDateKey(dateKey) % bibleVerses.length
}

/** 날짜 해시 기반 결정적 선택 — 같은 날에는 항상 같은 말씀. */
export function getDailyBibleVerse(dateKey: string): BibleVerse {
  return bibleVerses[getDailyVerseIndex(dateKey)]
}

export function normalizeRitualState(raw: unknown): RitualState {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { dates?: unknown }).dates)
      ? (raw as { dates: unknown[] }).dates
      : []
  const dates = Array.from(new Set(list.filter(isDateKey))).sort()
  return { dates }
}

function resolveStorage(storage?: RitualStorage | null): RitualStorage | null {
  if (storage !== undefined) return storage
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    // Private mode or blocked storage must never break the sheet.
    return null
  }
}

export function loadRitualState(storage?: RitualStorage | null): RitualState {
  const store = resolveStorage(storage)
  if (!store) return { dates: [] }
  try {
    const raw = store.getItem(RITUAL_STORAGE_KEY)
    if (!raw) return { dates: [] }
    return normalizeRitualState(JSON.parse(raw))
  } catch {
    return { dates: [] }
  }
}

export function saveRitualState(state: RitualState, storage?: RitualStorage | null): RitualState {
  const normalized = normalizeRitualState(state)
  const store = resolveStorage(storage)
  if (store) {
    try {
      store.setItem(RITUAL_STORAGE_KEY, JSON.stringify({ dates: normalized.dates }))
    } catch {
      // Storage full or blocked: keep the in-memory stamp for this session.
    }
  }
  return normalized
}

/** 기준일을 포함한 최근 35일만 남긴다. */
export function trimRitualState(state: RitualState, referenceDateKey: string): RitualState {
  if (!isDateKey(referenceDateKey)) return normalizeRitualState(state)
  const oldest = shiftDateKey(referenceDateKey, -(RITUAL_RETENTION_DAYS - 1))
  const dates = normalizeRitualState(state).dates.filter((date) => date >= oldest && date <= referenceDateKey)
  return { dates }
}

export function markRitualStamp(state: RitualState, dateKey: string): RitualState {
  if (!isDateKey(dateKey)) return normalizeRitualState(state)
  const dates = Array.from(new Set([...normalizeRitualState(state).dates, dateKey])).sort()
  return trimRitualState({ dates }, dateKey)
}

export function hasStampedToday(state: RitualState, dateKey: string): boolean {
  return state.dates.includes(dateKey)
}

/** 기준일을 포함한 최근 7일 키(오래된 날 → 오늘 순). */
export function getRecentSevenDays(dateKey: string): string[] {
  if (!isDateKey(dateKey)) return []
  return Array.from({ length: RITUAL_WEEK_DAYS }, (_, index) => shiftDateKey(dateKey, index - (RITUAL_WEEK_DAYS - 1)))
}

/**
 * 연속 출석 일수. 오늘 스탬프가 있으면 오늘부터, 아직 없으면 어제부터
 * 거꾸로 이어진 날을 센다(오늘 아직 안 받아도 어제까지의 연속은 유지).
 */
export function computeRitualStreak(dates: readonly string[], todayKey: string): number {
  if (!isDateKey(todayKey)) return 0
  const stamped = new Set(dates.filter(isDateKey))
  let cursor = stamped.has(todayKey) ? todayKey : shiftDateKey(todayKey, -1)
  let streak = 0
  while (stamped.has(cursor)) {
    streak += 1
    cursor = shiftDateKey(cursor, -1)
  }
  return streak
}

export function countRecentStamps(state: RitualState, dateKey: string): number {
  return getRecentSevenDays(dateKey).filter((day) => state.dates.includes(day)).length
}

export type SevenDayStamp = {
  dateKey: string
  weekday: string
  dayNumber: string
  stamped: boolean
  isToday: boolean
}

export function getSevenDayStamps(state: RitualState, dateKey: string): SevenDayStamp[] {
  const stamped = new Set(state.dates)
  return getRecentSevenDays(dateKey).map((day) => ({
    dateKey: day,
    weekday: getWeekdayKo(day),
    dayNumber: getDayNumber(day),
    stamped: stamped.has(day),
    isToday: day === dateKey,
  }))
}

export function getRitualSpaceBadge(space: RitualSpace): string {
  return space === 'chapel' ? '회당에서' : '예루살렘에서'
}
