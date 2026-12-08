'use client'

import { useEffect, useRef } from 'react'
import * as T from 'three'
import { getCourse } from '@/lib/bibleRacing/course.mjs'
import type { RaceRoom } from '@/lib/bibleRacing/protocol'
import { disposeVisual, getRaceTheme, makeArtBank, makeSled, makeTrack, sceneColors, type RaceCourse, type VisualSled } from './raceSceneAssets'
import styles from './RaceScene.module.css'

type Racer = RaceRoom['players'][number]
type Snapshot = {room: RaceRoom; arrived: number}
const INTERPOLATION_BUFFER_MS = 115

function interpolated(queue: Snapshot[], frameMs: number) {
  const last = queue[queue.length - 1]
  if (!last) return []
  const stamp = last.room.serverMs + (frameMs - last.arrived) - INTERPOLATION_BUFFER_MS
  const after = queue.findIndex((sample) => sample.room.serverMs >= stamp)
  if (after < 0) return last.room.players // no extrapolation when packets are stale
  if (after === 0) return queue[0].room.players
  const p = queue[after - 1].room
  const n = queue[after].room
  const blend = T.MathUtils.clamp((stamp-p.serverMs) / Math.max(1,n.serverMs-p.serverMs),0,1)
  return n.players.map((player) => {
    const prev = p.players.find((snap) => snap.id === player.id)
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

function markSled(sled: VisualSled, racer: Racer, course: RaceCourse, now: number, delta: number) {
  const {centerAt, groundAt} = course
  sled.root.position.set(centerAt(racer.s)+racer.x,groundAt(racer.s),-racer.s)
  sled.motion.position.y = racer.height
  const angle = -Math.atan2(centerAt(racer.s+2)-centerAt(racer.s-2),4) - racer.steer*.33
  sled.motion.rotation.y = angle
  sled.motion.rotation.x = Math.atan2(groundAt(racer.s+1)-groundAt(racer.s-1),2)
  if (sled.eventId !== racer.eventId) {
    if (sled.eventId >= 0) sled.eventAt = now
    sled.eventId = racer.eventId
  }
  const elapsed = now-sled.eventAt
  const collision = elapsed < 450 && (racer.event === 'collision' || racer.event === 'fall')
  const boosted = elapsed < 830 && (racer.event === 'boost' || racer.event === 'finish' || racer.event === 'checkpoint')
  const landing = elapsed < 420 && (racer.event === 'land' || racer.event === 'jump')
  const fraction = collision ? 1-elapsed/450 : landing ? 1-elapsed/420 : boosted ? 1-elapsed/830 : 0
  const wobble = collision ? Math.sin(elapsed*.088)*fraction*.32 : 0
  sled.roll = T.MathUtils.lerp(sled.roll,-racer.steer*.19+wobble,1-Math.exp(-11*delta))
  sled.motion.rotation.z = sled.roll
  sled.avatar.material.rotation = sled.roll*.45
  sled.avatar.material.color.setRGB(1,1-fraction*(collision ? .34 : .08),1-fraction*(collision ? .37 : .15))
  sled.gunwale.emissiveIntensity = collision ? fraction*.8 : boosted ? fraction*.42 : 0
  sled.effect.material.color.set(collision ? 0xfe6745 : landing ? 0xe5fbff : 0x44e1ce)
  sled.effect.material.opacity = fraction*.74
  sled.effect.scale.setScalar(1+(1-fraction)*.9)
}

function chooseFocus(players: Racer[], roundPhase: RaceRoom['phase']) {
  const stillRacing = players.filter((p) => p.status === 'racing')
  const sorted = (stillRacing.length && roundPhase === 'racing' ? stillRacing : players).slice().sort((a,b) => a.rank - b.rank || b.s - a.s)
  const lead = sorted[0]
  const cluster = lead ? sorted.filter((p) => Math.abs(p.s-lead.s)<27) : []
  if (!lead) return {s:0,x:0,gap:0,speed:0}
  const tail = Math.min(...cluster.map((p) => p.s))
  const x = cluster.reduce((sum, p) => sum + p.x,0)/cluster.length
  return {s:lead.s-(lead.s-tail)*.28,x,gap:lead.s-tail,speed:lead.speed}
}

export default function RaceScene({ room }: {room: RaceRoom}) {
  const mount = useRef<HTMLDivElement>(null)
  const fallback = useRef<HTMLParagraphElement>(null)
  const tags = useRef(new Map<string, HTMLSpanElement>())
  const queue = useRef<Snapshot[]>([])
  const {code, round, mapId, multiplier} = room
  const backdrop = getRaceTheme(mapId)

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
    let renderer: T.WebGLRenderer
    try {
      renderer = new T.WebGLRenderer({antialias:true, alpha:true, powerPreference:'high-performance'})
    } catch {
      node.dataset.webgl = 'unavailable'
      placeholder.hidden = false
      return
    }
    const scene = new T.Scene()
    scene.fog = new T.FogExp2(theme.foregroundFog,.0063)
    const camera = new T.PerspectiveCamera(49,1,.35,700)
    renderer.setPixelRatio(Math.min(1.65, window.devicePixelRatio || 1))
    renderer.outputColorSpace = T.SRGBColorSpace
    renderer.domElement.setAttribute('aria-hidden','true')
    node.append(renderer.domElement)
    node.dataset.webgl = 'active'
    placeholder.hidden = true

    const art = makeArtBank()
    makeTrack(scene,course,theme,art)
    const players = new Map<string,VisualSled>()
    const projected = new T.Vector3()
    const look = new T.Vector3()
    const wantLook = new T.Vector3()
    const wantPosition = new T.Vector3()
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
      const racers = interpolated(queue.current,now)
      const active = racers.filter((p) => p.status !== 'left' && p.status !== 'dnf')

      for (const [id,sled] of players) {
        if (active.some((p) => p.id === id)) continue
        scene.remove(sled.root)
        disposeVisual(sled.root)
        players.delete(id)
      }
      for (const racer of active) {
        let sled = players.get(racer.id)
        if (!sled) {
          sled = makeSled(racer.slot,art)
          players.set(racer.id,sled)
          scene.add(sled.root)
        }
        if (lastRound !== current.round) {
          sled.eventId = -1
          sled.eventAt = -Infinity
        }
        markSled(sled,racer,course,now,delta)
      }

      const focus = chooseFocus(active,current.phase)
      const s = T.MathUtils.clamp(focus.s,0,course.length)
      const lookS = s+Math.min(21,course.length+7-s)
      const eyeS = s-17-focus.gap*.23
      const narrow = camera.aspect < 1.1
      wantPosition.set(centerAt(s)+focus.x*.5,groundAt(s)+15+focus.gap*.14+(narrow ? 5 : 0),-eyeS)
      wantLook.set(centerAt(lookS)+focus.x*.23,groundAt(lookS)+1.2,-lookS)
      const smooth = lastRound !== current.round ? 1 : 1-Math.exp(-5.5*delta)
      const fov = (narrow ? 53 : 47) + (reducedMotion.matches ? 0 : Math.min(7,focus.speed*.2))
      if (Math.abs(camera.fov-fov) > .03) {
        camera.fov = T.MathUtils.lerp(camera.fov,fov,smooth)
        camera.updateProjectionMatrix()
      }
      camera.position.lerp(wantPosition,smooth)
      look.lerp(wantLook,smooth)
      camera.lookAt(look)
      camera.updateMatrixWorld()
      lastRound = current.round

      const placed: {left:number; right:number; top:number; bottom:number}[] = []
      for (const [id,tag] of tags.current) {
        const sled = players.get(id)
        if (!sled) { tag.hidden = true; continue }
        projected.copy(sled.root.position)
        projected.y += sled.motion.position.y+4.42
        projected.project(camera)
        tag.hidden = projected.z <= -1 || projected.z >= 1 || Math.abs(projected.x) >= .97 || Math.abs(projected.y) >= .96
        if (!tag.hidden) {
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
        }
      }
      renderer.render(scene,camera)
    }
    frame = requestAnimationFrame(animate)

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      renderer.domElement.removeEventListener('webglcontextlost',contextChange)
      renderer.domElement.removeEventListener('webglcontextrestored',contextChange)
      disposeVisual(scene)
      art.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    }
  },[code,mapId,multiplier,round])

  return (
    <div className={styles.stage} data-race-theme={backdrop.id}>
      <div className={styles.backdrop} aria-hidden style={{backgroundColor:`#${backdrop.sky.toString(16).padStart(6,'0')}`,backgroundImage:`url(${backdrop.image})`}} />
      <div ref={mount} className={styles.surface} data-race-canvas="true" role="img" aria-label={`바이블레이싱 ${backdrop.label} 3D 코스. 화면 바깥의 다른 선수는 순위표에서 확인할 수 있습니다.`} />
      <p ref={fallback} className={styles.fallback} role="status" hidden>이 브라우저에서는 3D 경기를 표시할 수 없어요. 순위와 진행 거리는 계속 확인할 수 있습니다.</p>
      <div className={styles.labels} aria-hidden="true">
        {room.players.map((racer) => (
          <span key={racer.id} className={styles.label} hidden
            style={{borderColor:sceneColors[racer.slot % sceneColors.length]}}
            ref={(element) => { if (element) tags.current.set(racer.id,element); else tags.current.delete(racer.id) }}>
            {racer.name}
          </span>
        ))}
      </div>
    </div>
  )
}
