import * as T from 'three'
import type { getCourse } from '@/lib/bibleRacing/course.mjs'
import { RACER_COLORS } from '@/lib/bibleRacing/protocol'

// Only the visual theme uses these values. Replacing artwork has no effect on the race rules.
export const avatarNames = ['david', 'esther', 'joseph', 'ruth', 'moses', 'deborah', 'john', 'mary'] as const
export const sceneColors = RACER_COLORS

const ART = '/racing/v1'
const themes = {
  ararat: {
    label: '아라랏 산', sky: 0x9bb7ce, foregroundFog: 0xaac6df,
    lane: [0xb8d2e6, 0xb3cbdf, 0xa7c4d8, 0xc3daea], side: [0x657e9d, 0x738da9, 0x8ba9c2, 0x7a93af],
    edge: [0x427a9d, 0x5c9db5, 0x6babc4], hills: [0x657d97, 0x708da4, 0x829eb6],
    stems: 0x3b5b65, crown: 0xa9cadb, decoration: 'pine',
  },
  sinai: {
    label: '시내산', sky: 0xf1ba88, foregroundFog: 0xc69670,
    lane: [0xe0ac76, 0xd9a372, 0xe7b780, 0xcf9868], side: [0x8f5f52, 0xa76a53, 0xbe8564, 0x85554c],
    edge: [0x8f5844, 0xba7e51, 0xd49662], hills: [0x976350, 0x915c4f, 0xa77558],
    stems: 0x804d3d, crown: 0xb47755, decoration: 'crag',
  },
  'red-sea': {
    label: '홍해 길', sky: 0x79c7cf, foregroundFog: 0x7abdbf,
    lane: [0xe9c79a, 0xe4bd8c, 0xeed0a0, 0xd8b282], side: [0x337c95, 0x29728c, 0x50a7aa, 0x399b9f],
    edge: [0x166077, 0x4db4b7, 0x82d9d6], hills: [0x3e95a8, 0x469aa8, 0x4ca0ac],
    stems: 0x398c9c, crown: 0x74c6ca, decoration: 'water',
  },
  galilee: {
    label: '갈릴리 호숫가', sky: 0xa8cdbc, foregroundFog: 0xb1bf91,
    lane: [0xd8c083, 0xd4b579, 0xe1c991, 0xccb77b], side: [0x59805d, 0x6e9161, 0x82975f, 0x789b6f],
    edge: [0x52764f, 0x679265, 0x8aaa73], hills: [0x64895f, 0x779b71, 0x96a576],
    stems: 0x56553b, crown: 0x5e854d, decoration: 'olive',
  },
} as const

type Theme = (typeof themes)[keyof typeof themes]
export type RaceCourse = ReturnType<typeof getCourse>
export function getRaceTheme(input: string | undefined) {
  const id = input && Object.hasOwn(themes,input) ? input as keyof typeof themes : 'ararat'
  return { ...themes[id], id, image: `${ART}/maps/${id}.webp` }
}

const palette = { checkpoint:0xf7b653, boost:0x127e81, jump:0x64b8e4, finish:0xf1693e }

type Surface = (s: number, across: number) => [number, number, number]

function ribbon(name: string, s0: number, s1: number, segments: number, crossSections: number, point: Surface, colors: readonly number[]) {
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
  const mesh = new T.Mesh(geometry, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }))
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

function gate(scene: T.Scene, course: RaceCourse, s: number, kind: 'start' | 'checkpoint' | 'finish') {
  const {centerAt, groundAt, halfWidthAt} = course
  const wide = halfWidthAt(s) - .25
  const accent = kind === 'finish' ? palette.finish : kind === 'start' ? 0x38afd5 : palette.checkpoint
  const dark = new T.MeshLambertMaterial({color:0x3d5369})
  const bright = new T.MeshLambertMaterial({color:accent})
  const white = new T.MeshLambertMaterial({color:0xfafdfb})
  const height = kind === 'checkpoint' ? 6.2 : 8.0
  const postGeom = new T.BoxGeometry(.8,height,.9)
  const postTrim = new T.BoxGeometry(1.1,.35,1.2)
  const crossBar = new T.Mesh(new T.BoxGeometry(2*wide + .85,.9,.76),bright)
  crossBar.position.copy(at(course,s,0,height))
  for (const side of [-1,1]) {
    const pole = new T.Mesh(postGeom,dark)
    pole.position.copy(at(course,s,side*wide,height/2))
    scene.add(pole)
    for (let h=1; h<height; h+=1.9) {
      const marker = new T.Mesh(postTrim,h%2>1.3 ? bright : white)
      marker.position.copy(at(course,s,side*wide,h))
      scene.add(marker)
    }
  }
  const deck = ribbon(`gate-${kind}`,s-.86,s+.86,2,16,(d,u) => [centerAt(d)+(2*u-1)*(halfWidthAt(d)-.1),groundAt(d)+.06,-d],[accent,0xe9f7fa]);
  scene.add(crossBar,deck)
}

