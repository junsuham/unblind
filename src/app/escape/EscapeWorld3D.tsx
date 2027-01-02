'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { WorldJoystick } from '@/app/pray/WorldJoystick'
import {
  createDialValue,
  getRoomHints,
  type EscapeClue,
  type EscapePuzzleAnswer,
  type EscapeRoom as EscapeRoomData,
} from '@/lib/bibleEscape'
import {
  ESCAPE_3D_DEFAULT_CHARACTER,
  ESCAPE_3D_INTERACT_RADIUS,
  clampEscape3DTagPosition,
  escapeBackHref,
  getEscape3DAnchor,
  getEscape3DScene,
  nearbyEscape3DAnchors,
  resolveEscape3DCharacter,
  stepEscape3DPlayer,
  visibleEscape3DTagAnchors,
  type Escape3DPlayerState,
  type Escape3DSceneConfig,
} from '@/lib/escapeWorld3D'
import type { BibleWorldCharacter } from '@/lib/bibleWorld'
import { bibleAvatarPresets, findBibleAvatarPreset, type BibleAvatarPreset } from '@/lib/pixelAvatar'
import type { WorldJoystickInput } from '@/lib/worldJoystick'
import { createEscape3DWorld, type Escape3DWorld } from './escape3dScenes'
import styles from './escape3d.module.css'

export type Escape3DSheet =
  | { kind: 'clue'; clue: EscapeClue; isNew: boolean }
  | { kind: 'flavor'; label: string; text: string }
  | null

export type EscapeWorld3DProps = {
  room: EscapeRoomData
  roomNumber: number
  roomCount: number
  nextRoomTitle: string | null
  collected: string[]
  hintLevel: number
  hintsUsed: number
  isAdmin: boolean
  /** 회당 두루마리에서 바로 들어와 뒤로가기가 로비가 아닌 회당을 향한다. */
  fromChapel?: boolean
  /** 바이블 월드에서 고른 캐릭터 — URL 쿼리·저장값보다 우선한다. */
  initialCharacter?: BibleWorldCharacter
  sheet: Escape3DSheet
  solved: boolean
  finalRoom: boolean
  /** 첫 3D 프레임이 그려지면 알린다 — 도착 베일을 걷는 신호. */
  onReady?: () => void
  onHotspot: (hotspotId: string) => void
  onCloseSheet: () => void
  onRevealHint: () => void
  onSolve: (answer: EscapePuzzleAnswer) => boolean
  onContinue: () => void
  onFallbackTo2D: () => void
}

const MOVEMENT_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'])
const TAG_SAFE_TOP = 132
const TAG_SAFE_BOTTOM = 196

function readCharacter(initialCharacter?: BibleWorldCharacter): BibleWorldCharacter {
  if (initialCharacter) return initialCharacter
  if (typeof window === 'undefined') return ESCAPE_3D_DEFAULT_CHARACTER
  try {
    return resolveEscape3DCharacter({ query: window.location.search, storage: window.localStorage })
  } catch {
    return ESCAPE_3D_DEFAULT_CHARACTER
  }
}

function avatarPresetFor(character: BibleWorldCharacter): BibleAvatarPreset {
  return findBibleAvatarPreset(character) ?? findBibleAvatarPreset('paul') ?? bibleAvatarPresets[0]
}

function solvedReference(room: EscapeRoomData): string {
  const quoted = room.clearedVerse.match(/\(([^()]+)\)\s*$/)
  return quoted?.[1] ?? room.scripture
}

function puzzleReference(room: EscapeRoomData): string {
  if (room.puzzle.kind === 'keyword') {
    return room.clues.find((clue) => clue.id === 'linen')?.verse ?? room.scripture
  }
  return room.scripture
}

/** 받침에 맞는 한국어 방향 조사(으로/로)를 붙인다 — 예: 새벽의 빈 무덤 → 새벽의 빈 무덤으로. */
function withDirectionParticle(word: string): string {
  const trimmed = word.trim()
  const last = trimmed.charCodeAt(trimmed.length - 1)
  if (last >= 0xac00 && last <= 0xd7a3) {
    return (last - 0xac00) % 28 !== 0 ? `${trimmed}으로` : `${trimmed}로`
  }
  return `${trimmed}(으)로`
}

