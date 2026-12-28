/**
 * Bible World Step 3 — 1st-century synagogue ritual offerings.
 *
 * Shared allowlists, parsers and slot resolvers for the olive-oil lamp and
 * Ebenezer memorial stone. Slots 0–11 are the terracotta lamp ledge on the
 * left stone benches; slots 12–23 are the smooth memorial stone ledge on the
 * right. Nothing here accepts free text: an intention is one of six tags or
 * no tag at all.
 */

export const SYNAGOGUE_OFFERING_ENDPOINT = '/api/bible-world/synagogue-offerings'

export const SYNAGOGUE_OFFERING_KINDS = ['oil_lamp', 'memorial_stone'] as const
export type SynagogueOfferingKind = (typeof SYNAGOGUE_OFFERING_KINDS)[number]

export const SYNAGOGUE_INTENTION_TAGS = ['peace', 'gratitude', 'family', 'guidance', 'healing', 'church'] as const
export type SynagogueIntentionTag = (typeof SYNAGOGUE_INTENTION_TAGS)[number]

export const SYNAGOGUE_INTENTION_LABELS: Record<SynagogueIntentionTag, string> = {
  peace: '평안',
  gratitude: '감사',
  family: '가정',
  guidance: '인도',
  healing: '회복',
  church: '교회',
}

/** 12 clay lamps + 12 memorial stones = the 24 physical slots (0..23). */
export const SYNAGOGUE_LAMP_SLOT_COUNT = 12
export const SYNAGOGUE_STONE_SLOT_COUNT = 12
export const SYNAGOGUE_SLOT_COUNT = SYNAGOGUE_LAMP_SLOT_COUNT + SYNAGOGUE_STONE_SLOT_COUNT
export const SYNAGOGUE_LAMP_SLOTS = Array.from({ length: SYNAGOGUE_LAMP_SLOT_COUNT }, (_, index) => index)
export const SYNAGOGUE_STONE_SLOTS = Array.from({ length: SYNAGOGUE_STONE_SLOT_COUNT }, (_, index) => SYNAGOGUE_LAMP_SLOT_COUNT + index)

/** Gentle default lamps that keep the room alive even before the first visitor leaves one. */
export const SYNAGOGUE_DECOR_LAMP_SLOTS = [1, 6, 9] as const
export const SYNAGOGUE_DECOR_STONE_SLOTS: readonly number[] = []

/** Slot reserved for the honest local preview while the SQL migration is pending. */
export const SYNAGOGUE_PREVIEW_LAMP_SLOT = 0
export const SYNAGOGUE_PREVIEW_STONE_SLOT = 12

export const SYNAGOGUE_OFFERING_TTL_HOURS: Record<SynagogueOfferingKind, number> = {
  oil_lamp: 24,
  memorial_stone: 24 * 7,
}

export const SYNAGOGUE_OFFERING_LABELS = {
  oil_lamp: { action: '올리브유 등잔 켜기', done: '오늘 등잔 켜짐', duration: '24시간' },
  memorial_stone: { action: '에벤에셀 기념돌 놓기', done: '오늘 기념돌 놓음', duration: '7일' },
} as const

export const SYNAGOGUE_PREVIEW_BADGE = '저장소 연결 전 · 이 화면 미리보기만 동작'

export type SynagogueOffering = {
  slotIndex: number
  kind: SynagogueOfferingKind
  intentionTag: SynagogueIntentionTag | null
  isMine: boolean
  createdAt: string
  expiresAt: string
}

export type SynagogueOfferingCounts = { oil_lamp: number; memorial_stone: number }
export type SynagogueOfferingMine = { oil_lamp: boolean; memorial_stone: boolean }
export type SynagogueOfferingsPayload = {
  offerings: SynagogueOffering[]
  counts: SynagogueOfferingCounts
  mine: SynagogueOfferingMine
  dbReady: boolean
}
export type SynagogueOfferingPreview = { oil_lamp: boolean; memorial_stone: boolean }

export const EMPTY_SYNAGOGUE_OFFERINGS: SynagogueOfferingsPayload = {
  offerings: [],
  counts: { oil_lamp: 0, memorial_stone: 0 },
  mine: { oil_lamp: false, memorial_stone: false },
  dbReady: false,
}

