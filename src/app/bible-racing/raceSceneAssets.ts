import * as T from 'three'
import type { getCourse } from '@/lib/bibleRacing/course.mjs'
import { RACER_COLORS } from '@/lib/bibleRacing/protocol'

// Only the visual theme uses these values. Replacing artwork has no effect on the race rules.
export const avatarNames = ['david', 'esther', 'joseph', 'ruth', 'moses', 'deborah', 'john', 'mary'] as const
export const sceneColors = RACER_COLORS

const ART = '/racing/v1'
const themes = {
  ararat: {
    label: '아라랏 산', sky: 0x9bb7ce, foregroundFog: 0xaac6df, sun: 0xfff3da,
    lane: [0xc3dbec, 0xb9d2e4, 0xadd0e2, 0xcfe4f1], side: [0x657e9d, 0x738da9, 0x8ba9c2, 0x7a93af],
    edge: [0x427a9d, 0x5c9db5, 0x6babc4], hills: [0x657d97, 0x708da4, 0x829eb6],
    stems: 0x3b5b65, crown: 0xcfe3ee, decoration: 'pine',
  },
  sinai: {
    label: '시내산', sky: 0xf1ba88, foregroundFog: 0xd2a37c, sun: 0xffd79a,
    lane: [0xe8b57e, 0xdfaa76, 0xf0c188, 0xd6a06c], side: [0x8f5f52, 0xa76a53, 0xbe8564, 0x85554c],
    edge: [0x8f5844, 0xba7e51, 0xd49662], hills: [0x976350, 0x915c4f, 0xa77558],
    stems: 0x804d3d, crown: 0xb47755, decoration: 'crag',
  },
  'red-sea': {
    label: '홍해 길', sky: 0x79c7cf, foregroundFog: 0x86c9c8, sun: 0xfff6d8,
    lane: [0xf0cf9f, 0xe8c08f, 0xf5d9a8, 0xdfb887], side: [0x337c95, 0x29728c, 0x50a7aa, 0x399b9f],
    edge: [0x166077, 0x4db4b7, 0x82d9d6], hills: [0x3e95a8, 0x469aa8, 0x4ca0ac],
    stems: 0x398c9c, crown: 0x74c6ca, decoration: 'water',
  },
  galilee: {
    label: '갈릴리 호숫가', sky: 0xa8cdbc, foregroundFog: 0xb6c598, sun: 0xfff3c8,
    lane: [0xe0c888, 0xdabd7e, 0xe9d197, 0xd4bf83], side: [0x59805d, 0x6e9161, 0x82975f, 0x789b6f],
    edge: [0x52764f, 0x679265, 0x8aaa73], hills: [0x64895f, 0x779b71, 0x96a576],
    stems: 0x56553b, crown: 0x5e854d, decoration: 'olive',
  },
} as const

type Theme = (typeof themes)[keyof typeof themes]
export type RaceCourse = ReturnType<typeof getCourse>
type Updater = (now: number) => void
export type RaceWorld = { update: (now: number) => void; dispose: () => void }

export function getRaceTheme(input: string | undefined) {
  const id = input && Object.hasOwn(themes, input) ? input as keyof typeof themes : 'ararat'
  return { ...themes[id], id, image: `${ART}/maps/${id}.webp` }
}

const palette = { checkpoint:0xf7b653, boost:0x127e81, jump:0x64b8e4, finish:0xf1693e }

type Surface = (s: number, across: number) => [number, number, number]

