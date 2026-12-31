import { BIBLE_WORLD_NAME } from '@/lib/bibleWorld'
import styles from './BibleWorldEntry.module.css'

export function BibleWorldEntry({ visible }: { visible: boolean }) {
  return <div className={styles.entry} data-bible-world-opening={visible} role="status" aria-hidden={!visible} aria-label={`${BIBLE_WORLD_NAME}에 들어가는 중`}>
    <div className={styles.mark} aria-hidden="true">
      {/* This small vector should paint without a remote image optimization request. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className={styles.emblem} src="/brand/bible-world-emblem-v2.svg" alt="" width="112" height="112" draggable={false} fetchPriority="high" />
      {/* Outlined Liberation Serif Regular (+0.05em tracking): renders identically on iOS/Android/desktop without a web font. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className={styles.wordmark} src="/brand/bible-world-wordmark-2027.svg" alt="BIBLE WORLD" width="1459" height="147" draggable={false} fetchPriority="high" />
      <span className={styles.korean}>{BIBLE_WORLD_NAME}</span>
      <span className={styles.rule} />
    </div>
  </div>
}
