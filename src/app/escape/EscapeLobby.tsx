'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import {
  ESCAPE_THEMES,
  formatElapsed,
  getClearedRoomCount,
  getThemeProgress,
  isThemeInProgress,
  isThemeLocked,
  loadProgress,
  type EscapeDifficulty,
  type EscapeProgress,
  type EscapeTheme,
} from '@/lib/bibleEscape'
import { escape3DBadgeLabel, escape3DBadgeRoomsLabel, hasEscape3DRooms } from '@/lib/escapeWorld3D'
import { LockGlyph } from './EscapeLockedNotice'
import styles from './escape.module.css'

function difficultyClass(difficulty: EscapeDifficulty): string {
  if (difficulty === '하') return `${styles.diffChip} ${styles.diffLow}`
  if (difficulty === '중') return `${styles.diffChip} ${styles.diffMid}`
  return `${styles.diffChip} ${styles.diffHigh}`
}

export default function EscapeLobby() {
  const [progress, setProgress] = useState<EscapeProgress | null>(null)

  useEffect(() => {
    // Storage is read in the next frame so hydration stays deterministic.
    const frame = window.requestAnimationFrame(() => {
      setProgress(loadProgress(window.localStorage))
    })
    return () => window.cancelAnimationFrame(frame)
  }, [])

  function renderThemeCard(theme: EscapeTheme, index: number) {
    if (isThemeLocked(theme)) return renderLockedThemeCard(theme, index)

    const themeProgress = progress ? getThemeProgress(progress, theme.id) : null
    const cleared = progress ? getClearedRoomCount(progress, theme.id) : 0
    const total = theme.rooms.length
    const inProgress = progress ? isThemeInProgress(progress, theme.id) : false
    const completed = Boolean(themeProgress?.completed)
    const best = themeProgress?.best ?? null
    const bestLine = completed
      ? '탈출 완료'
      : inProgress
        ? `${cleared} / ${total} 방 진행 중 — 이어서 하기`
        : '첫 도전을 기다리는 중'
    const actionLabel = completed ? '결과 보기' : inProgress ? '이어하기' : '시작하기'
    const percent = total > 0 ? Math.round((cleared / total) * 100) : 0
    const threeD = hasEscape3DRooms(theme)
    const threeDLabel = escape3DBadgeLabel(theme)
    // 전부 3D로 열리는 테마는 '전체 5개 방', 일부만 3D이면 '1·4·5번 방'으로 표기한다.
    const threeDBadgeRooms = escape3DBadgeRoomsLabel(theme)

    return (
      <Link
        key={theme.id}
        href={`/escape/${theme.id}`}
        className={`${styles.card} ${styles.themeCard}`}
        data-theme-card={theme.id}
        data-theme-open="true"
        aria-label={`${theme.title}, 난이도 ${theme.difficulty}, ${theme.estimatedMinutes}${threeD ? `, ${threeDLabel}` : ''}, ${actionLabel}`}
      >
        <div className={styles.coverWrap}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className={styles.coverImg}
            src={theme.cover}
            alt={`${theme.title} 대표 장면 — ${theme.subtitle}`}
            width={1280}
            height={720}
            loading={index === 0 ? 'eager' : 'lazy'}
            decoding="async"
          />
          <span className={styles.coverScrim} aria-hidden="true" />
          <span className={styles.coverTop}>
            <span className={styles.coverTopLeft}>
              <span className={difficultyClass(theme.difficulty)}>난이도 {theme.difficulty}</span>
              {threeD && (
                <span className={styles.cover3dChip} data-lobby-3d-badge={theme.id} aria-label={threeDLabel ?? undefined}>
                  <span className={styles.cover3dMark} aria-hidden="true">
                    3D
                  </span>
                  <span className={styles.cover3dRooms} aria-hidden="true">
                    {threeDBadgeRooms}
                  </span>
                </span>
              )}
            </span>
            {best && (
              <span className={`${styles.coverChip} ${styles.coverChipGold}`}>
                🏆 최고 {formatElapsed(best.elapsedMs)}
              </span>
            )}
          </span>
          <span className={styles.coverBottom}>
            <span className={styles.coverChip}>🚪 {total}개 방</span>
            <span className={styles.coverChip}>⏱ {theme.estimatedMinutes}</span>
            {completed && <span className={styles.coverChip}>✨ 탈출 완료</span>}
            {!completed && inProgress && <span className={styles.coverChip}>⏳ {cleared}/{total} 진행 중</span>}
          </span>
        </div>

        <div className={styles.themeBody}>
          <div className={styles.themeHead}>
            <div>
              <h2 className={styles.themeTitle}>{theme.title}</h2>
              <p className={styles.themeSubtitle}>{theme.subtitle}</p>
            </div>
            <span className={styles.themeGo} aria-hidden="true">
              {actionLabel} ›
            </span>
          </div>

          <div className={styles.progressRow}>
            <div
              className={styles.progressTrack}
              role="progressbar"
              aria-label={`${theme.title} 진행률`}
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={cleared}
            >
              <div className={styles.progressFill} style={{ width: `${percent}%` }} />
            </div>
            <span className={styles.progressLabel}>
              {cleared} / {total} 방
            </span>
          </div>

          <p className={styles.bestLine}>
            {best
              ? `🏆 최고 기록 ${formatElapsed(best.elapsedMs)} · ${best.hintsUsed === 0 ? '노힌트 ✨' : `힌트 ${best.hintsUsed}개`}`
              : bestLine}
          </p>
        </div>
      </Link>
    )
  }

  function renderLockedThemeCard(theme: EscapeTheme, index: number) {
    const total = theme.rooms.length

    return (
      <div
        role="group"
        key={theme.id}
        className={`${styles.card} ${styles.themeCard} ${styles.themeCardLocked}`}
        data-theme-card={theme.id}
        data-theme-locked="true"
        aria-disabled="true"
        aria-label={`${theme.title}, 준비 중 — 오픈 예정, 난이도 ${theme.difficulty}, ${theme.estimatedMinutes}`}
      >
        <div className={styles.coverWrap}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className={`${styles.coverImg} ${styles.coverImgLocked}`}
            src={theme.cover}
            alt={`${theme.title} 대표 장면 — ${theme.subtitle}`}
            width={1280}
            height={720}
            loading={index === 0 ? 'eager' : 'lazy'}
            decoding="async"
          />
          <span className={styles.coverScrim} aria-hidden="true" />
          <span className={styles.lockedDimmer} aria-hidden="true" />
          <span className={styles.coverTop}>
            <span className={styles.coverTopLeft}>
              <span className={difficultyClass(theme.difficulty)}>난이도 {theme.difficulty}</span>
            </span>
            <span
              className={`${styles.coverChip} ${styles.coverChipLocked}`}
              data-lobby-locked-badge={theme.id}
              aria-hidden="true"
            >
              <LockGlyph className={styles.lockGlyph} />
              잠김
            </span>
          </span>
          <span className={styles.lockedCenter} aria-hidden="true">
            <span className={styles.lockedPlate}>
              <span className={styles.lockedPlateIcon}>
                <LockGlyph className={styles.lockedPlateGlyph} />
              </span>
              <span className={styles.lockedPlateText}>
                <span className={styles.lockedPlateTitle}>준비 중</span>
                <span className={styles.lockedPlateSub}>오픈 예정</span>
              </span>
            </span>
          </span>
          <span className={styles.coverBottom}>
            <span className={styles.coverChip}>🚪 {total}개 방</span>
            <span className={styles.coverChip}>⏱ {theme.estimatedMinutes}</span>
          </span>
        </div>

        <div className={styles.themeBody}>
          <div className={styles.themeHead}>
            <div>
              <h2 className={styles.themeTitle}>{theme.title}</h2>
              <p className={styles.themeSubtitle}>{theme.subtitle}</p>
            </div>
            <span className={`${styles.themeGo} ${styles.themeGoLocked}`} aria-hidden="true">
              <LockGlyph className={styles.lockGlyph} />
              준비 중
            </span>
          </div>
          <p className={styles.lockedLine}>
            지금 준비하고 있어요. 문이 열리면 이 카드에서 바로 시작할 수 있어요.
          </p>
        </div>
      </div>
    )
  }

  const themeCount = ESCAPE_THEMES.length
  const openThemes = ESCAPE_THEMES.filter((theme) => !isThemeLocked(theme))
  const lockedThemeCount = themeCount - openThemes.length
  const openRoomCount = openThemes.reduce((sum, theme) => sum + theme.rooms.length, 0)

  return (
    <div className={styles.stack}>
      <section className={`${styles.card} ${styles.hero}`} aria-labelledby="escape-lobby-title">
        <p className={styles.eyebrow}>BIBLE ESCAPE ROOM</p>
        <h2 id="escape-lobby-title" className={styles.heroTitle}>
          바이블 방탈출
        </h2>
        <p className={styles.heroCopy}>
          말씀 속 장면을 직접 눌러 단서를 찾고, 잠긴 문을 열어 탈출하세요.
        </p>
        <div className={styles.heroChips}>
          <span className={styles.heroChip}>🗺️ {themeCount}개 테마</span>
          <span className={styles.heroChip}>🚪 {openRoomCount}개 방 오픈</span>
          {lockedThemeCount > 0 && (
            <span className={styles.heroChip}>🔒 {lockedThemeCount}개 준비 중</span>
          )}
          <span className={styles.heroChip}>🔍 단서 찾기</span>
          <span className={styles.heroChip}>💾 자동 저장</span>
        </div>
      </section>

      {progress === null ? (
        <section className={`${styles.card} ${styles.loadingCard}`} aria-live="polite">
          저장된 기록을 불러오는 중…
        </section>
      ) : (
        <section className={styles.themeList} aria-label="테마 선택">
          {ESCAPE_THEMES.map((theme, index) => renderThemeCard(theme, index))}
        </section>
      )}

      <p className={styles.footNote}>
        진행 상황과 최고 기록은 이 기기에만 저장됩니다. 성경 구절은 개역개정 본문을 따랐습니다.
      </p>
    </div>
  )
}
