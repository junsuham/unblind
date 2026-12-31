import { CanvasTexture, Mesh, MeshBasicMaterial, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Plane, PlaneGeometry, Raycaster, RingGeometry, Scene, Sphere, Vector2, Vector3, WebGLRenderer } from 'three'
import { jerusalemHeight, type JerusalemSite } from '@/lib/jerusalem'
import type { BibleWorldCharacter } from '@/lib/bibleWorld'
import { bibleWorldRenderSize, createWorldFrameBudget } from '@/lib/bibleWorldRender'
import { blocksWorldView, isWorldWalkable, WORLD_SOUTH_GATE, WORLD_VERSE_CHEST, WORLD_WALK_SPEED, WORLD_RUN_SPEED, type WorldPlayer, type WorldPoint } from '@/lib/unblindWorld'
import { VERSE_CHEST_CENTER, VERSE_CHEST_LABEL_ANCHOR, VERSE_CHEST_LID_TOP } from './verseChest'
import { createBibleWorldAvatarPool } from './bibleWorldAvatarPool'
import type { AuthoredBibleWorldAvatar } from './chapelArtAssets'
import { buildUnblindWorldScenery } from './unblindWorldScenery'
import type { FieldView } from '@/lib/bibleFieldNotes'

export type WorldView = { yaw: number; pitch: number; distance: number }