function ribbon(name: string, s0: number, s1: number, segments: number, crossSections: number, point: Surface, colors: readonly number[], options: { opacity?: number; depthWrite?: boolean } = {}) {
  const positions = []
  const shades = []
  const pointAt = (i: number, j: number) => point(s0 + (s1 - s0) * i / segments, j / crossSections)
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < crossSections; j++) {
      for (const triangle of [[pointAt(i,j), pointAt(i,j + 1), pointAt(i + 1,j)], [pointAt(i,j + 1), pointAt(i + 1,j + 1), pointAt(i + 1,j)]]) {
        const color = new T.Color(colors[(Math.floor(i / 3) + j * 7) % colors.length])
        for (const p of triangle) {
          positions.push(...p)
          shades.push(color.r,color.g,color.b)
        }
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(shades,3))
  geometry.computeVertexNormals()
  const material = new T.MeshLambertMaterial({
    vertexColors: true, side: T.DoubleSide,
    transparent: options.opacity != null, opacity: options.opacity ?? 1,
    depthWrite: options.depthWrite ?? true,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.name = name
  return mesh
}

const at = (course: RaceCourse, s: number, x: number, height = 0) => new T.Vector3(course.centerAt(s) + x, course.groundAt(s) + height, -s)
const seeded = (i: number) => { const n = Math.sin(i * 738.13 + 29.67) * 57393.175; return n - Math.floor(n) }

function slopeDeck(scene: T.Scene, course: RaceCourse, theme: Theme) {
  const {centerAt, groundAt, halfWidthAt} = course
  const tail = course.length + 42
  scene.add(ribbon('sled-run', -18,tail,Math.ceil(tail / 3),8,(s,u) => [centerAt(s) + (2*u-1)*halfWidthAt(s),groundAt(s),-s],theme.lane))

  for (const side of [-1,1]) {
    scene.add(ribbon(`cliff-${side}`, -35,tail+22,Math.ceil(tail / 5),5,(s,u) => {
      const wobble = (Math.sin(s * .053 + side) * 2.0 + Math.sin(s * .124) * .55) * u
      return [centerAt(s) + side * (halfWidthAt(s) + u*76), groundAt(s) - 40*Math.min(1,u*2.1) + wobble, -s]
    },theme.side))
    scene.add(ribbon(`racing-lip-${side}`, -18,tail,Math.ceil(tail / 4),1,(s,u) => [centerAt(s) + side*(halfWidthAt(s)-u*.65),groundAt(s)+.035,-s],theme.edge))
  }
}

function landscapes(scene: T.Scene, course: RaceCourse, theme: Theme) {
  const matrix = new T.Object3D()
  const chunk = new T.DodecahedronGeometry(1,0)
  const ridgeCount = Math.ceil(course.length/29)+4
  const ridges = new T.InstancedMesh(chunk,new T.MeshLambertMaterial(),ridgeCount)
  for (let i=0; i<ridgeCount; ++i) {
    const s = i*29 - 16
    const side = i%2 ? -1 : 1
    const isWater = theme.decoration === 'water'
    // Low geometry connects the track to the panorama without obscuring its landmarks.
    matrix.position.copy(at(course,s,side*(105+seeded(i+14)*108),-39 + seeded(i+7)*7))
    matrix.scale.set(23+seeded(i+2)*32,(isWater ? 6 : 8)+seeded(i+12)*(isWater ? 7 : 12),24+seeded(i+13)*37)
    matrix.rotation.set(.1*seeded(i+16),i*.47,0)
    matrix.updateMatrix()
    ridges.setMatrixAt(i,matrix.matrix)
    ridges.setColorAt(i,new T.Color(theme.hills[i%theme.hills.length]))
  }
  ridges.instanceColor!.needsUpdate = true
  ridges.name = 'mountain-silhouettes'
  scene.add(ridges)

  // The decorative banks never introduce new opportunities to collide.
  const vegetation = Math.ceil(course.length/5.2)+5
  const isPine = theme.decoration === 'pine'
  const isOlive = theme.decoration === 'olive'
  const isWater = theme.decoration === 'water'
  const stems = isPine ? new T.ConeGeometry(1,1,5) : isOlive ? new T.CylinderGeometry(.21,.42,1,4) : new T.DodecahedronGeometry(.72,0)
  const crowns = isPine ? new T.ConeGeometry(1,1,5) : new T.IcosahedronGeometry(1,0)
  const branches = new T.InstancedMesh(stems,new T.MeshLambertMaterial({color:theme.stems}),vegetation)
  const caps = new T.InstancedMesh(crowns,new T.MeshLambertMaterial({color:theme.crown}),vegetation)
  for (let i=0; i<vegetation; ++i) {
    const s = i*5.2 - 18 + seeded(i+3)*4
    const side = i%2 ? -1 : 1
    const extra = 5+seeded(i+18)*33
    const size = 2.8+seeded(i+17)*6.2
    matrix.position.copy(at(course,s,side*(course.halfWidthAt(s)+extra),-Math.min(40,extra*40*2.1/76)+size*.24))
    matrix.scale.set(size*(isWater ? .51 : .35),size*(isWater ? .69 : 1),size*.35)
    matrix.rotation.set(0,i*.59,0)
    matrix.updateMatrix()
    branches.setMatrixAt(i,matrix.matrix)
    matrix.position.y += size*(isOlive ? .55 : .15)
    if (isOlive) matrix.scale.set(size*.45,size*.27,size*.44)
    else matrix.scale.multiplyScalar(.76)
    matrix.updateMatrix()
    caps.setMatrixAt(i,matrix.matrix)
  }
  branches.name = 'themed-bank-shapes'
  caps.name = 'themed-bank-details'
  scene.add(branches,caps)
}

function canvasTexture(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (ctx) paint(ctx)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.magFilter = T.NearestFilter
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  return texture
}

function checkerTexture() {
  return canvasTexture(64, 16, (ctx) => {
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 8; col++) {
        ctx.fillStyle = (row + col) % 2 === 0 ? '#10151b' : '#f7fbfd'
        ctx.fillRect(col * 8, row * 8, 8, 8)
      }
    }
  })
}

