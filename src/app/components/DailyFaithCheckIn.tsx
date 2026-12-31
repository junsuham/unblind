'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import {
  faithMoodOptions,
  formatFaithCheckinHeading,
  getFaithMoodOption,
  getKoreaDate,
  toStoredFaithMood,
  type FaithMood,
  type FaithWeather,
  type StoredFaithMood,
} from '@/lib/dailyFaith'
import {
  clearFaithMoodPreference,
  readFaithMoodPreference,
  saveFaithMoodPreference,
} from '@/lib/faithMoodPreference'
import { officialPraiseTracks } from '@/lib/officialPraiseTracks'
import { getSituationSongs, type PraiseSituationKey } from '@/lib/praiseSituations'
import type { OpenPraisePlayerDetail, PraisePlayerTrack } from './praisePlayerEvents'
import { OPEN_PRAISE_PLAYER_EVENT } from './praisePlayerEvents'
import {
  getPraisePlayerSnapshot,
  getServerPraisePlayerSnapshot,
  sendPraisePlayerCommand,
  subscribePraisePlayer,
} from './praisePlayerStore'
import { SystemIcon } from './ui/SystemIcon'
import { FaithAvatar } from './FaithAvatar'
import { OchanchuCdDisc } from './OchanchuCdDisc'
import styles from './DailyFaithCheckIn.module.css'

type CheckinResult = {
  mood: StoredFaithMood
  faith_weather: FaithWeather
  checkin_date: string
}

type Toast = { text: string; error?: boolean }

