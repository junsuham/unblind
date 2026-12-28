import { CANONICAL_ORIGIN } from '@/lib/pwaInstall'

/**
 * Public share landing page for 바이블 월드.
 *
 * Instagram bio/Stories, KakaoTalk and YouTube link previews need a page that
 * answers immediately without a Supabase session. Everything here is pure so
 * the page metadata, the share toolbar, the QR card and the picker pill all
 * build the exact same canonical URL and copy.
 */
export const BIBLE_WORLD_SHARE_PATH = '/bible-world'
export const BIBLE_WORLD_SHARE_URL = `${CANONICAL_ORIGIN}${BIBLE_WORLD_SHARE_PATH}`

export const BIBLE_WORLD_OG_IMAGE_PATH = '/bible-world/share/og-bible-world.jpg'
export const BIBLE_WORLD_OG_IMAGE_URL = `${CANONICAL_ORIGIN}${BIBLE_WORLD_OG_IMAGE_PATH}`
export const BIBLE_WORLD_OG_IMAGE_WIDTH = 1200
export const BIBLE_WORLD_OG_IMAGE_HEIGHT = 630
export const BIBLE_WORLD_OG_IMAGE_ALT = '따뜻한 햇살이 드는 1세기 회당에서 말씀 두루마리와 등잔, 조용히 앉아 있는 바울과 마리아'

export const BIBLE_WORLD_HERO_IMAGE_PATH = '/bible-world/share/synagogue-hero.jpg'
export const BIBLE_WORLD_LAMPS_IMAGE_PATH = '/bible-world/share/synagogue-lamps.jpg'

export const BIBLE_WORLD_SHARE_TITLE = '바이블 월드 · UNBLIND'
export const BIBLE_WORLD_OG_TITLE = '말 없이 쉬어 가는 1세기 회당 · 바이블 월드'
export const BIBLE_WORLD_SHARE_DESCRIPTION =
  '채팅을 켜지 않아도, 설명하지 않아도 괜찮아요. 따뜻한 햇살 아래 잠시 머물다 가는 조용한 동석 공간이에요.'
export const BIBLE_WORLD_SHARE_TEXT =
  '말 없이 쉬어 가는 1세기 회당, 바이블 월드. 잠시 머물다 가는 조용한 동석 공간에 초대해요.'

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
