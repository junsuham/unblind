'use client'

import { useBibleWorldPresence } from '@/app/components/useBibleWorldPresence'
import {
  bibleWorldPresenceHudAriaLabel,
  bibleWorldPresenceHudText,
  bibleWorldPresencePillText,
  type BibleWorldPresenceCount,
} from '@/lib/bibleWorldPresence'
import styles from './BibleWorldPresencePill.module.css'

/** Shown on hover: the count covers signed-in members inside the live world. */
const PRESENCE_HINT = '지금 이 세계에 있는 로그인 회원 기준 실시간 인원이에요'

/**
 * Calm "지금 예배당 N명 · 마을 M명 함께 있어요" pill for the character picker.
 * Shown to guests as well; at 0 it reads "지금 0명 함께 있어요" so the live badge
 * never silently disappears.
 */
export function BibleWorldPresencePillView({ count }: { count: BibleWorldPresenceCount }) {
  const text = bibleWorldPresencePillText(count)
  return (
    <p className={styles.pill} data-bible-world-presence-pill data-total={count.total} data-empty={count.total === 0 ? '' : undefined} title={PRESENCE_HINT}>
      <span className={styles.dot} aria-hidden="true" />
      <span>{text}</span>
    </p>
  )
}

export function BibleWorldPresencePill() {
  const count = useBibleWorldPresence()
  return <BibleWorldPresencePillView count={count} />
}

/**
 * Compact "지금 3명" badge for the 3D HUDs (예루살렘 · 회당 · 골고다).
 * Non-interactive (pointer-events: none) so it never blocks world dragging.
 */
export function BibleWorldPresenceHudBadgeView({ count }: { count: BibleWorldPresenceCount }) {
  const total = count.total
  return (
    <span
      className={styles.hudBadge}
      data-bible-world-presence-hud
      data-total={total}
      data-empty={total === 0 ? '' : undefined}
      title={PRESENCE_HINT}
    >
      <span className={styles.dot} aria-hidden="true" />
      <span aria-hidden="true">{bibleWorldPresenceHudText(total)}</span>
      <span className="sr-only">{bibleWorldPresenceHudAriaLabel(total)}</span>
    </span>
  )
}

export function BibleWorldPresenceHudBadge() {
  const count = useBibleWorldPresence()
  return <BibleWorldPresenceHudBadgeView count={count} />
}
