'use client'

import Link from 'next/link'
import dynamic from 'next/dynamic'
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  addElapsed,
  buildShareText,
  collectClue,
  completeRoom,
  createDialValue,
  createThemeProgress,
  formatClock,
  formatElapsed,
  getClue,
  getNextTheme,
  getRoomHints,
  getTheme,
  getThemeProgress,
  isPuzzleSolved,
  isThemeLocked,
  loadProgress,
  resetTheme,
  revealNextHint,
  saveProgress,
  type EscapeClue,
  type EscapeProgress,
  type EscapePuzzleAnswer,
  type EscapeRoom as EscapeRoomData,
  type EscapeThemeId,
  type EscapeThemeProgress,
} from '@/lib/bibleEscape'
import {
  consumeEscapeArrivalVeil,
  escapeBackHref,
  loadEscape3DCharacter,
  resolveEscape3DViewMode,
  saveEscape3DCharacter,
} from '@/lib/escapeWorld3D'
import type { BibleWorldCharacter } from '@/lib/bibleWorld'
import styles from './escape.module.css'
import world3dStyles from './escape3d.module.css'
import EscapeLockedNotice from './EscapeLockedNotice'

// 3D 뷰포트(Three.js)는 지연 로드한다 — 방탈출 플레이 화면은 항상 3D이고(2D는 WebGL 실패 시 내부 폴백),
// 서버 렌더에는 Three.js 번들을 싣지 않는다.
const EscapeWorld3D = dynamic(() => import('./EscapeWorld3D'), { ssr: false })

/** 도착 베일이 걷히는 시간 — 3D 캔버스 ready 직후 부드럽게 사라진다. */
const ARRIVAL_VEIL_FADE_MS = 700

type SheetState =
  | { kind: 'clue'; clue: EscapeClue; isNew: boolean }
  | { kind: 'flavor'; label: string; text: string }
  | null

type CopyStatus = 'idle' | 'copied' | 'failed'

/**
 * 몰입형 방탈출 첫 프레임의 금빛/다크 전환 베일.
 * 서버 렌더 HTML에도 그대로 들어가 리다이렉트·로딩 순간에도 앱 화면이나 흰 화면이 비치지 않는다.
 */
function ArrivalVeil({ leaving, kind }: { leaving: boolean; kind: 'golden' | 'dark' }) {
  return (
    <div
      className={`${world3dStyles.arrivalVeil} ${leaving ? world3dStyles.arrivalVeilLeaving : ''}`}
      data-escape-arrival-veil
      data-arrival-state={leaving ? 'leaving' : 'visible'}
      data-arrival-kind={kind}
      aria-hidden="true"
    >
      <span className={world3dStyles.arrivalCaption}>성경 속으로 들어가는 중…</span>
    </div>
  )
}

export default function EscapeRoom(props: {
  themeId: EscapeThemeId
  isAdmin?: boolean
  fromChapel?: boolean
  initialCharacter?: BibleWorldCharacter | null
}) {
  const theme = getTheme(props.themeId)
  // 오픈 전 잠금 테마 — 라우트 가드에 더해 클라이언트에서 직접 렌더해도 방을 열지 않는다.
  if (isThemeLocked(theme)) return <EscapeLockedNotice theme={theme} />
  return <EscapeRoomPlay {...props} />
}

