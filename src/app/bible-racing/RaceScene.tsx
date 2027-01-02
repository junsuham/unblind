'use client'

import { memo, useEffect, useRef, useState, type RefObject } from 'react'
import * as T from 'three'
import { getCourse } from '@/lib/bibleRacing/course.mjs'
import { selectCameraDirector, type CameraEvent, type CameraMode, type CameraState, type HighlightKind } from '@/lib/bibleRacing/cameraDirector'
import { RACER_COLORS, type RaceRoom } from '@/lib/bibleRacing/protocol'
import { PING_RULES } from '@/lib/bibleRacing/racePulse.mjs'
import { isSoftwareWebGL } from '@/lib/bibleRacing/quality'
import { createPingBeacons } from './pingFx'
import { disposeVisual, getRaceTheme, makeArtBank, makeSled, makeSledKit, makeTrack, sceneColors, type RaceCourse, type VisualSled } from './raceSceneAssets'
import styles from './RaceScene.module.css'

type Racer = RaceRoom['players'][number]
type Snapshot = {room: RaceRoom; arrived: number}
type FocusInfo = {label: string; reason: CameraState['reason']; focusId: string | null}
const INTERPOLATION_BUFFER_MS = 115
const HIGHLIGHT_EVENTS: Record<string, HighlightKind> = {
  boost: 'boost', wind: 'wind', golden: 'golden', jump: 'jump', collision: 'collision', fall: 'collision',
}
// Small pill shown next to a name tag for a recent dramatic moment (max 2 at once).
const EVENT_BADGES: Record<string, string> = {
  boost: '⚡ 부스트', golden: '✨ 황금', wind: '🌬️ 순풍', collision: '💥 충돌', fall: '💥 충돌',
}
const setData = (element: HTMLElement, key: string, value: string | null) => {
  const previous = element.dataset[key]
  if (value === null) { if (previous !== undefined) delete element.dataset[key] }
  else if (previous !== value) element.dataset[key] = value
}

function interpolated(queue: Snapshot[], frameMs: number) {
  const last = queue[queue.length - 1]
  if (!last) return [] as Racer[]
  const stamp = last.room.serverMs + (frameMs - last.arrived) - INTERPOLATION_BUFFER_MS
  const after = queue.findIndex((sample) => sample.room.serverMs >= stamp)
  if (after < 0) return last.room.players // no extrapolation when packets are stale
  if (after === 0) return queue[0].room.players
  const p = queue[after - 1].room
  const n = queue[after].room
  const blend = T.MathUtils.clamp((stamp-p.serverMs) / Math.max(1,n.serverMs-p.serverMs),0,1)
  // 50 players: index the previous frame by id instead of an O(N^2) find per racer.
  const previous = new Map(p.players.map((snap) => [snap.id, snap]))
  return n.players.map((player) => {
    const prev = previous.get(player.id)
    // A fall recovery or new racer is a deliberate snap, not a ghost slide across the map.
    if (!prev || Math.abs(player.s-prev.s) > 10 || Math.abs(player.x-prev.x) > 8 ||
      player.eventId !== prev.eventId && player.event === 'respawn') return player
    return {
      ...player,
      x: T.MathUtils.lerp(prev.x,player.x,blend),
      s: T.MathUtils.lerp(prev.s,player.s,blend),
      height: T.MathUtils.lerp(prev.height,player.height,blend),
      steer: T.MathUtils.lerp(prev.steer,player.steer,blend),
      speed: T.MathUtils.lerp(prev.speed,player.speed,blend),
    }
  })
}

type RacerLabelsProps = { players: Racer[]; tags: RefObject<Map<string, HTMLSpanElement>>; signature: string }

// Name-tag DOM is only rebuilt when the roster (id / slot / name) changes, not on
// every 15 Hz snapshot; the animation loop moves the existing spans itself.
const RacerLabels = memo(function RacerLabels({ players, tags }: RacerLabelsProps) {
  return <div className={styles.labels} aria-hidden="true">
    {players.map((racer) => (
      <span key={racer.id} className={styles.label} hidden
        style={{borderColor:sceneColors[racer.slot % sceneColors.length]}}
        ref={(element) => { if (element) tags.current.set(racer.id,element); else tags.current.delete(racer.id) }}>
        {racer.name}
      </span>
    ))}
  </div>
}, (a, b) => a.signature === b.signature && a.tags === b.tags)

