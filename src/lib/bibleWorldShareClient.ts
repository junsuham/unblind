'use client'

import { getBibleWorldSharePayload } from '@/lib/bibleWorldShare'

export type BibleWorldShareResult = 'shared' | 'copied' | 'cancelled' | 'failed'

/** Copies text with the async Clipboard API, falling back to a hidden textarea in older in-app browsers. */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Permission denied or insecure context: try the legacy path below.
  }

  if (typeof document === 'undefined') return false

  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.top = '0'
  textarea.style.left = '0'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.focus()
  textarea.select()

  let copied = false
  try {
    copied = document.execCommand('copy')
  } catch {
    copied = false
  }
  document.body.removeChild(textarea)
  return copied
}

/**
 * Opens the native share sheet when supported (iOS/Android), otherwise copies
 * the canonical share URL. A user dismissing the sheet counts as cancelled, not
 * as an error, so no fallback copy runs behind their back.
 */
export async function shareBibleWorld(origin?: string | null): Promise<BibleWorldShareResult> {
  const payload = getBibleWorldSharePayload(origin)

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share(payload)
      return 'shared'
    } catch (error) {
      if ((error as { name?: string } | null)?.name === 'AbortError') return 'cancelled'
      // Other share failures fall through to a plain link copy.
    }
  }

  return (await copyTextToClipboard(payload.url)) ? 'copied' : 'failed'
}
