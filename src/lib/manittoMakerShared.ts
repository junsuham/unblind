export const MANITTO_MAKER_MIN_MEMBERS = 2
export const MANITTO_MAKER_MAX_MEMBERS = 50
export const MANITTO_MAKER_DEFAULT_CAPACITY = 20
export const MANITTO_MAKER_TOKEN_HEADER = 'x-manitto-maker-guest-token'

export const MANITTO_MAKER_STORY_MIN_LENGTH = 2
export const MANITTO_MAKER_STORY_MAX_LENGTH = 120

export function isManittoMakerToken(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value)
}

export function isManittoMakerCode(value: string): boolean {
  return /^[A-Za-z0-9_-]{12}$/.test(value)
}

export function normalizeManittoMakerName(value: string): string {
  return value.trim().replace(/\s+/g, ' ')
}

export function isManittoMakerName(value: string): boolean {
  return value.length >= 1 && value.length <= 24 && !/[\p{Cc}\p{Cf}]/u.test(value)
}

export function isManittoMakerTitle(value: string): boolean {
  return value.length >= 2 && value.length <= 60 && !/[\p{Cc}\p{Cf}]/u.test(value)
}

export function isManittoMakerCapacity(value: number): boolean {
  return Number.isInteger(value) && value >= MANITTO_MAKER_MIN_MEMBERS && value <= MANITTO_MAKER_MAX_MEMBERS
}

// "진짜 진짜 가짜" (two truths, one lie): each participant writes about themselves.
export type ManittoMakerTwoTruths = {
  truth1: string
  truth2: string
  lie: string
  updatedAt?: string
}

export type ManittoMakerTwoTruthsInput = {
  truth1: string
  truth2: string
  lie: string
}

export type NormalizeTwoTruthsResult =
  | { ok: true; value: ManittoMakerTwoTruthsInput }
  | { ok: false; error: string }

const storyControlPattern = /[\p{Cc}\p{Cf}]/gu

const storyFieldLabels: Record<keyof ManittoMakerTwoTruthsInput, { subject: string; object: string }> = {
  truth1: { subject: '진짜 이야기 1은', object: '진짜 이야기 1을' },
  truth2: { subject: '진짜 이야기 2는', object: '진짜 이야기 2를' },
  lie: { subject: '가짜 이야기 1은', object: '가짜 이야기 1을' },
}

function normalizeStorySentence(
  value: unknown,
  label: { subject: string; object: string },
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof value !== 'string') return { ok: false, error: `${label.object} 입력해 주세요.` }
  const cleaned = value.replace(storyControlPattern, ' ').replace(/\s+/g, ' ').trim()
  if (cleaned.length < MANITTO_MAKER_STORY_MIN_LENGTH || cleaned.length > MANITTO_MAKER_STORY_MAX_LENGTH) {
    return {
      ok: false,
      error: `${label.subject} ${MANITTO_MAKER_STORY_MIN_LENGTH}~${MANITTO_MAKER_STORY_MAX_LENGTH}자로 입력해 주세요.`,
    }
  }
  return { ok: true, value: cleaned }
}

// Trims and collapses whitespace, drops control/format characters, and requires
// three distinct 2~120 character stories before anything is written to the DB.
export function normalizeTwoTruthsInput(value: unknown): NormalizeTwoTruthsResult {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, error: '진짜 이야기 2개와 가짜 이야기 1개를 모두 입력해 주세요.' }
  }
  const record = value as Record<string, unknown>
  const truth1 = normalizeStorySentence(record.truth1, storyFieldLabels.truth1)
  if (!truth1.ok) return truth1
  const truth2 = normalizeStorySentence(record.truth2, storyFieldLabels.truth2)
  if (!truth2.ok) return truth2
  const lie = normalizeStorySentence(record.lie, storyFieldLabels.lie)
  if (!lie.ok) return lie

  if (truth1.value === truth2.value || truth1.value === lie.value || truth2.value === lie.value) {
    return { ok: false, error: '세 이야기는 서로 다른 내용이어야 해요. 진짜 이야기 2개와 가짜 이야기 1개를 각각 다르게 써 주세요.' }
  }
  return { ok: true, value: { truth1: truth1.value, truth2: truth2.value, lie: lie.value } }
}

// Reads the jsonb column defensively: older rows or partial objects become null.
export function parseManittoMakerStory(value: unknown): ManittoMakerTwoTruths | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const truth1 = typeof record.truth1 === 'string' ? record.truth1.trim() : ''
  const truth2 = typeof record.truth2 === 'string' ? record.truth2.trim() : ''
  const lie = typeof record.lie === 'string' ? record.lie.trim() : ''
  if (truth1.length < MANITTO_MAKER_STORY_MIN_LENGTH || truth2.length < MANITTO_MAKER_STORY_MIN_LENGTH || lie.length < MANITTO_MAKER_STORY_MIN_LENGTH) {
    return null
  }
  const updatedAt = typeof record.updatedAt === 'string' && record.updatedAt ? record.updatedAt : undefined
  return updatedAt ? { truth1, truth2, lie, updatedAt } : { truth1, truth2, lie }
}

