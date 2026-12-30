'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { BIBLE_WORLD_LOAD_LIMIT_MS, BIBLE_WORLD_NAME, bibleWorldCharacterHref, type BibleWorldCharacter } from '@/lib/bibleWorld'
import { GOLGOTHA_LATERAL_LIMIT, GOLGOTHA_PATH, GOLGOTHA_STOPS, sampleGolgothaPath, stepGolgothaTrail } from '@/lib/golgothaTrail'
import { BibleWorldPresenceHudBadge } from '../BibleWorldPresencePill'
import type { createGolgothaRenderer } from './GolgothaRenderer'
import styles from './GolgothaJourney.module.css'

const walkKeys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD'])
const lastStop = GOLGOTHA_STOPS.length - 1
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))

function Icon({ name }: { name: 'back' | 'walk' | 'pause' | 'arrow' }) {
  const path = {
    back: 'M19 12H5m7 7-7-7 7-7',
    walk: 'M13 4a1.4 1.4 0 1 0 2.8 0 1.4 1.4 0 1 0-2.8 0ZM4 11l5-2 4-1 3 4h4m-7-4-2 6 4 3v4m-4-7-3 5H4',
    pause: 'M9 5v14m6-14v14',
    arrow: 'M5 12h14m-6-6 6 6-6 6',
  }
  return <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path[name]} /></svg>
}

function TrailMap({ progress }: { progress: number }) {
  const points = GOLGOTHA_PATH.map(({ x, z }) => `${x},${z}`).join(' ')
  const p = sampleGolgothaPath(progress)
  return <div className={styles.fallback}>
    <svg viewBox="-22 -76 44 87" aria-hidden="true">
      <path d="M-24-30-14-39-10-65 5-73 22-68M-24-24-12-35-5-60 10-68 22-62M-23-20-10-22 5-48 17-57 23-52M-26-13-13-15-5-26 10-36 22-49M-25 0-12-5 6-24 19-20 24-23" fill="none" stroke="#3d4264" strokeWidth=".3" />
      <polyline points={points} stroke="#d8bf8f" strokeWidth="1" strokeDasharray="1.7 1.3" fill="none" />
      <circle cx="-2" cy="-70.5" r="5.2" fill="#ffb066" fillOpacity=".16" />
      <path d="M-2-72v5m-1.4-3.35h2.8" fill="none" stroke="#f5d5a1" strokeWidth=".62" />
      {GOLGOTHA_STOPS.slice(0, lastStop).map(stop => {
        const at = sampleGolgothaPath(stop.progress)
        return <circle key={stop.id} cx={at.x} cy={at.z} r=".7" fill="#efc081" />
      })}
      <circle cx={p.x} cy={p.z} r="1.45" fill="#fff3c9" stroke="#121626" strokeWidth=".55" />
    </svg>
    <span>지도 모드</span>
  </div>
}

