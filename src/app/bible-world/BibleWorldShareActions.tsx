'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { InstallQrCode } from '@/app/install/InstallQrCode'
import { BIBLE_WORLD_SHARE_URL } from '@/lib/bibleWorldShare'
import { shareBibleWorld } from '@/lib/bibleWorldShareClient'
import styles from './bible-world.module.css'

type Feedback = 'idle' | 'shared' | 'copied' | 'error'

const FEEDBACK_TEXT: Record<Feedback, string> = {
  idle: '',
  shared: '공유 창을 열었어요',
  copied: '링크를 복사했어요. 원하는 곳에 붙여넣어 공유해 보세요.',
  error: '공유하지 못했어요. 주소를 길게 눌러 직접 복사해 주세요.',
}

function ShareIcon() {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 15V4" />
      <path d="m8 7.5 4-4 4 4" />
      <path d="M6 12v5.5A2.5 2.5 0 0 0 8.5 20h7a2.5 2.5 0 0 0 2.5-2.5V12" />
    </svg>
  )
}

function QrIcon() {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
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

function CloseIcon() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  )
}

export function BibleWorldShareActions() {
  const [qrOpen, setQrOpen] = useState(false)
  const [feedback, setFeedback] = useState<Feedback>('idle')
  const resetTimer = useRef<number | null>(null)
  const qrButtonRef = useRef<HTMLButtonElement | null>(null)
  const closeButtonRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => () => {
    if (resetTimer.current !== null) window.clearTimeout(resetTimer.current)
  }, [])

  useEffect(() => {
    if (!qrOpen) return
    closeButtonRef.current?.focus()

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        setQrOpen(false)
        qrButtonRef.current?.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [qrOpen])

  const closeQr = useCallback(() => {
    setQrOpen(false)
    qrButtonRef.current?.focus()
  }, [])

  function announce(next: Feedback) {
    setFeedback(next)
    if (resetTimer.current !== null) window.clearTimeout(resetTimer.current)
    resetTimer.current = window.setTimeout(() => setFeedback('idle'), 3200)
  }

  async function handleShare() {
    const result = await shareBibleWorld(window.location.origin)
    if (result === 'shared') announce('shared')
    else if (result === 'copied') announce('copied')
    else if (result === 'failed') announce('error')
  }

  return (
    <>
      <div className={styles.toolbar} data-bible-world-share-actions>
        <button
          ref={qrButtonRef}
          type="button"
          className={styles.iconButton}
          aria-label="QR 코드 열기"
          aria-haspopup="dialog"
          aria-expanded={qrOpen}
          aria-controls="bible-world-qr"
          title="QR 코드"
          onClick={() => setQrOpen(true)}
        >
          <QrIcon />
        </button>
        <button
          type="button"
          className={styles.iconButton}
          aria-label="공유하기"
          title="공유하기"
          onClick={() => void handleShare()}
        >
          <ShareIcon />
        </button>
      </div>

      <p
        className={styles.toast}
        role="status"
        aria-live="polite"
        data-tone={feedback === 'error' ? 'error' : undefined}
        data-visible={feedback !== 'idle' ? '' : undefined}
      >
        {FEEDBACK_TEXT[feedback]}
      </p>

      {qrOpen && (
        <div className={styles.qrOverlay} data-bible-world-qr-overlay onClick={closeQr}>
          <section
            id="bible-world-qr"
            className={styles.qrDialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="bible-world-qr-title"
            onClick={(event) => event.stopPropagation()}
          >
            <header className={styles.qrHeader}>
              <h2 id="bible-world-qr-title" className={styles.qrTitle}>QR 코드로 열기</h2>
              <button
                ref={closeButtonRef}
                type="button"
                className={styles.qrClose}
                aria-label="QR 코드 닫기"
                onClick={closeQr}
              >
                <CloseIcon />
              </button>
            </header>
            <div className={styles.qrFrame}>
              <InstallQrCode url={BIBLE_WORLD_SHARE_URL} label="바이블 월드 공유 주소 QR 코드" className={styles.qrImage} />
            </div>
            <p className={styles.qrUrl}>{BIBLE_WORLD_SHARE_URL}</p>
            <Link href="/install" className={styles.installLink} prefetch={false} onClick={closeQr}>
              <InstallIcon />
              홈 화면 앱으로 설치하기
            </Link>
          </section>
        </div>
      )}
    </>
  )
}