export function createUnblindWorldRenderer(canvas: HTMLCanvasElement, character: BibleWorldCharacter) {
  const webgl = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' })
  webgl.toneMapping=NeutralToneMapping
  webgl.toneMappingExposure=1.08
  webgl.shadowMap.enabled=true
  webgl.shadowMap.type=PCFShadowMap
  // The environment has one static world-space sun pass, computed once.
  // Character grounding is a separate moving soft shadow, not a re-render of the village each frame.
  webgl.shadowMap.autoUpdate=false
  webgl.shadowMap.needsUpdate=true
  const scene = new Scene()
  let changed = true
  const scenery = buildUnblindWorldScenery(scene, () => {
    changed = true
    webgl.shadowMap.needsUpdate = true
  })
  let avatar: AuthoredBibleWorldAvatar | null = null
  let disposed = false
  // The sun's depth map is static; aim the animated character's separate
  // moving shadow like the sun instead of baking a ghost at the spawn.
  const avatars = createBibleWorldAvatarPool(() => { changed = true })
  avatars.ensure(character)
  const motion = { walkSpeed: WORLD_WALK_SPEED, runSpeed: WORLD_RUN_SPEED, runThreshold: WORLD_WALK_SPEED + .35 }

  const penumbra=document.createElement('canvas')
  penumbra.width=penumbra.height=128
  const sh=penumbra.getContext('2d')!
  const fade=sh.createRadialGradient(62,63,1,63,63,62)
  fade.addColorStop(0,'rgba(49,34,27,.72)')
  fade.addColorStop(.49,'rgba(59,42,34,.34)')
  fade.addColorStop(1,'rgba(51,48,45,0)')
  sh.fillStyle=fade;sh.fillRect(0,0,128,128)
  const shadowTexture=new CanvasTexture(penumbra)
  const shadowGeometry=new PlaneGeometry(1.35,1.0)
  shadowGeometry.rotateX(-Math.PI/2)
  const shadowMaterial=new MeshBasicMaterial({map:shadowTexture,transparent:true,depthWrite:false,opacity:.84})
  const movingShade=new Mesh(shadowGeometry,shadowMaterial)
  const longShadowMaterial=shadowMaterial.clone()
  longShadowMaterial.opacity=.78
  const longShadow=new Mesh(shadowGeometry,longShadowMaterial)
  longShadow.rotation.y=.68
  longShadow.scale.set(2.03,1,.84)
  scene.add(movingShade,longShadow)

  const markerGeo = new RingGeometry(.33, .43, 16)
  markerGeo.rotateX(-Math.PI / 2)
  const markerMat = new MeshBasicMaterial({ color: '#ffe6a3', transparent: true, opacity: .91, depthWrite: false })
  const marker = new Mesh(markerGeo, markerMat)
  marker.visible = false
  scene.add(marker)

  const view = new PerspectiveCamera(58, 1, .10, 145)
  const look = new Vector3()
  const focus = new Vector3()
  const ideal = new Vector3()
  const clearance = new Vector3()
  const lerped = new Vector3()
  const projected = new Vector3()
  const hit = new Vector3()
  const up = new Vector3(0, 1, 0), normal = new Vector3()
  function alignToSlope(object: Mesh, x: number, z: number, lift: number) {
    object.position.set(x,jerusalemHeight(x,z)+lift,z)
    normal.set(jerusalemHeight(x-.18,z)-jerusalemHeight(x+.18,z),.36,
      jerusalemHeight(x,z-.18)-jerusalemHeight(x,z+.18)).normalize()
    object.quaternion.setFromUnitVectors(up, normal)
  }
  const doorPlane = new Plane(new Vector3(0, 0, 1), -(WORLD_SOUTH_GATE.z + .085))
  const ray = new Raycaster()
  const ndc = new Vector2()
  // 말씀카드함과 그 위 3D 글씨를 직접 탭했는지 판별하는 두 구체.
  const chestSphere = new Sphere(new Vector3(WORLD_VERSE_CHEST.x, jerusalemHeight(WORLD_VERSE_CHEST.x, WORLD_VERSE_CHEST.z) + .62, WORLD_VERSE_CHEST.z), .95)
  const chestLabelSphere = new Sphere(new Vector3(VERSE_CHEST_LABEL_ANCHOR.x, VERSE_CHEST_LABEL_ANCHOR.y, VERSE_CHEST_LABEL_ANCHOR.z), 1.15)
  const budget = createWorldFrameBudget()
  let width = 0, height = 0, density = 1, low = false
  // A second lens on the same scene. Don't move the player's camera or
  // allocate a second context, scene, assets or render target.
  const loupe = new PerspectiveCamera(40, 1, .06, 165)
  let lastDetail: FieldView | undefined
  function fitRaster() {
    density = low ? .74 : budget.quality
    const raster = bibleWorldRenderSize(width, height, 'world', density)
    if (canvas.width !== raster.width || canvas.height !== raster.height) webgl.setSize(raster.width, raster.height, false)
  }
  let baseFov = 58
  let initialized = false
  let animationTime = 0

  function castFromScreen(left: number, top: number) {
    ndc.set(left / width * 2 - 1, 1 - top / height * 2)
    ray.setFromCamera(ndc, view)
  }

  function hasLineOfSight(point: Vector3) {
    const gap = point.distanceTo(ray.ray.origin)
    for (let d = .3; d < gap - .28; d += .30) {
      ray.ray.at(d, lerped)
      if (blocksWorldView(lerped.x, lerped.y, lerped.z)) return false
    }
    return true
  }

  return {
    setLowQuality(enabled: boolean) {
      if (low === enabled) return
      low = enabled
      if (width && height) fitRaster()
      changed = true
    },
    inspect(detail: FieldView) {
      if (lastDetail === detail || disposed || !width || !height) return
      loupe.aspect = width / height
      loupe.fov = loupe.aspect < .8 ? 51 : 34
      loupe.position.set(...detail.from)
      loupe.lookAt(...detail.to)
      loupe.updateProjectionMatrix()
      if (avatar) avatar.root.visible = false
      movingShade.visible = longShadow.visible = marker.visible = false
      webgl.render(scene, loupe)
      lastDetail = detail
      changed = true
    },
    avatarStatus: () => avatars.status(character),
    avatarRevision: () => avatar?.revision,
    resize(w: number, h: number) {
      if (w < 1 || h < 1) return
      width = w
      height = h
      lastDetail = undefined
      view.aspect = w / h
      baseFov = view.aspect < .85 ? 61 : view.aspect > 1.35 && h > 510 ? 51 : 56
      view.fov = baseFov
      view.setViewOffset(w,h,0,w>h && h<=510 ? Math.round(h*.035) : 0,w,h)
      view.updateProjectionMatrix()
      fitRaster()
      changed = true
    },

    render(player: WorldPlayer, orientation: WorldView, target: WorldPoint | null, now: number, dt: number, reducedMotion: boolean, visit?: JerusalemSite['id']) {
      lastDetail = undefined
      if (disposed || !width || !height) return false
      // Don't queue an invisible village + shadow pass ahead of model
      // decoding while the entry overlay is still hiding the canvas.
      if (!avatar && avatars.status(character) !== 'ready') return false
      const dx = Math.sin(orientation.yaw), dz = Math.cos(orientation.yaw)
      const ground = jerusalemHeight(player.x, player.z)
      const pivotY = ground + 1.30
      const courtyardBlend=Math.min(1,Math.max(0,(player.z+16.8)/12))
      const distance = orientation.distance * Math.cos(orientation.pitch) * (1 + .045 * courtyardBlend)
      // Look up toward the Royal Stoa or the upper room, down toward the pools.
      const bias = visit === 'upper' ? 2.55 : visit === 'temple' ? 1.3 : visit === 'garden' ? -.68 :
        visit === 'golgotha' ? .36 : visit === 'bethesda' || visit === 'siloam' ? -.55 : visit === 'tomb' ? -.45 : 0
      // At portrait zoom pivot toward the body, not the street beyond the actor.
      // This keeps the face near eye level without enlarging it through a wide lens.
      const portrait = Math.max(0, Math.min(1, (3.95 - orientation.distance) / 1.35))
      const slopeAhead = jerusalemHeight(player.x - dx*2, player.z - dz*2) - ground
      const aimHeight = pivotY + (width/height<.85?.32:.16)*courtyardBlend + bias + slopeAhead*.48
      focus.set(player.x - dx * 2.0, aimHeight, player.z - dz * 2.0)
      ideal.set(player.x + dx * distance, pivotY + orientation.distance * Math.sin(orientation.pitch), player.z + dz * distance)
      clearance.set(player.x, pivotY, player.z)
      if (portrait > 0) {
        focus.lerp(clearance, portrait)
        focus.y -= portrait * .28
        ideal.y -= portrait * .21
      }
      if (visit === 'upper') {
        // A brief architectural detail view into one of the open bays.
        ideal.set(-10.36,5.53,19.58)
        focus.set(-10.48,5.07,17.06)
      }
      const steps = visit === 'upper' ? 0 : Math.ceil(distance / .18)
      let cameraHit = false
      for (let i = 1; i <= steps; i++) {
        lerped.copy(clearance).lerp(ideal, i / steps)
        if (!blocksWorldView(lerped.x, lerped.y, lerped.z, .29)) continue
        const fraction = (i - 1) / steps
        ideal.lerp(clearance, 1 - fraction)
        // Backing up to a wall should not put the camera inside the head.
        // Lower the look-ahead point as the boom retracts to keep feet in view.
        const tight = Math.max(0, 1 - fraction * distance / 2.6)
        ideal.y += tight * 1.63
        focus.lerp(clearance, tight * .86)
        focus.y -= tight * .39
        cameraHit = true
        break
      }
      const firstFrame = !initialized
      const direction = ideal.distanceToSquared(view.position) > .00035 || focus.distanceToSquared(look) > .00035
      if (!initialized || direction) {
        const smooth = !initialized || reducedMotion || cameraHit ? 1 : 1 - Math.exp(-Math.max(dt, 0) * 10)
        view.position.lerp(ideal, smooth)
        look.lerp(focus, smooth)
        view.lookAt(look)
        view.updateMatrixWorld()
        initialized = true
        changed = true
      }
      // When the precinct wall forces a close camera at the exit, widen the lens
      // to keep the player's boots and the path visible instead of filling the screen.
      const actualDistance = Math.hypot(view.position.x - player.x, view.position.z - player.z)
      const compensation = visit === 'upper' ? 1 : Math.pow(Math.max(1, distance / Math.max(.8, actualDistance)), .63)
      const targetFov = Math.min(baseFov + 30, 2 * Math.atan(Math.tan(baseFov * Math.PI / 360) * compensation) * 180 / Math.PI)
      if (Math.abs(targetFov - view.fov) > .05) {
        const blend = firstFrame || reducedMotion || (cameraHit && targetFov > view.fov) ? 1 : 1 - Math.exp(-dt * 10)
        view.fov += (targetFov - view.fov) * blend
        view.updateProjectionMatrix()
        changed = true
      }

      if (!avatar) {
        avatar = avatars.create(character, motion)
        if (avatar) {
          avatar.root.traverse(part => { if (part instanceof Mesh) part.receiveShadow = true })
          scene.add(avatar.root)
        }
      }
      animationTime += dt
      movingShade.visible = longShadow.visible = Boolean(avatar)
      alignToSlope(movingShade, player.x+.025,player.z-.02,.035)
      alignToSlope(longShadow,player.x+.72,player.z-.58,.037)
      longShadow.rotateY(.68)
      marker.visible = Boolean(target)
      if (target) {
        alignToSlope(marker,target.x,target.z,.075)
        markerMat.opacity = reducedMotion ? .85 : .68 + .22 * Math.sin(now * .006)
      }
      if (budget.draw(now, player.speed > .06 || changed, reducedMotion)) {
        if (density !== (low ? .74 : budget.quality)) fitRaster()
        if (avatar) {
          // Architectural close-ups move the lens beyond the visitor. Don't leave
          // a disembodied head above the reading panel on narrow screens.
          avatar.root.visible = visit !== 'upper' && visit !== 'temple'
          movingShade.visible = longShadow.visible = avatar.root.visible
          avatar.root.position.set(player.x, ground, player.z)
          avatar.update({ heading: player.heading, pose: visit === 'garden' ? 'pray' : 'stand', speed: player.speed, time: now / 1000, delta: animationTime, reducedMotion })
        }
        animationTime = 0
        scenery.animate(now/1000,reducedMotion,visit,view.position.x,view.position.z)
        webgl.render(scene, view)
        if (webgl.getContext().isContextLost()) return false
        changed = false
        return true
      }
      return false
    },

    floorTarget(left: number, top: number): WorldPoint | null {
      if (!initialized) return null
      castFromScreen(left, top)
      // Find the first terrain crossing, including uphill taps above the horizon.
      let high = .24
      for (; high < 100; high += .24) {
        ray.ray.at(high, hit)
        if (hit.y <= jerusalemHeight(hit.x, hit.z)) break
      }
      if (high >= 100) return null
      let low = high - .24
      for (let i = 0; i < 9; i++) {
        const mid = (low + high) * .5
        ray.ray.at(mid, hit)
        if (hit.y <= jerusalemHeight(hit.x,hit.z)) high = mid
        else low = mid
      }
      const point = { x: hit.x, z: hit.z }
      return isWorldWalkable(point) && hasLineOfSight(hit) ? point : null
    },

    isVerseChestTarget(left: number, top: number) {
      if (!initialized) return false
      castFromScreen(left, top)
      return Boolean(ray.ray.intersectSphere(chestSphere, hit) || ray.ray.intersectSphere(chestLabelSphere, hit))
    },

    /** 검증용: 말씀카드함과 그 위 3D 글씨를 현재 카메라로 2D 투영한 화면 좌표(CSS px). */
    verseChestScreen() {
      if (!initialized) return null
      const screenOf = (x: number, y: number, z: number) => {
        projected.set(x, y, z).project(view)
        return { x: (projected.x + 1) * width / 2, y: (1 - projected.y) * height / 2 }
      }
      const anchor = VERSE_CHEST_LABEL_ANCHOR
      const chest = screenOf(VERSE_CHEST_CENTER.x, VERSE_CHEST_CENTER.y, VERSE_CHEST_CENTER.z)
      const label = screenOf(anchor.x, anchor.y, anchor.z)
      const labelTop = screenOf(anchor.x, anchor.y + anchor.height / 2, anchor.z)
      const labelBottom = screenOf(anchor.x, anchor.y - anchor.height / 2, anchor.z)
      const lidTop = screenOf(VERSE_CHEST_CENTER.x, VERSE_CHEST_LID_TOP, VERSE_CHEST_CENTER.z)
      const r = (value: number) => Math.round(value * 10) / 10
      return {
        width, height,
        chest: { x: r(chest.x), y: r(chest.y) },
        label: { x: r(label.x), y: r(label.y) },
        labelTopY: r(labelTop.y), labelBottomY: r(labelBottom.y), lidTopY: r(lidTop.y),
      }
    },

    isDoorTarget(left: number, top: number) {
      if (!initialized) return false
      castFromScreen(left, top)
      if (ray.ray.direction.z >= -.01 || !ray.ray.intersectPlane(doorPlane, hit)) return false
      const y = hit.y - scenery.floorY
      return y >= .10 && y <= 2.95 && Math.abs(hit.x - WORLD_SOUTH_GATE.x) <= (y > 2.50 ? .77 : 1.05) && hasLineOfSight(hit)
    },

    nameplate(point: WorldPoint) {
      if (!avatar) return null
      projected.set(point.x, jerusalemHeight(point.x, point.z) + avatar.markerHeight - .065, point.z).project(view)
      if (projected.z < -1 || projected.z > 1) return null
      return { left: (projected.x + 1) * width / 2, top: (1 - projected.y) * height / 2 }
    },

    dispose() {
      if (disposed) return
      disposed = true
      avatar?.dispose()
      avatars.dispose()
      scenery.dispose()
      markerGeo.dispose()
      markerMat.dispose()
      shadowTexture.dispose()
      shadowMaterial.dispose()
      longShadowMaterial.dispose()
      shadowGeometry.dispose()
      webgl.dispose()
      if (!canvas.isConnected && !webgl.getContext().isContextLost()) webgl.forceContextLoss()
    },
  }
}