function gate(scene: T.Scene, course: RaceCourse, s: number, kind: 'start' | 'checkpoint' | 'finish', updaters: Updater[], textures: T.Texture[]) {
  const {centerAt, groundAt, halfWidthAt} = course
  const wide = halfWidthAt(s) - .25
  const accent = kind === 'finish' ? palette.finish : kind === 'start' ? 0x38afd5 : palette.checkpoint
  const dark = new T.MeshLambertMaterial({color:0x3d5369})
  const bright = new T.MeshLambertMaterial({color:accent, emissive:accent, emissiveIntensity:.3})
  const white = new T.MeshLambertMaterial({color:0xfafdfb})
  const height = kind === 'checkpoint' ? 6.2 : 8.0
  const postGeom = new T.BoxGeometry(.8,height,.9)
  const postTrim = new T.BoxGeometry(1.1,.35,1.2)

  let crossBar: T.Mesh
  if (kind === 'checkpoint') {
    crossBar = new T.Mesh(new T.BoxGeometry(2*wide + .85,.9,.76),bright)
  } else {
    const checker = checkerTexture()
    checker.repeat.set(Math.max(4, Math.round(wide / 2.2)), 1)
    textures.push(checker)
    const banner = new T.MeshLambertMaterial({map: checker})
    crossBar = new T.Mesh(new T.BoxGeometry(2*wide + .85,1.15,.76),banner)
  }
  crossBar.position.copy(at(course,s,0,height))
  scene.add(crossBar)

  for (const side of [-1,1]) {
    const pole = new T.Mesh(postGeom,dark)
    pole.position.copy(at(course,s,side*wide,height/2))
    scene.add(pole)
    for (let h=1; h<height; h+=1.9) {
      const marker = new T.Mesh(postTrim,h%2>1.3 ? bright : white)
      marker.position.copy(at(course,s,side*wide,h))
      scene.add(marker)
    }
    if (kind === 'checkpoint') {
      // Emissive gold halo beside the arch posts.
      const halo = new T.Mesh(new T.BoxGeometry(.2,height*.86,.2),new T.MeshBasicMaterial({color:0xffe9a6}))
      halo.position.copy(at(course,s,side*(wide-.55),height*.52))
      scene.add(halo)
    } else {
      // Waving race flags on the start and finish posts.
      const flagMat = new T.MeshBasicMaterial({color: side < 0 ? accent : 0xffd45e, side: T.DoubleSide})
      const flag = new T.Mesh(new T.PlaneGeometry(1.7,.95,4,1),flagMat)
      flag.position.copy(at(course,s,side*(wide+.95),height+.6))
      flag.rotation.y = side * .2
      scene.add(flag)
      updaters.push((now) => {
        const t = now * .001
        flag.rotation.y = side * .2 + Math.sin(t * 3.4 + side) * .38
        flag.rotation.z = Math.sin(t * 2.6 + side * 2) * .12
      })
    }
  }

  if (kind === 'checkpoint') {
    // Golden arch and a glowing ring on the road surface.
    const arch = new T.Mesh(new T.TorusGeometry(wide - .4, .2, 8, 44, Math.PI), new T.MeshBasicMaterial({color:0xffd36a}))
    arch.position.copy(at(course,s,0,.35))
    scene.add(arch)
    const ring = new T.Mesh(new T.RingGeometry(wide*.52,wide*.6,44), new T.MeshBasicMaterial({color:0xffe9a8,transparent:true,opacity:.5,side:T.DoubleSide,depthWrite:false}))
    ring.rotation.x = -Math.PI/2
    ring.position.copy(at(course,s,0,.09))
    scene.add(ring)
  } else {
    // Light pillars for start/finish landmarks.
    for (const side of [-1,1]) {
      const pillarMat = new T.MeshBasicMaterial({color: kind === 'finish' ? 0xffd38a : 0x9fe9ff, transparent:true, opacity:.4, depthWrite:false})
      const pillar = new T.Mesh(new T.CylinderGeometry(.32,.32,18,8,1,true),pillarMat)
      pillar.position.copy(at(course,s,side*(wide+.9),9))
      scene.add(pillar)
      updaters.push((now) => { pillarMat.opacity = .28 + .16 * (0.5 + 0.5 * Math.sin(now * .003 + side)) })
    }
  }
  const deck = ribbon(`gate-${kind}`,s-.86,s+.86,2,16,(d,u) => [centerAt(d)+(2*u-1)*(halfWidthAt(d)-.1),groundAt(d)+.06,-d],[accent,0xe9f7fa]);
  scene.add(deck)
}

function chevronGeometry(width: number) {
  const w = width * .34
  const depth = .55
  const stroke = .34
  const geometry = new T.BufferGeometry()
  const a = [-w, 0, depth]
  const b = [0, 0, -depth]
  const c = [w, 0, depth]
  const b2 = [0, 0, -depth + stroke]
  const a2 = [-w, 0, depth + stroke]
  const c2 = [w, 0, depth + stroke]
  const positions = [
    ...a, ...b, ...b2, ...a, ...b2, ...a2,
    ...c, ...b, ...b2, ...c, ...b2, ...c2,
  ]
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  return geometry
}

function makeParticles(scene: T.Scene, course: RaceCourse, count: number, material: T.PointsMaterial, setup: (i: number) => { s: number; offset: number; height: number; seed: number }, move: (base: { s: number; offset: number; height: number; seed: number }, t: number, course: RaceCourse) => [number, number, number]) {
  const bases = Array.from({length: count}, (_, i) => setup(i))
  const positions = new Float32Array(count * 3)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(positions, 3))
  const points = new T.Points(geometry, material)
  points.frustumCulled = false
  const write = (now: number) => {
    const t = now / 1000
    for (let i = 0; i < count; i++) {
      const [x, y, z] = move(bases[i], t, course)
      positions[i * 3] = x
      positions[i * 3 + 1] = y
      positions[i * 3 + 2] = z
    }
    geometry.attributes.position.needsUpdate = true
  }
  write(0)
  scene.add(points)
  return write
}