export default function EscapeWorld3D({
  room,
  roomNumber,
  roomCount,
  nextRoomTitle,
  collected,
  hintLevel,
  hintsUsed,
  isAdmin,
  fromChapel = false,
  initialCharacter,
  sheet,
  solved,
  finalRoom,
  onReady,
  onHotspot,
  onCloseSheet,
  onRevealHint,
  onSolve,
  onContinue,
  onFallbackTo2D,
}: EscapeWorld3DProps) {
  const config = getEscape3DScene(room.id)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const worldRef = useRef<Escape3DWorld | null>(null)
  const tagRefs = useRef(new Map<string, HTMLButtonElement>())
  const distancePillRef = useRef<HTMLSpanElement>(null)

  const [character] = useState<BibleWorldCharacter>(() => readCharacter(initialCharacter))
  const [ready, setReady] = useState(false)
  const [nearState, setNearState] = useState<{ tagIds: string[]; activeId: string | null; distance: number }>({
    tagIds: [],
    activeId: null,
    distance: 0,
  })
  const [puzzleOpen, setPuzzleOpen] = useState(false)
  const [hintOpen, setHintOpen] = useState(false)
  const [sequenceValue, setSequenceValue] = useState<string[]>([])
  const [dialValue, setDialValue] = useState(() => createDialValue(room))
  const [keywordValue, setKeywordValue] = useState('')
  const [puzzleError, setPuzzleError] = useState<string | null>(null)
  const [shaking, setShaking] = useState(false)

  // 최신 콜백/상태를 월드 루프가 안전하게 읽도록 ref에 담아 둔다(렌더 중에는 쓰지 않는다).
  const latest = useRef({
    onHotspot,
    onFallbackTo2D,
    onReady,
    solved,
    sheet,
    room,
    config,
    character,
  })
  const nearStateRef = useRef(nearState)
  const inputLockedRef = useRef(false)
  const stickRef = useRef<WorldJoystickInput>({ x: 0, z: 0 })
  const solvedAtRef = useRef<number | null>(null)
  const readyRef = useRef(false)

  useEffect(() => {
    latest.current = { onHotspot, onFallbackTo2D, onReady, solved, sheet, room, config, character }
    nearStateRef.current = nearState
    inputLockedRef.current = Boolean(sheet) || puzzleOpen || hintOpen
  })

  useEffect(() => {
    if (solved) {
      if (solvedAtRef.current === null) solvedAtRef.current = performance.now()
    } else {
      solvedAtRef.current = null
    }
  }, [solved])

  const handleStick = useCallback((input: WorldJoystickInput) => {
    stickRef.current = input
  }, [])

  useEffect(() => {
    worldRef.current?.setCharacter(character)
  }, [character])

  // ── 3D 월드 수명주기: 캔버스 · 렌더 루프 · 입력 · 정리 ─────────────────
  useEffect(() => {
    const canvas = canvasRef.current
    const root = rootRef.current
    const maybeConfig = latest.current.config
    if (!canvas || !root) return
    if (!maybeConfig) {
      latest.current.onFallbackTo2D()
      return
    }
    const sceneConfig: Escape3DSceneConfig = maybeConfig

    let stopped = false
    let lost = false
    let frame = 0
    let previous = 0
    let lastSignature = ''
    let lastDataset = 0
    let world: Escape3DWorld | null = null
    const keys = new Set<string>()
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const spawn = sceneConfig.spawn
    const player: Escape3DPlayerState = { x: spawn.x, z: spawn.z, heading: spawn.heading, speed: 0 }
    const pointerStart = { id: -1, x: 0, y: 0, time: 0 }

    function removeListeners() {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', clearInput)
      window.removeEventListener('pagehide', clearInput)
      document.removeEventListener('visibilitychange', onVisibility)
      observer?.disconnect()
      canvas?.removeEventListener('webglcontextlost', onContextLost)
      canvas?.removeEventListener('pointerdown', onPointerDown)
      canvas?.removeEventListener('pointerup', onPointerUp)
      canvas?.removeEventListener('pointercancel', onPointerCancel)
    }

    function fail() {
      if (lost || stopped) return
      lost = true
      stopped = true
      window.cancelAnimationFrame(frame)
      removeListeners()
      try {
        world?.dispose()
      } catch {
        /* 컨텍스트가 사라진 뒤의 정리는 실패할 수 있다. */
      }
      if (worldRef.current === world) worldRef.current = null
      world = null
      latest.current.onFallbackTo2D()
    }

    function onContextLost(event: Event) {
      event.preventDefault()
      fail()
    }

    function clearInput() {
      keys.clear()
      stickRef.current = { x: 0, z: 0 }
    }

    function onVisibility() {
      if (document.hidden) clearInput()
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return
      const target = event.target
      if (target instanceof HTMLElement && target.closest('input,textarea,select,[contenteditable]')) return
      if (!MOVEMENT_CODES.has(event.code)) return
      if (inputLockedRef.current) return
      event.preventDefault()
      keys.add(event.code)
    }

    function onKeyUp(event: KeyboardEvent) {
      keys.delete(event.code)
    }

    function activateHotspot(hotspotId: string) {
      if (latest.current.sheet) return
      latest.current.onHotspot(hotspotId)
    }

    function onPointerDown(event: PointerEvent) {
      if (event.button !== 0 || inputLockedRef.current) return
      pointerStart.id = event.pointerId
      pointerStart.x = event.clientX
      pointerStart.y = event.clientY
      pointerStart.time = performance.now()
    }

    function onPointerUp(event: PointerEvent) {
      if (event.pointerId !== pointerStart.id) return
      pointerStart.id = -1
      if (inputLockedRef.current) return
      const moved = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y)
      if (moved > 12 || performance.now() - pointerStart.time > 650) return
      const rect = canvas!.getBoundingClientRect()
      if (!world) return
      const hotspotId = world.pickAnchor(event.clientX - rect.left, event.clientY - rect.top)
      if (!hotspotId) return
      const anchor = getEscape3DAnchor(sceneConfig, hotspotId)
      if (!anchor) return
      const distance = Math.hypot(player.x - anchor.interactX, player.z - anchor.interactZ)
      if (anchor.sky || distance <= ESCAPE_3D_INTERACT_RADIUS) activateHotspot(hotspotId)
    }

    function onPointerCancel() {
      pointerStart.id = -1
    }

    const observer = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => {
          if (world && !stopped && root) world.resize(root.clientWidth, root.clientHeight)
        })
      : null

    try {
      world = createEscape3DWorld(
        canvas,
        sceneConfig,
        avatarPresetFor(latest.current.character),
        latest.current.character,
      )
    } catch {
      fail()
      return
    }
    worldRef.current = world
    world.resize(root.clientWidth, root.clientHeight)
    observer?.observe(root)
    canvas.addEventListener('webglcontextlost', onContextLost)
    canvas.addEventListener('pointerdown', onPointerDown)
    canvas.addEventListener('pointerup', onPointerUp)
    canvas.addEventListener('pointercancel', onPointerCancel)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', clearInput)
    window.addEventListener('pagehide', clearInput)
    document.addEventListener('visibilitychange', onVisibility)

    function draw(now: number) {
      if (stopped || !world || !root) return
      const dt = previous === 0 ? 0.016 : Math.min(0.1, Math.max(0, (now - previous) / 1000))
      previous = now

      let inputX = 0
      let inputZ = 0
      if (!inputLockedRef.current) {
        const keyX =
          Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'))
        const keyZ = Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown'))
        inputX = keyX || stickRef.current.x
        inputZ = keyZ || stickRef.current.z
      }
      const nextPlayer = stepEscape3DPlayer(sceneConfig, player, { x: inputX, z: inputZ }, dt)
      player.x = nextPlayer.x
      player.z = nextPlayer.z
      player.heading = nextPlayer.heading
      player.speed = nextPlayer.speed

      const nearby = nearbyEscape3DAnchors(sceneConfig, player)
      const active = nearby[0] ?? null
      const tags = visibleEscape3DTagAnchors(sceneConfig, player)
      const signature = `${tags.map((entry) => entry.anchor.hotspotId).join(',')}|${active?.anchor.hotspotId ?? ''}`
      if (signature !== lastSignature) {
        lastSignature = signature
        setNearState({
          tagIds: tags.map((entry) => entry.anchor.hotspotId),
          activeId: active?.anchor.hotspotId ?? null,
          distance: active ? active.distance : 0,
        })
      }

      const isSolved = latest.current.solved
      const solvedElapsedMs = isSolved ? Math.max(0, now - (solvedAtRef.current ?? now)) : 0
      const ringAnchor = sceneConfig.showProximityRing && active ? active.anchor : null
      world.render({
        player,
        solved: isSolved,
        solvedElapsedMs,
        nowMs: now,
        dt,
        reducedMotion: reducedMotion.matches,
        ring: ringAnchor ? { x: ringAnchor.interactX, z: ringAnchor.interactZ } : null,
      })
      if (!readyRef.current && !stopped) {
        readyRef.current = true
        setReady(true)
        latest.current.onReady?.()
      }

      // DOM 월드 태그 · 거리 배지 위치를 카메라 투영에 맞춰 갱신한다.
      const viewport = { width: root.clientWidth, height: root.clientHeight }
      const current = nearStateRef.current
      for (const id of current.tagIds) {
        const el = tagRefs.current.get(id)
        const anchor = getEscape3DAnchor(sceneConfig, id)
        if (!el || !anchor) continue
        const projected = world.project(anchor.x, anchor.y, anchor.z)
        if (!projected.visible) {
          el.style.opacity = '0'
          continue
        }
        const placed = clampEscape3DTagPosition(projected.left, projected.top, viewport, {
          safeTop: TAG_SAFE_TOP,
          safeBottom: TAG_SAFE_BOTTOM,
          padding: 12,
          tagWidth: 156,
          tagHeight: 40,
        })
        el.style.opacity = '1'
        el.style.transform = `translate3d(${placed.left.toFixed(1)}px, ${placed.top.toFixed(1)}px, 0) translate(-50%, -100%)`
      }
      const pill = distancePillRef.current
      if (pill) {
        if (sceneConfig.showProximityRing && active) {
          const groundPoint = world.project(
            active.anchor.interactX + 0.55,
            0.04,
            active.anchor.interactZ + 0.95,
          )
          if (groundPoint.visible) {
            const placed = clampEscape3DTagPosition(groundPoint.left, groundPoint.top, viewport, {
              safeTop: TAG_SAFE_TOP,
              safeBottom: TAG_SAFE_BOTTOM,
              padding: 16,
              tagWidth: 72,
              tagHeight: 28,
            })
            pill.style.opacity = '1'
            pill.style.transform = `translate3d(${placed.left.toFixed(1)}px, ${placed.top.toFixed(1)}px, 0) translate(-50%, -50%)`
          } else {
            pill.style.opacity = '0'
          }
        } else {
          pill.style.opacity = '0'
        }
      }

      if (now - lastDataset > 150) {
        lastDataset = now
        root.dataset.playerPos = `${player.x.toFixed(2)},${player.z.toFixed(2)}`
        root.dataset.activeAnchor = active?.anchor.hotspotId ?? ''
        const avatar = world.avatarState()
        root.dataset.character = avatar.character
        root.dataset.avatarMode = avatar.mode
        root.dataset.avatarStatus = avatar.status
        root.dataset.avatarRevision = avatar.revision ?? ''
      }
      frame = window.requestAnimationFrame(draw)
    }
    frame = window.requestAnimationFrame(draw)

    return () => {
      stopped = true
      window.cancelAnimationFrame(frame)
      removeListeners()
      try {
        world?.dispose()
      } catch {
        /* noop */
      }
      if (worldRef.current === world) worldRef.current = null
      world = null
      delete root.dataset.playerPos
      delete root.dataset.activeAnchor
      delete root.dataset.character
      delete root.dataset.avatarMode
      delete root.dataset.avatarStatus
      delete root.dataset.avatarRevision
    }
  }, [room.id])

  // 시트/퍼즐/힌트가 열려 있으면 Esc로 닫는다(풀린 퍼즐 시트는 CTA로만 닫힘).
  useEffect(() => {
    if (!sheet && !puzzleOpen && !hintOpen) return
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      if (sheet) onCloseSheet()
      else if (hintOpen) setHintOpen(false)
      else if (puzzleOpen && !solved) setPuzzleOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sheet, puzzleOpen, hintOpen, solved, onCloseSheet])

  if (!config) return null

  const activeAnchorId = nearState.activeId
  const activeHotspot = activeAnchorId ? room.hotspots.find((spot) => spot.id === activeAnchorId) : undefined
  const clues = room.clues
  const foundCount = clues.filter((clue) => collected.includes(clue.id)).length
  const puzzle = room.puzzle
  const hints = getRoomHints(room)
  const shownHints = hints.slice(0, Math.min(hintLevel, hints.length))
  const allHintsShown = hintLevel >= hints.length
  const tagButtons = nearState.tagIds
    .map((id) => ({ anchorId: id, hotspot: room.hotspots.find((spot) => spot.id === id) }))
    .filter((entry): entry is { anchorId: string; hotspot: NonNullable<typeof entry.hotspot> } => Boolean(entry.hotspot))

  function activate(hotspotId: string) {
    if (sheet) return
    onHotspot(hotspotId)
  }

  function openLook() {
    if (!activeAnchorId) return
    activate(activeAnchorId)
  }

  function openPuzzle() {
    setPuzzleError(null)
    setPuzzleOpen(true)
  }

  function submitSequence() {
    const ok = onSolve(sequenceValue)
    if (ok) {
      setPuzzleError(null)
      return
    }
    setPuzzleError('아직 잠겨 있어요. 단서를 다시 확인해 보세요.')
    setShaking(true)
    window.setTimeout(() => setShaking(false), 420)
  }

  function changeDialDigit(index: number, delta: number) {
    setPuzzleError(null)
    setDialValue((current) => {
      const digits = current.split('')
      const digit = Number(digits[index] ?? '0')
      digits[index] = String((((digit + delta) % 10) + 10) % 10)
      return digits.join('')
    })
  }

  function submitDial() {
    const ok = onSolve(dialValue)
    if (ok) {
      setPuzzleError(null)
      return
    }
    setPuzzleError('아직 잠겨 있어요. 단서를 다시 확인해 보세요.')
    setShaking(true)
    window.setTimeout(() => setShaking(false), 420)
  }

  function submitKeyword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const ok = onSolve(keywordValue)
    if (ok) {
      setPuzzleError(null)
      return
    }
    setPuzzleError('아직 잠겨 있어요. 단서를 다시 확인해 보세요.')
    setShaking(true)
    window.setTimeout(() => setShaking(false), 420)
  }

  const sequenceOrder = puzzle.kind === 'sequence' ? puzzle.order : []
  const sequenceItems = puzzle.kind === 'sequence' ? puzzle.items : []
  const sequenceDisplay = puzzle.kind === 'sequence' ? puzzle.displayOrder : []
  const puzzleLabel =
    puzzle.kind === 'sequence' ? 'SEQUENCE' : puzzle.kind === 'keyword' ? 'KEYWORD' : puzzle.kind.toUpperCase()
  const puzzleKindLabel =
    puzzle.kind === 'sequence' ? '순서 퍼즐' : puzzle.kind === 'keyword' ? '키워드 퍼즐' : puzzle.kind === 'dial' ? '숫자 퍼즐' : '선택 퍼즐'

  return (
    <div
      ref={rootRef}
      className={styles.root}
      data-escape-3d={room.id}
      data-escape-3d-ready={ready ? 'true' : 'false'}
      data-active-anchor={activeAnchorId ?? ''}
      data-solved={solved ? 'true' : 'false'}
      data-character={character}
    >
      <canvas ref={canvasRef} className={styles.canvas} aria-label={`${room.title} 3D 장면`} />

      {!ready && (
        <div className={styles.loading} role="status" aria-live="polite">
          3D 장면을 준비하는 중…
        </div>
      )}

      {/* 근접한 단서 위로 떠오르는 월드 태그 */}
      <div className={styles.tagLayer} aria-hidden={tagButtons.length === 0}>
        {tagButtons.map(({ anchorId, hotspot }) => (
          <button
            key={anchorId}
            ref={(el) => {
              if (el) tagRefs.current.set(anchorId, el)
              else tagRefs.current.delete(anchorId)
            }}
            type="button"
            className={`${styles.worldTag} ${anchorId === activeAnchorId ? styles.worldTagActive : ''}`}
            data-world-tag={anchorId}
            aria-label={`${hotspot.label} — 살펴보기`}
            onClick={() => activate(anchorId)}
            style={{
              opacity: 0,
              left: 0,
              top: 0,
              transform: 'translate3d(-999px,-999px,0)',
            }}
          >
            <span className={styles.worldTagDot} aria-hidden="true" />
            <span>{hotspot.label}</span>
          </button>
        ))}
        <span ref={distancePillRef} className={styles.distancePill} aria-hidden="true" style={{ opacity: 0 }}>
          {ESCAPE_3D_INTERACT_RADIUS.toFixed(1)}m
        </span>
      </div>

      {/* 상단 HUD */}
      <header className={styles.topHud}>
        <div className={styles.topRow}>
          <Link href={escapeBackHref(fromChapel, character)} className={styles.iconButton} aria-label={fromChapel ? '회당으로 돌아가기' : '방탈출 로비로 이동'} prefetch={false}>
            <ChevronLeftIcon />
          </Link>

          <div className={styles.titlePill}>
            <span className={styles.roomFraction}>
              {roomNumber} / {roomCount}
            </span>
            <span className={styles.titleDivider} aria-hidden="true" />
            <span className={styles.roomName}>{room.title}</span>
          </div>

          <div className={styles.topSpacer} />

          {isAdmin && (
            <button
              type="button"
              className={styles.iconButton}
              aria-label="힌트 보기"
              data-3d-hint-open
              onClick={() => setHintOpen(true)}
            >
              <BulbIcon />
            </button>
          )}
        </div>

        <div className={styles.subRow}>
          <div className={styles.cluePill} data-clue-counter>
            <span className={styles.cluePillLabel}>단서</span>
            <span className={styles.clueDots} aria-hidden="true">
              {clues.map((clue) => (
                <span
                  key={clue.id}
                  className={`${styles.clueDot} ${collected.includes(clue.id) ? styles.clueDotFilled : ''}`}
                />
              ))}
            </span>
            <span className={styles.clueCount}>
              {foundCount}/{clues.length}
            </span>
          </div>
          <span className={styles.scriptureTag}>{room.scripture}</span>
        </div>
      </header>

      {/* 하단 HUD */}
      <div className={styles.bottomLeft}>
        <WorldJoystick onChange={handleStick} label="이동 조이스틱" />
      </div>

      <div className={styles.bottomRight}>
        <button
          type="button"
          className={`${styles.puzzlePill} ${solved ? styles.puzzlePillSolved : ''}`}
          data-3d-puzzle-open
          onClick={openPuzzle}
        >
          <PuzzleIcon />
          <span>{solved ? (finalRoom ? '탈출 결과' : '문 열림') : '퍼즐 풀기'}</span>
        </button>
        <button
          type="button"
          className={styles.lookButton}
          data-3d-look
          disabled={!activeAnchorId}
          aria-label={activeHotspot ? `${activeHotspot.label} 살펴보기` : '가까이 다가가 살펴보기'}
          onClick={openLook}
        >
          <SearchIcon />
          <span>살펴보기</span>
        </button>
      </div>

      <p className={styles.brandLine} aria-hidden="true">
        BIBLE ESCAPE · 3D
      </p>

      {/* 단서 · 장식 시트 */}
      {sheet && (
        <BottomSheet
          label={sheet.kind === 'clue' ? sheet.clue.label : sheet.label}
          onClose={onCloseSheet}
          solvedSheet={false}
        >
          {sheet.kind === 'clue' ? (
            <ClueSheetBody
              room={room}
              clue={sheet.clue}
              isNew={sheet.isNew}
              collected={collected}
              foundCount={foundCount}
              onClose={onCloseSheet}
            />
          ) : (
            <div className={styles.sheetBody}>
              <div className={styles.clueHead}>
                <div className={styles.clueIconTile} aria-hidden="true">
                  <span className={styles.clueEmoji}>👀</span>
                </div>
                <div className={styles.clueHeadText}>
                  <span className={styles.eyebrowPill}>둘러본 장소</span>
                  <h3 id="escape3d-sheet-title" className={styles.sheetTitle}>
                    {sheet.label}
                  </h3>
                </div>
              </div>
              <p className={styles.flavorText}>{sheet.text}</p>
              <p className={styles.sheetNote}>여기엔 단서가 없어요. 다른 곳을 살펴보세요.</p>
              <button type="button" className={styles.goldButton} onClick={onCloseSheet} data-sheet-confirm>
                확인
              </button>
            </div>
          )}
        </BottomSheet>
      )}

      {/* 퍼즐 시트 */}
      {puzzleOpen && (
        <BottomSheet
          label="잠긴 문 퍼즐"
          onClose={() => {
            if (!solved) setPuzzleOpen(false)
          }}
          solvedSheet={solved}
          dismissible={!solved}
        >
          {solved ? (
            <SolvedSheetBody
              room={room}
              puzzleLabel={puzzleLabel}
              puzzleKindLabel={puzzleKindLabel}
              finalRoom={finalRoom}
              nextRoomTitle={nextRoomTitle}
              onContinue={onContinue}
            />
          ) : (
            <div className={`${styles.sheetBody} ${shaking ? styles.shake : ''}`}>
              <div className={styles.puzzleHead}>
                <span className={styles.puzzleKind}>
                  <PuzzleIcon /> {puzzleLabel} · {puzzleKindLabel}
                </span>
                <span className={styles.puzzleRef}>{puzzleReference(room)}</span>
              </div>
              <p className={styles.puzzlePrompt}>{puzzle.prompt}</p>

              {puzzle.kind === 'sequence' && (
                <>
                  <ol className={styles.sequenceSlots}>
                    {sequenceOrder.map((_, index) => {
                      const chosenId = sequenceValue[index]
                      const item = sequenceItems.find((entry) => entry.id === chosenId)
                      return (
                        <li key={index}>
                          {chosenId && item ? (
                            <button
                              type="button"
                              className={`${styles.sequenceSlot} ${styles.sequenceSlotFilled}`}
                              aria-label={`${index + 1}번째: ${item.label} — 빼기`}
                              onClick={() => {
                                setPuzzleError(null)
                                setSequenceValue((current) => current.filter((id) => id !== chosenId))
                              }}
                            >
                              <span className={styles.sequenceNumber}>{index + 1}</span>
                              <span className={styles.sequenceText}>{item.label}</span>
                              <CheckIcon />
                            </button>
                          ) : (
                            <span className={styles.sequenceSlot}>
                              <span className={styles.sequenceNumber}>{index + 1}</span>
                              <span className={styles.sequencePlaceholder}>{index + 1}번째 장면을 고르세요</span>
                            </span>
                          )}
                        </li>
                      )
                    })}
                  </ol>
                  <div className={styles.sequenceChips}>
                    {sequenceDisplay.map((itemId) => {
                      const item = sequenceItems.find((entry) => entry.id === itemId)
                      if (!item) return null
                      const used = sequenceValue.includes(itemId)
                      return (
                        <button
                          key={itemId}
                          type="button"
                          className={styles.sequenceChip}
                          disabled={used || sequenceValue.length >= sequenceOrder.length}
                          data-seq-chip={itemId}
                          onClick={() => {
                            setPuzzleError(null)
                            setSequenceValue((current) =>
                              current.includes(itemId) || current.length >= sequenceOrder.length
                                ? current
                                : [...current, itemId],
                            )
                          }}
                        >
                          {item.label}
                        </button>
                      )
                    })}
                  </div>
                  <div className={styles.puzzleActions}>
                    <button
                      type="button"
                      className={styles.goldButton}
                      disabled={sequenceValue.length !== sequenceOrder.length}
                      data-unlock
                      onClick={submitSequence}
                    >
                      문 열기
                    </button>
                    {sequenceValue.length > 0 && (
                      <button
                        type="button"
                        className={styles.ghostButton}
                        onClick={() => {
                          setPuzzleError(null)
                          setSequenceValue([])
                        }}
                      >
                        순서 비우기
                      </button>
                    )}
                  </div>
                </>
              )}

              {puzzle.kind === 'dial' && (
                <>
                  <div className={styles.dialRow} role="group" aria-label="숫자 다이얼">
                    {dialValue.split('').map((digit, index) => {
                      const label = puzzle.wheelLabels[index] ?? `${index + 1}번째 자리`
                      return (
                        <div key={index} className={styles.dialWheel}>
                          <button
                            type="button"
                            className={styles.dialButton}
                            aria-label={`${label} 숫자 올리기`}
                            data-dial-up={index}
                            onClick={() => changeDialDigit(index, 1)}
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
                            data-dial-down={index}
                            onClick={() => changeDialDigit(index, -1)}
                          >
                            ▼
                          </button>
                          <span className={styles.dialLabel}>{label}</span>
                        </div>
                      )
                    })}
                  </div>
                  <div className={styles.clueStripHead}>
                    <span className={styles.clueStripTitle}>
                      단서 {foundCount}/{clues.length} {foundCount === clues.length ? '완료' : '수집'}
                    </span>
                    <span className={styles.clueDots} aria-hidden="true">
                      {clues.map((clue) => (
                        <span
                          key={clue.id}
                          className={`${styles.clueDot} ${collected.includes(clue.id) ? styles.clueDotFilled : ''}`}
                        />
                      ))}
                    </span>
                  </div>
                  <ul className={styles.clueChips}>
                    {clues.map((clue) => {
                      const found = collected.includes(clue.id)
                      return (
                        <li
                          key={clue.id}
                          className={`${styles.clueChip} ${found ? styles.clueChipFound : styles.clueChipLocked}`}
                        >
                          {found ? <CheckIcon /> : <LockIcon />}
                          <span>{found ? clue.label : '아직 못 찾은 단서'}</span>
                        </li>
                      )
                    })}
                  </ul>
                  <div className={styles.puzzleActions}>
                    <button type="button" className={styles.goldButton} data-unlock onClick={submitDial}>
                      문 열기
                    </button>
                  </div>
                </>
              )}

              {puzzle.kind === 'keyword' && (
                <>
                  <form className={styles.keywordRow} onSubmit={submitKeyword}>
                    <input
                      type="text"
                      className={styles.keywordInput}
                      value={keywordValue}
                      onChange={(event) => {
                        setPuzzleError(null)
                        setKeywordValue(event.target.value)
                      }}
                      placeholder={puzzle.placeholder}
                      aria-label="키워드 입력"
                      autoComplete="off"
                      autoCorrect="off"
                      spellCheck={false}
                      enterKeyHint="done"
                    />
                    <button type="submit" className={`${styles.goldButton} ${styles.keywordButton}`} data-unlock>
                      열기
                    </button>
                  </form>
                  <div className={styles.clueStripHead}>
                    <span className={styles.clueStripTitle}>
                      단서 {foundCount}/{clues.length} {foundCount === clues.length ? '완료' : '수집'}
                    </span>
                    <span className={styles.clueDots} aria-hidden="true">
                      {clues.map((clue) => (
                        <span
                          key={clue.id}
                          className={`${styles.clueDot} ${collected.includes(clue.id) ? styles.clueDotFilled : ''}`}
                        />
                      ))}
                    </span>
                  </div>
                  <ul className={styles.clueChips}>
                    {clues.map((clue) => {
                      const found = collected.includes(clue.id)
                      return (
                        <li
                          key={clue.id}
                          className={`${styles.clueChip} ${found ? styles.clueChipFound : styles.clueChipLocked}`}
                        >
                          {found ? <CheckIcon /> : <LockIcon />}
                          <span>{found ? clue.label : '아직 못 찾은 단서'}</span>
                        </li>
                      )
                    })}
                  </ul>
                </>
              )}

              {puzzleError && (
                <p className={styles.errorText} role="alert" data-puzzle-error>
                  {puzzleError}
                </p>
              )}
            </div>
          )}
        </BottomSheet>
      )}

      {/* 관리자 힌트 시트 */}
      {hintOpen && isAdmin && (
        <BottomSheet label="힌트" onClose={() => setHintOpen(false)} solvedSheet={false}>
          <div className={styles.sheetBody}>
            <div className={styles.puzzleHead}>
              <span className={styles.puzzleKind}>
                <BulbIcon /> 힌트
              </span>
              <span className={styles.puzzleRef}>사용 {hintsUsed}회</span>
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
              <button type="button" className={styles.goldButton} onClick={onRevealHint} data-reveal-hint>
                힌트 {Math.min(hints.length, hintLevel + 1)}단계 보기 ({hintLevel}/{hints.length})
              </button>
            ) : (
              <p className={styles.sheetNote}>힌트를 모두 확인했어요. 단서를 다시 읽어 보세요.</p>
            )}
          </div>
        </BottomSheet>
      )}
    </div>
  )
}

