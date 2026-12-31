/** Shared rules for the two-step `/profile/setup` signup form (Signup UX Phase 1). */
export const PROFILE_SETUP_STEPS = ['정보 입력', '선택 정보'] as const

export const CHURCH_REQUEST_QUERY_MIN = 2
export const CHURCH_REQUEST_QUERY_MAX = 50
export const CHURCH_REQUEST_PREFIX = '[교회 검색 직접입력 요청]'

/**
 * Trims, collapses whitespace and strips control characters from a direct
 * church-entry request. Returns `null` when the value is not a 2–50 char query.
 */
export function normalizeChurchRequestQuery(raw: unknown): string | null {
  if (typeof raw !== 'string') return null

  const query = raw
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  if (query.length < CHURCH_REQUEST_QUERY_MIN || query.length > CHURCH_REQUEST_QUERY_MAX) {
    return null
  }

  return query
}

/**
 * `support_requests.message` requires 20–2000 characters. The prefix alone is
 * 21 chars and the query is capped at 50, so the message always satisfies the
 * table CHECK constraint for a normalized query.
 */
export function buildChurchRequestMessage(query: string): string {
  return `${CHURCH_REQUEST_PREFIX} 검색어: ${query}`
}

/** Step 1 (정보 입력) can only advance once a church is chosen and consent is checked. */
export function canAdvanceToOptionalStep(
  selectedChurchId: string | null | undefined,
  consented: boolean,
): boolean {
  return Boolean(selectedChurchId) && consented
}
