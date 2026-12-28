'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { InstallQrCode } from '@/app/install/InstallQrCode'
import {
  BIBLE_WORLD_SHARE_URL,
  getBibleWorldShareUrl,
} from '@/lib/bibleWorldShare'
import {
  copyTextToClipboard,
  shareBibleWorld,
} from '@/lib/bibleWorldShareClient'
import styles from './bible-world.module.css'

type Feedback = 'idle' | 'copied' | 'copiedFallback' | 'shared' | 'error'

const FEEDBACK_TEXT: Record<Feedback, string> = {
  idle: '',
  copied: '링크를 복사했어요',
  copiedFallback: '링크를 복사했어요. 원하는 곳에 붙여넣어 공유해 보세요.',
  shared: '공유 창을 열었어요',
  error: '링크를 복사하지 못했어요. 주소를 길게 눌러 직접 복사해 주세요.',
}

function CopyIcon() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="9" width="11" height="11" rx="2.6" />
      <path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15" />
    </svg>
  )
}

function ShareIcon() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 15V4" />
      <path d="m8 7.5 4-4 4 4" />
      <path d="M6 12v5.5A2.5 2.5 0 0 0 8.5 20h7a2.5 2.5 0 0 0 2.5-2.5V12" />
    </svg>
  )
}

function QrIcon() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4" y="4" width="6" height="6" rx="1.2" />
      <rect x="14" y="4" width="6" height="6" rx="1.2" />
      <rect x="4" y="14" width="6" height="6" rx="1.2" />
      <path d="M14 14h2.5v2.5H14zM18 14h2M14 18v2M18 17.5V20h2" />
    </svg>
  )
}

function InstallIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <rect x="6.5" y="2.5" width="11" height="19" rx="2.8" />
      <path d="M10.5 18h3" />
      <path d="M12 7.5v5M9.8 10.3 12 12.5l2.2-2.2" />
    </svg>
  )
}

export function BibleWorldShareActions() {
  const [shareUrl, setShareUrl] = useState(BIBLE_WORLD_SHARE_URL)
  const [qrOpen, setQrOpen] = useState(false)
  const [feedback, setFeedback] = useState<Feedback>('idle')
  const resetTimer = useRef<number | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setShareUrl(getBibleWorldShareUrl(window.location.origin))
    }, 0)
    return () => {
      window.clearTimeout(timer)
      if (resetTimer.current !== null) window.clearTimeout(resetTimer.current)
    }
  }, [])

  function announce(next: Feedback) {
    setFeedback(next)
    if (resetTimer.current !== null) window.clearTimeout(resetTimer.current)
    resetTimer.current = window.setTimeout(() => setFeedback('idle'), 2800)
  }

  async function handleCopy() {
    const copied = await copyTextToClipboard(shareUrl)
    announce(copied ? 'copied' : 'error')
  }

  async function handleShare() {
    const result = await shareBibleWorld(window.location.origin)
    if (result === 'shared') announce('shared')
    else if (result === 'copied') announce('copiedFallback')
    else if (result === 'failed') announce('error')
  }

  const feedbackTone = feedback === 'error' ? 'error' : undefined
  const qrUrl = BIBLE_WORLD_SHARE_URL

  return (
    <div className={styles.share} data-bible-world-share-actions>
      <div className={styles.shareButtons}>
        <button type="button" className={styles.sharePrimary} onClick={() => void handleCopy()}>
          <CopyIcon />
          링크 복사
        </button>
        <button type="button" className={styles.shareGhost} onClick={() => void handleShare()}>
          <ShareIcon />
          공유하기
        </button>
        <button
          type="button"
          className={`${styles.shareGhost} ${styles.qrToggle}`}
          aria-expanded={qrOpen}
          aria-controls="bible-world-qr"
          onClick={() => setQrOpen((open) => !open)}
        >
          <QrIcon />
          {qrOpen ? 'QR 코드 접기' : 'QR 코드 보기'}
        </button>
      </div>

      <p className={styles.feedback} role="status" aria-live="polite" data-tone={feedbackTone}>
        {FEEDBACK_TEXT[feedback]}
      </p>

      {qrOpen && (
        <section id="bible-world-qr" className={styles.qrCard} aria-label="바이블 월드 QR 코드">
          <div className={styles.qrFrame}>
            <InstallQrCode url={qrUrl} label="바이블 월드 공유 주소 QR 코드" className={styles.qrImage} />
          </div>
          <div className={styles.qrCopy}>
            <h2 className={styles.qrTitle}>QR 코드로 바로 열기</h2>
            <p className={styles.qrDescription}>
              휴대폰 카메라로 QR 코드를 비추면 바이블 월드 공유 페이지가 열려요.
            </p>
            <p className={styles.qrUrl}>{qrUrl}</p>
            <Link href="/install" className={styles.installLink} prefetch={false}>
              <InstallIcon />
              홈 화면 앱으로 설치하기
            </Link>
          </div>
        </section>
      )}
    </div>
  )
}
