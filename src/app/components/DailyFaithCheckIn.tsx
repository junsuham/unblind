'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import {
  faithMoodOptions,
  faithWeatherOptions,
  formatFaithCheckinHeading,
  type FaithMood,
  type FaithWeather,
} from '@/lib/dailyFaith'
import { officialPraiseTracks } from '@/lib/officialPraiseTracks'
import type { PraisePlayerTrack } from './praisePlayerEvents'
import { OPEN_PRAISE_PLAYER_EVENT } from './praisePlayerEvents'
import { SystemIcon } from './ui/SystemIcon'
import { FaithAvatar } from './FaithAvatar'
import { OchanchuWheelIcon } from './OchanchuWheelIcon'
import styles from './DailyFaithCheckIn.module.css'

type CheckinResult = {
  mood: FaithMood
  faith_weather: FaithWeather
  checkin_date: string
}

type Selection = { mood: FaithMood | null; weather: FaithWeather | null }
type Toast = { text: string; error?: boolean }

const moodShortLabels: Record<FaithMood, string> = {
  peaceful: '평안',
  grateful: '감사',
  tired: '지침',
  anxious: '불안',
  lonely: '외로움',
}

const weatherShortLabels: Record<FaithWeather, string> = {
  sunny: '맑음',
  partly_cloudy: '구름',
  cloudy: '흐림',
  rainy: '비',
}

// Ticks so the KST date, weekday and heading roll over at midnight without a reload.
function subscribeToday(onChange: () => void) {
  const timer = window.setInterval(onChange, 30_000)
  document.addEventListener('visibilitychange', onChange)
  return () => {
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', onChange)
  }
}

const getHeading = () => formatFaithCheckinHeading()
const getServerHeading = () => ''

const moodGuides: Record<FaithMood, {
  title: string
  description: string
  verse?: string
  reference?: string
  actions: Array<{ label: string; href: string }>
}> = {
  peaceful: {
    title: '이 평안을 오래 기억해요',
    description: '오늘의 평안을 짧은 감사로 남겨보세요.',
    actions: [{ label: '감사 한 줄 남기기', href: '/gratitude' }],
  },
  grateful: {
    title: '감사를 기록할 좋은 날이에요',
    description: '오늘 받은 은혜를 한 줄로 남기면 한 달의 감사가 됩니다.',
    actions: [{ label: '감사일기 쓰기', href: '/gratitude' }],
  },
  tired: {
    title: '잠시 쉬어가도 괜찮아요',
    description: '말보다 찬양이 필요한 날, 위로가 되는 곡을 바로 들어보세요.',
    actions: [{ label: '위로 찬양 듣기', href: '/praise' }],
  },
  anxious: {
    title: '염려를 혼자 붙들지 마세요',
    description: '말씀을 천천히 읽고, 필요하면 익명으로 함께 기도를 요청해보세요.',
    verse: '아무 것도 염려하지 말고 오직 모든 일에 기도와 간구로 하나님께 아뢰라.',
    reference: '빌립보서 4:6',
    actions: [
      { label: '기도 요청하기', href: '/post/new?board=prayer' },
      { label: '기도 게시판 보기', href: '/board/prayer' },
    ],
  },
  lonely: {
    title: '오늘도 혼자가 아니에요',
    description: '익명의 기도 친구를 만나거나 공동체의 기도 제목 곁에 머물러보세요.',
    actions: [
      { label: '기도 요청하기', href: '/post/new?board=prayer' },
      { label: '익명 기도방 가기', href: '/board/prayer' },
    ],
  },
}

