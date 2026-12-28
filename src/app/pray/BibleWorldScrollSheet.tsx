'use client'

import Link from 'next/link'
import { useEffect, useId, useRef, useState, type MouseEvent } from 'react'
import { BIBLE_WORLD_SHARE_PATH } from '@/lib/bibleWorldShare'
import {
  computeRitualStreak,
  formatKoreanDate,
  getDailyBibleVerse,
  getRitualSpaceBadge,
  getSevenDayStamps,
  getTodayKstKey,
  hasStampedToday,
  loadRitualState,
  markRitualStamp,
  saveRitualState,
  type RitualSpace,
  type RitualState,
} from '@/lib/bibleWorldRitual'
import { createBibleWorldStoryCard } from '@/lib/bibleWorldStoryCard'
import styles from './BibleWorldScrollSheet.module.css'

type Props = {
  open: boolean
  space: RitualSpace
  onClose: () => void
}

function OliveLampIcon({ lit, className }: { lit: boolean; className?: string }) {
  return (
    <svg
      className={`${styles.lampIcon}${className ? ` ${className}` : ''}`}
      viewBox="0 0 32 28"
      aria-hidden="true"
      data-lit={lit ? '' : undefined}
    >
      {lit && <path className={styles.flame} d="M16 2.2c2.6 2.7 3.7 4.8 3.7 6.5a3.7 3.7 0 0 1-7.4 0c0-1.7 1.1-3.8 3.7-6.5Z" />}
      <path className={styles.spout} d="M27.4 14.4c1.5-.5 2.5-1.6 2.8-3 .2-.7-.6-1.1-1.1-.7-.8.6-1.8 1.1-3.1 1.3" />
      <path className={styles.bowl} d="M4.4 14.4h23.2c-.6 5.1-4.7 8.9-9.4 8.9h-4.4c-4.7 0-8.8-3.8-9.4-8.9Z" />
      <path className={styles.base} d="M12.8 23.3h6.4l-1.1 2.6h-4.2Z" />
    </svg>
  )
}

function StoryIcon() {
  return (
    <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="7" y="3.5" width="10" height="17" rx="2.2" />
      <path d="M10.4 8h3.2M10.4 12h3.2M10.4 16h1.8" />
    </svg>
  )
}

function ArrowIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12h14m-7-7 7 7-7 7" />
    </svg>
  )
}

export function BibleWorldScrollSheet(props: Props) {
  if (!props.open) return null
  return <ScrollSheetDialog space={props.space} onClose={props.onClose} />
}

