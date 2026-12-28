'use client'

import { useBibleWorldPresence } from '@/app/components/useBibleWorldPresence'
import { bibleWorldPresencePillText, type BibleWorldPresenceCount } from '@/lib/bibleWorldPresence'
import styles from './BibleWorldPresencePill.module.css'

/**
 * Calm "지금 예배당 N명 · 마을 M명 함께 있어요" pill for the character picker.
 * Renders nothing when the combined count is zero.
 */
export function BibleWorldPresencePillView({ count }: { count: BibleWorldPresenceCount }) {
  const text = bibleWorldPresencePillText(count)
  if (!text) return null
  return (
    <p className={styles.pill} data-bible-world-presence-pill data-total={count.total}>
      <span className={styles.dot} aria-hidden="true" />
      <span>{text}</span>
    </p>
  )
}

export function BibleWorldPresencePill() {
  const count = useBibleWorldPresence()
  return <BibleWorldPresencePillView count={count} />
}
