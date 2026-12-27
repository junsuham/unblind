'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { officialPraiseTracks } from '@/lib/officialPraiseTracks'
import { getHomeManittoPhase, type HomeManittoState } from '@/lib/homeManitto'
import { OPEN_PRAISE_PLAYER_EVENT, type PraisePlayerTrack } from './praisePlayerEvents'
import { SystemIcon } from './ui/SystemIcon'
import styles from './HomeAppDrawer.module.css'

type HomeAppItem = {
  id: string
  title: string
  sub: string
  description: string
  /** Omitted for 오늘의 찬양, which opens the global praise player instead of navigating. */
  href?: string
  /** Only rendered when the user's real manitto week is waiting or matched. */
  needsManittoBadge?: boolean
}

export const homeApps: readonly HomeAppItem[] = [
  {
    id: 'manitto',
    title: '마니또 만들기',
    sub: '비공개 추첨 · 미션 체크',
    description: '모임 참가자를 등록하고 각자의 마니또를 비공개로 추첨',
    href: '/manitto/maker',
    needsManittoBadge: true,
  },
  {
    id: 'praise',
    title: '오늘의 찬양',
    sub: '바로 재생 · 상황별 추천',
    description: '바로 재생 · 상황별 추천 제공',
  },
  {
    id: 'gratitude',
    title: '감사일기 챌린지',
    sub: '하루 한 줄 · 익명 전달',
    description: '하루 한 줄, 감사 달력, 익명 전달',
    href: '/gratitude',
  },
  {
    id: 'racing',
    title: '바이블레이싱',
    sub: '실시간 썰매 레이스',
    description: '큰 화면과 휴대폰으로 즐기는 실시간 썰매 레이스',
    href: '/bible-racing',
  },
  {
    id: 'escape',
    title: '바이블 방탈출',
    sub: '3개 테마 · 단서 찾기',
    description: '성경 속 장면에서 단서를 찾고 잠긴 문을 여는 포인트 앤 클릭 방탈출',
    href: '/escape',
  },
  {
    id: 'mbti',
    title: '성경 MBTI',
    sub: '나와 닮은 성경 인물',
    description: '나와 닮은 성경 속 믿음의 인물 찾기',
    href: '/mbti',
  },
  {
    id: 'recreation',
    title: '모임 KIT',
    sub: '팀 편성 · 게임 · 점수판',
    description: '상황별 게임 추천, 팀 편성, 타이머, 점수판',
    href: '/recreation',
  },
  {
    id: 'journey',
    title: '나의 신앙 여정',
    sub: '체크인 · 감사 · 기도 리듬',
    description: '체크인, 감사, 기도 리듬을 한눈에 보기',
    href: '/journey',
  },
  {
    id: 'shorts',
    title: '크리스천 쇼츠',
    sub: '엄선한 3분 이하 영상',
    description: '기독교 태그로 엄선한 3분 이하 영상',
    href: '/shorts',
  },
]

const GRID_DIALOG_ID = 'home-app-grid-dialog'
const GRID_TITLE_ID = 'home-app-grid-title'

type ManittoBadge = 'waiting' | 'matched' | null

