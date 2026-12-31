import { CANONICAL_ORIGIN } from '@/lib/pwaInstall'

/**
 * Public share landing page for 바이블 월드.
 *
 * Instagram bio/Stories, KakaoTalk and YouTube link previews need a page that
 * answers immediately without a Supabase session. Everything here is pure so
 * the page metadata, the share toolbar icons and the QR modal all build the
 * exact same canonical URL and copy.
 */
export const BIBLE_WORLD_SHARE_PATH = '/bible-world'
export const BIBLE_WORLD_SHARE_URL = `${CANONICAL_ORIGIN}${BIBLE_WORLD_SHARE_PATH}`

export const BIBLE_WORLD_OG_IMAGE_PATH = '/bible-world/share/og-bible-world.jpg'
export const BIBLE_WORLD_OG_IMAGE_URL = `${CANONICAL_ORIGIN}${BIBLE_WORLD_OG_IMAGE_PATH}`
export const BIBLE_WORLD_OG_IMAGE_WIDTH = 1200
export const BIBLE_WORLD_OG_IMAGE_HEIGHT = 630
export const BIBLE_WORLD_OG_IMAGE_ALT = '따뜻한 햇살이 드는 1세기 회당에서 말씀 두루마리와 등잔, 조용히 앉아 있는 바울과 마리아 — 눈으로 직접 경험하는 성경 · 바이블 월드'

export const BIBLE_WORLD_HERO_IMAGE_PATH = '/bible-world/share/synagogue-hero.jpg'
/** 9:16 portrait crop of the same 1st-century synagogue scene for phones and portrait viewports. */
export const BIBLE_WORLD_HERO_PORTRAIT_IMAGE_PATH = '/bible-world/share/synagogue-hero-vertical.webp'
/** UNBLIND 2027 serif wordmark (964×149, transparent SVG outlines, ivory #F5F5F7 fills; no CSS filter needed). */
export const BIBLE_WORLD_BRAND_WORDMARK_PATH = '/brand/unblind-wordmark-2027-light.svg'
export const BIBLE_WORLD_BRAND_WORDMARK_WIDTH = 964
export const BIBLE_WORLD_BRAND_WORDMARK_HEIGHT = 149
export const BIBLE_WORLD_LAMPS_IMAGE_PATH = '/bible-world/share/synagogue-lamps.jpg'
/** Reuses the journey art already shipped for the Jerusalem temple steps (no new asset weight). */
export const BIBLE_WORLD_PICKER_BACKGROUND_PATH = '/bible-world/journey-v2/temple.webp'

export const BIBLE_WORLD_SHARE_TITLE = '눈으로 직접 경험하는 성경 · 바이블 월드'
export const BIBLE_WORLD_OG_TITLE = '눈으로 직접 경험하는 성경 · 바이블 월드'
export const BIBLE_WORLD_SHARE_DESCRIPTION =
  '예루살렘 광장부터 기도하는 회당, 골고다 언덕까지. 말씀 속 공간을 직접 걸으며 보고, 잠시 머물러 기도하는 3D 성경 월드예요.'
export const BIBLE_WORLD_SHARE_TEXT =
  '예루살렘 광장부터 기도하는 회당, 골고다 언덕까지. 눈으로 직접 경험하는 3D 성경 월드, 바이블 월드에 초대해요.'

export type BibleWorldSharePayload = {
  title: string
  text: string
  url: string
}

/**
 * Canonical share URL with any transient path, query or hash stripped.
 * Production and preview *.vercel.app hosts collapse to the short canonical
 * link; localhost and custom origins keep their own origin so the page can be
 * shared from a local build too.
 */
export function getBibleWorldShareUrl(origin?: string | null): string {
  if (!origin) return BIBLE_WORLD_SHARE_URL

  let parsed: URL
  try {
    parsed = new URL(origin)
  } catch {
    return BIBLE_WORLD_SHARE_URL
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return BIBLE_WORLD_SHARE_URL
  if (parsed.protocol === 'http:' && !isLocalHost(parsed.hostname)) return BIBLE_WORLD_SHARE_URL
  if (!parsed.hostname) return BIBLE_WORLD_SHARE_URL
  if (parsed.hostname === 'unbd.vercel.app' || parsed.hostname.endsWith('.vercel.app')) {
    return BIBLE_WORLD_SHARE_URL
  }

  return `${parsed.origin}${BIBLE_WORLD_SHARE_PATH}`
}

function isLocalHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]'
}

export function getBibleWorldSharePayload(origin?: string | null): BibleWorldSharePayload {
  return {
    title: BIBLE_WORLD_SHARE_TITLE,
    text: BIBLE_WORLD_SHARE_TEXT,
    url: getBibleWorldShareUrl(origin),
  }
}
