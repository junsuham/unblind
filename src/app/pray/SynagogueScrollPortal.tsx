'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import styles from './PrayerRoomScene.module.css'

/** Straight into 신약 | 예수님의 공생애 — the /escape lobby is skipped. */
export const CHAPEL_SCROLL_ESCAPE_PATH = '/escape/jesus?from=chapel'
/** Golden veil fade before the Galilee beach opens. */
export const CHAPEL_SCROLL_FADE_MS = 480

function ScrollBadgeIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 5.6c0-1 .8-1.8 1.8-1.8h6.4c1 0 1.8.8 1.8 1.8v12.8c0 1-.8 1.8-1.8 1.8H8.8c-1 0-1.8-.8-1.8-1.8zM7 7c0-.8-.6-1.4-1.4-1.4S4.2 6.2 4.2 7v1.2c0 .8.6 1.4 1.4 1.4H7m10 5.8c0 .8.6 1.4 1.4 1.4s1.4-.6 1.4-1.4V13c0-.8-.6-1.4-1.4-1.4H17" />
    </svg>
  )
}

/**
 * The parchment scroll's question and the golden hand-off into Bible Escape.
 * The dialog (with the app router hook) mounts only while the question is open,
 * so server rendering of the closed synagogue never touches a router provider.
 */
export function SynagogueScrollPortal({ open, onDismiss }: { open: boolean; onDismiss: () => void }) {
  if (!open) return null
  return <ScrollPortalDialog onDismiss={onDismiss} />
}

function ScrollPortalDialog({ onDismiss }: { onDismiss: () => void }) {
  const router = useRouter()
  const [entering, setEntering] = useState(false)
  const timer = useRef(0)
  const primary = useRef<HTMLButtonElement>(null)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  useEffect(() => {
    if (entering) return
    const frame = window.requestAnimationFrame(() => primary.current?.focus({ preventScroll: true }))
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      onDismiss()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [entering, onDismiss])

  function enterEscape() {
    if (entering) return
    setEntering(true)
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) {
      router.push(CHAPEL_SCROLL_ESCAPE_PATH)
      return
    }
    timer.current = window.setTimeout(() => router.push(CHAPEL_SCROLL_ESCAPE_PATH), CHAPEL_SCROLL_FADE_MS)
  }

  return (
    <>
      <section className={styles.scrollDialogue} role="dialog" aria-labelledby="chapel-scroll-question" aria-describedby="chapel-scroll-lead" data-chapel-scroll-dialogue>
        <span className={styles.scrollBadge}><ScrollBadgeIcon />옛 양피지 두루마리</span>
        <h2 id="chapel-scroll-question" className={styles.scrollQuestion}>성경에 대해서 알고 싶나?</h2>
        <p id="chapel-scroll-lead" className={styles.scrollLead}>두루마리 안에 숨겨진 단서가 있다.<br />직접 열어보겠나?</p>
        <div className={styles.scrollActions}>
          <button type="button" className={styles.scrollSecondary} onClick={onDismiss}>둘러보기</button>
          <button ref={primary} type="button" className={styles.scrollPrimary} data-chapel-scroll-enter onClick={enterEscape} disabled={entering}>
            열어보기 <span aria-hidden="true">→</span>
          </button>
        </div>
      </section>
      {entering && <div className={styles.portalVeil} aria-hidden="true" data-chapel-portal-veil />}
    </>
  )
}
