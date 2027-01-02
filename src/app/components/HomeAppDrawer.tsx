'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import styles from './HomeAppDrawer.module.css'

type HomeAppItem = {
  id: string
  title: string
  sub: string
  description: string
  href: string
}

/** 오늘의 찬양(오찬추)은 홈 캐릭터창 오른쪽의 휠 아이콘으로 옮겨 이 서랍에서는 뺐다. */
export const homeApps: readonly HomeAppItem[] = [
  {
    id: 'manitto',
    title: '마니또 만들기',
    sub: '비공개 추첨 · 미션 체크',
    description: '모임 참가자를 등록하고 각자의 마니또를 비공개로 추첨',
    href: '/manitto/maker',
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

export function HomeAppDrawer() {
  const [gridOpen, setGridOpen] = useState(false)
  const gridButtonRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)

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

  function closeGrid() {
    setGridOpen(false)
  }

  function renderCard(app: HomeAppItem, index: number, variant: 'rail' | 'grid') {
    const descriptionId = `home-app-${variant}-${app.id}-help`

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
        <Link
          href={app.href}
          className={styles.hit}
          aria-label={app.title}
          aria-describedby={descriptionId}
          onClick={variant === 'grid' ? closeGrid : undefined}
        >
          <span id={descriptionId} className="sr-only">{app.description}</span>
        </Link>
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
        <ul className={styles.rail} role="list" aria-label="언블라인드 앱 8개 가로 스와이프">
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
                언블라인드 앱 <span className={styles.gridCount}>8개</span>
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
