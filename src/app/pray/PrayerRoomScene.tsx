'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PrayerRoomChat, usePrayerRoomLive } from '@/app/components/PrayerRoomLive'
import { BIBLE_WORLD_NAME, bibleWorldCharacterHref, parseBibleWorldCharacter, type BibleWorldCharacter } from '@/lib/bibleWorld'
import {
  chapelRunSpeed, chapelSeat, chapelStickDeadZone, decodeChapelPresence, encodeChapelPresence, nearbyChapelSeat, planChapelWalk, sitInChapel,
  standInChapel, startChapel, stepChapelMovement, stepChapelScrollPrompt, stepChapelWalk,
  type ChapelPoint, type ChapelScrollPromptState,
} from '@/lib/prayerChapel'
import { latestPrayerRoomBubbles, type PrayerRoomMessage } from '@/lib/prayerRoomLive'
import { defaultChapelView, PrayerChapelStage, type ChapelRenderMode } from './PrayerChapelStage'
import { BibleWorldPresenceHudBadge } from './BibleWorldPresencePill'
import { BibleWorldScrollSheet } from './BibleWorldScrollSheet'
import { SynagogueOfferingSheet } from './SynagogueOfferingSheet'
import { SynagogueScrollPortal } from './SynagogueScrollPortal'
import { useSynagogueOfferings } from './useSynagogueOfferings'
import type { ChapelCameraView } from './prayerChapelRenderer'
import type { ChapelArtMode } from './chapelArtAssets'
import { WorldJoystick } from './WorldJoystick'
import styles from './PrayerRoomScene.module.css'
import worldStyles from './UnblindWorld.module.css'

const keysForMovement = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'])
const activeEditor = (target: EventTarget | null) => target instanceof HTMLElement && Boolean(target.closest('input,textarea,select,[contenteditable],dialog[open]'))
type LiveRoom = ReturnType<typeof usePrayerRoomLive>

function ChapelIcon({ name }: { name: 'back' | 'camera' | 'run' | 'scroll' | 'lamp' }) {
  const path = {
    back: 'M19 12H5m7 7-7-7 7-7',
    camera: 'M20 7a9 9 0 1 0 1 8M20 3v5h-5m-3 1v6m-3-3h6',
    run: 'M13 4a1.25 1.25 0 1 0 2.5 0A1.25 1.25 0 0 0 13 4ZM3 13l5-1 3-4 4 2 1 3 5 1M3 19l6-1 3-4m0-5-2 6 5 2 1 4',
    scroll: 'M7 5.6c0-1 .8-1.8 1.8-1.8h7.4c1 0 1.8.8 1.8 1.8v12.8c0 1-.8 1.8-1.8 1.8H8.8c-1 0-1.8-.8-1.8-1.8zM7 7c0-.8-.6-1.4-1.4-1.4S4.2 6.2 4.2 7v1.2c0 .8.6 1.4 1.4 1.4H7m10 5.8c0 .8.6 1.4 1.4 1.4s1.4-.6 1.4-1.4V13c0-.8-.6-1.4-1.4-1.4H17M9.9 8.6h4.2M9.9 12h4.2M9.9 15.4h2.6',
    lamp: 'M12 2.8c1.7 1.7 2.4 3 2.4 4.1a2.4 2.4 0 0 1-4.8 0c0-1.1.7-2.4 2.4-4.1ZM3.6 12.6h16.8c-.5 3.8-3.5 6.5-7 6.5H10.6c-3.5 0-6.5-2.7-7-6.5Zm11.2-1.5c1.1.3 1.9 1 2.3 2M12 19.1v2.4',
  }[name]
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>
}

function PrayerRoomLabel({ name, message }: { name: string; message?: string }) {
  return (
    <>
      <span className={styles.nameTag} title={name}>{name}</span>
      {message && <span className={styles.speechBubble} aria-hidden="true"><span>{message}</span></span>}
    </>
  )
}

function PrayerPictogram() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 4.3c-.55-1.2-2.06-1.18-2.5.26l-2.23 6.59c-.31.89-.7 1.54-1.28 2.13l-3.2 3.32 3.74 3.74 3.58-3.57c1.26-1.27 1.89-2.52 1.89-4V4.3Z" />
      <path d="M12 4.3c.55-1.2 2.06-1.18 2.5.26l2.23 6.59c.31.89.7 1.54 1.28 2.13l3.2 3.32-3.74 3.74-3.58-3.57c-1.26-1.27-1.89-2.52-1.89-4M5.05 14.27l3.62 3.62m10.28-3.62-3.62 3.62" />
    </svg>
  )
}