function ScrollSheetDialog({ space, onClose }: Omit<Props, 'open'>) {
  const modal = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const objectUrl = useRef<string | null>(null)
  const label = useId()
  const [opened] = useState(() => {
    const key = getTodayKstKey()
    return { key, state: loadRitualState() }
  })
  const todayKey = opened.key
  const [ritual, setRitual] = useState<RitualState>(opened.state)
  const [stamped, setStamped] = useState(() => hasStampedToday(opened.state, opened.key))
  const [stampPulse, setStampPulse] = useState(0)
  const [card, setCard] = useState<{ file: File; url: string } | null>(null)
  const [cardBusy, setCardBusy] = useState(false)
  const [cardError, setCardError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    modal.current?.showModal()
    heading.current?.focus({ preventScroll: true })
    return () => {
      if (objectUrl.current) {
        URL.revokeObjectURL(objectUrl.current)
        objectUrl.current = null
      }
    }
  }, [])

  function close() {
    modal.current?.close()
    onClose()
  }

  function handleDialogClick(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget) close()
  }

  function receiveToday() {
    if (!todayKey || stamped) return
    const saved = saveRitualState(markRitualStamp(ritual, todayKey))
    setRitual(saved)
    setStamped(hasStampedToday(saved, todayKey))
    setStampPulse((pulse) => pulse + 1)
    if (card) {
      URL.revokeObjectURL(card.url)
      objectUrl.current = null
      setCard(null)
    }
    setCardError('')
    setNotice('')
  }

  async function makeStoryCard() {
    if (!todayKey || cardBusy) return
    const verse = getDailyBibleVerse(todayKey)
    setCardBusy(true)
    setCardError('')
    setNotice('')
    try {
      const file = await createBibleWorldStoryCard({ dateKey: todayKey, space, verse, stampedDates: ritual.dates })
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current)
      const url = URL.createObjectURL(file)
      objectUrl.current = url
      setCard({ file, url })
    } catch {
      // No console noise: tell the reader in plain Korean what happened.
      setCardError('스토리 카드를 만들지 못했어요. 잠시 후 다시 시도해 주세요.')
    } finally {
      setCardBusy(false)
    }
  }

  function saveCard() {
    if (!card) return
    try {
      const link = document.createElement('a')
      link.href = card.url
      link.download = card.file.name
      link.rel = 'noopener'
      document.body.appendChild(link)
      link.click()
      link.remove()
      setNotice('이미지를 저장했어요. 인스타 스토리에 올려 보세요.')
    } catch {
      setNotice('이미지를 저장하지 못했어요. 미리보기를 길게 눌러 저장해 주세요.')
    }
  }

  async function shareCard() {
    if (!card) return
    const shareData = {
      files: [card.file],
      title: '오늘의 말씀 · 바이블 월드',
      text: '눈으로 직접 경험하는 3D 성경 월드, 바이블 월드에서 오늘의 말씀을 받았어요.',
    }
    try {
      const nav = navigator as Navigator & { canShare?: (data?: ShareData) => boolean }
      if (typeof navigator.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files: shareData.files })) {
        await navigator.share(shareData)
        setNotice('공유 창을 열었어요.')
        return
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
    }
    setNotice('이 브라우저에서는 이미지 공유가 어려워요. 이미지 저장 후 인스타 스토리에 올려 보세요.')
  }

  const verse = todayKey ? getDailyBibleVerse(todayKey) : null
  const days = todayKey ? getSevenDayStamps(ritual, todayKey) : []
  const streak = todayKey ? computeRitualStreak(ritual.dates, todayKey) : 0
  const badge = getRitualSpaceBadge(space)

  return (
    <dialog
      ref={modal}
      className={styles.sheet}
      aria-labelledby={label}
      data-bible-scroll-sheet=""
      data-space={space}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onClick={handleDialogClick}
    >
      <div className={styles.surface}>
        <header className={styles.header}>
          <div className={styles.topRow}>
            <p className={styles.date}>{todayKey ? formatKoreanDate(todayKey) : ''}</p>
            <span className={styles.spaceBadge}>{badge}</span>
            <button type="button" className={styles.close} aria-label="닫기" onClick={close}>×</button>
          </div>
          <h2 ref={heading} id={label} tabIndex={-1} className={styles.title}>말씀 두루마리</h2>
        </header>

        {verse && (
          <section className={styles.scroll} aria-label="오늘의 말씀" data-stamped={stamped ? '' : undefined}>
            <p className={styles.scrollKicker}>오늘의 말씀</p>
            <p className={styles.verse}>{verse.text}</p>
            <p className={styles.reference}>{verse.reference}</p>
            <button
              type="button"
              className={styles.receive}
              aria-pressed={stamped}
              data-stamped={stamped ? '' : undefined}
              onClick={receiveToday}
            >
              <OliveLampIcon lit={stamped} className={styles.receiveLamp} />
              {stamped
                ? (
                  <>
                    오늘 말씀 받음 <span aria-hidden="true">✓</span>
                  </>
                )
                : '오늘 말씀 받기'}
            </button>
            {stamped && <p className={styles.stampedNote} role="status">오늘의 올리브유 등잔에 불이 켜졌어요.</p>}
            {stampPulse > 0 && (
              <span key={stampPulse} className={styles.stampSeal} aria-hidden="true">
                <OliveLampIcon lit className={styles.stampLamp} />
              </span>
            )}
          </section>
        )}

        <section className={styles.week} aria-labelledby={`${label}-week`}>
          <div className={styles.weekHead}>
            <h3 id={`${label}-week`}>최근 7일 올리브유 등잔 스탬프</h3>
            <span className={styles.streak}>{streak > 0 ? `연속 ${streak}일` : '오늘 첫 등잔'}</span>
          </div>
          <ol className={styles.stamps}>
            {days.map((day) => (
              <li
                key={day.dateKey}
                className={styles.stampDay}
                data-stamped={day.stamped ? '' : undefined}
                data-today={day.isToday ? '' : undefined}
                aria-label={`${Number(day.dateKey.slice(5, 7))}월 ${Number(day.dayNumber)}일 ${day.weekday}요일 · ${day.stamped ? '등잔에 불이 켜졌어요' : '아직 받지 않았어요'}`}
              >
                <span className={styles.weekday}>{day.weekday}</span>
                <span className={styles.lampDot} data-lit={day.stamped ? '' : undefined}>
                  <OliveLampIcon lit={day.stamped} />
                </span>
                <span className={styles.dayNumber}>{day.dayNumber}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className={styles.story} aria-labelledby={`${label}-story`}>
          <h3 id={`${label}-story`}>9:16 인스타 스토리 기도 카드</h3>
          <p className={styles.storyHint}>오늘의 말씀과 7일 등잔 스탬프를 담아 1080×1920 이미지로 만들어요.</p>
          <button type="button" className={styles.storyButton} onClick={() => void makeStoryCard()} disabled={!todayKey || cardBusy || !verse}>
            <StoryIcon />
            {cardBusy ? '스토리 카드를 만드는 중…' : '9:16 인스타 스토리 카드 만들기'}
          </button>
          {cardError && <p role="alert" className={styles.error}>{cardError}</p>}
          {card && (
            <div className={styles.preview}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={card.url} width={1080} height={1920} alt="오늘의 말씀과 7일 올리브유 등잔 스탬프가 담긴 9:16 스토리 카드 미리보기" />
              <div className={styles.previewActions}>
                <button type="button" className={styles.save} onClick={saveCard}>이미지 저장</button>
                <button type="button" className={styles.share} onClick={() => void shareCard()}>인스타·앱에 공유</button>
              </div>
              {notice && <p role="status" className={styles.notice}>{notice}</p>}
            </div>
          )}
        </section>

        <footer className={styles.footer}>
          <Link href={BIBLE_WORLD_SHARE_PATH} prefetch={false} className={styles.shareLink} onClick={close}>
            바이블 월드 공유 링크 열기
            <ArrowIcon />
          </Link>
        </footer>
      </div>
    </dialog>
  )
}