// ── 시트 본문 ─────────────────────────────────────────────────────────────

function ClueSheetBody({
  room,
  clue,
  isNew,
  collected,
  foundCount,
  onClose,
}: {
  room: EscapeRoomData
  clue: EscapeClue
  isNew: boolean
  collected: string[]
  foundCount: number
  onClose: () => void
}) {
  // 겟세마네(jesus-4)와 갈릴리 해변(jesus-1)의 등불 단서는 붉은 등롱 이모지 대신 1세기 토기 등잔 SVG로 보여 준다.
  const isClayLamp = (room.id === 'jesus-1' || room.id === 'jesus-4') && clue.id === 'lantern'
  return (
    <div className={styles.sheetBody}>
      <span className={styles.eyebrowPill} data-clue-badge>
        <SparkleIcon /> {isNew ? '새 단서' : '확인한 단서'} · {foundCount}/{room.clues.length}
      </span>

      <div className={styles.clueHead}>
        <div className={`${styles.clueIconTile} ${isClayLamp ? styles.clueIconTileLamp : ''}`} aria-hidden="true">
          {isClayLamp ? <ClayOilLampIcon /> : <span className={styles.clueEmoji}>{clue.icon}</span>}
        </div>
        <div className={styles.clueHeadText}>
          <h3 id="escape3d-sheet-title" className={styles.sheetTitle}>
            {clue.label}
          </h3>
          <p className={styles.clueVerse}>{clue.verse}</p>
        </div>
      </div>

      <blockquote className={styles.clueDetail}>{clue.detail}</blockquote>

      <ul className={styles.clueStrip} aria-label="단서 목록">
        {room.clues.map((entry) => {
          const found = collected.includes(entry.id)
          const isCurrent = entry.id === clue.id
          return (
            <li
              key={entry.id}
              className={`${styles.clueStripItem} ${isCurrent ? styles.clueStripCurrent : found ? styles.clueStripFound : styles.clueStripLocked}`}
            >
              {isCurrent && <span className={styles.newBadge}>NEW</span>}
              {found ? (
                <CheckIcon />
              ) : (
                <LockIcon />
              )}
              <span className={styles.clueStripLabel}>{found ? entry.label : '아직 못 찾은 단서'}</span>
            </li>
          )
        })}
      </ul>

      <button type="button" className={styles.goldButton} onClick={onClose} data-sheet-confirm>
        <span>단서 챙기고 계속 이동</span>
        <span aria-hidden="true">→</span>
      </button>
    </div>
  )
}

