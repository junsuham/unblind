'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { PrayerRoomChat, usePrayerRoomLive } from '@/app/components/PrayerRoomLive'
import { BIBLE_WORLD_ENTRY_MIN_MS, BIBLE_WORLD_LOAD_LIMIT_MS, BIBLE_WORLD_NAME, bibleWorldCharacterHref, type BibleWorldCharacter } from '@/lib/bibleWorld'
import { bibleWorldExitLabel, resolveBibleWorldExitHref } from '@/lib/bibleWorldReturn'
import { whenLaunchSplashDone } from '@/lib/launchSplash'
import { atTempleCourt, atVerseChest, createWorldPlayer, isWorldWalkable, planWorldWalk, stepWorldPlayer, stepWorldWalk, WORLD_BOUNDS, WORLD_COURT_APPROACH, WORLD_SOUTH_GATE, WORLD_VERSE_CHEST, type WorldArrival, type WorldPoint } from '@/lib/unblindWorld'
import { VERSE_2027_PAGE_PATH } from '@/lib/verse2027'
import { TOMB_VIEW, closestJerusalemSite, type JerusalemSite } from '@/lib/jerusalem'
import { IDLE_WORLD_JOYSTICK } from '@/lib/worldJoystick'
import { BibleWorldEntry } from './BibleWorldEntry'
import { BibleWorldPresenceHudBadge } from './BibleWorldPresencePill'
import { BibleWorldScrollSheet } from './BibleWorldScrollSheet'
import { EpisodeJournal } from './EpisodeJournal'
import { INITIAL_WORLD_PREFERENCES, type WorldPreferencesValue } from './WorldPreferences'
import type { FieldView } from '@/lib/bibleFieldNotes'
import { FlatCity, JerusalemMap } from './JerusalemMap'
import { WorldJoystick } from './WorldJoystick'
import type { WorldView, createUnblindWorldRenderer } from './unblindWorldRenderer'
import styles from './UnblindWorld.module.css'

type Contact = { x: number; y: number; startX: number; startY: number; moved: boolean }
type IconName = 'back' | 'map' | 'camera' | 'run' | 'church' | 'close' | 'cross' | 'scroll'
const icons: Record<IconName, string> = {
  back: 'M19 12H5m7 7-7-7 7-7',
  map: 'm3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zm6-3v15m6-12v15',
  camera: 'M20 7a9 9 0 1 0 1 8M20 3v5h-5m-3 1v6m-3-3h6',
  run: 'M13 4a1.25 1.25 0 1 0 2.5 0A1.25 1.25 0 1 0 13 4ZM3 13l5-1 3-4 4 2 1 3 5 1M3 19l6-1 3-4m0-5-2 6 5 2 1 4',
  church: 'M12 2v6M9 4h6M6 13V9l6-4 6 4v4l3 2v6H3v-6zm4 8v-4a2 2 0 0 1 4 0v4',
  close: 'm6 6 12 12M18 6 6 18',
  cross: 'M12 3v18M6 9h12',
  scroll: 'M7 5.6c0-1 .8-1.8 1.8-1.8h7.4c1 0 1.8.8 1.8 1.8v12.8c0 1-.8 1.8-1.8 1.8H8.8c-1 0-1.8-.8-1.8-1.8zM7 7c0-.8-.6-1.4-1.4-1.4S4.2 6.2 4.2 7v1.2c0 .8.6 1.4 1.4 1.4H7m10 5.8c0 .8.6 1.4 1.4 1.4s1.4-.6 1.4-1.4V13c0-.8-.6-1.4-1.4-1.4H17M9.9 8.6h4.2M9.9 12h4.2M9.9 15.4h2.6',
}
const worldWidth = WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX
const worldDepth = WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ
// 말씀카드함 바로 앞 빈 자리: 함에 직접 탭하면 여기까지만 걸어가 프롬프트를 띄운다.
const VERSE_CHEST_APPROACH = { x: WORLD_VERSE_CHEST.x - .8, z: WORLD_VERSE_CHEST.z + 1.15 } as const
const siteView = ({ yaw, pitch, distance }: JerusalemSite): WorldView => ({ yaw, pitch, distance })
const defaultView = (arrival: WorldArrival = 'village'): WorldView => arrival === 'tomb' ? siteView(TOMB_VIEW) : arrival === 'chapel'
  ? { yaw: Math.PI, pitch: .26, distance: 6.8 }
  : { yaw: 0, pitch: .19, distance: 4.78 }
