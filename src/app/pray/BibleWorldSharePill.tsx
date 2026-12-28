'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import {
  BIBLE_WORLD_SHARE_PATH,
  getBibleWorldShareUrl,
} from '@/lib/bibleWorldShare'
import {
  copyTextToClipboard,
  shareBibleWorld,
} from '@/lib/bibleWorldShareClient'
import styles from './BibleWorldSharePill.module.css'

type Status = 'idle' | 'copied' | 'failed'

/**
 * Compact ghost pill on the character picker: shares/copies the public
 * /bible-world link and links to the share landing page.
 */
export function BibleWorldSharePill() {
  const [canShare, setCanShare] = useState(false)
  const [status, setStatus] = useState<Status>('idle')
  const resetTimer = useRef<number | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setCanShare(typeof navigator.share === 'function')
    }, 0)
    return () => {
      window.clearTimeout(timer)
      if (resetTimer.current !== null) window.clearTimeout(resetTimer.current)
    }
  }, [])

  function announce(next: Status) {
    setStatus(next)
    if (resetTimer.current !== null) window.clearTimeout(resetTimer.current)
    resetTimer.current = window.setTimeout(() => setStatus('idle'), 2400)
  }

  async function handleShareOrCopy() {
    if (canShare) {
      const result = await shareBibleWorld(window.location.origin)
      if (result === 'shared' || result === 'cancelled') return
      announce(result === 'copied' ? 'copied' : 'failed')
      return
    }
    const copied = await copyTextToClipboard(getBibleWorldShareUrl(window.location.origin))
    announce(copied ? 'copied' : 'failed')
  }

  const label =
    status === 'copied'
      ? '링크를 복사했어요'
      : status === 'failed'
        ? '복사하지 못했어요'
        : canShare
          ? '공유하기'
          : '링크 복사'

  return (
    <div className={styles.group} data-bible-world-share-pill>
      <button
        type="button"
        className={styles.pill}
        onClick={() => void handleShareOrCopy()}
      >
        {canShare ? (
          <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 15V4" />
            <path d="m8 7.5 4-4 4 4" />
            <path d="M6 12v5.5A2.5 2.5 0 0 0 8.5 20h7a2.5 2.5 0 0 0 2.5-2.5V12" />
          </svg>
        ) : (
          <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="9" y="9" width="11" height="11" rx="2.6" />
            <path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15" />
          </svg>
        )}
        <span>{label}</span>
      </button>
      <Link href={BIBLE_WORLD_SHARE_PATH} className={styles.pill} prefetch={false}>
        <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M3.6 9h16.8M3.6 15h16.8M12 3a14.5 14.5 0 0 1 0 18M12 3a14.5 14.5 0 0 0 0 18" />
        </svg>
        <span>공유 페이지</span>
      </Link>
      <span className={styles.srOnly} role="status" aria-live="polite">
        {status === 'copied'
          ? '바이블 월드 링크를 복사했어요'
          : status === 'failed'
            ? '링크를 복사하지 못했어요'
            : ''}
      </span>
    </div>
  )
}