function SeatPictogram() {
  return <svg aria-hidden="true" viewBox="0 0 18 18" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round"><path d="M3.1 10.5h11.8m-10.5 0v4.1m9.2-4.1v4.1M4.2 10.5V5.9c0-.6.4-1 1-1h7.6c.6 0 1 .4 1 1v4.6M4.3 8.1h9.4" /></svg>
}

export function PrayerRoomScene({
  character, characterName, viewer, art = 'live',
}: {
  character: BibleWorldCharacter
  characterName: string
  viewer: string | null
  art?: ChapelArtMode
}) {
  const live = usePrayerRoomLive(viewer)
  return <PrayerRoomSurface characterName={characterName} avatar={character} live={live} art={art} viewer={viewer} />
}

/** Local test route uses the same surface and input code but never joins a live room. */
export function PrayerRoomArtReview({ art }: { art: ChapelArtMode }) {
  const characterName = '마리아'
  const [messages, setMessages] = useState<PrayerRoomMessage[]>([])
  const serial = useRef(0)
  const send = useCallback(async (chat?: string) => {
    if (!chat) return false
    const entry = { id: String(++serial.current), nickname: characterName, text: chat, sentAt: new Date().toISOString() }
    setMessages((previous) => [...previous.slice(-19), entry])
    return true
  }, [])
  const updatePosition = useCallback(() => undefined, [])
  const live: LiveRoom = { status: 'ready', peers: [], messages, updatePosition, send }
  return <PrayerRoomSurface characterName={characterName} avatar="mary" live={live} art={art} viewer={null} localReview />
}