function themeScenery(scene: T.Scene, course: RaceCourse, theme: Theme, updaters: Updater[], low: boolean) {
  const matrix = new T.Object3D()
  const decoration = theme.decoration
  const density = low ? .55 : 1
  const particles = (count: number) => Math.max(60, Math.round(count * density))

  // Warm sun disc low in the sky behind the course.
  const sunDisc = new T.Mesh(new T.SphereGeometry(10, 18, 12), new T.MeshBasicMaterial({color: theme.sun, fog: false}))
  sunDisc.position.set(course.centerAt(140) - 128, course.groundAt(140) + 92, -260)
  sunDisc.name = 'sun-disc'
  scene.add(sunDisc)

  if (decoration === 'pine') {
    // Snow-laden pines further up the banks.
    const count = Math.round((Math.ceil(course.length / 7.5) + 4) * (low ? .7 : 1))
    const trunkGeo = new T.ConeGeometry(1, 1, 6)
    const crownGeo = new T.ConeGeometry(1, 1, 6)
    const snowGeo = new T.ConeGeometry(1, 1, 6)
    const trunks = new T.InstancedMesh(trunkGeo, new T.MeshLambertMaterial({color:0x4f6b78}), count)
    const crowns = new T.InstancedMesh(crownGeo, new T.MeshLambertMaterial({color:0x547f94}), count)
    const snows = new T.InstancedMesh(snowGeo, new T.MeshLambertMaterial({color:0xf3fbff, emissive:0xbfe3f5, emissiveIntensity:.25}), count)
    for (let i = 0; i < count; i++) {
      const s = i * 7.5 - 12 + seeded(i + 41) * 4
      const side = i % 2 ? -1 : 1
      const extra = 30 + seeded(i + 53) * 48
      const size = 5 + seeded(i + 67) * 6.5
      const base = at(course, s, side * (course.halfWidthAt(s) + extra), -Math.min(38, extra * .52) + size * .3)
      matrix.position.copy(base)
      matrix.rotation.set(0, i * .7, 0)
      matrix.scale.set(size * .16, size * .5, size * .16)
      matrix.updateMatrix(); trunks.setMatrixAt(i, matrix.matrix)
      matrix.position.copy(base); matrix.position.y += size * .3
      matrix.scale.set(size * .42, size * .95, size * .42)
      matrix.updateMatrix(); crowns.setMatrixAt(i, matrix.matrix)
      matrix.position.copy(base); matrix.position.y += size * .78
      matrix.scale.set(size * .3, size * .55, size * .3)
      matrix.updateMatrix(); snows.setMatrixAt(i, matrix.matrix)
    }
    trunks.name = 'ararat-pine-trunks'; crowns.name = 'ararat-pine-crowns'; snows.name = 'ararat-pine-snow'
    scene.add(trunks, crowns, snows)

    const snow = makeParticles(scene, course, particles(520), new T.PointsMaterial({color:0xffffff, size:.5, transparent:true, opacity:.85, depthWrite:false}), (i) => ({
      s: seeded(i + 1) * course.length, offset: (seeded(i + 2) - .5) * 110, height: seeded(i + 3) * 20, seed: seeded(i + 4),
    }), (base, t, c) => {
      const drop = (t * 1.7 + base.seed * 20) % 20
      return [c.centerAt(base.s) + base.offset + Math.sin(t * .6 + base.seed * 12) * 1.6, c.groundAt(base.s) + 20 - drop, -base.s]
    })
    updaters.push(snow)
  } else if (decoration === 'crag') {
    // Sandstone pillars with warm torch embers.
    const count = Math.round((Math.ceil(course.length / 8.5) + 4) * (low ? .7 : 1))
    const pillarGeo = new T.CylinderGeometry(1, 1.32, 1, 6)
    const pillars = new T.InstancedMesh(pillarGeo, new T.MeshLambertMaterial(), count)
    const emberGeo = new T.OctahedronGeometry(.34, 0)
    const embers = new T.InstancedMesh(emberGeo, new T.MeshBasicMaterial({color:0xffb347}), Math.ceil(count / 2))
    let ember = 0
    for (let i = 0; i < count; i++) {
      const s = i * 8.5 - 12 + seeded(i + 71) * 3
      const side = i % 2 ? -1 : 1
      const extra = 9 + seeded(i + 83) * 30
      const radius = 1.6 + seeded(i + 97) * 2.6
      const tall = 7 + seeded(i + 101) * 9
      const base = at(course, s, side * (course.halfWidthAt(s) + extra), -Math.min(30, extra * .78) + tall / 2)
      matrix.position.copy(base)
      matrix.rotation.set(0, i * .9, 0)
      matrix.scale.set(radius, tall, radius)
      matrix.updateMatrix(); pillars.setMatrixAt(i, matrix.matrix)
      pillars.setColorAt(i, new T.Color(theme.hills[i % theme.hills.length]))
      if (i % 2 === 0 && ember < embers.count) {
        matrix.position.set(base.x, base.y + tall / 2 + .4, base.z)
        matrix.scale.setScalar(1)
        matrix.updateMatrix(); embers.setMatrixAt(ember++, matrix.matrix)
      }
    }
    pillars.instanceColor!.needsUpdate = true
    pillars.name = 'sinai-sandstone-pillars'; embers.name = 'sinai-torches'
    scene.add(pillars, embers)

    const dust = makeParticles(scene, course, particles(420), new T.PointsMaterial({color:0xffdcab, size:.42, transparent:true, opacity:.5, depthWrite:false}), (i) => ({
      s: seeded(i + 11) * course.length, offset: (seeded(i + 12) - .5) * 86, height: 1 + seeded(i + 13) * 9, seed: seeded(i + 14),
    }), (base, t, c) => {
      const drift = ((t * 2.4 + base.seed * 30) % 30) - 15
      return [c.centerAt(base.s) + base.offset + drift, c.groundAt(base.s) + base.height + Math.sin(t + base.seed * 7) * .4, -base.s]
    })
    updaters.push(dust)
  } else if (decoration === 'water') {
    // Parted Red Sea walls on both sides of the exposed seabed road.
    const tail = course.length + 42
    for (const side of [-1, 1]) {
      const wall = ribbon(`red-sea-wall-${side}`, -18, tail, Math.ceil(tail / 3), 6, (s, u) => {
        const hw = course.halfWidthAt(s)
        const swell = Math.sin(s * .19 + u * 2.2 + side) * .9 * u
        return [course.centerAt(s) + side * (hw + 1.7 + u * 5.4 + swell), course.groundAt(s) - 1.4 + u * 17.5, -s]
      }, [0x1b7f9d, 0x2ea9bd, 0x63d5da, 0x1f96b2, 0x3cbcc6], { opacity: .8 })
      wall.name = `red-sea-water-${side}`
      scene.add(wall)

      const crest = ribbon(`red-sea-foam-${side}`, -18, tail, Math.ceil(tail / 3), 1, (s, u) => {
        const hw = course.halfWidthAt(s)
        const swell = Math.sin(s * .19 + 2.2 + side) * .9
        return [course.centerAt(s) + side * (hw + 7.4 + swell + u * .7), course.groundAt(s) + 16.4, -s]
      }, [0xf4ffff, 0xd6f7fa, 0xffffff], { opacity: .85, depthWrite: false })
      crest.name = `red-sea-foam-${side}`
      scene.add(crest)
      updaters.push((now) => { crest.position.y = Math.sin(now * .0019 + side * 1.3) * .5 })
    }
    const spray = makeParticles(scene, course, particles(360), new T.PointsMaterial({color:0xe9ffff, size:.58, transparent:true, opacity:.78, depthWrite:false}), (i) => ({
      s: seeded(i + 21) * course.length, offset: seeded(i + 22) * 3.4, height: seeded(i + 23) * 14, seed: seeded(i + 24),
    }), (base, t, c) => {
      const side = base.seed > .5 ? 1 : -1
      const hw = c.halfWidthAt(base.s)
      const rise = (t * 3.2 + base.offset * 4) % 14
      return [c.centerAt(base.s) + side * (hw + 2.2 + base.offset + Math.sin(t * 1.3 + base.seed * 14) * .7), c.groundAt(base.s) + 3 + rise, -base.s]
    })
    updaters.push(spray)
  } else {
    // Galilee: still lake water beyond the grass banks, reeds and soft mist.
    const tail = course.length + 42
    for (const side of [-1, 1]) {
      const lake = ribbon(`galilee-lake-${side}`, -18, tail, Math.ceil(tail / 5), 2, (s, u) => [
        course.centerAt(s) + side * (course.halfWidthAt(s) + 26 + u * 54), course.groundAt(s) - 7, -s,
      ], [0x5da4bd, 0x74bdd2, 0x8fd2df], { opacity: .86 })
      lake.name = `galilee-lake-water-${side}`
      scene.add(lake)
    }
    const count = Math.round((Math.ceil(course.length / 2.1) + 8) * (low ? .5 : 1))
    const reedGeo = new T.ConeGeometry(.09, 1, 4)
    const reeds = new T.InstancedMesh(reedGeo, new T.MeshLambertMaterial({color:0x7c9c50}), count)
    for (let i = 0; i < count; i++) {
      const s = i * 2.1 - 12 + seeded(i + 131) * 1.4
      const side = i % 2 ? -1 : 1
      const extra = 3.6 + seeded(i + 141) * 7.5
      const tall = 1.3 + seeded(i + 151) * 1.5
      matrix.position.copy(at(course, s, side * (course.halfWidthAt(s) + extra), tall / 2))
      matrix.rotation.set(0, 0, side * .06)
      matrix.scale.set(1, tall, 1)
      matrix.updateMatrix(); reeds.setMatrixAt(i, matrix.matrix)
    }
    reeds.name = 'galilee-reeds'
    scene.add(reeds)

    const mist = makeParticles(scene, course, particles(260), new T.PointsMaterial({color:0xffffff, size:2.4, transparent:true, opacity:.2, depthWrite:false}), (i) => ({
      s: seeded(i + 31) * course.length, offset: (seeded(i + 32) - .5) * 100, height: 2 + seeded(i + 33) * 5, seed: seeded(i + 34),
    }), (base, t, c) => [
      c.centerAt(base.s) + base.offset + Math.sin(t * .22 + base.seed * 8) * 3.5, c.groundAt(base.s) + base.height + Math.sin(t * .5 + base.seed * 9) * .7, -base.s,
    ])
    updaters.push(mist)
  }
}