export function DailyFaithCheckIn({
  storageScope,
  characterName,
  praiseTracks = [],
}: {
  storageScope: string
  characterName: string
  praiseTracks?: PraisePlayerTrack[]
}) {
  const [checkin, setCheckin] = useState<CheckinResult | null>(null)
  const [selection, setSelection] = useState<Selection>({ mood: null, weather: null })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState<'mood' | 'weather' | null>(null)
  const [guideOpen, setGuideOpen] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  const requestSeq = useRef(0)
  const heading = useSyncExternalStore(subscribeToday, getHeading, getServerHeading)

  useEffect(() => {
    let alive = true
    fetch('/api/faith-checkin')
      .then((response) => response.ok ? response.json() : null)
      .then((result) => {
        if (!alive) return
        if (result?.checkin) {
          setCheckin(result.checkin)
          setSelection({ mood: result.checkin.mood, weather: result.checkin.faith_weather })
        }
      })
      .catch(() => {
        if (alive) setToast({ error: true, text: '오늘의 마음을 불러오지 못했어요.' })
      })
      .finally(() => {
        if (alive) setLoading(false)
      })

    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 2200)
    return () => window.clearTimeout(timer)
  }, [toast])

  const selectedMood = useMemo(
    () => faithMoodOptions.find((option) => option.value === selection.mood) ?? null,
    [selection.mood]
  )
  const selectedWeather = useMemo(
    () => faithWeatherOptions.find((option) => option.value === selection.weather) ?? null,
    [selection.weather]
  )
  const guide = checkin ? moodGuides[checkin.mood] : null

  async function persist(next: Selection, previous: Selection, changed: 'mood' | 'weather') {
    if (!next.mood || !next.weather) return
    const seq = ++requestSeq.current
    setSaving(changed)
    setToast(null)

    try {
      const response = await fetch('/api/faith-checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mood: next.mood, faithWeather: next.weather }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok || !result?.checkin) {
        throw new Error(result?.error ?? '저장하지 못했어요.')
      }
      if (seq !== requestSeq.current) return
      const saved = result.checkin as CheckinResult
      setCheckin(saved)
      setSelection({ mood: saved.mood, weather: saved.faith_weather })
      const copy = changed === 'mood'
        ? `${moodShortLabels[saved.mood]} 마음으로 저장했어요`
        : `${weatherShortLabels[saved.faith_weather]} 날씨로 저장했어요`
      setToast({ text: copy })
    } catch (cause) {
      if (seq !== requestSeq.current) return
      // Roll back to the last confirmed choice so the screen never shows a save that failed.
      setSelection(previous)
      setToast({
        error: true,
        text: cause instanceof Error && cause.message ? cause.message : '저장하지 못했어요. 잠시 후 다시 시도해 주세요.',
      })
    } finally {
      if (seq === requestSeq.current) setSaving(null)
    }
  }

  function chooseMood(nextMood: FaithMood) {
    const previous = selection
    if (previous.mood === nextMood) return
    const next: Selection = { ...previous, mood: nextMood }
    setSelection(next)
    // The first save of the day needs both chips; once saved, every tap saves on its own.
    if (next.weather) void persist(next, previous, 'mood')
  }

  function chooseWeather(nextWeather: FaithWeather) {
    const previous = selection
    if (previous.weather === nextWeather) return
    const next: Selection = { ...previous, weather: nextWeather }
    setSelection(next)
    if (next.mood) void persist(next, previous, 'weather')
  }

  function openPraisePlayer() {
    const playlist = praiseTracks.length ? praiseTracks : officialPraiseTracks.slice(0, 10)
    if (!playlist.length) return
    window.dispatchEvent(new CustomEvent(OPEN_PRAISE_PLAYER_EVENT, {
      detail: { tracks: playlist },
    }))
  }

  return (
    <>
      <section className={`ub-reading-surface ${styles.card}`} aria-label="마음과 신앙 기록">
        <div className={styles.row}>
          <FaithAvatar
            key={storageScope}
            compact
            mood={selection.mood}
            weather={selection.weather}
            storageScope={storageScope}
            characterName={characterName}
          />

          <div className={styles.body} aria-busy={loading || saving !== null}>
            <div className={styles.head}>
              <h2 className={styles.title} suppressHydrationWarning>{heading}</h2>
            </div>
            {loading ? (
              <div className={`${styles.skeleton} animate-pulse`} aria-hidden />
            ) : (
              <>
                <div className={styles.moods} role="group" aria-label="오늘의 마음">
                  {faithMoodOptions.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      aria-label={option.label}
                      aria-pressed={selection.mood === option.value}
                      onClick={() => chooseMood(option.value)}
                      className={`${styles.chip} ${styles.moodChip}`}
                    >
                      <span className={styles.chipText} aria-hidden="true">{moodShortLabels[option.value]}</span>
                    </button>
                  ))}
                </div>

                <div className={styles.weathers} role="group" aria-label="오늘의 신앙 날씨">
                  {faithWeatherOptions.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      aria-label={option.label}
                      aria-pressed={selection.weather === option.value}
                      onClick={() => chooseWeather(option.value)}
                      className={`${styles.chip} ${styles.weatherChip}`}
                    >
                      <span className={styles.weatherEmoji} aria-hidden="true">{option.emoji}</span>
                      <span className={styles.chipText} aria-hidden="true">{weatherShortLabels[option.value]}</span>
                    </button>
                  ))}
                </div>

                {toast ? (
                  <p className={styles.toast} role={toast.error ? 'alert' : 'status'} data-error={Boolean(toast.error)}>
                    {!toast.error && <SystemIcon name="check" size={12} strokeWidth={2.6} />}
                    <span>{toast.text}</span>
                  </p>
                ) : checkin && guide ? (
                  <button type="button" onClick={() => setGuideOpen(true)} className={styles.guideLink}>
                    <span>{selectedMood?.label} · {selectedWeather?.label}</span>
                    <span className={styles.guideLinkAction}>오늘의 안내 <span aria-hidden="true">›</span></span>
                  </button>
                ) : null}
              </>
            )}
          </div>

          <button
            type="button"
            className={styles.praiseWheel}
            onClick={openPraisePlayer}
            aria-label="오찬추 · 오늘의 찬양 추천 플레이어 열기"
            data-ochanchu-player-trigger
          >
            <OchanchuWheelIcon size={46} className={styles.praiseWheelArt} />
          </button>
        </div>
      </section>

      {guideOpen && guide && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/45 px-3 pb-[calc(12px+env(safe-area-inset-bottom))]" role="presentation" onClick={() => setGuideOpen(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="faith-guide-title"
            className="ub-glass-card ub-glass-card--strong w-full max-w-[430px] p-5 text-[var(--ub-text-primary)] shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold tracking-[0.08em] text-[var(--ub-color-brand)]">TODAY&apos;S GUIDE</p>
                <h2 id="faith-guide-title" className="mt-1 text-[21px] font-extrabold tracking-[-0.4px]">{guide.title}</h2>
              </div>
              <button type="button" onClick={() => setGuideOpen(false)} aria-label="안내 닫기" className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--ub-surface-muted)] text-[var(--ub-text-secondary)]">
                <SystemIcon name="close" size={18} />
              </button>
            </div>
            <p className="mt-2 text-[14px] leading-[21px] text-[var(--ub-text-secondary)]">{guide.description}</p>
            {guide.verse && (
              <blockquote className="mt-4 rounded-[16px] bg-[var(--ub-surface-muted)] p-4">
                <p className="text-[14px] font-semibold leading-[22px]">“{guide.verse}”</p>
                <footer className="mt-2 text-right text-[11px] text-[var(--ub-text-tertiary)]">{guide.reference}</footer>
              </blockquote>
            )}
            <div className="mt-4 grid gap-2">
              {guide.actions.map((action, index) => (
                <Link
                  key={action.href}
                  href={action.href}
                  onClick={() => setGuideOpen(false)}
                  className={`flex min-h-12 items-center justify-center rounded-[14px] px-4 text-[14px] font-bold ${
                    index === 0
                      ? 'bg-[var(--ub-color-brand-action)] text-[var(--ub-color-brand-ink)]'
                      : 'bg-[var(--ub-surface-muted)] text-[var(--ub-color-brand-label)]'
                  }`}
                >
                  {action.label}
                </Link>
              ))}
            </div>
          </section>
        </div>
      )}
    </>
  )
}
