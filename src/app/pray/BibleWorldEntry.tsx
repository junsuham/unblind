import { BIBLE_WORLD_NAME } from '@/lib/bibleWorld'
import styles from './BibleWorldEntry.module.css'

export function BibleWorldEntry({ visible }: { visible: boolean }) {
  return <div className={styles.entry} data-bible-world-opening={visible} role="status" aria-hidden={!visible} aria-label={`${BIBLE_WORLD_NAME}에 들어가는 중`}>
    <div className={styles.mark} aria-hidden="true">
      {/* This small vector should paint without a remote image optimization request. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/bible-world-emblem-v1.svg" alt="" width="112" height="112" draggable={false} fetchPriority="high" />
      <p className={styles.wordmark}>BIBLE WORLD</p>
      <span className={styles.korean}>{BIBLE_WORLD_NAME}</span>
      <span className={styles.rule} />
      <small className={styles.chapter}>예루살렘 · Ver. 1.0</small>
    </div>
  </div>
}