function EscapeRoomPlay({
  themeId,
  isAdmin = false,
  fromChapel = false,
  initialCharacter = null,
}: {
  themeId: EscapeThemeId
  isAdmin?: boolean
  fromChapel?: boolean
  initialCharacter?: BibleWorldCharacter | null
}) {
  const theme = getTheme(themeId)
  const [progress, setProgress] = useState<EscapeProgress | null>(null)
  const [character, setCharacter] = useState<BibleWorldCharacter | null>(initialCharacter)
  const [sheet, setSheet] = useState<SheetState>(null)
  const [clearedRoomId, setClearedRoomId] = useState<string | null>(null)
  const [newBest, setNewBest] = useState(false)
  const [copyStatus, setCopyStatus] = useState<CopyStatus>('idle')
  const [canShare, setCanShare] = useState(false)
  const [fallbackTo2D, setFallbackTo2D] = useState(false)
  const [veilLeaving, setVeilLeaving] = useState(false)
  const [veilGone, setVeilGone] = useState(false)
  const [arrivalKind, setArrivalKind] = useState<'golden' | 'dark'>('dark')
  const veilReadyRef = useRef(false)
  const veilTimerRef = useRef(0)

  useEffect(() => {
    // Storage is read in the next frame so hydration stays deterministic.
    const frame = window.requestAnimationFrame(() => {
      setProgress(loadProgress(window.localStorage))
      setCanShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function')
      // 바이블 월드·회당에서 고른 캐릭터를 URL 쿼리 → 저장값 → 기본 paul 순서로 이어받는다.
      const resolved = initialCharacter ?? loadEscape3DCharacter(window.localStorage)
      if (initialCharacter) saveEscape3DCharacter(window.localStorage, initialCharacter)
      setCharacter(resolved)
      try {
        const arrival = consumeEscapeArrivalVeil(window.sessionStorage)
        setArrivalKind(arrival === 'golden' ? 'golden' : 'dark')
      } catch {
        setArrivalKind('dark')
      }
    })
    return () => window.cancelAnimationFrame(frame)
  }, [initialCharacter])

  useEffect(() => () => window.clearTimeout(veilTimerRef.current), [])

  // 3D 캔버스가 첫 프레임을 그리면(또는 2D 폴백으로 내려가면) 도착 베일을 걷어 낸다.
  function handleSceneReady() {
    if (veilReadyRef.current) return
    veilReadyRef.current = true
    setVeilLeaving(true)
    const reduce =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    veilTimerRef.current = window.setTimeout(() => setVeilGone(true), reduce ? 40 : ARRIVAL_VEIL_FADE_MS + 40)
  }

  const themeProgress: EscapeThemeProgress = progress
    ? getThemeProgress(progress, themeId)
    : createThemeProgress()
  const completed = themeProgress.completed
  // 회당에서 직접 들어왔으면 같은 캐릭터로 회당으로, 아니면 기존 로비로 돌아간다.
  const backHref = escapeBackHref(fromChapel, character ?? undefined)
  const activeModalRoom = clearedRoomId
    ? theme.rooms.find((room) => room.id === clearedRoomId) ?? null
    : null

  useEffect(() => {
    if (!progress) return
    saveProgress(window.localStorage, progress)
  }, [progress])

  // 방을 풀고 있는 동안 1초마다 누적 시간을 기록한다 (탭이 보일 때만).
  useEffect(() => {
    if (!progress || completed || clearedRoomId !== null) return
    const interval = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return
      setProgress((current) => (current ? addElapsed(current, themeId, 1000) : current))
    }, 1000)
    return () => window.clearInterval(interval)
  }, [progress !== null, completed, clearedRoomId, themeId]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!sheet && !clearedRoomId) return
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      if (sheet) setSheet(null)
      else if (clearedRoomId) setClearedRoomId(null)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [sheet, clearedRoomId])

  const roomIndex = Math.min(theme.rooms.length - 1, Math.max(0, themeProgress.roomIndex))
  const room = theme.rooms[roomIndex]

  const result = themeProgress.lastResult ?? {
    elapsedMs: themeProgress.elapsedMs,
    hintsUsed: themeProgress.hintsUsed,
  }
  const shareText = buildShareText(theme, result, { showHints: isAdmin })

  function handleHotspot(roomData: EscapeRoomData, hotspotId: string) {
    const spot = roomData.hotspots.find((item) => item.id === hotspotId)
    if (!spot) return
    if (spot.clueId) {
      const clue = getClue(roomData, spot.clueId)
      if (clue) {
        const already = (themeProgress.collected[roomData.id] ?? []).includes(clue.id)
        if (!already) {
          setProgress((current) =>
            current ? collectClue(current, themeId, roomData.id, clue.id) : current,
          )
        }
        setSheet({ kind: 'clue', clue, isNew: !already })
        return
      }
    }
    setSheet({
      kind: 'flavor',
      label: spot.label,
      text: spot.flavor ?? '특별한 단서는 없는 것 같아요.',
    })
  }

  function handleRevealHint(roomData: EscapeRoomData) {
    setProgress((current) =>
      current ? revealNextHint(current, themeId, roomData.id).progress : current,
    )
  }

  function handleSolve(roomData: EscapeRoomData, answer: EscapePuzzleAnswer): boolean {
    if (!isPuzzleSolved(roomData, answer)) return false
    if (!progress) return true
    const outcome = completeRoom(progress, themeId, roomData.id)
    setProgress(outcome.progress)
    setNewBest(outcome.newBest)
    setClearedRoomId(roomData.id)
    return true
  }

  function handleReset() {
    setProgress((current) => (current ? resetTheme(current, themeId) : current))
    setClearedRoomId(null)
    setNewBest(false)
    setCopyStatus('idle')
    setSheet(null)
    setFallbackTo2D(false)
  }

  function handleFallbackTo2D() {
    // WebGL 컨텍스트 손실·초기화 실패 — 쓸 수 있는 3D가 없을 때만 내부 2D 안전 폴백으로 내려간다.
    setFallbackTo2D(true)
    handleSceneReady()
  }

  async function handleCopy() {
    const text = shareText
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text)
        setCopyStatus('copied')
        return
      }
    } catch {
      // clipboard API가 막혀 있으면 아래 폴백을 시도한다.
    }
    try {
      const textarea = document.createElement('textarea')
      textarea.value = text
      textarea.setAttribute('readonly', '')
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(textarea)
      setCopyStatus(ok ? 'copied' : 'failed')
    } catch {
      setCopyStatus('failed')
    }
  }

  async function handleShare() {
    if (typeof navigator.share !== 'function') return
    try {
      await navigator.share({ title: `바이블 방탈출 — ${theme.title}`, text: shareText })
    } catch {
      // 사용자가 공유 시트를 닫은 경우는 오류로 처리하지 않는다.
    }
  }

  if (!progress) {
    // 서버 렌더 첫 프레임 — 앱 셸 없이 금빛/다크 베일만 그리고, 저장된 진행을 읽는 다음 프레임에 3D로 넘어간다.
    return (
      <div className={world3dStyles.immersiveBoot} data-escape-immersion data-escape-boot data-escape-room={themeId}>
        <ArrivalVeil leaving={false} kind={arrivalKind} />
      </div>
    )
  }

  if (completed && !activeModalRoom) {
    const nextTheme = getNextTheme(themeId)
    return (
      <div className={world3dStyles.resultShell} data-escape-result={themeId} data-escape-immersion>
        <ShareTextSource text={shareText} />
        <section className={`${styles.card} ${styles.resultCard}`} aria-labelledby="escape-result-title">
          <div className={styles.resultHero}>
            <p className={styles.resultEmoji} aria-hidden="true">
              🎉
            </p>
            <h2 id="escape-result-title" className={styles.resultTitle}>
              탈출 성공!
            </h2>
            <p className={styles.resultTheme}>
              {theme.title} · 난이도 {theme.difficulty}
            </p>
            <div className={`${styles.resultStats} ${!isAdmin ? styles.resultStatsSingle : ''}`}>
              <div className={styles.statBox}>
                <p className={styles.statLabel}>소요 시간</p>
                <p className={styles.statValue} data-result-time>
                  {formatElapsed(result.elapsedMs)}
                </p>
              </div>
              {isAdmin && (
                <div className={styles.statBox}>
                  <p className={styles.statLabel}>사용한 힌트</p>
                  <p className={styles.statValue} data-result-hints>
                    {result.hintsUsed}개
                  </p>
                </div>
              )}
            </div>
            {(isAdmin || newBest) && (
              <div>
                {isAdmin && result.hintsUsed === 0 && <span className={styles.badgeNoHint}>✨ 노힌트 클리어</span>}
                {newBest && <span className={styles.badgeNewBest}>🏆 새 최고 기록!</span>}
              </div>
            )}
          </div>

          <div className={styles.resultBody}>
            <p className={styles.resultClosing}>{theme.closingMessage}</p>
            <p className={styles.resultVerse}>{theme.closingVerse}</p>

            <ol className={styles.resultRoomList} aria-label="완료한 방">
              {theme.rooms.map((item) => (
                <li key={item.id} className={styles.resultRoomItem}>
                  <span className={styles.resultRoomCheck} aria-hidden="true">
                    ✓
                  </span>
                  <span className={styles.resultRoomText}>
                    {item.index + 1}. {item.title}
                  </span>
                  <span className={styles.resultRoomVerse}>{item.scripture}</span>
                </li>
              ))}
            </ol>

            <div className={styles.resultActions}>
              <button type="button" className={styles.primaryButton} onClick={handleCopy}>
                {copyStatus === 'copied' ? '복사했어요 ✓' : '결과 복사'}
              </button>
              {canShare && (
                <button type="button" className={styles.secondaryButton} onClick={handleShare}>
                  결과 공유하기
                </button>
              )}
              {nextTheme && (
                <Link href={`/escape/${nextTheme.id}`} className={styles.secondaryButton}>
                  다음 난이도 · {nextTheme.title} ({nextTheme.difficulty}) →
                </Link>
              )}
              <button type="button" className={styles.secondaryButton} onClick={handleReset}>
                다시 하기
              </button>
              <Link href={backHref} className={styles.secondaryButton}>
                {fromChapel ? '회당으로 돌아가기' : '테마 목록으로'}
              </Link>
            </div>
            {copyStatus === 'copied' && (
              <p className={styles.copyStatus} role="status">
                결과를 클립보드에 복사했어요.
              </p>
            )}
            {copyStatus === 'failed' && (
              <p className={styles.copyStatus} role="status">
                복사에 실패했어요. 아래 결과 문구를 길게 눌러 직접 복사해 주세요.
              </p>
            )}
            {copyStatus === 'failed' && (
              <p className={styles.resultVerse} data-share-text>
                {shareText}
              </p>
            )}
          </div>
        </section>
      </div>
    )
  }

  const collected = themeProgress.collected[room.id] ?? []
  const hintLevel = themeProgress.hintLevels[room.id] ?? 0

  // 방탈출 플레이 화면은 항상 3D 전용이다 — 방금 푼 방을 계속 보여 주며 문·빛 전환을 그린다.
  const room3D = activeModalRoom ?? room
  const collected3D = themeProgress.collected[room3D.id] ?? []
  const hintLevel3D = themeProgress.hintLevels[room3D.id] ?? 0
  const resolvedView = resolveEscape3DViewMode(room3D.id, { fallback: fallbackTo2D })

  if (resolvedView === '3d') {
    return (
      <div className={styles.stack} data-escape-room={room3D.id} data-escape-view="3d" data-escape-immersion>
        <Portal>
          <EscapeWorld3D
            key={room3D.id}
            room={room3D}
            roomNumber={room3D.index + 1}
            roomCount={theme.rooms.length}
            nextRoomTitle={theme.rooms[room3D.index + 1]?.title ?? null}
            collected={collected3D}
            hintLevel={hintLevel3D}
            hintsUsed={themeProgress.hintsUsed}
            isAdmin={isAdmin}
            fromChapel={fromChapel}
            initialCharacter={character ?? undefined}
            sheet={sheet}
            solved={activeModalRoom !== null}
            finalRoom={completed && activeModalRoom !== null && room3D.index === theme.rooms.length - 1}
            onReady={handleSceneReady}
            onHotspot={(hotspotId) => handleHotspot(room3D, hotspotId)}
            onCloseSheet={() => setSheet(null)}
            onRevealHint={() => handleRevealHint(room3D)}
            onSolve={(answer) => handleSolve(room3D, answer)}
            onContinue={() => setClearedRoomId(null)}
            onFallbackTo2D={handleFallbackTo2D}
          />
        </Portal>
        {!veilGone && <ArrivalVeil leaving={veilLeaving} kind={arrivalKind} />}
      </div>
    )
  }

  return (
    <div
      className={world3dStyles.fallbackShell}
      data-escape-room={room.id}
      data-escape-view="2d"
      data-escape-immersion
      data-escape-fallback="true"
    >
      <div className={world3dStyles.fallbackNotice} role="status">
        <span>3D 화면을 불러오지 못해 간단한 화면으로 열었어요.</span>
        <button type="button" className={world3dStyles.retryButton} data-escape-retry-3d onClick={() => setFallbackTo2D(false)}>
          다시 시도
        </button>
      </div>
      <div className={world3dStyles.fallbackBody}>
      <header className={styles.roomHead}>
        <div>
          <h2 className={styles.roomTitle}>
            {room.index + 1}. {room.title}
          </h2>
          <p className={styles.roomScripture}>{room.scripture}</p>
        </div>
        <div className={styles.roomMeta}>
          <span className={styles.timer} aria-label={`경과 시간 ${formatClock(themeProgress.elapsedMs)}`}>
            ⏱ {formatClock(themeProgress.elapsedMs)}
          </span>
          <ol className={styles.stepDots} aria-label={`${theme.rooms.length}개 방 중 ${room.index + 1}번째 방`}>
            {theme.rooms.map((item) => {
              const isDone = themeProgress.clearedRooms.includes(item.id)
              const isCurrent = item.id === room.id
              return (
                <li
                  key={item.id}
                  aria-current={isCurrent ? 'step' : undefined}
                  className={`${styles.stepDot} ${isDone ? styles.stepDotDone : ''} ${
                    isCurrent ? styles.stepDotCurrent : ''
                  }`}
                />
              )
            })}
          </ol>
        </div>
      </header>

      <p className={styles.introLine}>{room.intro}</p>

      <RoomPlay
        key={room.id}
        room={room}
        collected={collected}
        hintLevel={hintLevel}
        hintsUsed={themeProgress.hintsUsed}
        isAdmin={isAdmin}
        onHotspot={(hotspotId) => handleHotspot(room, hotspotId)}
        onRevealHint={() => handleRevealHint(room)}
        onSolve={(answer) => handleSolve(room, answer)}
      />

      {sheet && (
        <Portal>
          <ClueSheet sheet={sheet} onClose={() => setSheet(null)} />
        </Portal>
      )}

      {activeModalRoom && (
        <Portal>
          <RoomClearModal
            room={activeModalRoom}
            roomCount={theme.rooms.length}
            isFinalRoom={completed && activeModalRoom.index === theme.rooms.length - 1}
            onClose={() => setClearedRoomId(null)}
          />
        </Portal>
      )}
      </div>
    </div>
  )
}