function SolvedSheetBody({
  room,
  puzzleLabel,
  puzzleKindLabel,
  finalRoom,
  nextRoomTitle,
  onContinue,
}: {
  room: EscapeRoomData
  puzzleLabel: string
  puzzleKindLabel: string
  finalRoom: boolean
  nextRoomTitle: string | null
  onContinue: () => void
}) {
  const puzzle = room.puzzle
  return (
    <div className={styles.sheetBody} data-solved-sheet>
      <div className={styles.puzzleHead}>
        <span className={styles.solvedEyebrow}>{puzzleLabel} · SOLVED</span>
        <span className={styles.solvedPill}>{puzzleKindLabel} 완료</span>
      </div>

      {puzzle.kind === 'sequence' ? (
        <ol className={styles.solvedList}>
          {puzzle.order.map((itemId, index) => {
            const item = puzzle.items.find((entry) => entry.id === itemId)
            return (
              <li key={itemId} className={styles.solvedItem}>
                <span className={styles.solvedNumber}>{index + 1}</span>
                <span className={styles.solvedText}>{item?.label}</span>
                <CheckIcon />
              </li>
            )
          })}
        </ol>
      ) : (
        <p className={styles.solvedMessage}>{room.clearedMessage}</p>
      )}

      <div className={styles.doorBanner}>
        <span className={styles.doorBannerCheck}>
          <CheckIcon />
        </span>
        <span>
          문 열림 · {puzzle.kind === 'sequence' ? solvedReference(room) : puzzleReference(room)}
        </span>
      </div>

      <button type="button" className={styles.goldButton} onClick={onContinue} data-continue>
        {finalRoom
          ? '탈출 결과 보기'
          : nextRoomTitle
            ? `${withDirectionParticle(nextRoomTitle)} 걸어가기`
            : '다음 방으로'}{' '}
        <span aria-hidden="true">→</span>
      </button>
    </div>
  )
}