function markers(scene: T.Scene, course: RaceCourse, theme: Theme, art: ArtBank, updaters: Updater[], textures: T.Texture[]) {
  const {centerAt, groundAt} = course
  gate(scene,course,0,'start',updaters,textures)
  course.checkpoints.forEach((s: number) => gate(scene,course,s,'checkpoint',updaters,textures))
  gate(scene,course,course.length,'finish',updaters,textures)

  // Boost pads: flowing chevron arrows on top of the glowing deck.
  for (const item of course.boosts) {
    scene.add(ribbon('boost-zone',item.s-item.length/2,item.s+item.length/2,8,4,(s,u) => [centerAt(s)+item.x+(u-.5)*item.width,groundAt(s)+.07,-s],[palette.boost,0x10a79d,0x51c4bb]))
    const token = transparentSprite(`boost-token-${item.s}`)
    token.position.copy(at(course,item.s,item.x,.8))
    art.bind(token,`${ART}/sprites/boost.webp`,Math.min(2.7,item.width*.69),2.45)
    scene.add(token)
    const chevron = chevronGeometry(item.width)
    for (let k = 0; k < 3; k++) {
      const mat = new T.MeshBasicMaterial({color:0xeaffff, transparent:true, opacity:.85, depthWrite:false, side:T.DoubleSide})
      const arrow = new T.Mesh(chevron, mat)
      arrow.position.copy(at(course,item.s,item.x,.13))
      arrow.name = `boost-chevron-${item.s}-${k}`
      scene.add(arrow)
      updaters.push((now) => {
        const cycle = (now * .0011 + k / 3) % 1
        const here = item.s - item.length * .46 + cycle * item.length * .92
        arrow.position.set(centerAt(here) + item.x, groundAt(here) + .13, -here)
        arrow.visible = cycle < .92
        mat.opacity = Math.sin(Math.PI * cycle) * .9
        mat.color.setHex(cycle < .5 ? 0xecffff : 0x8ef7ec)
      })
    }
  }
  for (const jump of course.jumps) {
    const reach = jump.length*.5
    scene.add(ribbon('jump-pad',jump.s-reach,jump.s+reach,7,4,(s,u) => [centerAt(s)+jump.x+(u-.5)*jump.width,groundAt(s)+.05+Math.max(0,1-Math.abs((s-jump.s)/reach))*.28,-s],[palette.jump,0xe4f8fd,0x7cc5e7]))
    // Raised ramp deck with glowing rails.
    const ramp = new T.Group()
    const deck = new T.Mesh(new T.BoxGeometry(jump.width, .18, jump.length * .8), new T.MeshLambertMaterial({color:0x9bd8f2, emissive:0x3c8fc9, emissiveIntensity:.3}))
    deck.rotation.x = -.2
    ramp.add(deck)
    for (const side of [-1, 1]) {
      const rail = new T.Mesh(new T.BoxGeometry(.16, .22, jump.length * .84), new T.MeshBasicMaterial({color:0xe8fbff}))
      rail.position.set(side * jump.width * .46, .16, 0)
      rail.rotation.x = -.2
      ramp.add(rail)
    }
    ramp.position.copy(at(course, jump.s, jump.x, .22))
    ramp.name = `jump-ramp-${jump.s}`
    scene.add(ramp)
  }

  // Floating blessing orbs (item boxes) — instanced for large party courses.
  const items = course.items ?? []
  if (items.length) {
    const coreGeo = new T.IcosahedronGeometry(.62, 0)
    const shellGeo = new T.IcosahedronGeometry(1.02, 1)
    const coreMat = new T.MeshLambertMaterial({color:0xffd45e, emissive:0xffb100, emissiveIntensity:.9})
    const shellMat = new T.MeshBasicMaterial({color:0xfff0b5, transparent:true, opacity:.24, side:T.BackSide, depthWrite:false})
    const cores = new T.InstancedMesh(coreGeo, coreMat, items.length)
    const shells = new T.InstancedMesh(shellGeo, shellMat, items.length)
    cores.name = 'blessing-orbs'; shells.name = 'blessing-orb-glow'
    const dummy = new T.Object3D()
    const write = (now: number) => {
      const phase = now * .001
      for (let i = 0; i < items.length; i++) {
        const item = items[i]
        const base = at(course, item.s, item.x, 1.55 + Math.sin(phase * 1.9 + i * .9) * .22)
        dummy.position.copy(base)
        dummy.rotation.set(phase * .7 + i, phase * 1.3 + i * .6, 0)
        dummy.scale.setScalar(1)
        dummy.updateMatrix(); cores.setMatrixAt(i, dummy.matrix)
        dummy.rotation.set(-phase * .4 + i, phase * .8, 0)
        dummy.scale.setScalar(1 + Math.sin(phase * 2.3 + i) * .08)
        dummy.updateMatrix(); shells.setMatrixAt(i, dummy.matrix)
      }
      cores.instanceMatrix.needsUpdate = true
      shells.instanceMatrix.needsUpdate = true
    }
    write(0)
    updaters.push(write)
    scene.add(cores, shells)
  }

  const rock = new T.DodecahedronGeometry(1,0)
  const paint = new T.MeshLambertMaterial({color:theme.hills[0]})
  const top = new T.MeshLambertMaterial({color:theme.crown})
  course.obstacles.forEach((item: {s:number;x:number;radius:number},i: number) => {
    const block = new T.Mesh(rock,paint)
    block.scale.set(item.radius*1.05,item.radius*.94,item.radius*1.05)
    block.position.copy(at(course,item.s,item.x,item.radius*.43))
    block.rotation.y = i*1.18
    const cap = new T.Mesh(rock,top)
    cap.position.copy(at(course,item.s,item.x,item.radius*.97))
    cap.scale.set(item.radius*.77,item.radius*.56,item.radius*.74)
    cap.rotation.y = block.rotation.y
    const kind = i%3 === 1 ? 'crate' : 'rock'
    const hazard = transparentSprite(`hazard-${kind}-${item.s}`)
    hazard.position.copy(at(course,item.s,item.x,.09))
    art.bind(hazard,`${ART}/sprites/${kind}.webp`,item.radius*2.35,item.radius*1.78,() => {
      block.visible = false
      cap.visible = false
    })
    scene.add(block,cap,hazard)
  })
}

