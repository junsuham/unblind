/**
 * Pure helpers behind the /install PWA experience.
 *
 * Everything here is environment-independent so the User-Agent rules, the
 * in-app browser escape URLs and the share copy can be unit tested without a
 * browser. Callers pass the current origin explicitly so the same-origin
 * checks stay visible at each call site.
 */

export type PwaPlatform = 'ios' | 'android' | 'desktop'

export type InAppBrowserKind =
  | 'kakaotalk'
  | 'instagram'
  | 'naver'
  | 'line'
  | 'facebook'
  | 'other-inapp'
  | 'none'

export const CANONICAL_HOST = 'unbd.vercel.app'
export const CANONICAL_ORIGIN = `https://${CANONICAL_HOST}`
export const DEFAULT_INSTALL_URL = `${CANONICAL_ORIGIN}/install`
export const INSTALL_SHARE_TEXT_PREFIX = '언블라인드를 홈 화면 앱으로 10초 만에 설치해 보세요!'

const IOS_DEVICE_PATTERN = /iphone|ipad|ipod/i
const ANDROID_PATTERN = /android/i
const MACINTOSH_PATTERN = /macintosh/i
const LINE_PATTERN = /\bline\//i
const NAVER_PATTERN = /\bnaver\b/i

type PlatformHints = {
  maxTouchPoints?: number
  platform?: string
}

/**
 * iPadOS 13+ Safari requests desktop sites, so it reports a Macintosh UA.
 * Only treat that as iOS when the device also exposes touch points.
 */
export function detectPwaPlatform(userAgent: string, hints: PlatformHints = {}): PwaPlatform {
  const ua = typeof userAgent === 'string' ? userAgent : ''
  if (IOS_DEVICE_PATTERN.test(ua)) return 'ios'

  const touchPoints = hints.maxTouchPoints ?? 0
  const desktopPlatform = hints.platform === undefined || hints.platform === 'MacIntel'
  if (MACINTOSH_PATTERN.test(ua) && desktopPlatform && touchPoints > 1) return 'ios'

  if (ANDROID_PATTERN.test(ua)) return 'android'
  return 'desktop'
}

export function detectInAppBrowser(userAgent: string): InAppBrowserKind {
  const ua = typeof userAgent === 'string' ? userAgent : ''
  const lower = ua.toLowerCase()

  if (lower.includes('kakaotalk')) return 'kakaotalk'
  if (lower.includes('instagram')) return 'instagram'
  if (
    lower.includes('fbav') ||
    lower.includes('fban') ||
    lower.includes('fb_iab') ||
    lower.includes('facebook')
  ) {
    return 'facebook'
  }
  if (LINE_PATTERN.test(ua)) return 'line'
  // Naver Whale is a full desktop browser even though it carries a Naver name.
  if (!lower.includes('whale/') && (NAVER_PATTERN.test(ua) || lower.includes('naver('))) {
    return 'naver'
  }

  // Android WebView wrappers and the Google app embed their own WebView shell.
  if (/;\s*wv\b/i.test(ua) || /webview/i.test(ua) || /\bgsa\//i.test(ua)) {
    return 'other-inapp'
  }

  // iOS in-app browsers (Threads, X, Snow, custom webviews) drop the Safari token.
  if (IOS_DEVICE_PATTERN.test(ua) && /applewebkit/i.test(ua) && !/safari\//i.test(ua)) {
    return 'other-inapp'
  }

  return 'none'
}

export function isInAppBrowser(kind: InAppBrowserKind): boolean {
  return kind !== 'none'
}

export function isStandaloneEnvironment(
  displayModeStandalone: boolean,
  navigatorStandalone?: boolean,
): boolean {
  return displayModeStandalone || navigatorStandalone === true
}

function isLocalDevHost(hostname: string): boolean {
  const host = hostname.toLowerCase()
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1'
}

/**
 * Only a URL on the same http(s) origin as the page may be handed to an
 * external browser. Anything else could turn the escape button into an open
 * redirect.
 */
export function toSafeSameOriginUrl(rawUrl: string, currentOrigin: string): string | null {
  if (!rawUrl || !currentOrigin) return null

  try {
    const origin = new URL(currentOrigin)
    if (origin.protocol !== 'https:' && origin.protocol !== 'http:') return null
    if (origin.username || origin.password) return null

    const target = new URL(rawUrl, origin.origin)
    if (target.protocol !== origin.protocol) return null
    if (target.origin !== origin.origin) return null
    if (target.username || target.password) return null

    return target.toString()
  } catch {
    return null
  }
}