export function GolgothaJourney({ character }: { character: BibleWorldCharacter }) {
  const stage = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const dock = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const walkButton = useRef<HTMLButtonElement>(null)
  const progress = useRef(0)
  const lateral = useRef(0)
  const turnBack = useRef(false)
  const orbit = useRef(0)
  const drag = useRef<{ id: number; x: number } | null>(null)
  const opened = useRef<number | null>(0)
  const visited = useRef(new Set<number>([0]))
  const auto = useRef(false)
  const keys = useRef(new Set<string>())
  const [mode, setMode] = useState<'loading' | '3d' | 'map'>('loading')
  const [avatarRevision, setAvatarRevision] = useState<string>()
  const [renderGeneration, setRenderGeneration] = useState(0)
  const [stopIndex, setStopIndex] = useState<number | null>(0)
  const [shownProgress, setShownProgress] = useState(0)
  const [autoWalk, setAutoWalk] = useState(false)
  const currentFocus = useRef<'heading' | 'walk' | null>(null)

  useEffect(() => {
    if (currentFocus.current === 'heading' && stopIndex !== null) heading.current?.focus({ preventScroll: true })
    if (currentFocus.current === 'walk' && stopIndex === null) walkButton.current?.focus({ preventScroll: true })
    currentFocus.current = null
  }, [stopIndex])

  useEffect(() => {
    const surface = stage.current, graphics = canvas.current
    if (!surface || !graphics) return
    let cancelled = false, failed = false, painted = false, frame = 0, previous = 0, lastUi = 0
    let renderer: ReturnType<typeof createGolgothaRenderer> | null = null
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const active = keys.current

    function pause() {
      active.clear()
      auto.current = false
      setAutoWalk(false)
      previous = 0
    }

    function onKeyDown(event: KeyboardEvent) {
      if (opened.current !== null || event.altKey || event.ctrlKey || event.metaKey || !walkKeys.has(event.code)) return
      if (event.target instanceof HTMLElement && event.target.closest('input,textarea,select,[contenteditable]')) return
      event.preventDefault()
      active.add(event.code)
      if (auto.current && ['ArrowUp', 'ArrowDown', 'KeyW', 'KeyS'].includes(event.code)) {
        auto.current = false
        setAutoWalk(false)
      }
    }

    function release(event: KeyboardEvent) { active.delete(event.code) }
    function visibility() { if (document.hidden) pause() }
    function resize() {
      if (surface) {
        try { renderer?.resize(surface.clientWidth, surface.clientHeight, dock.current?.offsetHeight ?? 0) } catch { noGraphics() }
      }
    }
    function noGraphics(event?: Event) {
      event?.preventDefault()
      if (cancelled || failed) return
      failed = true
      window.clearTimeout(loadLimit)
      renderer?.dispose()
      renderer = null
      setAvatarRevision(undefined)
      setMode('map')
    }

    function tick(now: number) {
      const seconds = previous ? Math.min(.06, (now - previous) / 1000) : 0
      previous = now
      const direction = opened.current === null && !document.hidden
        ? Number(auto.current || active.has('KeyW') || active.has('ArrowUp')) - Number(active.has('KeyS') || active.has('ArrowDown'))
        : 0
      const sidestep = opened.current === null && !document.hidden
        ? Number(active.has('KeyD') || active.has('ArrowRight')) - Number(active.has('KeyA') || active.has('ArrowLeft'))
        : 0
      const before = progress.current
      const next = stepGolgothaTrail(before, direction, seconds, visited.current)
      progress.current = next.progress
      lateral.current = clamp(lateral.current + sidestep * seconds * (turnBack.current ? -1 : 1), -GOLGOTHA_LATERAL_LIMIT, GOLGOTHA_LATERAL_LIMIT)
      if (direction && before !== next.progress) turnBack.current = direction < 0

      if (next.station !== null) {
        visited.current.add(next.station)
        opened.current = next.station
        currentFocus.current = 'heading'
        pause()
        setStopIndex(next.station)
      }
      if (next.station !== null || (now - lastUi > 90 && before !== next.progress)) {
        lastUi = now
        setShownProgress(next.progress)
      }

      if (renderer) {
        try {
          if (renderer.avatarStatus() === 'error') noGraphics()
          else if (renderer.render(next.progress, lateral.current, next.station === null && (before !== next.progress || sidestep !== 0), now / 1000, seconds, reduced.matches, orbit.current, turnBack.current)
            && !painted && renderer.avatarStatus() === 'ready') {
            painted = true
            window.clearTimeout(loadLimit)
            setAvatarRevision(renderer.avatarRevision())
            setMode('3d')
          }
        } catch {
          noGraphics()
        }
      }
      frame = window.requestAnimationFrame(tick)
    }

    const loadLimit = window.setTimeout(() => { if (!painted) noGraphics() }, BIBLE_WORLD_LOAD_LIMIT_MS)
    const observer = new ResizeObserver(resize)
    observer.observe(surface)
    // Account for line wrapping, safe areas and the changing meditation card,
    // not only for a physical screen rotation.
    if (dock.current) observer.observe(dock.current)
    graphics.addEventListener('webglcontextlost', noGraphics)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', release)
    window.addEventListener('blur', pause)
    document.addEventListener('visibilitychange', visibility)
    frame = window.requestAnimationFrame(tick)

    void import('./GolgothaRenderer').then(({ createGolgothaRenderer }) => {
      if (cancelled || failed) return
      renderer = createGolgothaRenderer(graphics, character)
      resize()
    }).catch(() => { if (!cancelled) noGraphics() })

    return () => {
      cancelled = true
      active.clear()
      window.cancelAnimationFrame(frame)
      window.clearTimeout(loadLimit)
      observer.disconnect()
      graphics.removeEventListener('webglcontextlost', noGraphics)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', release)
      window.removeEventListener('blur', pause)
      document.removeEventListener('visibilitychange', visibility)
      renderer?.dispose()
    }
  }, [character, renderGeneration])

  function resume() {
    opened.current = null
    currentFocus.current = 'walk'
    setStopIndex(null)
    auto.current = true
    setAutoWalk(true)
  }

  function toggleWalk() {
    if (opened.current !== null || progress.current >= 1) return
    auto.current = !auto.current
    setAutoWalk(auto.current)
  }

  function beginOrbit(event: PointerEvent<HTMLDivElement>) {
    if (mode !== '3d' || event.button !== 0 || drag.current) return
    drag.current = { id: event.pointerId, x: event.clientX }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function moveOrbit(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) return
    orbit.current = clamp(orbit.current + (drag.current.x - event.clientX) * .009, -1.42, 1.42)
    drag.current.x = event.clientX
  }

  function endOrbit(event: PointerEvent<HTMLDivElement>) { if (drag.current?.id === event.pointerId) drag.current = null }

  const stop = stopIndex === null ? null : GOLGOTHA_STOPS[stopIndex]
  const section = GOLGOTHA_STOPS.reduce((found, item, index) => item.progress <= shownProgress ? index : found, 0)
  const stopDescription = stopIndex === 0 ? '본문을 바탕으로 각색한 묵상 체험으로, 당시의 경로를 그대로 재현한 것은 아닙니다.' : stop?.reflection

  const returnHref = bibleWorldCharacterHref(character, 'return')
  return <main className={styles.journey} data-trail-mode={mode} data-trail-avatar-preset={character} data-trail-avatar-revision={avatarRevision}>
    <div className={styles.stage} ref={stage} onPointerDown={beginOrbit} onPointerMove={moveOrbit} onPointerUp={endOrbit} onPointerCancel={endOrbit} onLostPointerCapture={endOrbit}>
      <canvas key={renderGeneration} ref={canvas} className={styles.canvas} aria-hidden="true" />
      {mode === 'map' && <TrailMap progress={shownProgress} />}
    </div>
    <header className={styles.header}>
      <Link className={styles.exit} href={returnHref} prefetch={false} scroll={false} replace aria-label="마을로 나가기"><Icon name="back" /></Link>
      <div className={styles.heading}><span>{BIBLE_WORLD_NAME}</span><h1>골고다</h1></div>
      <div className={styles.presence}><BibleWorldPresenceHudBadge /></div>
    </header>
    {mode === 'loading' && <p className={styles.loading} role="status">3D 길을 준비하는 중</p>}
    {mode === 'map' && <div className={styles.graphicsNotice}><span role="status">3D를 불러오지 못해 지도를 표시합니다.</span><button type="button" onClick={() => { setMode('loading'); setRenderGeneration(current => current + 1) }}>3D 다시 시도</button></div>}
    <div className={styles.bottom} ref={dock}>
      <div className={styles.progress} aria-label="묵상 지점">
        {GOLGOTHA_STOPS.map((item, i) => <span key={item.id} data-passed={i <= section} aria-current={i === section ? 'step' : undefined}><span className="sr-only">{item.title}</span></span>)}
      </div>
      {stop ? <section className={styles.card} aria-labelledby="trail-stop">
        <div className={styles.station}>
          <span className={styles.reference}>{stop.reading}</span>
          <span className={styles.counter}>{String((stopIndex ?? 0) + 1).padStart(2, '0')} / {String(GOLGOTHA_STOPS.length).padStart(2, '0')}</span>
        </div>
        <h2 ref={heading} tabIndex={-1} id="trail-stop">{stop.title}</h2>
        <p>{stop.summary}</p>
        {stopDescription && <p className={styles.reflection}>{stopDescription}</p>}
        {stopIndex === lastStop
          ? <Link className={styles.primary} href={bibleWorldCharacterHref(character, 'tomb')} prefetch={false} scroll={false} replace>빈 무덤으로<Icon name="arrow" /></Link>
          : <button className={styles.primary} type="button" onClick={resume}>{stopIndex === 0 ? '길 걷기' : '계속 걷기'}<Icon name="arrow" /></button>}
      </section> : <footer className={styles.walking}>
        <span>{GOLGOTHA_STOPS[section].title}</span>
        <button className={styles.primary} ref={walkButton} type="button" onClick={toggleWalk}><Icon name={autoWalk ? 'pause' : 'walk'} />{autoWalk ? '잠시 멈추기' : '걷기'}</button>
      </footer>}
    </div>
  </main>
}