function ShareTextSource({ text }: { text: string }) {
  return (
    <p className={styles.srOnly} data-share-text>
      {text}
    </p>
  )
}

const portalSubscribe = () => () => undefined

/**
 * 시트·모달을 document.body로 포털 렌더한다.
 * #ub-main-content(스크롤 컨테이너)의 스태킹 컨텍스트에 갇혀 하단 탭바 밑으로
 * 가려지는 문제를 막고, SSR과 첫 하이드레이션에서는 false를 반환해 안전하게 유지한다.
 */
function Portal({ children }: { children: ReactNode }) {
  const isClient = useSyncExternalStore(
    portalSubscribe,
    () => true,
    () => false,
  )

  if (!isClient || typeof document === 'undefined') return null
  return createPortal(children, document.body)
}

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

/** 포털로 이동한 대화상자 안에서 키보드 포커스를 가두고, 닫힐 때 원래 자리로 돌려준다. */
function useDialogFocusTrap<T extends HTMLElement>() {
  const ref = useRef<T>(null)

  useEffect(() => {
    const current = ref.current
    if (!current) return
    const node: T = current
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null

    const getFocusable = () =>
      Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (element) => element.getClientRects().length > 0,
      )

    const initial = getFocusable()[0] ?? node
    initial.focus({ preventScroll: true })

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Tab') return
      const items = getFocusable()
      if (items.length === 0) {
        event.preventDefault()
        node.focus({ preventScroll: true })
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (event.shiftKey) {
        if (active === first || !node.contains(active)) {
          event.preventDefault()
          last.focus()
        }
      } else if (active === last || !node.contains(active)) {
        event.preventDefault()
        first.focus()
      }
    }

    node.addEventListener('keydown', handleKeyDown)
    return () => {
      node.removeEventListener('keydown', handleKeyDown)
      previous?.focus({ preventScroll: true })
    }
  }, [])

  return ref
}