export function HomeAppDrawer({
  tracks,
}: {
  tracks: PraisePlayerTrack[]
}) {
  const [gridOpen, setGridOpen] = useState(false)
  const [manittoBadge, setManittoBadge] = useState<ManittoBadge>(null)
  const gridButtonRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    let alive = true
    fetch('/api/manitto', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((state: HomeManittoState | null) => {
        if (!alive || !state) return
        const phase = getHomeManittoPhase(state)
        setManittoBadge(phase === 'matched' ? 'matched' : phase === 'waiting' ? 'waiting' : null)
      })
      .catch(() => {
        // Without confirmed state the card stays unbadged instead of showing a made-up status.
      })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (!gridOpen) return
    const dialog = dialogRef.current
    if (!dialog) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    closeButtonRef.current?.focus()

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        setGridOpen(false)
        return
      }
      if (event.key !== 'Tab') return
      const focusable = Array.from(
        dialog?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])') ?? []
      ).filter((element) => element.getClientRects().length > 0)
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      if (previous && document.contains(previous)) previous.focus()
    }
  }, [gridOpen])

  function openPraisePlayer() {
    const playlist = tracks.length ? tracks : officialPraiseTracks.slice(0, 10)
    if (!playlist.length) return
    window.dispatchEvent(new CustomEvent(OPEN_PRAISE_PLAYER_EVENT, {
      detail: { tracks: playlist },
    }))
  }

  function closeGrid() {
    setGridOpen(false)
  }

  function renderCard(app: HomeAppItem, index: number, variant: 'rail' | 'grid') {
    const descriptionId = `home-app-${variant}-${app.id}-help`
    const badge = app.needsManittoBadge ? manittoBadge : null
    const isPraise = app.id === 'praise'

    return (
      <article className={variant === 'rail' ? styles.card : styles.gridTile} data-app={app.id}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className={styles.thumb}
          src={`/app-thumbs/thumb-${app.id}.jpg`}
          alt=""
          width={640}
          height={800}
          loading={variant === 'rail' && index < 3 ? 'eager' : 'lazy'}
          decoding="async"
        />
        <span className={styles.scrim} aria-hidden="true" />
        <span className={styles.caption}>
          <strong>{app.title}</strong>
          <small>{app.sub}</small>
        </span>
        {badge && (
          <span className={styles.statusBadge} data-state={badge}>
            <i aria-hidden="true" />
            {badge === 'matched' ? '진행 중' : '대기 중'}
          </span>
        )}
        {isPraise && (
          <span className={styles.play} aria-hidden="true">
            <SystemIcon name="play" size={15} filled />
          </span>
        )}
        {isPraise ? (
          <button
            type="button"
            className={styles.hit}
            aria-label="오늘의 찬양"
            aria-describedby={descriptionId}
            onClick={() => {
              if (variant === 'grid') closeGrid()
              openPraisePlayer()
            }}
          >
            <span id={descriptionId} className="sr-only">{app.description}</span>
          </button>
        ) : (
          <Link
            href={app.href ?? '/'}
            className={styles.hit}
            aria-label={app.title}
            aria-describedby={descriptionId}
            onClick={variant === 'grid' ? closeGrid : undefined}
          >
            <span id={descriptionId} className="sr-only">{app.description}</span>
          </Link>
        )}
      </article>
    )
  }

  return (
    <section className={styles.drawer} aria-labelledby="unblind-app-shortcuts">
      <div className={styles.head}>
        <h2 id="unblind-app-shortcuts" className={styles.title}>언블라인드 앱</h2>
        <button
          ref={gridButtonRef}
          type="button"
          className={styles.more}
          aria-haspopup="dialog"
          aria-expanded={gridOpen}
          aria-controls={GRID_DIALOG_ID}
          onClick={() => setGridOpen(true)}
        >
          전체 보기
          <span aria-hidden="true" className={styles.moreChevron}>›</span>
        </button>
      </div>

      <div className={styles.railWrap}>
        <ul className={styles.rail} role="list" aria-label="언블라인드 앱 9개 가로 스와이프">
          {homeApps.map((app, index) => (
            <li key={app.id}>{renderCard(app, index, 'rail')}</li>
          ))}
        </ul>
      </div>

      {gridOpen && (
        <div
          className={styles.gridScrim}
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeGrid()
          }}
        >
          <div
            ref={dialogRef}
            id={GRID_DIALOG_ID}
            role="dialog"
            aria-modal="true"
            aria-labelledby={GRID_TITLE_ID}
            className={styles.gridPanel}
          >
            <div className={styles.gridHead}>
              <h2 id={GRID_TITLE_ID} className={styles.gridTitle}>
                언블라인드 앱 <span className={styles.gridCount}>9개</span>
              </h2>
              <button
                ref={closeButtonRef}
                type="button"
                className={styles.gridClose}
                onClick={closeGrid}
              >
                닫기
              </button>
            </div>
            <ul className={styles.gridList} role="list">
              {homeApps.map((app, index) => (
                <li key={app.id}>{renderCard(app, index, 'grid')}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  )
}