const moodSituation: Record<FaithMood, PraiseSituationKey> = {
  joy: 'community',
  peaceful: 'restoration',
  grateful: 'community',
  tired: 'weary',
  lethargic: 'weary',
  anxious: 'decision',
  lonely: 'community',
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
  const [mood, setMood] = useState<FaithMood | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  const requestSeq = useRef(0)
  const heading = useSyncExternalStore(subscribeToday, getHeading, getServerHeading)
  const playerState = useSyncExternalStore(
    subscribePraisePlayer,
    getPraisePlayerSnapshot,
    getServerPraisePlayerSnapshot,
  )

  useEffect(() => {
    let alive = true
    fetch('/api/faith-checkin')
      .then((response) => response.ok ? response.json() : null)
      .then((result) => {
        if (!alive) return
        if (result?.checkin) {
          const saved = result.checkin as CheckinResult
          setCheckin(saved)
          const localMood = readFaithMoodPreference(storageScope, saved.checkin_date)
          const resolvedMood = localMood && toStoredFaithMood(localMood) === saved.mood
            ? localMood
            : saved.mood
          setMood(resolvedMood)
        } else {
          clearFaithMoodPreference(storageScope, getKoreaDate())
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
  }, [storageScope])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 1800)
    return () => window.clearTimeout(timer)
  }, [toast])

  const playlist = useMemo(
    () => praiseTracks.length ? praiseTracks : officialPraiseTracks.slice(0, 10),
    [praiseTracks],
  )
  const recommendedTrack = useMemo(() => {
    const situation = moodSituation[mood ?? 'peaceful']
    const candidates = getSituationSongs(playlist, situation)
    return candidates[0] ?? playlist[0] ?? officialPraiseTracks[0]
  }, [mood, playlist])

  const activeTrack = playerState.open
    ? playerState.tracks[playerState.trackIndex]
    : undefined
  const displayTrack = activeTrack ?? recommendedTrack
  const displayTrackIndex = playlist.findIndex((track) => track.id === displayTrack?.id)
  const startIndex = displayTrackIndex >= 0 ? displayTrackIndex : 0
  const playing = playerState.open ? playerState.playing : false
  const progress = playerState.open && activeTrack
    ? Math.max(0, Math.min(100, (playerState.currentTime / Math.max(playerState.duration, 1)) * 100))
    : 0
  const praisePageHref = displayTrack
    ? `/praise?track=${encodeURIComponent(displayTrack.id)}&title=${encodeURIComponent(displayTrack.title)}&artist=${encodeURIComponent(displayTrack.artist)}`
    : '/praise'

  function startPlayerAt(index: number) {
    if (!playlist.length) return
    // Open compact so the global pill does not cover the character window whose
    // mini controls just started playback. Tapping the pill still expands it.
    const detail: OpenPraisePlayerDetail = { tracks: playlist, startIndex: index, expanded: false }
    window.dispatchEvent(new CustomEvent<OpenPraisePlayerDetail>(OPEN_PRAISE_PLAYER_EVENT, { detail }))
  }

  function handlePlayPause() {
    if (playerState.open && activeTrack) {
      sendPraisePlayerCommand('toggle')
    } else {
      startPlayerAt(startIndex)
    }
  }

  function handleStep(offset: -1 | 1) {
    if (playerState.open && activeTrack) {
      sendPraisePlayerCommand(offset < 0 ? 'previous' : 'next')
      return
    }
    if (!playlist.length) return
    startPlayerAt((startIndex + offset + playlist.length) % playlist.length)
  }

  async function persistMood(nextMood: FaithMood, previousMood: FaithMood | null) {
    const seq = ++requestSeq.current
    setSaving(true)
    setToast(null)
    const today = getKoreaDate()

    try {
      const response = await fetch('/api/faith-checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mood: nextMood }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok || !result?.checkin) {
        throw new Error(result?.error ?? '저장하지 못했어요.')
      }
      if (seq !== requestSeq.current) return
      const saved = result.checkin as CheckinResult
      setCheckin(saved)
      // The server maps joy→grateful and lethargic→tired for the legacy schema,
      // so the exact seven-way choice stays in local state and localStorage.
      setMood(nextMood)
      saveFaithMoodPreference(storageScope, nextMood, saved.checkin_date || today)
      setToast({
        text: `${getFaithMoodOption(nextMood)?.shortLabel ?? ''} 마음으로 저장했어요`,
      })
    } catch (cause) {
      if (seq !== requestSeq.current) return
      setMood(previousMood)
      if (previousMood) {
        saveFaithMoodPreference(storageScope, previousMood, today)
      } else {
        clearFaithMoodPreference(storageScope, today)
      }
      setToast({
        error: true,
        text: cause instanceof Error && cause.message
          ? cause.message
          : '저장하지 못했어요. 잠시 후 다시 시도해 주세요.',
      })
    } finally {
      if (seq === requestSeq.current) setSaving(false)
    }
  }

  function chooseMood(nextMood: FaithMood) {
    const previous = mood
    if (previous === nextMood) return
    setMood(nextMood)
    saveFaithMoodPreference(storageScope, nextMood, getKoreaDate())
    setToast(null)
    void persistMood(nextMood, previous)
  }

  return (
    <>
      <section
        className={`ub-reading-surface ${styles.card}`}
        aria-label="마음과 신앙 기록"
        aria-busy={loading || saving}
        data-faith-checkin-card
        data-saved-mood={checkin?.mood ?? undefined}
      >
        <div className={styles.top}>
          <FaithAvatar
            key={storageScope}
            compact
            mood={mood}
            storageScope={storageScope}
            characterName={characterName}
          />

          <div className={styles.player}>
            <div className={styles.head}>
              <h2 className={styles.title} suppressHydrationWarning>{heading}</h2>
              <Link
                href={praisePageHref}
                className={styles.cdButton}
                aria-label="오찬추 페이지로 이동"
                data-ochanchu-cd-trigger
              >
                <OchanchuCdDisc size={30} className={styles.cdArt} />
              </Link>
            </div>

            <div
              className={styles.trackRow}
              title={displayTrack ? `${displayTrack.title} · ${displayTrack.artist}` : undefined}
            >
              <span className={styles.note} aria-hidden="true">♪</span>
              <span className={styles.trackText}>
                <span className={styles.trackTitle}>{displayTrack?.title ?? '오찬추'}</span>
                {displayTrack?.artist && (
                  <span className={styles.trackArtist}> · {displayTrack.artist}</span>
                )}
              </span>
            </div>

            <div className={styles.playRow}>
              <div
                className={styles.progress}
                role="progressbar"
                aria-label="찬양 재생 진행"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progress)}
              >
                <span className={styles.progressFill} style={{ width: `${progress}%` }} />
              </div>
              <div className={styles.transport} role="group" aria-label="찬양 재생 조작">
                <button
                  type="button"
                  className={styles.control}
                  aria-label="이전 찬양"
                  onClick={() => handleStep(-1)}
                >
                  <SystemIcon name="previous" size={14} filled />
                </button>
                <button
                  type="button"
                  className={`${styles.control} ${styles.playButton}`}
                  aria-label={playing ? '일시정지' : '재생'}
                  onClick={handlePlayPause}
                >
                  <SystemIcon name={playing ? 'pause' : 'play'} size={16} filled={!playing} />
                </button>
                <button
                  type="button"
                  className={styles.control}
                  aria-label="다음 찬양"
                  onClick={() => handleStep(1)}
                >
                  <SystemIcon name="next" size={14} filled />
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className={styles.moods} role="group" aria-label="오늘의 마음" data-mood-row>
          {faithMoodOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-label={option.label}
              aria-pressed={mood === option.value}
              onClick={() => chooseMood(option.value)}
              className={`${styles.chip} ${styles.moodChip}`}
              data-mood={option.value}
            >
              <span className={styles.chipText} aria-hidden="true">{option.shortLabel}</span>
            </button>
          ))}
        </div>
      </section>

      {toast && (
        <p
          className={styles.toast}
          role={toast.error ? 'alert' : 'status'}
          data-error={Boolean(toast.error)}
        >
          {!toast.error && <SystemIcon name="check" size={12} strokeWidth={2.6} />}
          <span>{toast.text}</span>
        </p>
      )}
    </>
  )
}