export function makeTrack(scene: T.Scene, course: RaceCourse, theme: Theme, art: ArtBank, options: { lowPower?: boolean } = {}): RaceWorld {
  const updaters: Updater[] = []
  const textures: T.Texture[] = []
  // Bright warm key light, cool rim light and soft hemisphere fill.
  scene.add(new T.HemisphereLight(0xf8fbff, theme.hills[0], 1.7))
  const sun = new T.DirectionalLight(0xfff0da, 1.65)
  sun.position.set(-43,80,48)
  scene.add(sun)
  const rim = new T.DirectionalLight(0xc6e6ff, .55)
  rim.position.set(42, 28, -70)
  scene.add(rim)
  slopeDeck(scene,course,theme)
  landscapes(scene,course,theme)
  themeScenery(scene,course,theme,updaters,Boolean(options.lowPower))
  markers(scene,course,theme,art,updaters,textures)
  return {
    update(now) { for (const update of updaters) update(now) },
    dispose() { for (const texture of textures) texture.dispose() },
  }
}

function transparentSprite(name: string, material: T.SpriteMaterial = new T.SpriteMaterial({alphaTest:.31})) {
  const sprite = new T.Sprite(material)
  sprite.name = name
  sprite.center.set(.5,0)
  sprite.visible = false
  return sprite
}

type TextureEntry = { texture: T.Texture; state: 'loading' | 'loaded' | 'failed'; listeners: Set<(texture: T.Texture) => void> }
type ArtBank = ReturnType<typeof makeArtBank>

// A scene owns one copy of each image and reuses it across all props and players.
// Disposing a remote player's model must not unload textures still used by another.
export function makeArtBank() {
  const loader = new T.TextureLoader()
  const entries = new Map<string,TextureEntry>()
  let disposed = false
  return {
    bind(sprite: T.Sprite, url: string, maxWidth: number, maxHeight: number, ready?: () => void) {
      if (disposed) return
      let entry = entries.get(url)
      if (!entry) {
        const listeners = new Set<(texture: T.Texture) => void>()
        const texture = loader.load(url,t => {
          if (disposed) { t.dispose(); return }
          const item = entries.get(url)
          if (!item) return
          item.state = 'loaded'
          listeners.forEach(listener => listener(t))
          listeners.clear()
        },undefined,() => {
          const item = entries.get(url)
          if (item) item.state = 'failed'
          listeners.clear()
        })
        texture.colorSpace = T.SRGBColorSpace
        texture.magFilter = T.NearestFilter
        texture.minFilter = T.LinearMipmapLinearFilter
        entry = {texture,state:'loading',listeners}
        entries.set(url,entry)
      }
      const show = (texture: T.Texture) => {
        const image = texture.image as {width?:number; height?:number} | undefined
        const aspect = Math.max(.05,(image?.width ?? 1) / Math.max(1,image?.height ?? 1))
        const height = Math.min(maxWidth/aspect,maxHeight)
        sprite.scale.set(height*aspect,height,1)
        sprite.material.map = texture
        sprite.material.needsUpdate = true
        sprite.visible = true
        ready?.()
      }
      if (entry.state === 'loaded') show(entry.texture)
      else if (entry.state === 'loading') entry.listeners.add(show)
    },
    dispose() {
      disposed = true
      entries.forEach(({texture,listeners}) => { listeners.clear(); texture.dispose() })
      entries.clear()
    },
  }
}