export type ExternalBrowserUrlInput = {
  url: string
  currentOrigin: string
  platform: PwaPlatform
  inAppBrowser: InAppBrowserKind
}

export function buildExternalBrowserUrl({
  url,
  currentOrigin,
  platform,
  inAppBrowser,
}: ExternalBrowserUrlInput): string | null {
  if (inAppBrowser === 'none') return null

  const safeUrl = toSafeSameOriginUrl(url, currentOrigin)
  if (!safeUrl) return null

  if (inAppBrowser === 'kakaotalk') {
    return `kakaotalk://web/openExternal?url=${encodeURIComponent(safeUrl)}`
  }

  if (platform !== 'android') return null

  // Chrome's intent URL only accepts the HTTPS target of the same origin.
  const target = new URL(safeUrl)
  if (target.protocol !== 'https:') return null

  // The fragment is dropped: Chrome parses `#Intent;` as the end of the URI.
  const hostAndPath = `${target.host}${target.pathname}${target.search}`
  return `intent://${hostAndPath}#Intent;scheme=https;package=com.android.chrome;end`
}

/**
 * The URL friends should be sent to. Vercel preview hosts (and localhost)
 * change per branch, so they fall back to the canonical production address.
 */
export function resolveInstallUrl(currentUrl?: string | null): string {
  if (!currentUrl) return DEFAULT_INSTALL_URL

  try {
    const url = new URL(currentUrl)
    if (url.protocol !== 'https:') return DEFAULT_INSTALL_URL
    if (url.username || url.password) return DEFAULT_INSTALL_URL

    const hostname = url.hostname.toLowerCase()
    if (!hostname || isLocalDevHost(hostname)) return DEFAULT_INSTALL_URL
    if (hostname.endsWith('.vercel.app') && hostname !== CANONICAL_HOST) return DEFAULT_INSTALL_URL

    return `${url.origin}/install`
  } catch {
    return DEFAULT_INSTALL_URL
  }
}

export function buildInstallShareText(installUrl: string = DEFAULT_INSTALL_URL): string {
  return `${INSTALL_SHARE_TEXT_PREFIX}\n${installUrl}`
}

export function displayInstallUrl(installUrl: string): string {
  return installUrl.replace(/^https?:\/\//i, '').replace(/\/$/, '')
}

export type InAppBrowserCopy = {
  appName: string
  title: string
  description: string
  escapeLabel: string | null
  manualHint: string
}

const NON_KAKAO_APP_NAMES = {
  instagram: '인스타그램',
  naver: '네이버',
  line: '라인',
  facebook: '페이스북',
  'other-inapp': '앱 안 브라우저',
} as const

export function getInAppBrowserCopy(
  kind: InAppBrowserKind,
  platform: PwaPlatform,
): InAppBrowserCopy | null {
  if (kind === 'none') return null

  if (kind === 'kakaotalk') {
    return {
      appName: '카카오톡',
      title: '카카오톡 안에서는 설치가 막혀 있어요',
      description: 'Safari 또는 Chrome으로 바로 열려요.',
      escapeLabel: 'Safari / Chrome으로 바로 열기',
      manualHint:
        platform === 'android'
          ? '버튼이 안 열리면 오른쪽 위 메뉴 → 다른 브라우저로 열기'
          : '버튼이 안 열리면 오른쪽 아래 ⋯ → 다른 브라우저로 열기',
    }
  }

  const androidChromeEscape = platform === 'android'
  return {
    appName: NON_KAKAO_APP_NAMES[kind],
    title: '인스타/네이버 등 앱 안 브라우저에서는 설치가 안 돼요',
    description: '기본 브라우저(Chrome·Safari)로 열어야 홈 화면에 추가할 수 있어요.',
    escapeLabel: androidChromeEscape ? 'Chrome으로 바로 열기' : null,
    manualHint: androidChromeEscape
      ? '버튼이 안 열리면 오른쪽 위 메뉴 → Chrome으로 열기'
      : '오른쪽 위 ⋯ → Safari에서 열기',
  }
}