function markSled(sled: VisualSled, racer: Racer, course: RaceCourse, now: number, delta: number, leader: boolean) {
  const {centerAt, groundAt} = course
  const s = T.MathUtils.clamp(racer.s,0,course.length)
  sled.root.position.set(centerAt(s)+racer.x,groundAt(s),-s)
  sled.motion.position.y = racer.height
  const angle = -Math.atan2(centerAt(s+2)-centerAt(s-2),4) - racer.steer*.33
  sled.motion.rotation.y = angle
  sled.motion.rotation.x = Math.atan2(groundAt(s+1)-groundAt(s-1),2)
  if (sled.eventId !== racer.eventId) {
    if (sled.eventId >= 0) sled.eventAt = now
    sled.eventId = racer.eventId
  }
  const elapsed = now-sled.eventAt
  const collision = elapsed < 450 && (racer.event === 'collision' || racer.event === 'fall')
  const boosted = elapsed < 830 && (racer.event === 'boost' || racer.event === 'finish' || racer.event === 'checkpoint' || racer.event === 'golden' || racer.event === 'wind')
  const landing = elapsed < 420 && (racer.event === 'land' || racer.event === 'jump')
  const pickup = elapsed < 700 && (racer.event === 'item' || racer.event === 'shield' || racer.event === 'block')
  const fraction = collision ? 1-elapsed/450 : landing ? 1-elapsed/420 : pickup ? 1-elapsed/700 : boosted ? 1-elapsed/830 : 0
  const wobble = collision ? Math.sin(elapsed*.088)*fraction*.32 : 0
  sled.roll = T.MathUtils.lerp(sled.roll,-racer.steer*.19+wobble,1-Math.exp(-11*delta))
  sled.motion.rotation.z = sled.roll
  sled.avatar.material.rotation = sled.roll*.45
  sled.avatar.material.color.setRGB(1,1-fraction*(collision ? .34 : .08),1-fraction*(collision ? .37 : .15))
  sled.gunwale.emissiveIntensity = collision ? fraction*.8 : boosted ? fraction*.42 : 0
  sled.effect.material.color.set(collision ? 0xfe6745 : landing ? 0xe5fbff : pickup ? 0xffd76a : 0x44e1ce)
  sled.effect.material.opacity = fraction*.74
  sled.effect.scale.setScalar(1+(1-fraction)*.9)

  // Leader crown, shield bubble, slipstream rings and dash flame.
  sled.crown.visible = leader && racer.status !== 'waiting'
  if (sled.crown.visible) {
    sled.crown.position.y = racer.height + 4.95 + Math.sin(now*.004)*.12
    sled.crown.rotation.y = now*.0022
  }
  sled.shield.visible = Boolean(racer.shield)
  if (sled.shield.visible) {
    const pulse = 1 + Math.sin(now*.006)*.04
    sled.shield.scale.setScalar(pulse)
    sled.shield.material.opacity = .18 + Math.sin(now*.005)*.05
  }
  const dashing = racer.status === 'racing' && (racer.effect === 'golden' || racer.effect === 'wind' || (racer.boostTime ?? 0) > 0)
  sled.flame.visible = dashing
  if (dashing) {
    const flicker = .86 + Math.sin(now*.031)*.14 + Math.sin(now*.057)*.08
    const length = racer.effect === 'golden' ? 1.5 : racer.effect === 'wind' ? 1.15 : 1.0
    sled.flame.scale.set(1, .9 + flicker*.2, length * flicker)
    sled.flameOuter.color.set(racer.effect === 'golden' ? 0xffb02e : racer.effect === 'wind' ? 0x8fe9ff : 0x2fe0cb)
    sled.flameInner.opacity = .8 + Math.sin(now*.041)*.15
  }
  sled.nozzleGlow.color.set(dashing ? (racer.effect === 'golden' ? 0xffd15a : 0x8ff6e6) : 0x4a6b7c)
  const drafting = Boolean(racer.drafting) && racer.status === 'racing' && !dashing
  sled.draft.visible = drafting
  if (drafting) {
    sled.draft.rotation.z += delta * 2.6
    const scale = 1 + Math.sin(now*.008)*.06
    sled.draft.scale.set(scale, scale, 1)
    for (const ring of sled.draftRings) ring.material.opacity = .38 + .25 * (0.5 + 0.5 * Math.sin(now * .01 + ring.position.z))
  }
  const sparking = elapsed < 460 && racer.event === 'collision'
  sled.sparks.visible = sparking
  if (sparking) {
    const f = elapsed / 460
    const spread = 1.1 * (1 - Math.pow(1 - f, 2))
    const position = sled.sparks.geometry.attributes.position as T.BufferAttribute
    for (let i = 0; i < position.count; i++) {
      position.setXYZ(i, sled.sparkDirections[i*3]*spread, 1.1 + sled.sparkDirections[i*3+1]*spread*1.1 - f*f*1.4, sled.sparkDirections[i*3+2]*spread)
    }
    position.needsUpdate = true
    sled.sparks.material.opacity = 1 - f
  }
}