export type VisualSled = {
  root: T.Group
  motion: T.Group
  gunwale: T.MeshLambertMaterial
  avatar: T.Sprite
  effect: T.Mesh<T.RingGeometry,T.MeshBasicMaterial>
  eventAt: number
  eventId: number
  roll: number
  crown: T.Group
  shield: T.Mesh<T.SphereGeometry,T.MeshBasicMaterial>
  draft: T.Group
  draftRings: T.Mesh<T.TorusGeometry,T.MeshBasicMaterial>[]
  flame: T.Group
  flameOuter: T.MeshBasicMaterial
  flameInner: T.MeshBasicMaterial
  nozzleGlow: T.MeshBasicMaterial
  sparks: T.Points<T.BufferGeometry,T.PointsMaterial>
  sparkDirections: Float32Array
}

function shared<T extends T.BufferGeometry | T.Material>(value: T): T {
  value.userData.shared = true
  return value
}

export type SledKit = ReturnType<typeof makeSledKit>

// Geometries and immutable materials shared by every sled in one scene. With 50
// racers this turns ~50 copies of each primitive into one, cutting GPU/JS memory
// and scene setup churn; slot colors and per-frame effects stay per sled.
export function makeSledKit() {
  const geometries = {
    floor: shared(new T.BoxGeometry(1.94,.38,3.7)),
    bow: shared(new T.BoxGeometry(1.94,.27,.75)),
    ski: shared(new T.BoxGeometry(.17,.14,4.24)),
    rail: shared(new T.BoxGeometry(.22,.48,3.34)),
    bumper: shared(new T.BoxGeometry(.16,.22,2.9)),
    nozzle: shared(new T.CylinderGeometry(.23,.31,.66,10)),
    glow: shared(new T.CircleGeometry(.16,10)),
    shadow: shared(new T.CircleGeometry(1,18)),
    identity: shared(new T.RingGeometry(1.36,1.54,28)),
    effect: shared(new T.RingGeometry(1.75,1.87,32)),
    crownBand: shared(new T.TorusGeometry(.46,.085,6,18)),
    crownSpike: shared(new T.ConeGeometry(.13,.42,4)),
    shield: shared(new T.SphereGeometry(2.3,18,12)),
    draftRing: shared(new T.TorusGeometry(1.75,.045,6,26)),
    flameOuter: shared(new T.ConeGeometry(.36,2.2,8,1,true)),
    flameInner: shared(new T.ConeGeometry(.2,1.35,8,1,true)),
  }
  const materials = {
    runnerPaint: shared(new T.MeshLambertMaterial({color:0x36475c})),
    metal: shared(new T.MeshLambertMaterial({color:0xcbd9e8, emissive:0x6f8ca6, emissiveIntensity:.22})),
    nozzle: shared(new T.MeshLambertMaterial({color:0x283a4d})),
    crown: shared(new T.MeshBasicMaterial({color:0xffd447})),
    shadow: shared(new T.MeshBasicMaterial({color:0x1d3348, transparent:true, opacity:.24, depthWrite:false})),
    emptySled: shared(new T.SpriteMaterial({alphaTest:.31})),
  }
  return {
    geometries, materials,
    dispose() {
      for (const geometry of Object.values(geometries)) geometry.dispose()
      for (const material of Object.values(materials)) material.dispose()
    },
  }
}

let fallbackKit: SledKit | null = null
const defaultSledKit = () => (fallbackKit ??= makeSledKit())

