import {
  CanvasTexture, Color, DirectionalLight, HemisphereLight, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, NeutralToneMapping,
  PCFShadowMap, PerspectiveCamera, Plane, PlaneGeometry, Raycaster, Scene, SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
  type Texture,
} from 'three'
import type { BibleWorldCharacter } from '@/lib/bibleWorld'
import { bibleWorldRenderSize, createWorldFrameBudget } from '@/lib/bibleWorldRender'
import {
  chapelBounds, chapelScrollTapped, chapelSeat, chapelSeatHeight, chapelSeatInPew,
  type ChapelPlayer, type ChapelPoint, type ChapelProjection,
} from '@/lib/prayerChapel'
import type { SynagogueOffering } from '@/lib/synagogueOfferings'
import type { AuthoredBibleWorldAvatar, ChapelArtMode, ChapelArtStatus, ChapelReviewStats } from './chapelArtAssets'
import { createBibleWorldAvatarPool } from './bibleWorldAvatarPool'
import { createSynagogueEnvironment } from './synagogueGeometry'

export type ChapelCameraView = { yaw: number; pitch: number; zoom: number }
export type ChapelWorldActor = { id: string; player: ChapelPlayer; avatar: BibleWorldCharacter; speed: number }

const SHADOW_FLOOR_Y = 0.015

function smoothTexture<T extends Texture>(texture: T): T {
  texture.colorSpace = SRGBColorSpace
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  return texture
}

function radialMap(size: number, tones: readonly [number, string][]) {
  const square = document.createElement('canvas')
  square.width = square.height = size
  const ctx = square.getContext('2d')!
  const middle = size * 0.5
  const glow = ctx.createRadialGradient(middle, middle, 0, middle, middle, middle)
  for (const [weight, shade] of tones) glow.addColorStop(weight, shade)
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, size, size)
  return smoothTexture(new CanvasTexture(square))
}

/**
 * Live prayer space — the procedural 1st-century synagogue.
 *
 * The old chapel GLB is deliberately left on disk for rollback, but the live
 * room no longer fetches it: every wall, arch, bench, lamp and stone comes
 * from synagogueGeometry.ts (procedural geometry + CanvasTexture, 0 bytes of
 * new binary). Avatar rigs (paul-v1 / mary-pixel-v2) and their PR #26 rim-lit
 * materials are untouched: they still stream through the shared avatar pool.
 */