export default function RaceScene({ room, cameraMode = 'auto' }: {room: RaceRoom; cameraMode?: CameraMode}) {
  const mount = useRef<HTMLDivElement>(null)
  const fallback = useRef<HTMLParagraphElement>(null)
  const tags = useRef(new Map<string, HTMLSpanElement>())
  const queue = useRef<Snapshot[]>([])
  const speedOverlay = useRef<HTMLDivElement>(null)
  const cameraModeRef = useRef<CameraMode>(cameraMode)
  const [focus, setFocus] = useState<FocusInfo>({label: '', reason: 'none', focusId: null})
  const [toast, setToast] = useState('')
  const {code, round, mapId, multiplier} = room
  const backdrop = getRaceTheme(mapId)

  useEffect(() => {
    cameraModeRef.current = cameraMode
  }, [cameraMode])

  useEffect(() => {
    const previous = queue.current.at(-1)?.room
    if (previous?.code !== room.code || previous.round !== room.round || previous.mapId !== room.mapId ||
      previous.multiplier !== room.multiplier || (previous && previous.serverMs > room.serverMs)) queue.current = []
    if (queue.current.at(-1)?.room.serverMs === room.serverMs) queue.current.pop()
    queue.current.push({room,arrived:performance.now()})
    if (queue.current.length > 18) queue.current.shift()
  },[room])

  useEffect(() => {
    const node = mount.current
    const placeholder = fallback.current
    if (!node || !placeholder) return
    const course = getCourse(multiplier ?? 1)
    const {centerAt, groundAt} = course
    const theme = getRaceTheme(mapId)
    const lowPower = isSoftwareWebGL()
    let renderer: T.WebGLRenderer
    try {
      renderer = new T.WebGLRenderer({antialias:!lowPower, alpha:true, powerPreference:'high-performance'})
    } catch {
      node.dataset.webgl = 'unavailable'
      placeholder.hidden = false
      return
    }
    const scene = new T.Scene()
    scene.fog = new T.FogExp2(theme.foregroundFog,.0058)
    const camera = new T.PerspectiveCamera(49,1,.35,760)
    renderer.setPixelRatio(lowPower ? Math.min(1, window.devicePixelRatio || 1) : Math.min(1.65, window.devicePixelRatio || 1))
    renderer.outputColorSpace = T.SRGBColorSpace
    renderer.toneMapping = T.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.12
    renderer.domElement.setAttribute('aria-hidden','true')
    node.append(renderer.domElement)
    node.dataset.webgl = 'active'
    placeholder.hidden = true

    const art = makeArtBank()
    // One shared geometry/material kit for every sled instead of 50 copies.
    const kit = makeSledKit()
    const world = makeTrack(scene,course,theme,art,{ lowPower })
    const pingBeacons = createPingBeacons(scene, PING_RULES.maxActive)
    const players = new Map<string,VisualSled>()
    const projected = new T.Vector3()
    const look = new T.Vector3()
    const wantLook = new T.Vector3()
    const wantPosition = new T.Vector3()
    const events: CameraEvent[] = []
    const seenEvents = new Map<string, number>()
    // id → { badge, at } for the last ~1.9 s; at most two names show a pill.
    const recentEvents = new Map<string, { badge: string; at: number }>()
    let director: CameraState | null = null
    let lastLeaderId: string | null = null
    let lastToastAt = -Infinity
    let toastTimer: ReturnType<typeof setTimeout> | undefined
    let lastFocusKey = ''
    let lastSpeed = -1
    let width = 1
    let height = 1
    let frame = 0
    let last = 0
    let lastRound = -1
    let contextLost = false
    const resize = () => {
      width = Math.max(1,node.clientWidth)
      height = Math.max(1,node.clientHeight)
      renderer.setSize(width,height,false)
      camera.aspect = width/height
      camera.updateProjectionMatrix()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(node)
    resize()
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

    function contextChange(event: Event) {
      contextLost = event.type === 'webglcontextlost'
      if (contextLost) event.preventDefault()
      if (node) node.dataset.webgl = contextLost ? 'unavailable' : 'active'
      if (placeholder) placeholder.hidden = !contextLost
    }
    renderer.domElement.addEventListener('webglcontextlost',contextChange)
    renderer.domElement.addEventListener('webglcontextrestored',contextChange)

    function animate(now: number) {
      frame = requestAnimationFrame(animate)
      if (contextLost) return
      const current = queue.current.at(-1)?.room
      if (!current || current.code !== code || current.round !== round) return
      const delta = T.MathUtils.clamp((now-last)/1000,0,.075)
      last = now
      world.update(now)
      const lastSnapshot = queue.current.at(-1)!
      // Server clock extrapolated to this frame: pings expire exactly at 2.5 s.
      const estServerNow = lastSnapshot.room.serverMs + (now - lastSnapshot.arrived)
      const racers = interpolated(queue.current,now)
      const active = racers.filter((p) => p.status !== 'left' && p.status !== 'dnf')

      // Camera highlight events: lead changes, dashes, jumps and collisions.
      for (const racer of active) {
        const previousId = seenEvents.get(racer.id)
        if (previousId === undefined) { seenEvents.set(racer.id, racer.eventId); continue }
        if (racer.eventId === previousId) continue
        seenEvents.set(racer.id, racer.eventId)
        const kind = racer.event ? HIGHLIGHT_EVENTS[racer.event] : undefined
        if (kind) events.push({id: racer.id, kind, at: now})
        const badge = racer.event ? EVENT_BADGES[racer.event] : undefined
        if (badge) recentEvents.set(racer.id, { badge, at: now })
      }
      for (const [id, item] of recentEvents) if (now - item.at > 1900) recentEvents.delete(id)
      // At most two event pills: the freshest dramatic moments.
      const eventBadges = new Map<string, string>()
      for (const [id, item] of [...recentEvents].sort((a, b) => b[1].at - a[1].at).slice(0, 2)) eventBadges.set(id, item.badge)
      if (current.phase === 'racing') {
        let leader: Racer | null = null
        for (const racer of active) {
          if (racer.status !== 'racing') continue
          if (!leader || racer.rank < leader.rank || (racer.rank === leader.rank && racer.s > leader.s)) leader = racer
        }
        if (leader) {
          if (lastLeaderId && leader.id !== lastLeaderId) {
            events.push({id: leader.id, kind: 'lead', at: now})
            if (now - lastToastAt >= 2200) {
              lastToastAt = now
              setToast(`🔥 ${leader.name}님이 1위로 올라섰어요!`)
              clearTimeout(toastTimer)
              toastTimer = setTimeout(() => setToast(''), 2800)
            }
          }
          lastLeaderId = leader.id
        }
      }
      while (events.length && now - events[0].at > 4000) events.shift()

      const activeById = new Map(active.map((p) => [p.id, p]))
      // Live "📍 여기!" pings (2.5 s TTL, max 8); the newest one takes the camera
      // in auto mode, and a manual host pin still wins inside the director.
      const livePings = (current.activePings ?? [])
        .filter((ping) => ping.expiresAt > estServerNow && activeById.has(ping.id))
        .slice(-PING_RULES.maxActive)
      const cameraPing = livePings.length ? { id: livePings[livePings.length - 1].id } : null

      const state = selectCameraDirector({
        racers: active, phase: current.phase, now, mode: cameraModeRef.current, events, previous: director, ping: cameraPing,
      })
      director = state

      const focusKey = `${state.label}|${state.reason}|${state.focusId ?? ''}`
      if (focusKey !== lastFocusKey) {
        lastFocusKey = focusKey
        setFocus({label: state.label, reason: state.reason, focusId: state.focusId})
      }

      for (const [id,sled] of players) {
        if (activeById.has(id)) continue
        scene.remove(sled.root)
        disposeVisual(sled.root)
        players.delete(id)
      }
      for (const racer of active) {
        let sled = players.get(racer.id)
        if (!sled) {
          sled = makeSled(racer.slot,art,kit)
          players.set(racer.id,sled)
          scene.add(sled.root)
        }
        if (lastRound !== current.round) {
          sled.eventId = -1
          sled.eventAt = -Infinity
        }
        const leader = current.phase === 'racing' && racer.status === 'racing' && racer.rank === 1
        markSled(sled,racer,course,now,delta,leader)
      }

      // Reuse the fixed beacon pool: one translucent pillar + ripple rings per ping.
      const beacons: { id: string; slot: number; x: number; y: number; z: number; age: number }[] = []
      for (const ping of livePings) {
        const racer = activeById.get(ping.id)
        const sled = racer ? players.get(racer.id) : undefined
        if (!racer || !sled) continue
        beacons.push({
          id: racer.id, slot: racer.slot, x: sled.root.position.x, y: sled.root.position.y, z: sled.root.position.z,
          age: estServerNow - (ping.expiresAt - PING_RULES.ttlMs),
        })
      }
      pingBeacons.update(beacons, now)

      const focusRacer = (state.focusId ? activeById.get(state.focusId) : undefined) ?? active[0]
      const group = state.groupIds.map((id) => activeById.get(id)).filter((p): p is Racer => Boolean(p))
      const span = focusRacer && group.length ? Math.max(0, focusRacer.s - Math.min(...group.map((p) => p.s))) : 0
      const meanX = group.length ? group.reduce((sum, p) => sum + p.x,0) / group.length : (focusRacer?.x ?? 0)
      const s = T.MathUtils.clamp(focusRacer?.s ?? 0,0,course.length)
      const lookS = s+Math.min(21,course.length+7-s)
      const eyeS = s-17-span*.23
      const narrow = camera.aspect < 1.1
      const speed = focusRacer?.speed ?? 0
      const dashing = Boolean(focusRacer && (focusRacer.effect === 'golden' || focusRacer.effect === 'wind' || (focusRacer.boostTime ?? 0) > 0))
      wantPosition.set(centerAt(s)+meanX*.5,groundAt(s)+15+span*.14+(narrow ? 5 : 0),-eyeS)
      wantLook.set(centerAt(lookS)+meanX*.23,groundAt(lookS)+1.2,-lookS)
      const smooth = lastRound !== current.round ? 1 : 1-Math.exp(-(reducedMotion.matches ? 3.8 : 5.2)*delta)
      const fov = (narrow ? 53 : 47) + (reducedMotion.matches ? 0 : Math.min(8,speed*.2+(dashing ? 3 : 0)))
      if (Math.abs(camera.fov-fov) > .03) {
        camera.fov = T.MathUtils.lerp(camera.fov,fov,smooth)
        camera.updateProjectionMatrix()
      }
      camera.position.lerp(wantPosition,smooth)
      look.lerp(wantLook,smooth)
      camera.lookAt(look)
      camera.updateMatrixWorld()
      lastRound = current.round

      // Subtle speed lines while boosting or sprinting in a tight pack.
      const intensity = reducedMotion.matches ? 0 : T.MathUtils.clamp((speed-19)/12 + (dashing ? .4 : 0) + (state.reason === 'pack' ? .12 : 0),0,1)
      if (Math.abs(intensity-lastSpeed) > .04) {
        lastSpeed = intensity
        speedOverlay.current?.style.setProperty('--race-speed',intensity.toFixed(2))
      }

      // Name tags: pinged racers first, then the podium (1–3), then fresh
      // boost/collision event racers, then the rest dimmed and small.
      const pingIds = new Set(livePings.map((ping) => ping.id))
      const medalOf = (racer: Racer) => racer.status === 'racing' && racer.rank >= 1 && racer.rank <= 3 ? racer.rank : 0
      const labelCap = narrow ? 7 : 10
      const ordered = active.slice().sort((a,b) => {
        const ap = pingIds.has(a.id) ? 0 : 1, bp = pingIds.has(b.id) ? 0 : 1
        if (ap !== bp) return ap - bp
        const am = medalOf(a) || 9, bm = medalOf(b) || 9
        if (am !== bm) return am - bm
        const ae = eventBadges.has(a.id) ? 0 : 1, be = eventBadges.has(b.id) ? 0 : 1
        if (ae !== be) return ae - be
        return (a.rank || 99)-(b.rank || 99) || b.s-a.s
      })
      const placed: {left:number; right:number; top:number; bottom:number}[] = []
      let shown = 0
      for (const racer of ordered) {
        const tag = tags.current.get(racer.id)
        if (!tag) continue
        const sled = players.get(racer.id)
        const pinged = pingIds.has(racer.id)
        if (!sled || (shown >= labelCap && !pinged)) { tag.hidden = true; continue }
        projected.copy(sled.root.position)
        projected.y += sled.motion.position.y+4.42
        projected.project(camera)
        if (projected.z <= -1 || projected.z >= 1 || Math.abs(projected.x) >= .97 || Math.abs(projected.y) >= .96) { tag.hidden = true; continue }
        const medal = medalOf(racer)
        const badge = pinged ? null : (eventBadges.get(racer.id) ?? null)
        setData(tag, 'ping', pinged ? 'true' : null)
        setData(tag, 'medal', medal ? String(medal) : null)
        setData(tag, 'eventBadge', badge)
        setData(tag, 'leader', medal === 1 && !pinged ? 'true' : null)
        setData(tag, 'tier', pinged ? 'ping' : (medal || badge ? 'hero' : 'dim'))
        setData(tag, 'focus', racer.id === state.focusId ? 'true' : null)
        const tagWidth = tag.offsetWidth
        const tagHeight = tag.offsetHeight
        const x = T.MathUtils.clamp(((projected.x+1)*.5)*width,tagWidth/2+4,width-tagWidth/2-4)
        let y = ((1-projected.y)*.5)*height
        const left = x-tagWidth/2
        const right = x+tagWidth/2
        // Nearby sleds may project almost on top of each other. Stagger only the names.
        while (y >= tagHeight && placed.some((p) => left < p.right+3 && right > p.left-3 && y > p.top-3 && y-tagHeight < p.bottom+3)) y -= tagHeight+4
        if (y < tagHeight) { tag.hidden = true; continue }
        placed.push({left,right,top:y-tagHeight,bottom:y})
        tag.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -100%)`
        tag.hidden = false
        shown++
      }
      const activeIds = new Set(active.map((p) => p.id))
      for (const [id,tag] of tags.current) if (!activeIds.has(id)) tag.hidden = true

      renderer.render(scene,camera)
    }
    frame = requestAnimationFrame(animate)

    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(toastTimer)
      observer.disconnect()
      renderer.domElement.removeEventListener('webglcontextlost',contextChange)
      renderer.domElement.removeEventListener('webglcontextrestored',contextChange)
      world.dispose()
      pingBeacons.dispose()
      disposeVisual(scene)
      kit.dispose()
      art.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    }
  },[code,mapId,multiplier,round])

  const activePlayers = room.players.filter((p) => p.status !== 'left')
  const courseLength = Math.max(1, room.courseLength)
  // Only ids, slots and names matter to the DOM tags; positions are written by the render loop.
  const labelSignature = room.players.map((p) => `${p.id}:${p.slot}:${p.name}`).join('|')

  return (
    <div className={styles.stage} data-race-theme={backdrop.id}>
      <div className={styles.backdrop} aria-hidden style={{backgroundColor:`#${backdrop.sky.toString(16).padStart(6,'0')}`,backgroundImage:`url(${backdrop.image})`}} />
      <div ref={mount} className={styles.surface} data-race-canvas="true" role="img" aria-label={`바이블레이싱 ${backdrop.label} 3D 코스. 화면 바깥의 다른 선수는 순위표에서 확인할 수 있습니다.`} />
      <p ref={fallback} className={styles.fallback} role="status" hidden>이 브라우저에서는 3D 경기를 표시할 수 없어요. 순위와 진행 거리는 계속 확인할 수 있습니다.</p>
      <div ref={speedOverlay} className={styles.speedLines} aria-hidden="true" />
      <div className={styles.hudTop}>
        <div className={styles.hudBadges}>
          <span className={styles.focusBadge} data-reason={focus.reason} data-testid="race-camera-focus" role="status">{focus.label || '🏁 레이스 준비'}</span>
          {room.phase === 'racing' && cameraMode === 'auto' && <span className={styles.shotHint} data-testid="race-shot-hint">🔄 5초마다 후미 접전 샷</span>}
        </div>
        {toast && <span className={styles.leadToast} data-testid="race-lead-toast" role="status">{toast}</span>}
      </div>
      <div className={styles.miniTrack} aria-hidden="true">
        <span className={styles.miniLabel}>출발</span>
        <div className={styles.miniRail}>
          {activePlayers.map((p) => (
            <i key={p.id} className={styles.miniDot}
              data-leader={p.status === 'racing' && p.rank === 1 ? 'true' : undefined}
              data-focus={p.id === focus.focusId ? 'true' : undefined}
              style={{left:`${Math.min(100,Math.max(0,(p.s / courseLength) * 100))}%`, background:RACER_COLORS[p.slot % RACER_COLORS.length]}} />
          ))}
        </div>
        <span className={styles.miniFlag}>🏁</span>
      </div>
      <RacerLabels players={room.players} tags={tags} signature={labelSignature} />
    </div>
  )
}