export function makeSled(slot: number, art: ArtBank, kit: SledKit = defaultSledKit()): VisualSled {
  const { geometries: g, materials: m } = kit
  const color = sceneColors[slot % sceneColors.length]
  const root = new T.Group()
  root.name = `sled-${slot}`
  const motion = new T.Group()
  root.add(motion)
  const fallback = new T.Group()
  motion.add(fallback)
  const gunwale = new T.MeshLambertMaterial({color,emissive:0xff6b2b,emissiveIntensity:0})
  const nozzleGlow = new T.MeshBasicMaterial({color:0x4a6b7c})
  const floor = new T.Mesh(g.floor,gunwale)
  floor.position.y = .53
  fallback.add(floor)
  const bow = new T.Mesh(g.bow,gunwale)
  bow.position.set(0,.67,-1.96)
  bow.rotation.x = -.34
  fallback.add(bow)
  for (const side of [-1,1]) {
    const ski = new T.Mesh(g.ski,m.metal)
    ski.position.set(side*.76,.16,.01)
    fallback.add(ski)
    const rail = new T.Mesh(g.rail,gunwale)
    rail.position.set(side*.91,.73,.05)
    fallback.add(rail)
    const bumper = new T.Mesh(g.bumper,m.runnerPaint)
    bumper.position.set(side*1.02,.5,.02)
    fallback.add(bumper)
  }
  // Rear booster nozzle stays visible over the pixel-art sled sprite as well.
  const nozzle = new T.Mesh(g.nozzle,m.nozzle)
  nozzle.rotation.x = Math.PI / 2
  nozzle.position.set(0,.68,2.08)
  motion.add(nozzle)
  const glow = new T.Mesh(g.glow,nozzleGlow)
  glow.position.set(0,.68,2.42)
  motion.add(glow)

  const emptySled = transparentSprite(`sled-art-${slot}`, m.emptySled)
  const avatar = transparentSprite(`rear-rider-${slot}`)
  emptySled.position.y = avatar.position.y = .12
  motion.add(emptySled,avatar)
  art.bind(emptySled,`${ART}/sprites/sled.webp`,3.8,1.92,() => {
    emptySled.visible = !avatar.visible
    fallback.visible = false
  })
  art.bind(avatar,`${ART}/riders/${avatarNames[slot % avatarNames.length]}.webp`,3.95,4.0,() => {
    emptySled.visible = false
    fallback.visible = false
  })
  // Ground contact shadow disc.
  const shadow = new T.Mesh(g.shadow,m.shadow)
  shadow.rotation.x = -Math.PI/2
  shadow.scale.set(1.26,2.2,1)
  shadow.position.y = .028
  root.add(shadow)
  const identity = new T.Mesh(g.identity,new T.MeshBasicMaterial({color,transparent:true,opacity:.81,side:T.DoubleSide,depthWrite:false}))
  identity.rotation.x = -Math.PI/2
  identity.scale.y = 1.24
  identity.position.y = .065
  motion.add(identity)
  const ring = new T.Mesh(g.effect,new T.MeshBasicMaterial({color:0xffb645,transparent:true,opacity:0,side:T.DoubleSide,depthWrite:false}))
  ring.rotation.x = -Math.PI/2
  ring.position.y = .11
  root.add(ring)

  // Rotating golden crown shown above the current 1st place.
  const crown = new T.Group()
  crown.name = 'leader-crown'
  crown.visible = false
  const band = new T.Mesh(g.crownBand,m.crown)
  band.rotation.x = Math.PI/2
  crown.add(band)
  for (let i = 0; i < 5; i++) {
    const spike = new T.Mesh(g.crownSpike,m.crown)
    const angle = i / 5 * Math.PI * 2
    spike.position.set(Math.cos(angle)*.46,.24,Math.sin(angle)*.46)
    crown.add(spike)
  }
  crown.position.y = 4.95
  root.add(crown)

  // Translucent shield bubble while a shield blessing is active.
  const shield = new T.Mesh(g.shield,new T.MeshBasicMaterial({color:0x86ecff,transparent:true,opacity:.2,side:T.DoubleSide,depthWrite:false}))
  shield.position.y = 1.7
  shield.visible = false
  motion.add(shield)

  // Slipstream wind rings shown while drafting.
  const draft = new T.Group()
  draft.visible = false
  const draftRings: T.Mesh<T.TorusGeometry,T.MeshBasicMaterial>[] = []
  for (const z of [-.9,.55]) {
    const ringMesh = new T.Mesh(g.draftRing,new T.MeshBasicMaterial({color:0xc9f6ff,transparent:true,opacity:.6,depthWrite:false}))
    ringMesh.position.set(0,1.55,z)
    draft.add(ringMesh)
    draftRings.push(ringMesh)
  }
  motion.add(draft)

  // Dash flame behind the nozzle.
  const flame = new T.Group()
  flame.visible = false
  flame.position.set(0,.72,2.55)
  const flameOuter = new T.MeshBasicMaterial({color:0x44e1ce,transparent:true,opacity:.82,depthWrite:false})
  const flameInner = new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.92,depthWrite:false})
  const outerCone = new T.Mesh(g.flameOuter,flameOuter)
  outerCone.rotation.x = Math.PI / 2
  outerCone.position.z = 1.1
  const innerCone = new T.Mesh(g.flameInner,flameInner)
  innerCone.rotation.x = Math.PI / 2
  innerCone.position.z = .68
  flame.add(outerCone,innerCone)
  motion.add(flame)

  // Collision sparks (positions animate per sled, so geometry stays per sled).
  const sparkCount = 10
  const sparkPositions = new Float32Array(sparkCount * 3)
  const sparkDirections = new Float32Array(sparkCount * 3)
  for (let i = 0; i < sparkCount; i++) {
    const angle = i / sparkCount * Math.PI * 2 + (i % 3) * .4
    sparkDirections[i*3] = Math.cos(angle) * (1.2 + (i % 3) * .5)
    sparkDirections[i*3+1] = .35 + (i % 4) * .28
    sparkDirections[i*3+2] = Math.sin(angle) * (1.2 + (i % 3) * .5)
  }
  const sparkGeo = new T.BufferGeometry()
  sparkGeo.setAttribute('position', new T.BufferAttribute(sparkPositions, 3))
  const sparks = new T.Points(sparkGeo, new T.PointsMaterial({color:0xffe2a0,size:.34,transparent:true,opacity:.95,depthWrite:false}))
  sparks.visible = false
  sparks.frustumCulled = false
  motion.add(sparks)

  return {root,motion,gunwale,avatar,effect:ring,eventAt:-Infinity,eventId:-1,roll:0,crown,shield,draft,draftRings,flame,flameOuter,flameInner,nozzleGlow,sparks,sparkDirections}
}

// Disposes only per-sled resources; geometries/materials marked `shared` belong
// to the scene's SledKit and are released once by kit.dispose().
export function disposeVisual(root: T.Object3D) {
  const geo = new Set<T.BufferGeometry>()
  const materials = new Set<T.Material>()
  root.traverse((child) => {
    if (child instanceof T.Mesh && !child.geometry.userData?.shared) geo.add(child.geometry)
    if (child instanceof T.Sprite || child instanceof T.Mesh || child instanceof T.Points) {
      for (const m of Array.isArray(child.material) ? child.material : [child.material]) {
        if (!m.userData?.shared) materials.add(m)
      }
    }
    if (child instanceof T.InstancedMesh) child.dispose()
  })
  geo.forEach((g) => g.dispose())
  materials.forEach((m) => m.dispose())
}