const minCameraDistance = 2.6
const stepSeconds = 1 / 60
const movementKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ShiftLeft', 'ShiftRight'])
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const angle = (radians: number) => Math.atan2(Math.sin(radians), Math.cos(radians))
const distance = (a: Contact, b: Contact) => Math.hypot(a.x - b.x, a.y - b.y)

function Icon({ name }: { name: IconName }) {
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[name]} /></svg>
}

function VillageChat({ character, viewer }: { character: BibleWorldCharacter; viewer: string | null }) {
  const live = usePrayerRoomLive(viewer)
  const { updatePosition } = live
  useEffect(() => {
    // V3 shares chat but isolates presence by chapelZ. The village has no
    // remote actors, so never broadcast the player's actual movements.
    updatePosition({ avatarId: character, x: 0, y: 0, facing: 'right' })
  }, [character, updatePosition])
  return <PrayerRoomChat live={live} space="마을" defaultCollapsed />
}

export function UnblindWorld({ character, characterName, viewer, arrival = 'village', returnTo }: { character: BibleWorldCharacter; characterName: string; viewer: string | null; arrival?: WorldArrival; returnTo?: string | null }) {
  const isGuest = viewer === null
  const exitHref = resolveBibleWorldExitHref({ isGuest, returnTo })
  const [mode, setMode] = useState<'loading' | '3d' | '2d'>('loading')
  const [renderGeneration, setRenderGeneration] = useState(0)
  const showEntry = arrival === 'village'
  const [entryMinimum, setEntryMinimum] = useState(showEntry)
  const entryLock = useRef(showEntry)
  const opening = showEntry && (entryMinimum || (mode === 'loading' && renderGeneration === 0))
  const [running, setRunning] = useState(false)
  const [nearCourt, setNearCourt] = useState(arrival === 'chapel')
  const proximity = useRef(arrival === 'chapel')
  const [site, setSite] = useState<JerusalemSite | undefined>(arrival === 'tomb' ? TOMB_VIEW : undefined)
  const [destination, setDestination] = useState<JerusalemSite>()
  const [reading, setReading] = useState<JerusalemSite>()
  const journey = useRef<JerusalemSite | undefined>(undefined)
  const visiting = useRef<JerusalemSite | undefined>(undefined)
  const nearby = useRef(site)
  const [showMap, setShowMap] = useState(false)
  const [scrollOpen, setScrollOpen] = useState(false)
  const [mapPosition, setMapPosition] = useState(() => createWorldPlayer(arrival))
  const host = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const label = useRef<HTMLSpanElement>(null)
  const churchEntry = useRef<HTMLAnchorElement>(null)
  const scrollButton = useRef<HTMLButtonElement>(null)
  const fallbackPosition = useRef<HTMLDivElement>(null)
  const fallbackGoal = useRef<HTMLDivElement>(null)
  const contacts = useRef(new Map<number, Contact>())
  const pinch = useRef<{ length: number; zoom: number } | null>(null)
  const renderer = useRef<ReturnType<typeof createUnblindWorldRenderer> | null>(null)
  const player = useRef(createWorldPlayer(arrival))
  const view = useRef(defaultView(arrival))
  const route = useRef<readonly WorldPoint[]>([])
  const goal = useRef<WorldPoint | null>(null)
  const keys = useRef(new Set<string>())
  const stick = useRef<WorldPoint>(IDLE_WORLD_JOYSTICK)
  const sprint = useRef(false)
  const mapOpen = useRef(false)
  const journalOpen = useRef(false)
  const inspection = useRef<FieldView | undefined>(undefined)
  const preferences = useRef<WorldPreferencesValue>(INITIAL_WORLD_PREFERENCES)
  const [inspecting, setInspecting] = useState(false)
  // 2027 말씀카드함: 가까이 가면 프롬프트가 열리고, 3D 함을 직접 탭하면 먼 곳에서도 먼저 띄운다.
  const [nearVerseChest, setNearVerseChest] = useState(false)
  const [verseChestPinned, setVerseChestPinned] = useState(false)
  const chestProximity = useRef(false)
  const chestPinned = useRef(false)

  function inspect(detail?: FieldView) {
    inspection.current = detail
    setInspecting(!!detail)
  }

  function pauseJournal(value: boolean) {
    journalOpen.current = value
    if (!value) { inspect(); return }
    keys.current.clear()
    contacts.current.clear()
    pinch.current = null
    stick.current = IDLE_WORLD_JOYSTICK
  }

  function returnHome() {
    stopJourney()
    player.current = createWorldPlayer('village')
    view.current = defaultView()
  }

  function navigate(next: JerusalemSite) {
    mapOpen.current = false
    setShowMap(false)
    setReading(undefined)
    visiting.current = undefined
    const point = { x: next.x, z: next.z }
    const path = planWorldWalk(player.current, point)
    if (!path.length) {
      stopJourney()
      if (closestJerusalemSite(player.current) === next) view.current = siteView(next)
      return
    }
    goal.current = point
    route.current = path
    journey.current = next
    setDestination(next)
  }

  function stopJourney() {
    route.current = []
    goal.current = null
    journey.current = undefined
    setDestination(undefined)
    visiting.current = undefined
    setReading(undefined)
  }

  function reflect(next: JerusalemSite) {
    stopJourney()
    visiting.current = next
    view.current = siteView(next)
    player.current = { ...player.current, heading: next.yaw + Math.PI, vx: 0, vz: 0, speed: 0, gait: 'idle' }
    setReading(next)
  }

  useEffect(() => {
    if (!showEntry) return
    // The first visit shows the launch splash on top of this screen, so the minimum
    // display window of the entry card starts once the splash has left the screen.
    let timer: number | undefined
    const cancelWait = whenLaunchSplashDone(() => {
      timer = window.setTimeout(() => {
        entryLock.current = false
        setEntryMinimum(false)
      }, BIBLE_WORLD_ENTRY_MIN_MS)
    })
    return () => {
      cancelWait()
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [showEntry])

  useEffect(() => {
    const stage = host.current
    const display = canvas.current
    if (!stage || !display) return
    let stopped = false, lost = false, painted = false, frame = 0, previous = 0, accumulator = 0, lastMap = 0
    let width = 0, height = 0
    const activeKeys = keys.current
    const pointers = contacts.current
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

    function enableFallback() {
      if (stopped || lost) return
      lost = true
      delete stage!.dataset.worldAvatarRevision
      const engine = renderer.current
      renderer.current = null
      display!.removeEventListener('webglcontextlost', onContextLost)
      try { engine?.dispose() } catch { /* A lost WebGL context may reject cleanup. */ }
      view.current = defaultView(arrival)
      setMode('2d')
    }

    function onContextLost(event: Event) {
      event.preventDefault()
      enableFallback()
    }

    function resize() {
      width = stage!.clientWidth
      height = stage!.clientHeight
      try { renderer.current?.resize(width, height) } catch { enableFallback() }
    }

    function clear() {
      activeKeys.clear()
      pointers.clear()
      pinch.current = null
      stick.current = IDLE_WORLD_JOYSTICK
      stopJourney()
      player.current = { ...player.current, vx: 0, vz: 0, speed: 0, gait: 'idle' }
      previous = 0
      accumulator = 0
    }

    function keyboard(event: KeyboardEvent) {
      if (entryLock.current || journalOpen.current || (!painted && !lost)) return
      if (event.isComposing || (event.target instanceof HTMLElement && event.target.closest('input,textarea,select,[contenteditable],dialog[open]'))) return
      if (event.key === 'Escape' && mapOpen.current) {
        mapOpen.current = false
        setShowMap(false)
        return
      }
      if (event.key === 'Escape' && (visiting.current || journey.current)) {
        stopJourney()
        return
      }
      if (mapOpen.current) return
      if (event.altKey || event.ctrlKey || event.metaKey) return
      if (event.code === 'KeyJ' && !event.repeat && !visiting.current) {
        event.preventDefault()
        stage?.querySelector<HTMLButtonElement>('[data-episode-open]')?.click()
        return
      }
      if (event.code === 'KeyQ' || event.code === 'KeyR') {
        event.preventDefault()
        view.current.yaw = angle(view.current.yaw + (event.code === 'KeyQ' ? .12 : -.12))
        return
      }
      if (event.code === 'KeyE' && !event.repeat && churchEntry.current && atTempleCourt(player.current, true)) {
        event.preventDefault()
        churchEntry.current.focus({ preventScroll: true })
        return
      }
      if (!movementKeys.has(event.code)) return
      event.preventDefault()
      activeKeys.add(event.code)
    }

    function keyup(event: KeyboardEvent) { activeKeys.delete(event.code) }
    function visibility() { if (document.hidden) clear() }
    function focusEditor(event: FocusEvent) {
      if (event.target instanceof HTMLInputElement || (event.target instanceof Element && event.target.closest('dialog[open]'))) clear()
    }

    function zoom(event: WheelEvent) {
      if (!renderer.current || event.ctrlKey || !(event.target instanceof Element && event.target.closest('#unblind-world-stage'))) return
      event.preventDefault()
      const delta = event.deltaY * (event.deltaMode === 1 ? .15 : event.deltaMode === 2 ? 1.2 : .006)
      view.current.distance = clamp(view.current.distance + delta, minCameraDistance, 11)
    }

    function position(point: WorldPoint) {
      return { left: (point.x - WORLD_BOUNDS.minX) / worldWidth * width, top: (point.z - WORLD_BOUNDS.minZ) / worldDepth * height }
    }

    function draw(now: number) {
      if (stopped) return
      const dt = previous === 0 ? stepSeconds : Math.min(.083, (now - previous) / 1000)
      previous = now
      const reduce = reducedMotion.matches || preferences.current.reduce
      if (journalOpen.current && inspection.current && !document.hidden) {
        try { renderer.current?.inspect(inspection.current) } catch { enableFallback() }
      }
      if (!mapOpen.current && !journalOpen.current && width && height && !document.hidden) {
        accumulator += dt
        const axisX = Number(activeKeys.has('KeyD') || activeKeys.has('ArrowRight')) - Number(activeKeys.has('KeyA') || activeKeys.has('ArrowLeft'))
        const axisZ = Number(activeKeys.has('KeyW') || activeKeys.has('ArrowUp')) - Number(activeKeys.has('KeyS') || activeKeys.has('ArrowDown'))
        const input = { x: axisX || stick.current.x, z: axisZ || stick.current.z, sprint: sprint.current || activeKeys.has('ShiftLeft') || activeKeys.has('ShiftRight') }
        if (Math.hypot(input.x, input.z) > .075 && (goal.current || visiting.current)) stopJourney()
        while (accumulator >= stepSeconds) {
          if (route.current.length > 0) {
            const next = stepWorldWalk(player.current, route.current, stepSeconds, input.sprint)
            player.current = next.player
            route.current = next.route
            if (journey.current && !reduce && !pointers.size && next.route.length) {
              const delta = angle(player.current.heading + Math.PI - view.current.yaw)
              view.current.yaw = angle(view.current.yaw + Math.max(-.044, Math.min(.044, delta*.06)))
              view.current.pitch += (.315 - view.current.pitch) * .06
            }
            if (!next.route.length) {
              const finished = journey.current
              if (finished && closestJerusalemSite(player.current) === finished) {
                view.current = siteView(finished)
                player.current = { ...player.current, heading: finished.yaw + Math.PI }
              }
              journey.current = undefined
              goal.current = null
              setDestination(undefined)
            }
          } else {
            player.current = stepWorldPlayer(player.current, input, view.current.yaw, stepSeconds)
          }
          accumulator -= stepSeconds
        }
        const p = player.current
        const place = closestJerusalemSite(p)
        if (place !== nearby.current) {
          nearby.current = place
          setSite(place)
        }
        try {
          const engine = renderer.current
          if (engine) {
            if (engine.avatarStatus() === 'error') enableFallback()
            else if (engine.render(p, view.current, goal.current, now, dt, reduce, visiting.current?.id)) {
              const revision = engine.avatarRevision()
              if (revision && engine.avatarStatus() === 'ready') {
                if (stage!.dataset.worldAvatarRevision !== revision) stage!.dataset.worldAvatarRevision = revision
                if (!painted) {
                  painted = true
                  window.clearTimeout(loadLimit)
                  setMode('3d')
                }
              }
            }
          }
        } catch { enableFallback() }
        const flat = position(p)
        const screen = renderer.current ? renderer.current.nameplate(p) : { left: flat.left, top: flat.top - 15 }
        if (label.current) {
          label.current.hidden = !!visiting.current || !screen || (!painted && !lost)
          if (screen) label.current.style.transform = `translate3d(${screen.left.toFixed(1)}px,${screen.top.toFixed(1)}px,0) translate(-50%,-100%)`
        }
        if (lost && fallbackPosition.current) {
          fallbackPosition.current.style.transform = `translate3d(${flat.left.toFixed(1)}px,${flat.top.toFixed(1)}px,0) translate(-50%,-50%)`
        }
        if (lost && fallbackGoal.current) {
          const target = goal.current && position(goal.current)
          fallbackGoal.current.hidden = !target
          if (target) fallbackGoal.current.style.transform = `translate3d(${target.left.toFixed(1)}px,${target.top.toFixed(1)}px,0) translate(-50%,-50%)`
        }
        const near = atTempleCourt(p, proximity.current)
        if (near !== proximity.current) { proximity.current = near; setNearCourt(near) }
        const chestNear = atVerseChest(p, chestProximity.current)
        if (chestNear !== chestProximity.current) {
          chestProximity.current = chestNear
          setNearVerseChest(chestNear)
          if (chestNear && chestPinned.current) { chestPinned.current = false; setVerseChestPinned(false) }
        }
        if (now - lastMap > 90) {
          lastMap = now
          stage!.dataset.worldPosition = `${p.x.toFixed(2)},${p.z.toFixed(2)}`
          stage!.dataset.worldCamera = `${view.current.yaw.toFixed(2)},${view.current.pitch.toFixed(2)},${view.current.distance.toFixed(2)}`
          const chestScreen = renderer.current?.verseChestScreen?.()
          if (chestScreen) stage!.dataset.verseChest = JSON.stringify(chestScreen)
        }
      }
      frame = window.requestAnimationFrame(draw)
    }

    const observer = new ResizeObserver(resize)
    observer.observe(stage)
    display.addEventListener('webglcontextlost', onContextLost)
    stage.addEventListener('wheel', zoom, { passive: false })
    stage.addEventListener('focusin', focusEditor)
    window.addEventListener('keydown', keyboard)
    window.addEventListener('keyup', keyup)
    window.addEventListener('blur', clear)
    window.addEventListener('pagehide', clear)
    document.addEventListener('visibilitychange', visibility)
    resize()
    const loadLimit = window.setTimeout(() => {
      if (!painted) enableFallback()
    }, BIBLE_WORLD_LOAD_LIMIT_MS)
    void import('./unblindWorldRenderer').then(({ createUnblindWorldRenderer }) => {
      if (stopped || lost) return
      renderer.current = createUnblindWorldRenderer(display, character)
      renderer.current.setLowQuality(preferences.current.low)
      resize()
    }).catch(enableFallback)
    frame = window.requestAnimationFrame(draw)

    return () => {
      stopped = true
      delete stage.dataset.worldAvatarRevision
      window.clearTimeout(loadLimit)
      observer.disconnect()
      display.removeEventListener('webglcontextlost', onContextLost)
      stage.removeEventListener('wheel', zoom)
      stage.removeEventListener('focusin', focusEditor)
      window.removeEventListener('keydown', keyboard)
      window.removeEventListener('keyup', keyup)
      window.removeEventListener('blur', clear)
      window.removeEventListener('pagehide', clear)
      document.removeEventListener('visibilitychange', visibility)
      window.cancelAnimationFrame(frame)
      clear()
      renderer.current?.dispose()
      renderer.current = null
    }
  }, [arrival, character, renderGeneration])

  function setWalkTarget(event: PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    const left = event.clientX - bounds.left, top = event.clientY - bounds.top
    if (left < 0 || top < 0 || left > bounds.width || top > bounds.height) return
    const mapPoint = mode === '2d' ? { x: WORLD_BOUNDS.minX + left / bounds.width * worldWidth, z: WORLD_BOUNDS.minZ + top / bounds.height * worldDepth } : null
    const pickedDoor = mode === '3d' ? renderer.current?.isDoorTarget(left, top) : mapPoint && Math.abs(mapPoint.x - WORLD_SOUTH_GATE.x) <= 2 && Math.abs(mapPoint.z - WORLD_SOUTH_GATE.z) <= .9
    if (pickedDoor && churchEntry.current && atTempleCourt(player.current, true)) {
      churchEntry.current.focus({ preventScroll: true })
      return
    }
    const pickedChest = mode === '3d' ? renderer.current?.isVerseChestTarget(left, top) : !!mapPoint && Math.hypot(mapPoint.x - WORLD_VERSE_CHEST.x, mapPoint.z - WORLD_VERSE_CHEST.z) <= 1.2
    if (pickedChest) {
      // 말씀카드함을 직접 탭하면 프롬프트를 곧바로 띄우고, 함 앞쪽 빈 자리로 다가간다.
      chestPinned.current = true
      setVerseChestPinned(true)
      const path = planWorldWalk(player.current, VERSE_CHEST_APPROACH)
      if (path.length) { stopJourney(); route.current = path; goal.current = VERSE_CHEST_APPROACH }
      return
    }
    const point = pickedDoor ? WORLD_COURT_APPROACH : mapPoint ?? renderer.current?.floorTarget(left, top)
    if (!point || !isWorldWalkable(point)) return
    const path = planWorldWalk(player.current, point)
    if (path.length) { stopJourney(); route.current = path; goal.current = point }
  }

  function touchGround(event: PointerEvent<HTMLDivElement>) {
    if (mode === 'loading' || event.button !== 0 || contacts.current.size >= 2) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const { clientX: x, clientY: y } = event
    contacts.current.set(event.pointerId, { x, y, startX: x, startY: y, moved: false })
    const active = [...contacts.current.values()]
    if (active.length === 2) {
      pinch.current = { length: Math.max(1, distance(active[0], active[1])), zoom: view.current.distance }
      for (const contact of active) contact.moved = true
    }
  }

  function moveGround(event: PointerEvent<HTMLDivElement>) {
    const contact = contacts.current.get(event.pointerId)
    if (!contact) return
    const prevX = contact.x, prevY = contact.y
    contact.x = event.clientX; contact.y = event.clientY
    if (pinch.current && contacts.current.size === 2) {
      const [a, b] = [...contacts.current.values()]
      if (renderer.current) view.current.distance = clamp(pinch.current.zoom * pinch.current.length / Math.max(1, distance(a, b)), minCameraDistance, 11)
      return
    }
    if (!contact.moved && Math.hypot(contact.x - contact.startX, contact.y - contact.startY) < 7) return
    contact.moved = true
    if (!renderer.current) return
    view.current.yaw = angle(view.current.yaw - (contact.x - prevX) * .006)
    view.current.pitch = clamp(view.current.pitch + (contact.y - prevY) * .004, .12, .74)
  }

  function finishGround(event: PointerEvent<HTMLDivElement>, cancel = false) {
    const contact = contacts.current.get(event.pointerId)
    contacts.current.delete(event.pointerId)
    if (contacts.current.size < 2) pinch.current = null
    if (!cancel && contact && !contact.moved && Math.hypot(event.clientX - contact.startX, event.clientY - contact.startY) < 7) setWalkTarget(event)
  }

  return (
    <div className={`${styles.world} ${styles.chatViewport}`} ref={host} data-prayer-room-viewport data-world-mode={mode} data-world-avatar-preset={character} role="region" aria-label={BIBLE_WORLD_NAME}>
      <div id="unblind-world-stage" className={styles.stage} inert={opening || showMap} role="group" aria-label="마을 탐험 화면" aria-keyshortcuts="W A S D ArrowUp ArrowDown ArrowLeft ArrowRight" tabIndex={0} onPointerDown={touchGround} onPointerMove={moveGround} onPointerUp={finishGround} onPointerCancel={(e) => finishGround(e, true)} onLostPointerCapture={(e) => finishGround(e, true)}>
        <canvas key={renderGeneration} className={styles.canvas} ref={canvas} aria-hidden="true" />
        {mode === '2d' && <div className={styles.fallback}><FlatCity viewBox={`${WORLD_BOUNDS.minX} ${WORLD_BOUNDS.minZ} ${worldWidth} ${worldDepth}`} /><div className={styles.fallbackGoal} ref={fallbackGoal} hidden /><div className={styles.fallbackPosition} ref={fallbackPosition} aria-hidden="true" /></div>}
        <span ref={label} style={inspecting ? {display:'none'} : undefined} className={styles.nameplate} hidden>{characterName}</span>
      </div>

      <header className={styles.hud} inert={opening || showMap}>
        <div className={styles.titleBlock}>
          <Link className={styles.control} href={exitHref} aria-label={bibleWorldExitLabel(isGuest)}><Icon name="back" /></Link>
          <div className={styles.title}><h1>{BIBLE_WORLD_NAME}</h1><span>{nearCourt ? '성전 앞 광장' : site?.name ?? '예루살렘'}</span></div>
        </div>
        <div className={styles.actions}>
        <EpisodeJournal viewer={viewer} here={destination ? undefined : site} onPause={pauseJournal} returnHome={returnHome} go={navigate} active={!opening && mode !== 'loading' && !reading}
          inspect={inspect} flat={mode === '2d'} onPreferences={next => {
            preferences.current = next
            renderer.current?.setLowQuality(next.low)
          }} />
        <button ref={scrollButton} className={styles.control} type="button" aria-label="오늘의 말씀 두루마리" title="오늘의 말씀 두루마리" aria-haspopup="dialog" aria-expanded={scrollOpen}
          onClick={() => {
            keys.current.clear()
            contacts.current.clear()
            pinch.current = null
            stick.current = IDLE_WORLD_JOYSTICK
            setScrollOpen(true)
          }}><Icon name="scroll" /></button>
        <button className={styles.control} aria-label="마을 지도" aria-expanded={showMap} aria-controls={showMap ? 'village-map' : undefined} type="button" onClick={() => {
          mapOpen.current = true
          keys.current.clear()
          contacts.current.clear()
          pinch.current = null
          stick.current = IDLE_WORLD_JOYSTICK
          setMapPosition(player.current)
          setShowMap(true)
        }}><Icon name="map" /></button>
        </div>
      </header>

      {showMap && <JerusalemMap player={mapPosition} running={running} destination={destination} character={character}
        onNavigate={navigate} onClose={()=>{ mapOpen.current = false; setShowMap(false) }}/>}
      <BibleWorldScrollSheet open={scrollOpen} space="jerusalem" onClose={() => {
        setScrollOpen(false)
        scrollButton.current?.focus({ preventScroll: true })
      }} />

      <div className={styles.status} hidden={showMap || !!reading || inspecting}>
        {destination && <button type="button" className={styles.journey} onClick={stopJourney} aria-label="길 안내 중지">{destination.name} 가는 중<Icon name="close" /></button>}
        {site && site.id !== 'golgotha' && !destination && !nearCourt && !reading && !opening && mode !== 'loading' &&
          <button className={styles.portal} data-site-action={site.id} type="button" onClick={()=>reflect(site)}>{site.action}</button>}
        {site?.id === 'golgotha' && !destination && !reading && !opening && mode !== 'loading' &&
          <div className={styles.golgothaPortal} data-golgotha-portal role="group" aria-label="골고다 체험">
            <div className={styles.golgothaCopy}>
              <span className={styles.golgothaEyebrow}><Icon name="cross" />성 밖 언덕 · 골고다</span>
              <strong>골고다에 도착했어요</strong>
              <small>십자가를 지고 언덕까지 걷는 묵상 길이 시작됩니다</small>
            </div>
            <div className={styles.golgothaActions}>
              <Link className={styles.portalPrimary} data-golgotha-start href={bibleWorldCharacterHref(character, 'golgotha')} prefetch={false} scroll={false}>
                <Icon name="cross" /><span>골고다 체험 시작</span>
              </Link>
              <button type="button" className={styles.portalSecondary} onClick={()=>reflect(site)}>잠시 바라보기</button>
            </div>
          </div>}
        <span className="sr-only" role="status">{nearCourt && mode !== 'loading' ? '회당에 들어갈 수 있어요.' : ''}</span>
        {nearCourt && !destination && mode !== 'loading' && <nav className={styles.portalChoices} aria-label="성전 앞 광장에서 갈 수 있는 곳">
          <Link className={styles.portal} ref={churchEntry} href={bibleWorldCharacterHref(character, 'chapel')} prefetch={false} scroll={false} aria-keyshortcuts="E">
            <Icon name="church" /><span>회당</span>
          </Link>
        </nav>}
        {!opening && mode === 'loading' && <div className={styles.hint} role="status">예루살렘을 준비하는 중</div>}
      </div>
      {reading && <section className={styles.reading} data-reading={reading.id} aria-live="polite">
        <div><strong>{reading.name}</strong><button type="button" aria-label="묵상 닫기" onClick={stopJourney}><Icon name="close"/></button></div>
        <small>{reading.ref}{'conjecture' in reading ? ' · 추정 위치' : ''}</small>
        <p>{reading.story}</p>
        {reading.id === 'house' || reading.id === 'golgotha'
          ? <Link className={styles.portalPrimary} href={bibleWorldCharacterHref(character, reading.id === 'house' ? 'chapel' : 'golgotha')} prefetch={false} scroll={false}>{reading.id === 'house' ? '회당에서 기도하기' : '골고다 체험 시작하기'}</Link>
          : <button type="button" className={styles.portal} onClick={stopJourney}>둘러보기</button>}
      </section>}
      <div className={styles.bottom} inert={showMap || !!reading || inspecting} hidden={!!reading || showMap || inspecting}>
        {mode !== 'loading' && !opening && <footer className={styles.controls}>
          <WorldJoystick controlsId="unblind-world-stage" onChange={(value) => { stick.current = value }} />
          <div className={styles.desktopHelp}>{mode === '3d' ? '클릭 이동 · 드래그 시점 · 휠 확대/축소' : '클릭 또는 방향키로 이동'}</div>
          <div className={styles.actions}>
            {mode === '3d' && <button className={styles.control} type="button" aria-label="캐릭터 뒤로 시점 맞추기" title="캐릭터 뒤로 시점 맞추기" onClick={() => { view.current = { ...defaultView(), yaw: angle(player.current.heading + Math.PI) } }}><Icon name="camera" /></button>}
            <button className={styles.control} type="button" aria-label="달리기" aria-pressed={running} title="달리기" onClick={() => { sprint.current = !sprint.current; setRunning(sprint.current) }}><Icon name="run" /></button>
          </div>
        </footer>}
        {!opening && mode !== 'loading' && (nearVerseChest || verseChestPinned) && !inspecting && (
          <Link className={styles.verseChestPrompt} href={VERSE_2027_PAGE_PATH} prefetch={false} data-verse-chest-prompt aria-label="2027 말씀카드 뽑기 열기">
            <span className={styles.verseChestSpark} aria-hidden="true">
              <svg viewBox="0 0 32 24" width="26" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M16 6.2c-2.4-2-5.6-2.6-9.4-2v15c3.8-.6 7 0 9.4 2 2.4-2 5.6-2.6 9.4-2v-15c-3.8-.6-7 0-9.4 2Zm0 0v15M16 2v2.2" /></svg>
            </span>
            <span className={styles.verseChestCopy}>
              <small>2027 · 말씀카드함</small>
              <strong>2027 말씀카드 뽑기</strong>
            </span>
            <span className={styles.verseChestGo} aria-hidden="true">뽑기</span>
          </Link>
        )}
        {!opening && mode !== 'loading' && <div className={styles.presenceDock}><BibleWorldPresenceHudBadge /></div>}
        {!opening && mode !== 'loading' && <div className={styles.chatDock}><VillageChat character={character} viewer={viewer} /></div>}
      </div>
      {mode === '2d' && <div className={styles.graphicsNotice}><span role="status">3D를 불러오지 못해 지도를 표시합니다.</span><button type="button" onClick={() => { setMode('loading'); setRenderGeneration(current => current + 1) }}>3D 다시 시도</button></div>}
      {showEntry && <BibleWorldEntry visible={opening} />}
    </div>
  )
}