export function isSynagogueOfferingKind(value: unknown): value is SynagogueOfferingKind {
  return typeof value === 'string' && (SYNAGOGUE_OFFERING_KINDS as readonly string[]).includes(value)
}

export function isSynagogueIntentionTag(value: unknown): value is SynagogueIntentionTag {
  return typeof value === 'string' && (SYNAGOGUE_INTENTION_TAGS as readonly string[]).includes(value)
}

export function slotRangeFor(kind: SynagogueOfferingKind) {
  return kind === 'oil_lamp'
    ? { first: 0, last: SYNAGOGUE_LAMP_SLOT_COUNT - 1 }
    : { first: SYNAGOGUE_LAMP_SLOT_COUNT, last: SYNAGOGUE_SLOT_COUNT - 1 }
}

export function isValidSlotForKind(kind: SynagogueOfferingKind, slotIndex: number) {
  const { first, last } = slotRangeFor(kind)
  return Number.isInteger(slotIndex) && slotIndex >= first && slotIndex <= last
}

const isoString = (value: unknown): string | null => {
  if (typeof value !== 'string' || !value) return null
  return Number.isFinite(Date.parse(value)) ? value : null
}

/** Parses one RPC row (snake_case projection) into the client shape. */
export function parseSynagogueOfferingRow(row: unknown): SynagogueOffering | null {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null
  const value = row as Record<string, unknown>
  const kind = value.kind
  const slot = value.slot_index
  if (!isSynagogueOfferingKind(kind) || typeof slot !== 'number' || !isValidSlotForKind(kind, slot)) return null
  const tag = value.intention_tag
  if (tag !== null && tag !== undefined && !isSynagogueIntentionTag(tag)) return null
  const createdAt = isoString(value.created_at)
  const expiresAt = isoString(value.expires_at)
  if (!createdAt || !expiresAt) return null
  return {
    slotIndex: slot,
    kind,
    intentionTag: isSynagogueIntentionTag(tag) ? tag : null,
    isMine: value.is_mine === true,
    createdAt,
    expiresAt,
  }
}

/** Keeps valid, unexpired rows and makes every slot unique (first row wins). */
export function parseSynagogueOfferingRows(value: unknown, now = Date.now()): SynagogueOffering[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const offerings: SynagogueOffering[] = []
  for (const row of value) {
    const offering = parseSynagogueOfferingRow(row)
    if (!offering) continue
    if (Date.parse(offering.expiresAt) <= now) continue
    const key = `${offering.kind}:${offering.slotIndex}`
    if (seen.has(key)) continue
    seen.add(key)
    offerings.push(offering)
  }
  return offerings.sort((a, b) => a.slotIndex - b.slotIndex)
}

export function summarizeSynagogueOfferings(offerings: readonly SynagogueOffering[]): {
  counts: SynagogueOfferingCounts
  mine: SynagogueOfferingMine
} {
  const counts: SynagogueOfferingCounts = { oil_lamp: 0, memorial_stone: 0 }
  const mine: SynagogueOfferingMine = { oil_lamp: false, memorial_stone: false }
  for (const offering of offerings) {
    counts[offering.kind] += 1
    if (offering.isMine) mine[offering.kind] = true
  }
  return { counts, mine }
}