function markers(scene: T.Scene, course: RaceCourse, theme: Theme, art: ArtBank) {
  const {centerAt, groundAt} = course
  gate(scene,course,0,'start')
  course.checkpoints.forEach((s: number) => gate(scene,course,s,'checkpoint'))
  gate(scene,course,course.length,'finish')
  for (const item of course.boosts) {
    scene.add(ribbon('boost-zone',item.s-item.length/2,item.s+item.length/2,8,4,(s,u) => [centerAt(s)+item.x+(u-.5)*item.width,groundAt(s)+.07,-s],[palette.boost,0x10a79d,0x51c4bb]))
    const token = transparentSprite(`boost-token-${item.s}`)
    token.position.copy(at(course,item.s,item.x,.8))
    art.bind(token,`${ART}/sprites/boost.webp`,Math.min(2.7,item.width*.69),2.45)
    scene.add(token)
    for (let i = -1; i <= 1; i++) {
      const here = item.s + i*item.length*.26
      const {x,y,z} = at(course,here,item.x,.14)
      const scale = Math.min(item.width*.27,2)
      const buffer = new T.BufferGeometry()
      buffer.setAttribute('position',new T.Float32BufferAttribute([x-scale,y,z+.55,x,y,z-.7,x+scale,y,z+.55],3))
      scene.add(new T.Mesh(buffer,new T.MeshBasicMaterial({color:0xecfdf5,side:T.DoubleSide})))
    }
  }
  for (const jump of course.jumps) {
    const reach = jump.length*.5
    scene.add(ribbon('jump-pad',jump.s-reach,jump.s+reach,7,4,(s,u) => [centerAt(s)+jump.x+(u-.5)*jump.width,groundAt(s)+.05+Math.max(0,1-Math.abs((s-jump.s)/reach))*.28,-s],[palette.jump,0xe4f8fd,0x7cc5e7]))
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

export function makeTrack(scene: T.Scene, course: RaceCourse, theme: Theme, art: ArtBank) {
  scene.add(new T.HemisphereLight(0xf6f8ff,theme.hills[0],1.85))
  const sun = new T.DirectionalLight(0xffedda,1.45)
  sun.position.set(-43,80,48)
  scene.add(sun)
  slopeDeck(scene,course,theme)
  landscapes(scene,course,theme)
  markers(scene,course,theme,art)
}

function transparentSprite(name: string) {
  const sprite = new T.Sprite(new T.SpriteMaterial({alphaTest:.31}))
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
}

export function makeSled(slot: number, art: ArtBank): VisualSled {
  const root = new T.Group()
  root.name = `sled-${slot}`
  const motion = new T.Group()
  root.add(motion)
  const fallback = new T.Group()
  motion.add(fallback)
  const gunwale = new T.MeshLambertMaterial({color:sceneColors[slot % sceneColors.length],emissive:0xff6b2b,emissiveIntensity:0})
  const runnerPaint = new T.MeshLambertMaterial({color:0x36475c})
  const floor = new T.Mesh(new T.BoxGeometry(1.94,.38,3.7),gunwale)
  floor.position.y = .53
  fallback.add(floor)
  const bow = new T.Mesh(new T.BoxGeometry(1.94,.27,.75),gunwale)
  bow.position.set(0,.67,-1.96)
  bow.rotation.x = -.34
  fallback.add(bow)
  const skiGeom = new T.BoxGeometry(.17,.16,4.24)
  const railGeom = new T.BoxGeometry(.22,.48,3.34)
  for (const side of [-1,1]) {
    const ski = new T.Mesh(skiGeom,runnerPaint)
    ski.position.set(side*.76,.16,.01)
    fallback.add(ski)
    const rail = new T.Mesh(railGeom,gunwale)
    rail.position.set(side*.91,.73,.05)
    fallback.add(rail)
  }
  const emptySled = transparentSprite(`sled-art-${slot}`)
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
  const shadow = new T.Mesh(new T.CircleGeometry(1,16),new T.MeshBasicMaterial({color:0x334e68,transparent:true,opacity:.17,depthWrite:false}))
  shadow.rotation.x = -Math.PI/2
  shadow.scale.set(1.22,2.15,1)
  shadow.position.y = .028
  root.add(shadow)
  const identity = new T.Mesh(new T.RingGeometry(1.36,1.54,28),new T.MeshBasicMaterial({color:sceneColors[slot % sceneColors.length],transparent:true,opacity:.81,side:T.DoubleSide,depthWrite:false}))
  identity.rotation.x = -Math.PI/2
  identity.scale.y = 1.24
  identity.position.y = .065
  motion.add(identity)
  const ring = new T.Mesh(new T.RingGeometry(1.75,1.87,32),new T.MeshBasicMaterial({color:0xffb645,transparent:true,opacity:0,side:T.DoubleSide,depthWrite:false}))
  ring.rotation.x = -Math.PI/2
  ring.position.y = .11
  root.add(ring)
  return {root,motion,gunwale,avatar,effect:ring,eventAt:-Infinity,eventId:-1,roll:0}
}

export function disposeVisual(root: T.Object3D) {
  const geo = new Set<T.BufferGeometry>()
  const materials = new Set<T.Material>()
  root.traverse((child) => {
    if (child instanceof T.Mesh) geo.add(child.geometry)
    if (child instanceof T.Sprite || child instanceof T.Mesh || child instanceof T.Points) {
      for (const m of Array.isArray(child.material) ? child.material : [child.material]) {
        materials.add(m)
      }
    }
    if (child instanceof T.InstancedMesh) child.dispose()
  })
  geo.forEach((g) => g.dispose())
  materials.forEach((m) => m.dispose())
}