function BottomSheet({
  label,
  onClose,
  solvedSheet,
  dismissible = true,
  children,
}: {
  label: string
  onClose: () => void
  solvedSheet: boolean
  dismissible?: boolean
  children: ReactNode
}) {
  return (
    <div
      className={styles.sheetLayer}
      data-sheet-layer={solvedSheet ? 'solved' : 'open'}
      onClick={(event) => {
        if (dismissible && event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby="escape3d-sheet-title"
        aria-label={label}
        tabIndex={-1}
        data-sheet-panel
      >
        <span className={styles.sheetHandle} aria-hidden="true" />
        {dismissible && (
          <button type="button" className={styles.sheetClose} aria-label="닫기" onClick={onClose}>
            ✕
          </button>
        )}
        {children}
      </section>
    </div>
  )
}

// ── 아이콘 ────────────────────────────────────────────────────────────────

function ChevronLeftIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14.5 5.5 8 12l6.5 6.5" />
    </svg>
  )
}

function BulbIcon() {
  return (
    <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1.1 2h5c.1-.8.5-1.5 1.1-2A6 6 0 0 0 12 3Z" />
    </svg>
  )
}

function PuzzleIcon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 4a2 2 0 1 1 4 0h3a1 1 0 0 1 1 1v3a2 2 0 1 1 0 4v3a1 1 0 0 1-1 1h-3a2 2 0 1 0-4 0H7a1 1 0 0 1-1-1v-3a2 2 0 1 0 0-4V5a1 1 0 0 1 1-1h3Z" />
    </svg>
  )
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="6.2" />
      <path d="m15.6 15.6 4.4 4.4" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg className={styles.checkIcon} viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 12.5 4.4 4.4L19 7.5" />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg className={styles.lockIcon} viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  )
}