export function buildSynagogueOfferingsPayload(
  offerings: readonly SynagogueOffering[], dbReady: boolean,
): SynagogueOfferingsPayload {
  const { counts, mine } = summarizeSynagogueOfferings(offerings)
  return { offerings: [...offerings], counts, mine, dbReady }
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/** Strict client-side check for a GET/POST response; counts are always re-derived. */
export function parseSynagogueOfferingsResponse(value: unknown, now = Date.now()): SynagogueOfferingsPayload | null {
  if (!isPlainObject(value)) return null
  if (!Array.isArray(value.offerings) || typeof value.dbReady !== 'boolean') return null
  const offerings = parseSynagogueOfferingRows(value.offerings, now)
  return buildSynagogueOfferingsPayload(offerings, value.dbReady)
}

/**
 * Strict allowlist for POST /api/bible-world/synagogue-offerings.
 * Only { kind, intention_tag } is accepted: no free-text prayer, nickname or id.
 */
export function parseSynagoguePlaceCommand(value: unknown): {
  kind: SynagogueOfferingKind
  intentionTag: SynagogueIntentionTag | null
} | null {
  if (!isPlainObject(value)) return null
  const keys = Object.keys(value)
  if (keys.some((key) => key !== 'kind' && key !== 'intention_tag')) return null
  if (!isSynagogueOfferingKind(value.kind)) return null
  const tag = value.intention_tag
  if (tag === undefined || tag === null) return { kind: value.kind, intentionTag: null }
  if (!isSynagogueIntentionTag(tag)) return null
  return { kind: value.kind, intentionTag: tag }
}

const MISSING_SCHEMA_CODES = new Set(['42P01', '42883', 'PGRST202', 'PGRST205'])

/** True while the SQL migration has not been applied to the live database yet. */
export function isSynagogueSchemaPending(error: unknown): boolean {
  if (!error) return false
  const code = typeof error === 'object' && error && 'code' in error ? String((error as { code?: unknown }).code ?? '') : ''
  if (MISSING_SCHEMA_CODES.has(code)) return true
  const message = typeof error === 'object' && error && 'message' in error
    ? String((error as { message?: unknown }).message ?? '')
    : String(error)
  return /could not find the function|does not exist|schema cache/i.test(message)
}

export type SynagogueSlotState = {
  slotIndex: number
  kind: SynagogueOfferingKind
  lit: boolean
  mine: boolean
  decor: boolean
  intentionTag: SynagogueIntentionTag | null
}

/**
 * Resolves the 24 physical slots: real active offerings first, then the
 * gentle default decor lamps on still-empty lamp slots. Never duplicates a slot.
 */
export function resolveSynagogueSlots(offerings: readonly SynagogueOffering[]): SynagogueSlotState[] {
  const slots: SynagogueSlotState[] = []
  for (let index = 0; index < SYNAGOGUE_SLOT_COUNT; index++) {
    slots.push({
      slotIndex: index,
      kind: index < SYNAGOGUE_LAMP_SLOT_COUNT ? 'oil_lamp' : 'memorial_stone',
      lit: false, mine: false, decor: false, intentionTag: null,
    })
  }
  for (const offering of offerings) {
    if (!isValidSlotForKind(offering.kind, offering.slotIndex)) continue
    const slot = slots[offering.slotIndex]
    if (slot.lit) continue
    slot.lit = true
    slot.mine = offering.isMine
    slot.intentionTag = offering.intentionTag
  }
  for (const index of SYNAGOGUE_DECOR_LAMP_SLOTS) {
    const slot = slots[index]
    if (slot && !slot.lit) { slot.lit = true; slot.decor = true }
  }
  for (const index of SYNAGOGUE_DECOR_STONE_SLOTS) {
    const slot = slots[index]
    if (slot && !slot.lit) { slot.lit = true; slot.decor = true }
  }
  return slots
}

/** Merges the local preview (only while dbReady === false) into the payload. */
export function applySynagoguePreview(
  payload: SynagogueOfferingsPayload,
  preview: SynagogueOfferingPreview,
  now = new Date(),
): SynagogueOfferingsPayload {
  if (payload.dbReady) return payload
  const offerings = [...payload.offerings]
  const add = (kind: SynagogueOfferingKind, slotIndex: number) => {
    if (!preview[kind]) return
    if (offerings.some((offering) => offering.kind === kind && offering.isMine)) return
    const expires = new Date(now.getTime() + SYNAGOGUE_OFFERING_TTL_HOURS[kind] * 3_600_000)
    offerings.push({
      slotIndex, kind, intentionTag: null, isMine: true,
      createdAt: now.toISOString(), expiresAt: expires.toISOString(),
    })
  }
  add('oil_lamp', SYNAGOGUE_PREVIEW_LAMP_SLOT)
  add('memorial_stone', SYNAGOGUE_PREVIEW_STONE_SLOT)
  return buildSynagogueOfferingsPayload(offerings, false)
}
