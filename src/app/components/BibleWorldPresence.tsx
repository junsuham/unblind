'use client'

import { bibleWorldPresenceBadgeText, type BibleWorldPresenceCount } from '@/lib/bibleWorldPresence'

/**
 * Small live pill (emerald count + pulsing gold dot) that sits on the Bible
 * World tab's top-right corner. Renders nothing while nobody is connected —
 * "0명" is never shown on the tab bar.
 */
export function BibleWorldPresenceTabBadge({ count }: { count: BibleWorldPresenceCount }) {
  const text = bibleWorldPresenceBadgeText(count.total)
  if (!text) return null
  return (
    <span
      className="ub-tabbar-presence"
      data-bible-world-presence={count.total}
      data-count={text}
      aria-hidden="true"
    >
      <span className="ub-tabbar-presence-dot" />
      <span className="ub-tabbar-presence-count">{text}</span>
    </span>
  )
}
