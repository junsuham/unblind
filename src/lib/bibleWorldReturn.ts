/**
 * Exit routing for 바이블 월드 (a guest-friendly world that members also enter
 * from the main app).
 *
 * Members who step out of the world must land back in the UNBLIND app (`/` or
 * the validated in-app path they came from), never on the public guest landing
 * page. Guests keep returning to `/bible-world`.
 */

export const BIBLE_WORLD_LANDING_PATH = '/bible-world'

const INTERNAL_ORIGIN = 'https://unblind.internal'

/**
 * Accepts only a same-origin internal path that starts with a single `/`.
 * Rejects protocol-relative (`//evil.example`), absolute URLs, backslashes,
 * control characters and anything a browser could read as another host.
 */
export function sanitizeBibleWorldReturnTo(value: unknown): string | null {
  const raw = Array.isArray(value) ? value[0] : value
  if (typeof raw !== 'string') return null

  const candidate = raw.trim()
  if (!candidate || candidate.length > 512) return null
  if (!candidate.startsWith('/') || candidate.startsWith('//') || candidate.startsWith('/\\')) return null
  if (/[\\\u0000-\u001F\u007F]/.test(candidate)) return null

  try {
    const url = new URL(candidate, INTERNAL_ORIGIN)
    // URL normalisation can collapse `/..//host` into `//host`; refuse that too.
    if (url.origin !== INTERNAL_ORIGIN || !url.pathname.startsWith('/') || url.pathname.startsWith('//')) {
      return null
    }
    const normalized = `${url.pathname}${url.search}${url.hash}`
    if (normalized.startsWith('//') || normalized.startsWith('/\\')) return null
    return normalized
  } catch {
    return null
  }
}

/**
 * Top-left back button target for every 바이블 월드 surface.
 * - Guest → public landing page (`/bible-world`)
 * - Approved member → validated `returnTo`, otherwise the app home (`/`)
 */
export function resolveBibleWorldExitHref({
  isGuest,
  returnTo,
}: {
  isGuest: boolean
  returnTo?: unknown
}): string {
  if (isGuest) return BIBLE_WORLD_LANDING_PATH
  return sanitizeBibleWorldReturnTo(returnTo) ?? '/'
}

export function bibleWorldExitLabel(isGuest: boolean): string {
  return isGuest ? '소개 페이지로 돌아가기' : '홈으로 돌아가기'
}
