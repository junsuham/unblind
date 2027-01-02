'use client'

import { useEffect, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from 'react'
import type { BibleWorldCharacter } from '@/lib/bibleWorld'
import { chapelWalkSpeed, type ChapelPlayer, type ChapelPoint } from '@/lib/prayerChapel'
import type { SynagogueOffering } from '@/lib/synagogueOfferings'
import type { ChapelArtMode, ChapelArtStatus } from './chapelArtAssets'
import type { ChapelCameraView, ChapelWorldActor, createPrayerChapelRenderer } from './prayerChapelRenderer'
import styles from './PrayerRoomScene.module.css'

type VisualActor = {
  id: string
  position?: ChapelPlayer
  avatar: BibleWorldCharacter
  contents: ReactNode
}
type Contact = { x: number; y: number; startX: number; startY: number; changed: boolean }
export type ChapelRenderMode = 'loading' | '3d' | 'unavailable'

const chapelLoadTimeout = 14_000

export function defaultChapelView(): ChapelCameraView {
  return { yaw: 0, pitch: .29, zoom: 1 }
}
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const distance = (a: Contact, b: Contact) => Math.hypot(a.x - b.x, a.y - b.y)

export function PrayerChapelStage({ player, speed, camera, goal, actors, offerings, art = 'baseline', onFloorTarget, onSeatTarget, onScrollTarget, onRendererChange, onViewChange }: {
  player: RefObject<ChapelPlayer>
  speed: RefObject<number>
  camera: RefObject<ChapelCameraView>
  goal: RefObject<ChapelPoint | null>
  actors: VisualActor[]
  offerings?: readonly SynagogueOffering[]
  art?: ChapelArtMode
  onFloorTarget: (target: ChapelPoint) => void
  onSeatTarget: (id: number) => void
  onScrollTarget: () => void
  onRendererChange: (mode: ChapelRenderMode) => void
  onViewChange: (update: (previous: ChapelCameraView) => ChapelCameraView) => void
}) {
  const parent = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const tags = useRef(new Map<string, HTMLDivElement>())
  const roster = useRef<VisualActor[]>([])
  const offeringsRef = useRef<readonly SynagogueOffering[]>(offerings ?? [])
  const renderer = useRef<ReturnType<typeof createPrayerChapelRenderer> | null>(null)
  const marker = useRef<HTMLSpanElement>(null)
  const contacts = useRef(new Map<number, Contact>())
  const pinch = useRef<{ span: number; zoom: number } | null>(null)
  const autoRecovered = useRef(false)
  const [attempt, setAttempt] = useState(0)
  const [mode, setMode] = useState<ChapelRenderMode>('loading')
  const [artStatus, setArtStatus] = useState<ChapelArtStatus>('default')

  useEffect(() => { roster.current = actors }, [actors])

  useEffect(() => {
    offeringsRef.current = offerings ?? []
    renderer.current?.setOfferings(offeringsRef.current)
  }, [offerings])

  useEffect(() => {
    const host = parent.current
    const node = canvas.current
    if (!host || !node) return
    const activeContacts = contacts.current
    let stopped = false
    let unavailable = false
    let painted = false
    let lastArt: ChapelArtStatus = 'default'
    let nativeLoss = false
    let frame = 0
    let timeout = 0
    let previous = 0
    let width = 0
    let height = 0
    const lastFrame = new WeakMap<HTMLElement, string>()
    const peerPositions = new Map<string, ChapelPlayer>()
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')

    function showFailure() {
      if (stopped || unavailable) return
      unavailable = true
      window.cancelAnimationFrame(frame)
      window.clearTimeout(timeout)
      activeContacts.clear()
      pinch.current = null
      host!.removeAttribute('data-dragging')
      delete host!.dataset.chapelAvatarPreset
      delete host!.dataset.chapelAvatarRevision
      delete host!.dataset.chapelAvatar
      const engine = renderer.current
      renderer.current = null
      try { engine?.dispose() } catch { /* Lost contexts may not accept more work. */ }
      setMode('unavailable')
      onRendererChange('unavailable')
    }

    function resize() {
      width = host!.clientWidth
      height = host!.clientHeight
      if (renderer.current && width && height) {
        try { renderer.current.resize(width, height) } catch { showFailure() }
      }
    }

    function onLoss(event: Event) {
      event.preventDefault()
      if (unavailable) return
      nativeLoss = true
      showFailure()
    }

    function onRestore() {
      if (!nativeLoss || stopped || !unavailable || document.hidden || autoRecovered.current) return
      autoRecovered.current = true
      setArtStatus('default')
      setMode('loading')
      onRendererChange('loading')
      setAttempt((current) => current + 1)
    }

    function draw(now: number) {
      if (stopped || unavailable) return
      const engine = renderer.current
      if (!width || !height || !engine) { frame = window.requestAnimationFrame(draw); return }
      const dt = previous === 0 ? 1 / 60 : Math.min(.06, (now - previous) / 1000)
      previous = now
      const liveIds = new Set<string>()
      const sceneActors: ChapelWorldActor[] = roster.current.map(({ id, position, avatar }) => {
        if (!position) return { id, avatar, player: player.current, speed: speed.current }
        liveIds.add(id)
        const last = peerPositions.get(id)
        const distance = last ? Math.hypot(position.x - last.x, position.z - last.z) : Infinity
        const interpolate = last && distance > .018 && distance < 5 && !reduce.matches && !position.praying && position.seatId === null && last.seatId === null
        const ease = 1 - Math.exp(-dt * 11)
        const next = interpolate
          ? { ...position, x: last.x + (position.x - last.x) * ease, z: last.z + (position.z - last.z) * ease }
          : position
        peerPositions.set(id, next)
        return { id, avatar, player: next, speed: interpolate && distance > .1 ? chapelWalkSpeed : 0 }
      })
      for (const id of peerPositions.keys()) if (!liveIds.has(id)) peerPositions.delete(id)
      try {
        const didDraw = engine.render(player.current, camera.current, sceneActors, now, dt, reduce.matches)
        const avatarStatus = engine.localAvatarStatus()
        if (avatarStatus === 'error') { showFailure(); return }
        if (didDraw) {
          const state = engine.artStatus()
          if (state !== lastArt) { lastArt = state; setArtStatus(state) }
          const dataset = host!.dataset
          const local = engine.localAvatar()
          if (local) {
            if (dataset.chapelAvatarPreset !== local.preset) dataset.chapelAvatarPreset = local.preset
            if (dataset.chapelAvatarRevision !== local.revision) dataset.chapelAvatarRevision = local.revision
            const name = local.preset === 'mary' ? 'Mary' : 'Paul'
            if (dataset.chapelAvatar !== name) dataset.chapelAvatar = name
          }
          if (art !== 'baseline') {
            const { calls, frames, triangles } = engine.reviewStats()
            dataset.chapelFrames = String(frames)
            if (dataset.chapelDrawCalls !== String(calls)) dataset.chapelDrawCalls = String(calls)
            if (dataset.chapelTriangles !== String(triangles)) dataset.chapelTriangles = String(triangles)
          }
        }
        if (!painted && didDraw && avatarStatus === 'ready') {
          painted = true
          window.clearTimeout(timeout)
          setMode('3d')
          onRendererChange('3d')
        }
      } catch {
        showFailure()
        return
      }
      if (!painted) { frame = window.requestAnimationFrame(draw); return }
      const localPose = player.current.seatId !== null ? 'sit' : player.current.praying ? 'pray' : 'stand'
      const localPosition = `${player.current.x.toFixed(2)},${player.current.z.toFixed(2)}`
      if (host!.dataset.chapelPose !== localPose) host!.dataset.chapelPose = localPose
      if (host!.dataset.chapelPosition !== localPosition) host!.dataset.chapelPosition = localPosition
      if (marker.current) {
        const target = goal.current
        const screen = target && engine.projectFloor(target)
        marker.current.hidden = !screen
        if (screen) marker.current.style.transform = `translate3d(${screen.left.toFixed(1)}px,${screen.ground.toFixed(1)}px,0) translate(-50%,-50%)`
      }

      for (const { id, player: actor } of sceneActors) {
        const element = tags.current.get(id)
        if (!element) continue
        const projected = engine.project(id, actor)
        const transform = `translate3d(${projected.left.toFixed(1)}px,${projected.ground.toFixed(1)}px,0)`
        const inFrame = engine.hasAvatar(id) && projected.left >= -35 && projected.left <= width + 35 && projected.ground > 0 && projected.ground < height + 10
        const marker = `${transform}/${projected.size.toFixed(1)}/${width}/${inFrame}`
        if (lastFrame.get(element) === marker) continue
        lastFrame.set(element, marker)
        element.style.transform = transform
        element.style.setProperty('--chapel-avatar-size', `${projected.size.toFixed(1)}px`)
        element.style.zIndex = String(Math.round((actor.z + 6) * 10))
        element.toggleAttribute('data-outside-room', !inFrame)
        element.dataset.bubbleEdge = projected.left < 70 ? 'left' : projected.left > width - 70 ? 'right' : ''
      }
      frame = window.requestAnimationFrame(draw)
    }

    function clearGesture() {
      activeContacts.clear()
      pinch.current = null
      host!.removeAttribute('data-dragging')
    }

    function updateVisibility() {
      window.cancelAnimationFrame(frame)
      window.clearTimeout(timeout)
      previous = 0
      if (!document.hidden && !unavailable) {
        if (!painted) timeout = window.setTimeout(showFailure, chapelLoadTimeout)
        frame = window.requestAnimationFrame(draw)
      }
      else clearGesture()
    }

    function zoomWithWheel(event: WheelEvent) {
      if (event.ctrlKey || event.metaKey || !painted || !renderer.current) return
      event.preventDefault()
      onViewChange((current) => ({ ...current, zoom: clamp(current.zoom * Math.exp(-event.deltaY * .0017), .82, 1.28) }))
    }

    const observer = new ResizeObserver(resize)
    observer.observe(host)
    node.addEventListener('webglcontextlost', onLoss)
    node.addEventListener('webglcontextrestored', onRestore)
    host.addEventListener('wheel', zoomWithWheel, { passive: false })
    window.addEventListener('blur', clearGesture)
    window.addEventListener('pagehide', clearGesture)
    document.addEventListener('visibilitychange', updateVisibility)
    resize()
    updateVisibility()

    void import('./prayerChapelRenderer').then(({ createPrayerChapelRenderer: create }) => {
      if (stopped || unavailable) return
      try {
        renderer.current = create(node, art)
        renderer.current.setOfferings(offeringsRef.current)
        resize()
      } catch { showFailure() }
    }).catch(showFailure)

    return () => {
      stopped = true
      window.cancelAnimationFrame(frame)
      window.clearTimeout(timeout)
      observer.disconnect()
      node.removeEventListener('webglcontextlost', onLoss)
      node.removeEventListener('webglcontextrestored', onRestore)
      host.removeEventListener('wheel', zoomWithWheel)
      window.removeEventListener('blur', clearGesture)
      window.removeEventListener('pagehide', clearGesture)
      document.removeEventListener('visibilitychange', updateVisibility)
      activeContacts.clear()
      pinch.current = null
      renderer.current?.dispose()
      renderer.current = null
    }
  }, [art, attempt, camera, goal, onRendererChange, onViewChange, player, speed])

  function pointerStart(event: PointerEvent<HTMLDivElement>) {
    if (mode !== '3d' || event.button !== 0 || contacts.current.size >= 2 || (event.target as HTMLElement).closest('button')) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const current = contacts.current
    current.set(event.pointerId, { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, changed: false })
    if (current.size > 1) {
      const [a, b] = current.values()
      current.forEach((contact) => { contact.changed = true })
      pinch.current = { span: Math.max(8, distance(a, b)), zoom: camera.current.zoom }
    }
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    const contact = contacts.current.get(event.pointerId)
    if (!contact) return
    const dx = event.clientX - contact.x
    const dy = event.clientY - contact.y
    contact.x = event.clientX
    contact.y = event.clientY
    if (Math.hypot(contact.x - contact.startX, contact.y - contact.startY) > 7) contact.changed = true
    if (!renderer.current || !contact.changed) return
    event.currentTarget.dataset.dragging = ''
    if (contacts.current.size > 1 && pinch.current) {
      const [a, b] = contacts.current.values()
      const zoom = clamp(pinch.current.zoom * distance(a, b) / pinch.current.span, .82, 1.28)
      onViewChange((current) => ({ ...current, zoom }))
    } else {
      onViewChange((current) => ({ ...current, yaw: clamp(current.yaw - dx * .0048, -.56, .56), pitch: clamp(current.pitch + dy * .0034, .26, .62) }))
    }
  }

  function pointerFinish(event: PointerEvent<HTMLDivElement>, committed: boolean) {
    const contact = contacts.current.get(event.pointerId)
    if (!contact) return
    contacts.current.delete(event.pointerId)
    if (contacts.current.size < 2) pinch.current = null
    if (contacts.current.size === 0) event.currentTarget.removeAttribute('data-dragging')
    if (!committed || contact.changed || Math.hypot(event.clientX - contact.startX, event.clientY - contact.startY) > 7) return
    const box = event.currentTarget.getBoundingClientRect()
    const left = event.clientX - box.left
    const top = event.clientY - box.top
    if (left < 0 || top < 0 || left > box.width || top > box.height) return
    const engine = renderer.current
    if (!engine || mode !== '3d') return
    // The scroll on the bima is a direct tap target, ahead of seats and floor taps.
    if (engine.scrollTarget(left, top)) { onScrollTarget(); return }
    const seat = engine.seatTarget(left, top)
    if (seat) { onSeatTarget(seat.id); return }
    const target = engine.floorTarget(left, top)
    if (!target) return
    onFloorTarget(target)
  }

  return (
    <div className={styles.chapelStage} ref={parent} data-renderer={mode}
      data-chapel-art={artStatus}
      onPointerDown={pointerStart}
      onPointerMove={pointerMove}
      onPointerUp={(event) => pointerFinish(event, true)}
      onPointerCancel={(event) => pointerFinish(event, false)}
      onLostPointerCapture={(event) => pointerFinish(event, false)}>
      <canvas key={attempt} className={styles.chapelCanvas} ref={canvas} aria-hidden="true" />
      <span className={styles.floorMarker} ref={marker} aria-hidden="true" hidden />
      {mode === 'loading' && <p role="status" className={styles.renderState}>{art === 'review' ? '1세기 회당과 마리아를 불러오는 중' : '3D 교회 준비 중'}</p>}
      {mode === '3d' && art === 'review' && artStatus === 'fallback' && <p role="status" className={styles.artFallback}>예배당 모델을 불러오지 못해 기본 공간을 표시합니다.</p>}
      {mode === 'unavailable' && (
        <div className={styles.renderState}>
          <p role="status">3D 화면을 불러오지 못했어요.</p>
          <button type="button" onClick={() => {
            autoRecovered.current = false
            setMode('loading')
            setArtStatus('default')
            onRendererChange('loading')
            setAttempt((current) => current + 1)
          }}>3D 다시 시도</button>
        </div>
      )}
      <div className={styles.chapelActors} hidden={mode !== '3d'}>
        {actors.map(({ id, contents }) => (
          <div key={id} className={styles.actorAnchor} data-local-avatar={id === 'self' || undefined} ref={(element) => {
            if (element) tags.current.set(id, element)
            else tags.current.delete(id)
          }}>
            {contents}
          </div>
        ))}
      </div>
    </div>
  )
}