export function createPrayerChapelRenderer(canvas: HTMLCanvasElement, art: ChapelArtMode = 'live') {
  void art
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.toneMapping = NeutralToneMapping
  renderer.toneMappingExposure = 1.12
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  const scene = new Scene()
  scene.background = new Color('#6b5440')
  const camera = new PerspectiveCamera(46, 1, 0.22, 75)
  scene.add(new HemisphereLight('#fff4e2', '#a8855f', 1.42))
  const sun = new DirectionalLight('#ffe1b6', 2.3)
  sun.position.set(-6.8, 6.4, 2.6)
  sun.target.position.set(0.5, 0.5, -2.6)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.camera.left = sun.shadow.camera.bottom = -7.6
  sun.shadow.camera.right = sun.shadow.camera.top = 7.6
  sun.shadow.camera.near = 0.4
  sun.shadow.camera.far = 26
  sun.shadow.normalBias = 0.04
  sun.shadow.bias = -0.0002
  sun.shadow.radius = 2.4
  scene.add(sun.target)
  scene.add(sun)
  const bounce = new DirectionalLight('#ffecd4', 0.78)
  bounce.position.set(4.4, 4.8, -4.7)
  scene.add(bounce)

  const shadowPlane = new PlaneGeometry(1, 1)
  let width = 0
  let height = 0
  let dirty = true
  let disposed = false

  const synagogue = createSynagogueEnvironment({
    scene,
    maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
    onChange: () => { dirty = true },
  })
  const occluders = synagogue.occluders
  const pewVolumes = synagogue.pewVolumes

  // Soft moving contact shadow under each avatar (kept on a stationary map;
  // avatars cast their own blob instead of paying for per-frame shadow maps).
  const shadowMap = radialMap(96, [[0, '#160f0ee5'], [0.34, '#22120fba'], [0.67, '#2b140f4a'], [1, '#24150d00']])
  const shadowMaterial = new MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false })
  function shadowBlob(x: number, z: number) {
    const blob = new Mesh(shadowPlane, shadowMaterial)
    blob.position.set(x, SHADOW_FLOOR_Y, z)
    blob.rotation.x = -Math.PI / 2
    blob.renderOrder = 2
    scene.add(blob)
    return blob
  }

  const artStatus: ChapelArtStatus = 'default'
  const stats: ChapelReviewStats = { calls: 0, triangles: 0, frames: 0 }

  type ChapelMesh = { preset: BibleWorldCharacter; model: AuthoredBibleWorldAvatar; shadow: Mesh; lastSignature: string }
  const avatars = createBibleWorldAvatarPool(() => { dirty = true })
  let localCharacter: BibleWorldCharacter | undefined
  const figures = new Map<string, ChapelMesh>()
  function removeFigure(id: string, figure: ChapelMesh) {
    scene.remove(figure.model.root)
    scene.remove(figure.shadow)
    figure.model.dispose()
    figures.delete(id)
    dirty = true
  }

  const focalPoint = new Vector3()
  const idealFocal = new Vector3()
  const idealCamera = new Vector3()
  const offset = new Vector3()
  const projectedGround = new Vector3()
  const projectedTop = new Vector3()
  const normal = new Vector2()
  const floorPlane = new Plane(new Vector3(0, 1, 0), 0)
  // The scroll's tap plane sits on the reading desk top (deskTopY ≈ 1.01).
  const scrollPlane = new Plane(new Vector3(0, 1, 0), -1.02)
  const ray = new Raycaster()
  const hit = new Vector3()
  let hasCamera = false
  const budget = createWorldFrameBudget()
  let density = 1
  function fitRaster() {
    density = budget.quality
    const raster = bibleWorldRenderSize(width, height, 'chapel', density)
    if (canvas.width !== raster.width || canvas.height !== raster.height) renderer.setSize(raster.width, raster.height, false)
  }

  function cast(left: number, top: number) {
    normal.set(left / width * 2 - 1, 1 - top / height * 2)
    ray.setFromCamera(normal, camera)
  }

  return {
    artStatus: () => artStatus,
    localAvatarStatus: () => localCharacter ? avatars.status(localCharacter) : 'loading' as const,
    localAvatar: () => {
      const figure = figures.get('self')
      return figure && { preset: figure.preset, revision: figure.model.revision }
    },
    hasAvatar: (id: string) => figures.has(id),
    reviewStats: () => stats,
    setOfferings(offerings: readonly SynagogueOffering[]) {
      synagogue.setOfferings(offerings)
    },

    resize(w: number, h: number) {
      width = w
      height = h
      if (disposed || !width || !height) return false
      if (renderer.getContext().isContextLost()) throw new Error('Chapel WebGL context lost')
      camera.aspect = w / h
      const compactWide = w > h && h <= 510
      camera.fov = Math.max(compactWide ? 58 : 46, Math.min(66, 48 + (1 - camera.aspect) * 26))
      // Keep avatar nameplates above the chat dock while preserving canvas
      // coverage, the rendered FOV and the same projection for pointer rays.
      camera.setViewOffset(w, h, 0, Math.round(h * (compactWide ? 0.046 : -0.008)), w, h)
      camera.updateProjectionMatrix()
      fitRaster()
      dirty = true
    },

    render(player: ChapelPlayer, view: ChapelCameraView, actors: readonly ChapelWorldActor[], now: number, dt: number, reduce: boolean) {
      if (disposed) return false
      localCharacter = actors.find(({ id }) => id === 'self')?.avatar
      if (localCharacter) avatars.ensure(localCharacter)
      if (!width || !height) return false
      if (renderer.getContext().isContextLost()) throw new Error('Chapel WebGL context lost')
      synagogue.update(now, reduce)
      const nearAltar = Math.min(1, Math.max(0, (-player.z - 0.7) / 3.6))
      const distance = (6.85 + nearAltar * 0.55) / view.zoom
      const windowBias = -0.05 * Math.max(0, 1 - Math.abs(player.x) / 2.6)
      idealFocal.set(player.x * 0.86 + windowBias, 1.4 + 0.24 * nearAltar, player.z - 1.68)
      offset.set(Math.sin(view.yaw) * distance - windowBias * 1.25, Math.tan(view.pitch) * distance, Math.cos(view.yaw) * distance)
      if (player.praying && player.seatId === null) {
        // A shorter boom off the left shoulder separates the palms from the
        // head: aim between the kneeler and the ark, not at the floor.
        const aisle = Math.max(0, 1 - Math.abs(player.x) / 2.3)
        const angle = view.yaw - Math.max(-1, Math.min(1, (1.65 + player.x) * 1.8)) * (0.18 + 0.02 * aisle)
        const radius = (4.0 + nearAltar * 0.3) / view.zoom
        idealFocal.set(player.x * 0.91, 0.94 + nearAltar * 0.32, player.z - 0.6)
        offset.set(Math.sin(angle) * radius, Math.tan(view.pitch - 0.16) * radius, Math.cos(angle) * radius)
      } else if (player.seatId !== null) {
        // Approach a seated figure from the aisle, above the stone bench back.
        const angle = view.yaw - Math.sign(player.x) * 1.95
        const radius = 3.5 / view.zoom
        idealFocal.set(player.x, 1.04, player.z - 0.12)
        offset.set(Math.sin(angle) * radius, (Math.tan(view.pitch) + 0.12) * radius, Math.cos(angle) * radius)
      }
      idealCamera.copy(idealFocal).add(offset)
      // Keep the trailing viewpoint on the inner side of the left and right walls.
      idealCamera.x = Math.min(5.19, Math.max(-5.19, idealCamera.x))
      // A turn at the end of a bench can otherwise put the lens inside a rafter.
      idealCamera.y = Math.min(4.80, idealCamera.y)
      const easing = reduce || !hasCamera ? 1 : 1 - Math.exp(-Math.max(dt, 0) * 10)
      if (!hasCamera || idealCamera.distanceToSquared(camera.position) > 0.000006 || idealFocal.distanceToSquared(focalPoint) > 0.000006) {
        camera.position.lerp(idealCamera, easing)
        focalPoint.lerp(idealFocal, easing)
        camera.lookAt(focalPoint)
        camera.updateMatrixWorld()
        hasCamera = true
        dirty = true
      }

      // Cap rendered skins, not room occupancy or chat. Reuse the two source
      // meshes for the nearest peers, with the local avatar always first.
      const distanceToPlayer = ({ id, player: actor }: ChapelWorldActor) =>
        id === 'self' ? -Infinity : Math.hypot(actor.x - player.x, actor.z - player.z) - (figures.has(id) ? 0.65 : 0)
      const skinBudget = width < 540 ? 6 : 10
      const shown = actors.length <= skinBudget ? actors : [...actors]
        .sort((a, b) => distanceToPlayer(a) - distanceToPlayer(b) || a.id.localeCompare(b.id)).slice(0, skinBudget)
      const activeIds = new Set(shown.map((actor) => actor.id))
      for (const [id, figure] of figures) if (!activeIds.has(id)) removeFigure(id, figure)
      let moving = false
      for (const actor of shown) {
        const { player: position, avatar, speed } = actor
        let figure = figures.get(actor.id)
        if (figure && figure.preset !== avatar) {
          removeFigure(actor.id, figure)
          figure = undefined
        }
        if (!figure) {
          const model = avatars.create(avatar)
          if (!model) continue
          const shadow = shadowBlob(position.x, position.z)
          figure = { preset: avatar, model, shadow, lastSignature: '' }
          figures.set(actor.id, figure)
          scene.add(figure.model.root)
        }
        const seat = chapelSeat(position.seatId)
        const pose = seat ? 'sit' : position.praying ? 'pray' : 'stand'
        const signature = `${position.x}/${position.z}/${position.heading}/${pose}`
        if (figure.lastSignature !== signature) {
          dirty = true
          figure.lastSignature = signature
        }
        // Keep the network seat anchor unchanged; place the hips forward of
        // the bench back so the shins clear the rounded front edge.
        figure.model.root.position.set(position.x, !seat && Math.abs(position.x) < 1.04 ? 0.008 : 0, position.z - (seat ? 0.092 : 0))
        figure.shadow.visible = !seat
        figure.model.update({ heading: position.heading, pose, seatY: seat?.height ?? chapelSeatHeight, speed, time: now / 1000, delta: dt, reducedMotion: reduce })
        const yaw = figure.model.root.rotation.y
        const behind = position.praying ? 0.11 : 0
        figure.shadow.position.set(position.x - Math.sin(yaw) * behind, SHADOW_FLOOR_Y, position.z - Math.cos(yaw) * behind)
        figure.shadow.rotation.set(-Math.PI / 2, 0, yaw)
        figure.shadow.scale.set(position.praying ? 1.16 : 0.96, position.praying ? 1.89 : 0.96, 1)
        moving ||= speed > 0.07
      }
      // Keep a short pose transition / breathing / incense drift alive without
      // redrawing an idle packed synagogue at a 60 Hz render rate on a phone.
      if ((dirty || figures.size > 0) && budget.draw(now, dirty || moving, reduce)) {
        if (density !== budget.quality) fitRaster()
        renderer.render(scene, camera)
        if (renderer.getContext().isContextLost()) throw new Error('Chapel WebGL context lost during draw')
        dirty = false
        stats.calls = renderer.info.render.calls
        stats.triangles = renderer.info.render.triangles
        stats.frames++
        return renderer.info.render.calls > 0
      }
      return false
    },

    project(id: string, { x, z, seatId, praying }: ChapelPlayer): ChapelProjection {
      const actorHeight = (figures.get(id)?.model.markerHeight ?? 1.75) - (seatId !== null ? .14 : praying ? .35 : 0)
      projectedGround.set(x, 0.035, z).project(camera)
      projectedTop.set(x, actorHeight, z).project(camera)
      return { left: (projectedGround.x + 1) * width / 2, ground: (1 - projectedGround.y) * height / 2, size: Math.max(22, (projectedTop.y - projectedGround.y) * height / 2) }
    },

    projectFloor({ x, z }: ChapelPoint) {
      projectedGround.set(x, 0.017, z).project(camera)
      return { left: (projectedGround.x + 1) * width / 2, ground: (1 - projectedGround.y) * height / 2 }
    },

    seatTarget(left: number, top: number) {
      if (!width || !height || !hasCamera) return undefined
      cast(left, top)
      const first = ray.intersectObjects(occluders, false)[0]
      if (!first) return undefined
      const pew = pewVolumes.get(first.object as Mesh)
      return pew === undefined ? undefined : chapelSeatInPew(pew, first.point.x)
    },

    /** A direct tap on the open scroll, its rollers or the reading desk. */
    scrollTarget(left: number, top: number): boolean {
      if (!width || !height || !hasCamera) return false
      cast(left, top)
      if (!ray.ray.intersectPlane(scrollPlane, hit)) return false
      if (!chapelScrollTapped(hit)) return false
      const obstruction = ray.intersectObjects(occluders, false)[0]
      return !obstruction || obstruction.distance + 0.05 >= ray.ray.origin.distanceTo(hit)
    },

    floorTarget(left: number, top: number): ChapelPoint | null {
      if (!width || !height || !hasCamera) return null
      cast(left, top)
      if (!ray.ray.intersectPlane(floorPlane, hit)) return null
      if (Math.abs(hit.x) > chapelBounds.x || hit.z < chapelBounds.back || hit.z > chapelBounds.front) return null
      const obstruction = ray.intersectObjects(occluders, false)[0]
      return obstruction && obstruction.distance + 0.035 < ray.ray.origin.distanceTo(hit) ? null : { x: hit.x, z: hit.z }
    },

    dispose() {
      if (disposed) return
      disposed = true
      for (const [id, figure] of figures) removeFigure(id, figure)
      avatars.dispose()
      synagogue.dispose()
      shadowPlane.dispose()
      shadowMaterial.dispose()
      shadowMap.dispose()
      sun.shadow.dispose()
      renderer.dispose()
      if (!renderer.getContext().isContextLost()) renderer.forceContextLoss()
    },
  }
}