function PrayerRoomSurface({ avatar, characterName, live, art, viewer, localReview = false }: {
  avatar: BibleWorldCharacter
  characterName: string
  live: LiveRoom
  art: ChapelArtMode
  viewer?: string | null
  localReview?: boolean
}) {
  const { updatePosition } = live
  const offerings = useSynagogueOfferings(viewer ?? null)
  const [interaction, setInteraction] = useState({ seatId: null as number | null, nearby: null as number | null, praying: false })
  const [rendererMode, setRendererMode] = useState<ChapelRenderMode>('loading')
  const graphicsReady = useRef(false)
  const onRendererChange = useCallback((mode: ChapelRenderMode) => {
    graphicsReady.current = mode === '3d'
    setRendererMode(mode)
  }, [])
  const [running, setRunning] = useState(false)
  const [scrollOpen, setScrollOpen] = useState(false)
  const scrollButton = useRef<HTMLButtonElement>(null)
  // The bima scroll's question (Bible Escape doorway) — independent from today's verse sheet.
  const [portalOpen, setPortalOpen] = useState(false)
  const portal = useRef<ChapelScrollPromptState>('hidden')
  const [offeringOpen, setOfferingOpen] = useState(false)
  const offeringButton = useRef<HTMLButtonElement>(null)
  const [messageTime, setMessageTime] = useState(0)
  const viewport = useRef<HTMLDivElement>(null)
  const player = useRef(startChapel())
  const camera = useRef(defaultChapelView())
  const updateCamera = useCallback((update: (previous: ChapelCameraView) => ChapelCameraView) => {
    camera.current = update(camera.current)
  }, [])
  const movementSpeed = useRef(0)
  const goal = useRef<ChapelPoint | null>(null)
  const route = useRef<readonly ChapelPoint[]>([])
  const keys = useRef(new Set<string>())
  const stick = useRef<ChapelPoint>({ x: 0, z: 0 })
  const sprint = useRef(false)
  const pendingPrayer = useRef(false)
  const seatCommand = useRef<'toggle' | null>(null)
  const occupied = useRef<ReadonlySet<number>>(new Set())
  const hasMessages = live.messages.length > 0
  const bubbles = useMemo(() => latestPrayerRoomBubbles(live.messages, messageTime), [live.messages, messageTime])
  const peers = useMemo(() => live.peers.flatMap((peer) => typeof peer.chapelZ === 'number' ? [{
    ...peer, position: decodeChapelPresence({ ...peer, chapelZ: peer.chapelZ }), avatar: parseBibleWorldCharacter(peer.avatarId) ?? 'paul' as const,
  }] : []), [live.peers])

  useEffect(() => {
    occupied.current = new Set(peers.flatMap(({ position }) => position.seatId !== null ? [position.seatId] : []))
  }, [peers])

  useEffect(() => {
    if (!hasMessages) return
    const tick = () => setMessageTime(Date.now())
    const first = window.setTimeout(tick, 0)
    const interval = window.setInterval(tick, 500)
    return () => { window.clearTimeout(first); window.clearInterval(interval) }
  }, [hasMessages])

  useEffect(() => {
    const inputs = keys.current
    let lastInteraction = { seatId: null as number | null, nearby: null as number | null, praying: false }
    let frame = 0
    let previous = 0
    let lastSent = 0
    function render(now: number) {
      if (document.hidden) { previous = 0; return }
      const dt = previous === 0 ? 1 / 60 : (now - previous) / 1000
      previous = now
      const last = player.current
      const keyboardX = Number(inputs.has('KeyD') || inputs.has('ArrowRight')) - Number(inputs.has('KeyA') || inputs.has('ArrowLeft'))
      const keyboardZ = Number(inputs.has('KeyW') || inputs.has('ArrowUp')) - Number(inputs.has('KeyS') || inputs.has('ArrowDown'))
      const movement = { x: keyboardX || stick.current.x, z: keyboardZ || stick.current.z }
      const moving = graphicsReady.current && !activeEditor(document.activeElement) && Math.hypot(movement.x, movement.z) > chapelStickDeadZone
      const running = sprint.current || inputs.has('ShiftLeft') || inputs.has('ShiftRight')
      if (!graphicsReady.current) release()
      else if (portal.current === 'open') release()
      else if (seatCommand.current) {
        route.current = []
        goal.current = null
        const near = nearbyChapelSeat(last, occupied.current, lastInteraction.nearby ?? undefined, true)
          ?? nearbyChapelSeat(last, occupied.current)
        player.current = last.seatId !== null ? standInChapel(last) : near ? sitInChapel(last, near.id, occupied.current, true) : last
      } else if (pendingPrayer.current) {
        route.current = []
        goal.current = null
        player.current = { ...last, praying: !last.praying }
      } else if (moving) {
        route.current = []
        goal.current = null
        player.current = stepChapelMovement(last, movement, camera.current.yaw, dt, running)
      } else if (route.current.length) {
        const next = stepChapelWalk(last, route.current, dt, running)
        player.current = next.player
        route.current = next.route
        if (next.route.length === 0) goal.current = null
      }
      seatCommand.current = null
      pendingPrayer.current = false
      const position = player.current
      movementSpeed.current = position.seatId === null && last.seatId === null && dt > 0
        ? Math.min(chapelRunSpeed, Math.hypot(position.x - last.x, position.z - last.z) / dt) : 0
      // A small exit margin keeps the contextual action from flashing on/off at its edge.
      const retained = lastInteraction.nearby !== null ? nearbyChapelSeat(position, occupied.current, lastInteraction.nearby, true) : undefined
      const nearby = retained?.id ?? nearbyChapelSeat(position, occupied.current)?.id ?? null
      const { seatId, praying } = position
      if (lastInteraction.seatId !== seatId || lastInteraction.nearby !== nearby || lastInteraction.praying !== praying) {
        lastInteraction = { seatId, nearby, praying }
        setInteraction(lastInteraction)
      }
      // Approaching the bima scroll (≤ 1.45 m) asks the question; 둘러보기 needs a step
      // out past the exit radius before it can return.
      if (graphicsReady.current) {
        const nextPortal = stepChapelScrollPrompt(position, portal.current)
        if (nextPortal !== portal.current) {
          portal.current = nextPortal
          setPortalOpen(nextPortal === 'open')
          if (nextPortal === 'open') release()
        }
      }
      if (now - lastSent > 230) {
        lastSent = now
        updatePosition({ ...encodeChapelPresence(position), avatarId: avatar })
      }
      frame = window.requestAnimationFrame(render)
    }

    function release() {
      inputs.clear()
      stick.current = { x: 0, z: 0 }
      movementSpeed.current = 0
      pendingPrayer.current = false
      seatCommand.current = null
      route.current = []
      goal.current = null
    }
    function keyDown(event: KeyboardEvent) {
      if (!graphicsReady.current || event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented || activeEditor(event.target)) return
      const inButton = event.target instanceof Element && event.target.closest('button,a')
      if (event.code === 'KeyE' && !event.repeat && (player.current.seatId !== null || nearbyChapelSeat(player.current, occupied.current))) {
        event.preventDefault()
        seatCommand.current = 'toggle'
      } else if (event.code === 'Space' && !event.repeat && !inButton) {
        event.preventDefault()
        pendingPrayer.current = true
      } else if (keysForMovement.has(event.code)) {
        event.preventDefault()
        inputs.add(event.code)
      }
    }
    function keyUp(event: KeyboardEvent) { inputs.delete(event.code) }
    function visibility() {
      release()
      window.cancelAnimationFrame(frame)
      previous = 0
      if (!document.hidden) frame = window.requestAnimationFrame(render)
    }
    window.addEventListener('blur', release)
    window.addEventListener('keydown', keyDown)
    window.addEventListener('keyup', keyUp)
    document.addEventListener('visibilitychange', visibility)
    frame = window.requestAnimationFrame(render)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('blur', release)
      window.removeEventListener('keydown', keyDown)
      window.removeEventListener('keyup', keyUp)
      document.removeEventListener('visibilitychange', visibility)
      release()
    }
  }, [avatar, updatePosition])

  function activeDirection() {
    return Array.from(keys.current).some((code) => !code.startsWith('Shift'))
      || Math.hypot(stick.current.x, stick.current.z) > chapelStickDeadZone
  }

  function walkToFloor(target: ChapelPoint) {
    if (portal.current === 'open' || activeDirection() || pendingPrayer.current) return
    const foot = standInChapel(player.current)
    const next = planChapelWalk(foot, target)
    if (next.length) {
      player.current = foot
      route.current = next
      goal.current = target
    }
  }

  function selectSeat(id: number) {
    if (portal.current === 'open') return
    if (player.current.seatId === id) {
      seatCommand.current = 'toggle'
      return
    }
    const seat = chapelSeat(id)
    if (!seat || occupied.current.has(id) || activeDirection()) return
    const foot = standInChapel(player.current)
    const seated = sitInChapel(foot, id, occupied.current)
    if (seated !== foot) {
      route.current = []
      goal.current = null
      player.current = seated
    } else {
      walkToFloor(seat.approach)
    }
  }

  const dismissPortal = useCallback(() => {
    if (portal.current !== 'open') return
    portal.current = 'dismissed'
    setPortalOpen(false)
    viewport.current?.focus({ preventScroll: true })
  }, [])

  const openPortal = useCallback(() => {
    keys.current.clear()
    stick.current = { x: 0, z: 0 }
    route.current = []
    goal.current = null
    portal.current = 'open'
    setPortalOpen(true)
  }, [])

  const seatVisible = interaction.seatId !== null || interaction.nearby !== null
  const seatTitle = interaction.seatId !== null ? '일어서기' : '앉기'
  const prayerTitle = interaction.praying ? '기도 마치기' : '기도하기'
  return (
    <main className={`${styles.experience} ${worldStyles.chatViewport}`} data-prayer-room-viewport aria-labelledby="chapel-title"
      onFocusCapture={(event) => {
        if (activeEditor(event.target)) {
          keys.current.clear()
          stick.current = { x: 0, z: 0 }
          route.current = []
          goal.current = null
        }
      }}>
      <div ref={viewport} id="chapel-stage" className={styles.viewport} role="group" aria-label="기도하는 예배당 탐색"
        aria-keyshortcuts="W A S D ArrowUp ArrowDown ArrowLeft ArrowRight Shift Space E" tabIndex={0}>
        <PrayerChapelStage art={art} player={player} speed={movementSpeed} camera={camera} goal={goal} onRendererChange={onRendererChange} onViewChange={updateCamera}
          onFloorTarget={walkToFloor} onSeatTarget={selectSeat} onScrollTarget={openPortal}
          offerings={offerings.payload.offerings}
          actors={[
            ...peers.map((peer) => ({ id: peer.id, avatar: peer.avatar, position: peer.position,
              contents: <PrayerRoomLabel name={peer.nickname} message={bubbles.get(peer.nickname)?.text} />,
            })),
            { id: 'self', avatar, contents: <PrayerRoomLabel name={characterName} message={bubbles.get(characterName)?.text} /> },
          ]} />
      </div>
      <header className={worldStyles.hud}>
        <div className={worldStyles.titleBlock}>
          {!localReview && <Link className={worldStyles.control} href={bibleWorldCharacterHref(avatar, 'return')} replace scroll={false} prefetch={false} aria-label="마을로 나가기"><ChapelIcon name="back" /></Link>}
          <div className={worldStyles.title}><h1 id="chapel-title">회당</h1><span>{localReview ? '1세기 회당 · 미리보기' : BIBLE_WORLD_NAME}</span></div>
        </div>
        <div className={styles.hudActions}>
          <button ref={offeringButton} type="button" className={styles.offeringButton} aria-label="등잔 · 돌" title="등잔 · 돌" aria-haspopup="dialog" aria-expanded={offeringOpen}
            onClick={() => { keys.current.clear(); stick.current = { x: 0, z: 0 }; setOfferingOpen(true) }}><ChapelIcon name="lamp" /><span>등잔 · 돌</span></button>
          {!localReview && <button ref={scrollButton} type="button" className={worldStyles.control} aria-label="오늘의 말씀 두루마리" title="오늘의 말씀 두루마리" aria-haspopup="dialog" aria-expanded={scrollOpen}
            onClick={() => { keys.current.clear(); stick.current = { x: 0, z: 0 }; setScrollOpen(true) }}><ChapelIcon name="scroll" /></button>}
        </div>
      </header>
      {!localReview && <div className={styles.presenceDock}><BibleWorldPresenceHudBadge /></div>}
      <div className={worldStyles.bottom}>
        {rendererMode === '3d' && !portalOpen && <div className={`${styles.controls} ${worldStyles.controls}`} role="group" aria-label="회당 조작">
          <WorldJoystick controlsId="chapel-stage" onChange={(input) => { stick.current = input }} />
          <span className={styles.desktopHelp}>클릭 이동 · 드래그 시점 · 휠 확대/축소</span>
          <div className={styles.controlActions}>
            {seatVisible && <button type="button" className={styles.seatButton} aria-keyshortcuts="E" onClick={() => {
              seatCommand.current = 'toggle'
              viewport.current?.focus({ preventScroll: true })
            }}><SeatPictogram /><span>{seatTitle}</span></button>}
            <button className={worldStyles.control} type="button" aria-label="시점 초기화" title="시점 초기화" onClick={() => updateCamera(defaultChapelView)}><ChapelIcon name="camera" /></button>
            <button className={worldStyles.control} type="button" aria-label="달리기" title="달리기" aria-pressed={running}
              onClick={() => { sprint.current = !sprint.current; setRunning(sprint.current) }}><ChapelIcon name="run" /></button>
            <button type="button" className={styles.prayerButton} aria-label={prayerTitle} title={prayerTitle}
              aria-keyshortcuts="Space" aria-pressed={interaction.praying} onClick={() => { pendingPrayer.current = true }}>
              <PrayerPictogram /><span>{interaction.praying ? '기도 중' : '기도하기'}</span>
            </button>
          </div>
        </div>}
        <div className={worldStyles.chatDock}><PrayerRoomChat live={live} defaultCollapsed={!localReview} /></div>
      </div>
      <p className="sr-only" role="status">{portalOpen ? '회당의 두루마리가 성경에 대해 묻고 있어요.' : interaction.seatId !== null ? '돌벤치에 앉았어요.' : interaction.nearby !== null ? '가까운 돌벤치에 앉을 수 있어요.' : ''}</p>
      <SynagogueScrollPortal open={portalOpen} onDismiss={dismissPortal} character={avatar} />
      <BibleWorldScrollSheet open={scrollOpen} space="chapel" onClose={() => {
        setScrollOpen(false)
        scrollButton.current?.focus({ preventScroll: true })
      }} />
      <SynagogueOfferingSheet
        open={offeringOpen}
        guest={viewer === null}
        payload={offerings.payload}
        busy={offerings.busy}
        error={offerings.error}
        onClose={() => {
          setOfferingOpen(false)
          offeringButton.current?.focus({ preventScroll: true })
        }}
        onPlace={(kind, tag) => { void offerings.place(kind, tag) }}
        onPreviewToggle={offerings.togglePreview}
      />
    </main>
  )
}