function RoomClearModal({
  room,
  roomCount,
  isFinalRoom,
  onClose,
}: {
  room: EscapeRoomData
  roomCount: number
  isFinalRoom: boolean
  onClose: () => void
}) {
  const panelRef = useDialogFocusTrap<HTMLDivElement>()

  return (
    <div
      className={styles.modalScrim}
      role="presentation"
      data-modal-portal
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={panelRef}
        className={styles.modalPanel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="escape-cleared-title"
        data-cleared-modal={room.id}
        tabIndex={-1}
      >
        <p className={styles.modalEmoji} aria-hidden="true">
          🚪✨
        </p>
        <h2 id="escape-cleared-title" className={styles.modalTitle}>
          방 탈출 성공!
        </h2>
        <p className={styles.modalSub}>
          {room.index + 1} / {roomCount} · {room.title}
        </p>
        <p className={styles.modalMessage}>{room.clearedMessage}</p>
        <p className={styles.verseBox}>{room.clearedVerse}</p>
        <div className={styles.modalActions}>
          <button type="button" className={styles.primaryButton} onClick={onClose} data-modal-confirm>
            {isFinalRoom ? '탈출 결과 보기 →' : '다음 방으로 →'}
          </button>
        </div>
      </div>
    </div>
  )
}

function ClueSheet({ sheet, onClose }: { sheet: NonNullable<SheetState>; onClose: () => void }) {
  const isClue = sheet.kind === 'clue'
  const panelRef = useDialogFocusTrap<HTMLDivElement>()

  return (
    <div
      className={styles.sheetScrim}
      role="presentation"
      data-sheet-portal
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={panelRef}
        className={styles.sheetPanel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="escape-sheet-title"
        data-sheet={sheet.kind}
        tabIndex={-1}
      >
        <div className={styles.sheetTop}>
          <span className={styles.sheetIcon} aria-hidden="true">
            {isClue ? sheet.clue.icon : '👀'}
          </span>
          <div className={styles.sheetHeadText}>
            <p className={styles.sheetEyebrow}>
              {isClue ? (sheet.isNew ? '새 단서 발견!' : '확인한 단서') : '둘러본 장소'}
            </p>
            <h3 id="escape-sheet-title" className={styles.sheetTitle}>
              {isClue ? sheet.clue.label : sheet.label}
            </h3>
          </div>
          <button type="button" className={styles.sheetClose} onClick={onClose} aria-label="단서 카드 닫기">
            ✕
          </button>
        </div>
        <p className={styles.sheetDetail}>{isClue ? sheet.clue.detail : sheet.text}</p>
        {isClue && <span className={styles.sheetVerse}>{sheet.clue.verse}</span>}
        {!isClue && <p className={styles.sheetNote}>여기엔 단서가 없어요. 그림 속 다른 물건을 눌러 보세요.</p>}
        <div className={styles.sheetActions}>
          <button type="button" className={styles.primaryButton} onClick={onClose} data-sheet-confirm>
            확인
          </button>
        </div>
      </div>
    </div>
  )
}

export function RoomPlay({
  room,
  collected,
  hintLevel,
  hintsUsed,
  isAdmin,
  onHotspot,
  onRevealHint,
  onSolve,
}: {
  room: EscapeRoomData
  collected: string[]
  hintLevel: number
  hintsUsed: number
  isAdmin: boolean
  onHotspot: (hotspotId: string) => void
  onRevealHint: () => void
  onSolve: (answer: EscapePuzzleAnswer) => boolean
}) {
  const [sparkleOn, setSparkleOn] = useState(false)
  const [dialValue, setDialValue] = useState(() => createDialValue(room))
  const [sequenceValue, setSequenceValue] = useState<string[]>([])
  const [keywordValue, setKeywordValue] = useState('')
  const [choiceValue, setChoiceValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [shaking, setShaking] = useState(false)

  const hints = getRoomHints(room)
  const shownHints = hints.slice(0, Math.min(hintLevel, hints.length))
  const allHintsShown = hintLevel >= hints.length
  // 반짝임 힌트는 관리자에게만 보이며, 기본값은 꺼짐이다.
  const sparkleActive = isAdmin && sparkleOn

  const puzzle = room.puzzle
  const dialLabels = puzzle.kind === 'dial' ? puzzle.wheelLabels : []
  const sequenceOrder = puzzle.kind === 'sequence' ? puzzle.order : []
  const sequenceItems = puzzle.kind === 'sequence' ? puzzle.items : []
  const sequenceDisplay = puzzle.kind === 'sequence' ? puzzle.displayOrder : []
  const choiceOptions = puzzle.kind === 'choice' ? puzzle.options : []

  function submitAnswer(answer: EscapePuzzleAnswer) {
    const ok = onSolve(answer)
    if (ok) {
      setError(null)
      return
    }
    setError('아직 잠겨 있어요. 단서를 다시 확인해 보세요.')
    setShaking(true)
    window.setTimeout(() => setShaking(false), 420)
  }

  function updateDigit(index: number, value: number) {
    setError(null)
    setDialValue((current) => {
      const digits = current.split('')
      digits[index] = String(((value % 10) + 10) % 10)
      return digits.join('')
    })
  }

  function appendSequence(itemId: string, maxLength: number) {
    setError(null)
    setSequenceValue((current) =>
      current.includes(itemId) || current.length >= maxLength ? current : [...current, itemId],
    )
  }

  function removeSequence(itemId: string) {
    setError(null)
    setSequenceValue((current) => current.filter((id) => id !== itemId))
  }

  function clearSequence() {
    setError(null)
    setSequenceValue([])
  }

  return (
    <>
      <div className={styles.sceneFrame} data-scene-frame>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className={styles.sceneImg}
          src={room.scene}
          alt={room.sceneAlt}
          width={800}
          height={600}
          draggable={false}
          decoding="async"
        />
        {room.hotspots.map((spot) => {
          const clue = spot.clueId ? getClue(room, spot.clueId) : undefined
          const found = clue ? collected.includes(clue.id) : false
          const ariaLabel = clue
            ? found
              ? `${spot.label} — 찾은 단서 다시 보기`
              : `${spot.label} — 눌러서 단서 찾기`
            : `${spot.label} — 살펴보기`
          return (
            <button
              key={spot.id}
              type="button"
              className={`${styles.hotspot} ${found ? styles.hotspotFound : ''}`}
              style={{
                left: `${spot.x}%`,
                top: `${spot.y}%`,
                width: `${spot.w}%`,
                height: `${spot.h}%`,
              }}
              aria-label={ariaLabel}
              data-hotspot={spot.id}
              data-hotspot-state={clue ? (found ? 'found' : 'clue') : 'flavor'}
              data-clue-id={clue ? clue.id : undefined}
              onClick={() => onHotspot(spot.id)}
            >
              {found && (
                <span className={styles.foundMark} aria-hidden="true">
                  ✓
                </span>
              )}
              {!found && clue && sparkleActive && (
                <span className={styles.sparkle} aria-hidden="true">
                  ✨
                </span>
              )}
            </button>
          )
        })}
      </div>

      <div className={styles.sceneBar}>
        <p className={styles.sceneHint}>물건을 눌러 단서를 찾아보세요</p>
        {isAdmin && (
          <div className={styles.adminTools}>
            <span className={styles.adminBadge} data-admin-badge>
              관리자 힌트
            </span>
            <button
              type="button"
              className={styles.toggleButton}
              aria-pressed={sparkleOn}
              onClick={() => setSparkleOn((value) => !value)}
              data-sparkle-toggle
            >
              ✨ 반짝임 힌트 {sparkleOn ? '켜짐' : '꺼짐'}
            </button>
          </div>
        )}
      </div>

      <section className={`${styles.card} ${styles.sectionCard}`} aria-labelledby="escape-inventory-title">
        <div className={styles.sectionHead}>
          <h3 id="escape-inventory-title" className={styles.sectionTitle}>
            단서 인벤토리
          </h3>
          <span className={styles.sectionCount}>
            {collected.length} / {room.clues.length}
          </span>
        </div>
        <ul className={styles.slots}>
          {room.clues.map((clue) => {
            const found = collected.includes(clue.id)
            return (
              <li key={clue.id}>
                {found ? (
                  <button
                    type="button"
                    className={styles.slotButton}
                    onClick={() => onHotspot(room.hotspots.find((spot) => spot.clueId === clue.id)?.id ?? '')}
                    data-clue-slot={clue.id}
                  >
                    <span className={styles.slotIcon} aria-hidden="true">
                      {clue.icon}
                    </span>
                    <span className={styles.slotLabel}>{clue.label}</span>
                  </button>
                ) : (
                  <div className={styles.slotEmpty} data-clue-slot={clue.id} data-empty="true">
                    <span className={styles.slotIcon} aria-hidden="true">
                      ❔
                    </span>
                    <span className={styles.slotLabel}>아직 못 찾은 단서</span>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </section>

      <section
        className={`${styles.card} ${styles.sectionCard} ${shaking ? styles.shake : ''}`}
        aria-labelledby="escape-puzzle-title"
      >
        <div className={styles.sectionHead}>
          <h3 id="escape-puzzle-title" className={styles.sectionTitle}>
            🔒 잠긴 문
          </h3>
          <span className={styles.sectionCount}>{puzzle.kind === 'dial' ? '숫자 다이얼' : puzzle.kind === 'sequence' ? '순서 배열' : puzzle.kind === 'keyword' ? '키워드' : '선택형'}</span>
        </div>
        <p className={styles.puzzlePrompt}>{puzzle.prompt}</p>

        {puzzle.kind === 'dial' && (
          <>
            <div className={styles.dialRow} role="group" aria-label="숫자 다이얼">
              {dialValue.split('').map((digit, index) => {
                const label = dialLabels[index] ?? `${index + 1}번째 자리`
                return (
                  <div key={index} className={styles.dialWheel}>
                    <button
                      type="button"
                      className={styles.dialButton}
                      aria-label={`${label} 숫자 올리기`}
                      onClick={() => updateDigit(index, Number(digit) + 1)}
                    >
                      ▲
                    </button>
                    <span className={styles.dialDigit} data-dial-digit={index}>
                      {digit}
                    </span>
                    <button
                      type="button"
                      className={styles.dialButton}
                      aria-label={`${label} 숫자 내리기`}
                      onClick={() => updateDigit(index, Number(digit) - 1)}
                    >
                      ▼
                    </button>
                    <span className={styles.dialLabel}>{label}</span>
                  </div>
                )
              })}
            </div>
            <div className={styles.resultActions}>
              <button
                type="button"
                className={styles.primaryButton}
                onClick={() => submitAnswer(dialValue)}
                data-unlock
              >
                잠금 해제
              </button>
            </div>
          </>
        )}

        {puzzle.kind === 'sequence' && (
          <>
            <div className={styles.seqSlots} data-seq-slots>
              {sequenceOrder.map((_, index) => {
                const chosenId = sequenceValue[index]
                const item = sequenceItems.find((entry) => entry.id === chosenId)
                return chosenId && item ? (
                  <button
                    key={index}
                    type="button"
                    className={`${styles.seqSlot} ${styles.seqSlotFilled} ${styles.seqSlotWide}`}
                    onClick={() => removeSequence(chosenId)}
                    aria-label={`${index + 1}번째: ${item.label} — 빼기`}
                  >
                    <span className={styles.seqNumber}>{index + 1}</span>
                    <span className={styles.slotLabel}>{item.label}</span>
                  </button>
                ) : (
                  <span key={index} className={`${styles.seqSlot} ${styles.seqSlotWide}`}>
                    <span className={styles.seqNumber}>{index + 1}</span>
                    <span>{index + 1}번째 자리</span>
                  </span>
                )
              })}
            </div>
            <div className={styles.seqChips}>
              {sequenceDisplay.map((itemId) => {
                const item = sequenceItems.find((entry) => entry.id === itemId)
                if (!item) return null
                const used = sequenceValue.includes(itemId)
                return (
                  <button
                    key={itemId}
                    type="button"
                    className={styles.chipButton}
                    disabled={used || sequenceValue.length >= sequenceOrder.length}
                    onClick={() => appendSequence(itemId, sequenceOrder.length)}
                    data-seq-chip={itemId}
                  >
                    {item.label}
                  </button>
                )
              })}
            </div>
            <div className={styles.resultActions}>
              <button
                type="button"
                className={styles.primaryButton}
                disabled={sequenceValue.length !== sequenceOrder.length}
                onClick={() => submitAnswer(sequenceValue)}
                data-unlock
              >
                잠금 해제
              </button>
              {sequenceValue.length > 0 && (
                <button type="button" className={styles.secondaryButton} onClick={clearSequence}>
                  순서 비우기
                </button>
              )}
            </div>
          </>
        )}

        {puzzle.kind === 'keyword' && (
          <form
            className={styles.keywordRow}
            onSubmit={(event) => {
              event.preventDefault()
              submitAnswer(keywordValue)
            }}
          >
            <input
              type="text"
              className={styles.keywordInput}
              value={keywordValue}
              onChange={(event) => {
                setError(null)
                setKeywordValue(event.target.value)
              }}
              placeholder={puzzle.placeholder}
              aria-label="키워드 입력"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="done"
            />
            <button type="submit" className={`${styles.primaryButton} ${styles.keywordButton}`} data-unlock>
              열기
            </button>
          </form>
        )}

        {puzzle.kind === 'choice' && (
          <>
            <div className={styles.choiceList} role="group" aria-label="선택지">
              {choiceOptions.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={styles.choiceButton}
                  aria-pressed={choiceValue === option.id}
                  onClick={() => {
                    setError(null)
                    setChoiceValue(option.id)
                  }}
                  data-choice={option.id}
                >
                  <span className={styles.choiceMark} aria-hidden="true">
                    {choiceValue === option.id ? '✓' : ''}
                  </span>
                  {option.label}
                </button>
              ))}
            </div>
            <div className={styles.resultActions}>
              <button
                type="button"
                className={styles.primaryButton}
                disabled={!choiceValue}
                onClick={() => submitAnswer(choiceValue)}
                data-unlock
              >
                잠금 해제
              </button>
            </div>
          </>
        )}

        {error && (
          <p className={styles.errorText} role="alert" data-puzzle-error>
            {error}
          </p>
        )}
      </section>

      {isAdmin && (
        <section
          className={`${styles.card} ${styles.sectionCard}`}
          aria-labelledby="escape-hint-title"
          data-admin-hints
        >
          <div className={styles.sectionHead}>
            <div className={styles.hintTitleRow}>
              <h3 id="escape-hint-title" className={styles.sectionTitle}>
                💡 힌트
              </h3>
              <span className={styles.adminBadge} data-admin-badge>
                관리자 힌트
              </span>
            </div>
            <span className={styles.sectionCount}>사용 {hintsUsed}회</span>
          </div>
          {shownHints.length > 0 && (
            <ul className={styles.hintList}>
              {shownHints.map((hint, index) => (
                <li key={index} className={styles.hintItem} data-hint-level={index + 1}>
                  <span className={styles.hintLevel}>힌트 {index + 1}</span>
                  <span>{hint}</span>
                </li>
              ))}
            </ul>
          )}
          {!allHintsShown ? (
            <button type="button" className={styles.smallButton} onClick={onRevealHint} data-reveal-hint>
              힌트 {Math.min(hints.length, hintLevel + 1)}단계 보기 ({hintLevel}/{hints.length})
            </button>
          ) : (
            <p className={styles.sheetNote}>힌트를 모두 확인했어요. 단서를 다시 읽어 보세요.</p>
          )}
        </section>
      )}
    </>
  )
}