function SparkleIcon() {
  return (
    <svg className={styles.sparkleIcon} viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true">
      <path d="M12 2.5c.5 4.6 2.4 6.5 7 7-4.6.5-6.5 2.4-7 7-.5-4.6-2.4-6.5-7-7 4.6-.5 6.5-2.4 7-7Z" />
    </svg>
  )
}

/** 1세기 이스라엘의 토기 등잔 — 황금빛 유리/금박 느낌의 인라인 SVG. */
function ClayOilLampIcon() {
  return (
    <svg viewBox="0 0 64 64" width="46" height="46" aria-hidden="true" className={styles.lampSvg}>
      <defs>
        <linearGradient id="lampGold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffe9b5" />
          <stop offset="0.55" stopColor="#e8bf74" />
          <stop offset="1" stopColor="#b9803a" />
        </linearGradient>
        <linearGradient id="lampFlame" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#ffb347" />
          <stop offset="0.55" stopColor="#ffe08a" />
          <stop offset="1" stopColor="#fff8dc" />
        </linearGradient>
      </defs>
      <path d="M41 9c3.6 4.6 4.6 8.6 0 13-4.6-4.4-3.6-8.4 0-13Z" fill="url(#lampFlame)" />
      <path d="M41 15c1.6 2 2 3.8 0 5.8-2-2-1.6-3.8 0-5.8Z" fill="#fffbe8" />
      <path d="M38 29.5 50.5 23l-3.4 8.6Z" fill="url(#lampGold)" />
      <path d="M9.5 33.5c-5.6-.6-5.6 8.4 0 7.8" fill="none" stroke="url(#lampGold)" strokeWidth="2.6" strokeLinecap="round" />
      <ellipse cx="27" cy="38" rx="17" ry="8.6" fill="url(#lampGold)" />
      <ellipse cx="27" cy="35.5" rx="14.4" ry="5.4" fill="#8a5a26" opacity="0.62" />
      <ellipse cx="27" cy="34.6" rx="12.6" ry="4.2" fill="url(#lampGold)" opacity="0.9" />
      <ellipse cx="27" cy="47.4" rx="8.4" ry="2.6" fill="#a16f34" />
      <circle cx="44.5" cy="25.6" r="1.8" fill="#fff2c9" />
    </svg>
  )
}