// Anonymized card shown to the participant a story was written for. It carries
// only the three shuffled sentences: no author, no truth/lie key, no lie index.
export type ManittoMakerAnonymousStoryCard = {
  statements: [string, string, string]
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
])

function rotateRight(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits))
}

// Small dependency-free SHA-256 so the same deterministic shuffle works in the
// route handler, in tests, and in a browser-only bundle.
function sha256Bytes(message: string): Uint8Array {
  const bytes = new TextEncoder().encode(message)
  const bitLength = bytes.length * 8
  const paddedLength = Math.ceil((bytes.length + 9) / 64) * 64
  const data = new Uint8Array(paddedLength)
  data.set(bytes)
  data[bytes.length] = 0x80
  const view = new DataView(data.buffer)
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000), false)
  view.setUint32(paddedLength - 4, bitLength >>> 0, false)

  const hash = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ])
  const schedule = new Uint32Array(64)
  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let i = 0; i < 16; i += 1) schedule[i] = view.getUint32(offset + i * 4, false)
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotateRight(schedule[i - 15], 7) ^ rotateRight(schedule[i - 15], 18) ^ (schedule[i - 15] >>> 3)
      const s1 = rotateRight(schedule[i - 2], 17) ^ rotateRight(schedule[i - 2], 19) ^ (schedule[i - 2] >>> 10)
      schedule[i] = (schedule[i - 16] + s0 + schedule[i - 7] + s1) >>> 0
    }
    let [a, b, c, d, e, f, g, h] = hash
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25)
      const ch = (e & f) ^ (~e & g)
      const temp1 = (h + S1 + ch + SHA256_K[i] + schedule[i]) >>> 0
      const S0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22)
      const maj = (a & b) ^ (a & c) ^ (b & c)
      const temp2 = (S0 + maj) >>> 0
      h = g
      g = f
      f = e
      e = (d + temp1) >>> 0
      d = c
      c = b
      b = a
      a = (temp1 + temp2) >>> 0
    }
    hash[0] = (hash[0] + a) >>> 0
    hash[1] = (hash[1] + b) >>> 0
    hash[2] = (hash[2] + c) >>> 0
    hash[3] = (hash[3] + d) >>> 0
    hash[4] = (hash[4] + e) >>> 0
    hash[5] = (hash[5] + f) >>> 0
    hash[6] = (hash[6] + g) >>> 0
    hash[7] = (hash[7] + h) >>> 0
  }
  const digest = new Uint8Array(32)
  const digestView = new DataView(digest.buffer)
  for (let i = 0; i < 8; i += 1) digestView.setUint32(i * 4, hash[i], false)
  return digest
}

// Deterministic Fisher-Yates shuffle keyed by SHA-256(roomId + ':' + authorId),
// so the same story always renders in the same order for its recipient but the
// order never reveals which sentence is the lie.
export function buildAnonymousStoryCard(
  authorId: string,
  roomId: string,
  entry: Pick<ManittoMakerTwoTruths, 'truth1' | 'truth2' | 'lie'>,
): ManittoMakerAnonymousStoryCard {
  const items: [string, string, string] = [entry.truth1, entry.truth2, entry.lie]
  const digest = sha256Bytes(`${roomId}:${authorId}`)
  const order = [0, 1, 2]
  let cursor = 0
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = digest[cursor % digest.length] % (i + 1)
    cursor += 1
    const swap = order[i]
    order[i] = order[j]
    order[j] = swap
  }
  return { statements: [items[order[0]], items[order[1]], items[order[2]]] }
}

export type ManittoMakerSubmissionStats = {
  participantCount: number
  submittedCount: number
  percent: number
}

type StoryStatsRow = { two_truths_one_lie?: unknown }

// Anonymous aggregate only: how many participants submitted their story.
export function buildManittoMakerSubmissionStats(
  rows: readonly StoryStatsRow[],
  storiesAvailable: boolean,
): ManittoMakerSubmissionStats {
  const participantCount = rows.length
  const submittedCount = storiesAvailable
    ? rows.filter((row) => parseManittoMakerStory(row.two_truths_one_lie) !== null).length
    : 0
  return {
    participantCount,
    submittedCount,
    percent: participantCount > 0 ? Math.round((submittedCount / participantCount) * 100) : 0,
  }
}

export type ManittoMakerDbError = { code?: string | null; message?: string | null } | null | undefined

// The story column is added by a separate SQL migration. Until that SQL is
// applied PostgREST answers with 42703 (undefined column) or PGRST204 (column
// missing from the schema cache), so lookup and host views keep working.
export function isManittoMakerStoriesColumnMissing(error: ManittoMakerDbError): boolean {
  if (!error) return false
  if (error.code === '42703' || error.code === 'PGRST204') return true
  const message = error.message ?? ''
  return /two_truths_one_lie/i.test(message) && /does not exist|schema cache|unknown column/i.test(message)
}
