import {
  BackSide, BoxGeometry, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, CylinderGeometry, DirectionalLight,
  DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Fog, Group, HemisphereLight, IcosahedronGeometry,
  InstancedMesh, LatheGeometry, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, RepeatWrapping, Shape,
  SphereGeometry, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector2, Vector3,
  type Material, type Scene,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { JERUSALEM_WALLS, jerusalemHeight, type JerusalemSite } from '@/lib/jerusalem'
import { buildJerusalemTemple } from './jerusalemTemple'
import { buildJerusalemPools } from './jerusalemPools'
import { buildVerseChest } from './verseChest'
import { WORLD_BUILDINGS, WORLD_TEMPLE, WORLD_LANDMARK, WORLD_MARKET, WORLD_PAVING, WORLD_TREES, type WorldBuilding } from '@/lib/unblindWorld'

// Original masonry paintings contain both color and continuous surface
// relief; there is no image request needed to initialize the 3D village.
export const BIBLE_WORLD_MATERIAL_RESOLUTION = 256
export const BIBLE_WORLD_MASONRY_RESOLUTION = 512
export type BibleWorldSurface = 'stone' | 'roof' | 'grass' | 'wall' | 'timber' | 'cloth' | 'clay'
type Tile = BibleWorldSurface
type TilePair = {color:HTMLCanvasElement; relief:HTMLCanvasElement}
type RGB = readonly [number, number, number]
const rgb = (c: RGB, n = 0) => `rgb(${Math.round(c[0] + n)},${Math.round(c[1] + n)},${Math.round(c[2] + n)})`
const reusableSurfaces=new WeakMap<Document,Map<Tile,TilePair>>()

function hash(x: number, y: number) {
  const n = ((x * 73856093) ^ (y * 19349663)) >>> 0
  return ((n ^ (n >>> 13)) * 1274126177 >>> 16) & 255
}

function periodicNoise(x:number,y:number,cells:number,seed:number) {
  const u=x*cells,v=y*cells,i=Math.floor(u),j=Math.floor(v)
  const s=u-i,t=v-j,p=s*s*(3-2*s),q=t*t*(3-2*t)
  const ix=seed+i%cells,jy=seed*3+j%cells,ix2=seed+(i+1)%cells,jy2=seed*3+(j+1)%cells
  const a=hash(ix,jy),b=hash(ix2,jy),c=hash(ix,jy2),d=hash(ix2,jy2)
  return ((a+(b-a)*p)*(1-q)+(c+(d-c)*p)*q)/255
}

function stoneOutline(c:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,r:number,key:number) {
  const jitter=(n:number)=>(hash(key,n)/255-.5)*r*.79
  const curve=Math.min(r,w/4,h/3)
  c.beginPath()
  c.moveTo(x+curve,y+jitter(1))
  c.bezierCurveTo(x+w*.36,y+jitter(2),x+w*.63,y+jitter(3),x+w-curve,y+jitter(5))
  c.quadraticCurveTo(x+w,y,x+w+jitter(6),y+curve)
  c.bezierCurveTo(x+w+jitter(7),y+h*.36,x+w+jitter(8),y+h*.72,x+w+jitter(9),y+h-curve)
  c.quadraticCurveTo(x+w,y+h,x+w-curve,y+h+jitter(11))
  c.bezierCurveTo(x+w*.66,y+h+jitter(12),x+w*.32,y+h+jitter(15),x+curve,y+h+jitter(16))
  c.quadraticCurveTo(x,y+h,x+jitter(17),y+h-curve)
  c.bezierCurveTo(x+jitter(19),y+h*.67,x+jitter(20),y+h*.33,x+jitter(22),y+curve)
  c.quadraticCurveTo(x,y,x+curve,y+jitter(1))
  c.closePath()
}

function picture(width: number, height: number, draw: (context: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d')!)
  return canvas
}

export function createBibleWorldMaterialTile(name:Tile):TilePair {
  const size=BIBLE_WORLD_MATERIAL_RESOLUTION
  const cache=reusableSurfaces.get(document)??new Map<Tile,TilePair>()
  const cached=cache.get(name)
  if(cached)return cached
  reusableSurfaces.set(document,cache)
  const isStone=name==='stone'||name==='wall'
  const resolution=isStone?BIBLE_WORLD_MASONRY_RESOLUTION:size
  const tint:Record<Tile,RGB>={stone:[218,202,187],wall:[230,215,199],roof:[227,221,209],
    grass:[197,192,160],timber:[178,151,124],cloth:[228,219,207],clay:[222,208,195]}
  const base=tint[name]
  const rowOffset=(row:number,rows:number)=>row===0||row===rows?0:(hash(row,19)/255-.5)*11
  const color=picture(resolution,resolution,c=>{
    if(resolution!==size)c.scale(resolution/size,resolution/size)
    c.fillStyle=rgb(base,isStone?-27:0); c.fillRect(0,0,size,size)
    if(!isStone)return
    const rows=name==='stone'?4:5,cols=name==='stone'?4:5
    const step=size/rows
    for(let row=0;row<rows;row++){
      const offsets=Array.from({length:cols},(_,i)=>i*(size/cols)+(hash(row,i+55)/255-.5)*31)
      const shift=row%2 ? 18+hash(row,77)%15 : hash(row,77)%12
      for(let col=0;col<cols;col++) {
        const start=offsets[col],end=col===cols-1?offsets[0]+size:offsets[col+1]
        const key=row*41+col
        const variance=(hash(row,col+81)/255-.5)*(name==='stone'?40:34)
        for(const wrap of [-size,0,size]){
          const x=start+shift+wrap+1.0, y=row*step+rowOffset(row,rows)+1.1,w=end-start-2.0
          const h=step+rowOffset(row+1,rows)-rowOffset(row,rows)-2.3
          const tone=c.createLinearGradient(x,y,x+w*.6,y+h)
          tone.addColorStop(0,rgb(base,variance+7));tone.addColorStop(.46,rgb(base,variance+2))
          tone.addColorStop(1,rgb(base,variance-8))
          stoneOutline(c,x,y,w,h,name==='stone'?5.15:3.18,key)
          c.fillStyle=tone;c.fill()
        }
      }
    }
  })
  const relief=picture(resolution,resolution,c=>{
    if(resolution!==size)c.scale(resolution/size,resolution/size)
    c.fillStyle=isStone?'#767676':'#8c8c8c';c.fillRect(0,0,size,size)
    if(!isStone)return
    const rows=name==='stone'?4:5,cols=rows,step=size/rows
    for(let row=0;row<rows;row++){
      const offsets=Array.from({length:cols},(_,i)=>i*(size/cols)+(hash(row,i+55)/255-.5)*31)
      const shift=row%2?18+hash(row,77)%15:hash(row,77)%12
      for(let col=0;col<cols;col++){
        const start=offsets[col],end=col===cols-1?offsets[0]+size:offsets[col+1],key=row*41+col
        for(const wrap of [-size,0,size])for(let bevel=0;bevel<4;bevel++){
          const x=start+shift+wrap+1.1+bevel*.65,y=row*step+rowOffset(row,rows)+1.2+bevel*.65
          const h=step+rowOffset(row+1,rows)-rowOffset(row,rows)-2.5
          stoneOutline(c,x,y,end-start-2.1-bevel*1.30,h-bevel*1.30,(name==='stone'?4.9:3.0)-bevel*.34,key)
          c.fillStyle=rgb([129,129,129],bevel*14+(hash(row,col+134)%12));c.fill()
        }
      }
    }
  })
  const a=color.getContext('2d')!,b=relief.getContext('2d')!
  const albedo=a.getImageData(0,0,resolution,resolution),height=b.getImageData(0,0,resolution,resolution)
  const tau=Math.PI*2
  for(let y=0;y<resolution;y++)for(let x=0;x<resolution;x++){
    const i=(y*resolution+x)*4, s=x/resolution,t=y/resolution,u=s*tau,v=t*tau
    let shade=(hash(x,y+91)/255-.5)*4.8
    let reliefShade=shade
    if(isStone) {
      const iron=periodicNoise(s,t,8,321), strata=periodicNoise(s,t,23,117), pores=periodicNoise(s,t,87,463)
      const pocket=Math.max(0,.30-pores), veins=Math.max(0,.17-strata)
      // More erosion at the joint than on the polished walking surface.
      // Read the bevel before shading it, so chips coincide in colour and relief.
      const edge=name==='stone'?Math.max(0,Math.min(1,(174-height.data[i])/42)):0
      const chips=edge*Math.max(0,.65-pores-.24*strata)
      shade+=(iron-.49)*20+(strata-.52)*18-pocket*48-veins*23-chips*39
      reliefShade=(strata-.50)*26+(iron-.51)*11-pocket*56+shade*.30-chips*75
    } else shade+=Math.sin(u*6+Math.cos(v*5)*.83)*1.8+Math.cos(v*8+Math.sin(u*11)*.72)*1.9
    if(name==='grass')shade+=Math.sin(u*2+Math.cos(v*2)*1.12)*11+Math.cos(v*3+Math.sin(u)*1.84)*5.4
    if(name==='timber')shade+=Math.sin(u*16+Math.sin(v*2)*1.25)*7.7+
      Math.sin(u*41+Math.cos(v)*.71+Math.sin(v*3)*.97)*3.5-Math.max(0,Math.cos(u*4))**34*18
    if(name==='cloth')shade=(Math.sin(u*61)+Math.cos(v*57))*3.1+Math.cos(u*6+Math.sin(v)*.16)*2.7
    if(name==='clay')shade+=Math.sin(v*18)*1.5
    for(let c=0;c<3;c++){
      albedo.data[i+c]+=shade
      height.data[i+c]+=isStone?reliefShade:shade*.89
    }
  }
  a.putImageData(albedo,0,0);b.putImageData(height,0,0)
  const pair={color,relief}
  cache.set(name,pair)
  return pair
}

// Precompute atmospheric perspective on the dome, not a fragment shader
// running fractal noise for every frame. Horizontal samples wrap at the seam.
function skyDomeMap() {
  return picture(1024, 384, c => {
    const gradient = c.createLinearGradient(0, 0, 0, 384)
    gradient.addColorStop(0, '#5986c7')
    gradient.addColorStop(.26, '#769fd8')
    gradient.addColorStop(.35, '#729bd5')
    gradient.addColorStop(.40, '#97b9e8')
    gradient.addColorStop(.452, '#cdddec')
    gradient.addColorStop(.515, '#f7e8d7')
    gradient.addColorStop(1, '#f4e4ce')
    c.fillStyle = gradient
    c.fillRect(0, 0, 1024, 384)
    const sky = c.getImageData(0, 0, 1024, 384)
    for (let y = 83; y < 196; y++) for (let x = 0; x < 1024; x++) {
      const u = x / 1024, v = y / 187
      const haze = periodicNoise(u, v, 15, 520) * .5 + periodicNoise(u, v, 39, 146) * .26 +
        periodicNoise(u, v, 83, 723) * .15 + periodicNoise(u, v, 141, 75) * .09
      const veil = Math.min(1, (y - 83) / 43, (196 - y) / 18)
      const alpha = Math.max(0, haze - .395) ** 1.24 * 1.36 * veil
      const i = (y * 1024 + x) * 4
      for (let n = 0; n < 3; n++) sky.data[i+n] += (253 - sky.data[i+n]) * alpha
    }
    c.putImageData(sky, 0, 0)
  })
}

function cypressMap() {
  return picture(96, 256, c => {
    c.fillStyle = '#725845'
    c.fillRect(45, 106, 6, 149)
    // A tapered, broken silhouette stays readable when the grove is only
    // ten pixels wide. The warm edge faces the low sun in the west.
    for (let i = 0; i < 760; i++) {
      const v = hash(i, 113) / 256
      const lateral = (hash(i, 139) - 128) / 128
      const radius = (4 + 28 * Math.sin(v * Math.PI) ** .6) * (.6 + .67 * v)
      const light = (hash(i, 56) + 110 * v + lateral * 74) / 360
      const y = 227 - 213 * v
      c.fillStyle = light > .84 ? '#9c9c6d' : light > .63 ? '#79835c' : light > .37 ? '#606e4b' : '#43523d'
      c.beginPath()
      c.ellipse(48 + lateral * radius + 4 * Math.sin(v * 6), y,
        3.1 + hash(i, 8) / 58, 8 + hash(i, 77) / 26, lateral * .48, 0, Math.PI * 2)
      c.fill()
    }
  })
}

function windowImage(stained = false) {
  return picture(112, 176, (ctx) => {
    const w=112,h=176
    ctx.beginPath()
    ctx.moveTo(2,h-2);ctx.lineTo(2,55)
    ctx.bezierCurveTo(2,27,24,3,56,3);ctx.bezierCurveTo(88,3,110,27,110,55)
    ctx.lineTo(110,h-2);ctx.closePath();ctx.clip()
    const glass=ctx.createLinearGradient(3,9,99,167)
    glass.addColorStop(0,stained?'#7c8c96':'#af977a')
    glass.addColorStop(.52,stained?'#b9a891':'#725c4a')
    glass.addColorStop(1,stained?'#657277':'#403b38')
    ctx.fillStyle=glass; ctx.fillRect(0,0,w,h)
    if(stained){
      const colors=['#c5a86d','#6d8695','#9b766c','#98a3a4','#a48e93','#bfaf83']
      ctx.strokeStyle='#5b524c';ctx.lineWidth=2.4
      for(let row=0;row<6;row++)for(let col=0;col<4;col++){
        const x=(col+(row%2)*.5)*35-2,y=row*33-4
        ctx.beginPath();ctx.moveTo(x,y-15);ctx.lineTo(x+17,y);ctx.lineTo(x,y+25);ctx.lineTo(x-17,y);ctx.closePath()
        ctx.fillStyle=colors[hash(row,col)%colors.length];ctx.fill();ctx.stroke()
      }
      ctx.fillStyle='#63534a';ctx.fillRect(51,72,9,105)
    } else {
      ctx.strokeStyle='#5b493c';ctx.lineWidth=7
      ctx.beginPath();ctx.moveTo(56,9);ctx.lineTo(56,176);ctx.moveTo(7,91);ctx.lineTo(103,91);ctx.stroke()
      ctx.strokeStyle='#c8ad87';ctx.lineWidth=1.6
      ctx.beginPath();ctx.moveTo(60,11);ctx.lineTo(60,175);ctx.moveTo(6,94);ctx.lineTo(104,94);ctx.stroke()
    }
    ctx.lineWidth=11;ctx.strokeStyle='#5b493e'
    ctx.beginPath();ctx.moveTo(5,h-5);ctx.lineTo(5,58);ctx.bezierCurveTo(5,24,28,5,56,5)
    ctx.bezierCurveTo(85,5,107,24,107,58);ctx.lineTo(107,h-5);ctx.closePath();ctx.stroke()
  })
}

function doorImage(church = false) {
  return picture(144, 224, (ctx) => {
    ctx.beginPath();ctx.moveTo(2,223);ctx.lineTo(2,67);ctx.bezierCurveTo(2,29,38,2,72,2)
    ctx.bezierCurveTo(106,2,142,29,142,67);ctx.lineTo(142,223);ctx.closePath();ctx.clip()
    const board=ctx.createLinearGradient(2,0,137,224)
    board.addColorStop(0,church?'#718b8b':'#a18062');board.addColorStop(.51,church?'#51696a':'#8a694f')
    board.addColorStop(1,church?'#415759':'#6b5443')
    ctx.fillStyle=board;ctx.fillRect(0,0,144,224)
    for(let i=0;i<58;i++){
      const x=(hash(i,71)%141)+1,q=(hash(i,27)%10)/10
      ctx.strokeStyle=i%4===0?'rgba(40,34,30,.20)':'rgba(221,204,183,.08)'
      ctx.lineWidth=.27+q*.69;ctx.beginPath();ctx.moveTo(x,0);ctx.bezierCurveTo(x-2-q*2,71,x+2,139,x-q,224);ctx.stroke()
    }
    ctx.strokeStyle=church?'#374a4b':'#5e4938';ctx.lineWidth=7
    ctx.strokeRect(3,0,138,222)
    if(church){
      ctx.fillStyle='#384d4d';ctx.fillRect(69,9,5,215)
      for(const x of [19,83])for(const [y,h] of [[62,67],[140,60]] as const){
        ctx.strokeStyle='#3f5556';ctx.lineWidth=4.5;ctx.strokeRect(x,y,42,h)
        ctx.strokeStyle='#819695';ctx.lineWidth=1.2;ctx.strokeRect(x+3.2,y+3.2,36,h-6)
      }
    }
    for(const x of church?[61,79]:[113]){
      ctx.fillStyle='#9d7441';ctx.fillRect(x,127,4.7,18)
      ctx.fillStyle='#dcc18c';ctx.fillRect(x-.6,126,3.1,17.7)
      ctx.fillStyle='#c4a572';ctx.beginPath();ctx.ellipse(x+1,126,3,3,0,0,2*Math.PI);ctx.fill()
    }
  })
}

function voussoirGeometry() {
  const stones = []
  const count = 9
  for (let i = 0; i < count; i++) {
    const start = i * Math.PI / count + .017
    const end = (i + 1) * Math.PI / count - .017
    const radius = i === 4 ? 1.052 : 1
    const face = new Shape()
    face.moveTo(Math.cos(start) * radius, Math.sin(start) * radius)
    face.lineTo(Math.cos(end) * radius, Math.sin(end) * radius)
    face.lineTo(Math.cos(end) * .79, Math.sin(end) * .79)
    face.lineTo(Math.cos(start) * .79, Math.sin(start) * .79)
    face.closePath()
    stones.push(new ExtrudeGeometry(face, { depth: i === 4 ? 1.10 : 1, steps: 1, bevelEnabled: false }))
  }
  const geometry = mergeGeometries(stones)!
  stones.forEach((item) => item.dispose())
  return geometry
}

// Keep a flat, readable masonry face while replacing each 90° exposed edge with
// a narrow facet. Using world units ensures the bevel stays small on long ledges.
function chamferGeometry(width: number, height: number, depth: number, bevel: number) {
  const half = [width / 2, height / 2, depth / 2]
  const cut = Math.min(bevel, ...half.map((edge) => edge * .72))
  const position: number[] = []
  const uv: number[] = []
  const signs = [-1, 1] as const

  function point(sx: number, sy: number, sz: number, axes: readonly number[]) {
    const signs = [sx, sy, sz]
    return new Vector3(...half.map((v, axis) => signs[axis] * (axes.includes(axis) ? v : v - cut)) as [number, number, number])
  }

  function face(points: Vector3[], normal: Vector3) {
    const axis = Math.abs(normal.y) > Math.abs(normal.x) && Math.abs(normal.y) > Math.abs(normal.z)
      ? 1 : Math.abs(normal.x) > Math.abs(normal.z) ? 0 : 2
    const [u, v] = axis === 0 ? [2, 1] : axis === 1 ? [0, 2] : [0, 1]
    const actual = points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0]))
    if (actual.dot(normal) < 0) points.reverse()
    for (let index = 1; index < points.length - 1; index++) {
      for (const p of [points[0], points[index], points[index + 1]]) {
        position.push(p.x, p.y, p.z)
        uv.push(.5 + p.getComponent(u) / (2 * half[u]), .5 + p.getComponent(v) / (2 * half[v]))
      }
    }
  }

  // Outer faces, edge strips and corner caps. Non-indexed face normals keep
  // bevel lighting local; the texture art on the main faces stays sharp.
  for (const axis of [0, 1, 2]) {
    const a = (axis + 1) % 3, b = (axis + 2) % 3
    for (const s of signs) {
      const normal = new Vector3().setComponent(axis, s)
      const points = [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([u, v]) => {
        const corner = [0, 0, 0]
        corner[axis] = s
        corner[a] = u
        corner[b] = v
        return point(corner[0], corner[1], corner[2], [axis])
      })
      face(points, normal)
    }
    for (const sa of signs) for (const sb of signs) {
      const normal = new Vector3().setComponent(a, sa).setComponent(b, sb)
      const points = [[-1, a], [-1, b], [1, b], [1, a]].map(([s, onAxis]) => {
        const corner = [0, 0, 0]
        corner[axis] = s
        corner[a] = sa
        corner[b] = sb
        return point(corner[0], corner[1], corner[2], [onAxis])
      })
      face(points, normal)
    }
  }
  for (const x of signs) for (const y of signs) for (const z of signs) {
    face([point(x, y, z, [0]), point(x, y, z, [1]), point(x, y, z, [2])], new Vector3(x, y, z))
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geometry.computeVertexNormals()
  return geometry
}

function textileImage(cloth: readonly [string, string, string]) {
  return picture(128, 192, (ctx) => {
    const [base, edge, thread] = cloth
    const fold=ctx.createLinearGradient(0,0,128,0)
    fold.addColorStop(0,base);fold.addColorStop(.52,thread);fold.addColorStop(1,base)
    ctx.fillStyle=base;ctx.fillRect(0,0,128,180)
    ctx.globalAlpha=.12;ctx.fillStyle=fold;ctx.fillRect(0,0,128,180);ctx.globalAlpha=1
    for (const x of [4,12,108,116]) {
      ctx.fillStyle=edge;ctx.fillRect(x,2,5,178)
    }
    for(const y of [12,24,64,108,152,169]){
      ctx.fillStyle=edge;ctx.fillRect(7,y,114,5)
      for(let x=23;x<108;x+=11){ctx.fillStyle=thread;ctx.fillRect(x,y,3,2)}
    }
    for(const y of [44,88,132]){
      ctx.beginPath();ctx.moveTo(64,y-13);ctx.lineTo(82,y);ctx.lineTo(64,y+13);ctx.lineTo(45,y);ctx.closePath()
      ctx.fillStyle=edge;ctx.fill();ctx.fillStyle=thread;ctx.fillRect(60,y-4,8,8)
    }
    ctx.strokeStyle='rgba(62,49,39,.14)';ctx.lineWidth=.64
    for(let x=0;x<128;x+=3.1){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,180);ctx.stroke()}
    ctx.fillStyle=thread
    for(let x=1;x<128;x+=3.5)ctx.fillRect(x,179,1.35,10+(hash(Math.round(x),11)%4))
  })
}

function foliageImage(bloom?: readonly [string, string]) {
  return picture(96, 96, (ctx) => {
    const blades=[[14,33,-17],[22,49,-9],[33,55,7],[41,73,-10],[49,44,16],[60,65,8],[69,46,17],[78,36,13]]
    blades.forEach(([x,length,lean],i)=>{
      const y=95-length
      const tone=ctx.createLinearGradient(x,y,x,93)
      tone.addColorStop(0,i%2?'#9ca47e':'#7d916f');tone.addColorStop(1,'#566b52')
      ctx.beginPath();ctx.moveTo(x-2,96);ctx.bezierCurveTo(x+2,68,x+lean-4,y+12,x+lean,y)
      ctx.bezierCurveTo(x+lean+6,y+9,x+7,77,x+2.5,96);ctx.closePath();ctx.fillStyle=tone;ctx.fill()
      if(!bloom||i%2===0)return
      for(let petal=0;petal<5;petal++){
        const a=petal*2*Math.PI/5
        ctx.beginPath();ctx.ellipse(x+lean+2.7*Math.sin(a),y+2.7*Math.cos(a),3.1,1.9,-a,0,2*Math.PI)
        ctx.fillStyle=bloom[0];ctx.fill()
      }
      ctx.beginPath();ctx.arc(x+lean,y,1.9,0,2*Math.PI);ctx.fillStyle=bloom[1];ctx.fill()
    })
  })
}

function oliveLeafGeometry() {
  const result=new BufferGeometry()
  result.setAttribute('position',new Float32BufferAttribute([0,0,-.5,-.31,0,-.1,-.23,0,.27,0,0,.5,.24,0,.27,.34,0,-.1,.04,.12,0],3))
  result.setAttribute('uv',new Float32BufferAttribute([.5,0,.06,.37,.20,.77,.5,1,.8,.77,.96,.37,.55,.5],2))
  result.setIndex([0,1,6,1,2,6,2,3,6,3,4,6,4,5,6,5,0,6])
  result.computeVertexNormals()
  return result
}

function oliveSprayImage() {
  return picture(256,256,c=>{
    c.scale(2,2)
    for(let twig=0;twig<7;twig++){
      const tilt=(twig-3)*.21, baseX=66+(twig%3-1)*4, baseY=110-twig%2*13
      const tx=baseX+Math.sin(tilt)*87, ty=20+hash(twig,97)%21
      c.strokeStyle=twig%2?'#74674a':'#575644';c.lineWidth=1.65
      c.beginPath();c.moveTo(baseX,baseY);c.quadraticCurveTo(baseX+tilt*24,64,tx,ty);c.stroke()
      for(let pair=0;pair<6;pair++)for(const direction of [-1,1]){
        const fraction=(pair+.9)/7
        const bottom=baseY+(ty-baseY)*fraction
        const left=baseX+(tx-baseX)*fraction
        const reach=(10+hash(pair+twig*7,direction+48)%11)*(1.16-fraction*.42)*direction
        const crown=bottom-7-hash(pair+twig*6,direction+89)%16
        const middle=(left*2+(left+reach))/3
        const glint=c.createLinearGradient(left,bottom,left+reach,crown)
        glint.addColorStop(0,'#48513b');glint.addColorStop(.48,twig%2?'#87925c':'#858c65')
        glint.addColorStop(1,twig%3===0?'#dacb91':'#b8bb87')
        c.fillStyle=glint
        // Mirror both control points with the leaf. Without the sign, half
        // the tips collapse into hairline slivers as the mip level changes.
        c.beginPath();c.moveTo(left,bottom);c.quadraticCurveTo(middle-3.6*direction,crown+2,left+reach,crown)
        c.quadraticCurveTo(middle+6.2*direction,crown+13,left,bottom);c.fill()
        c.strokeStyle='rgba(211,215,178,.38)';c.lineWidth=.73
        c.beginPath();c.moveTo(left,bottom);c.lineTo(left+reach*.84,crown+2);c.stroke()
      }
    }
  })
}

// A soft penumbra under the olives. Reuse a single cutout for all trees;
// projecting real alpha-tested leaves into a much bigger shadow map is costly.
function olivePenumbra() {
  return picture(256,256,c=>{
    for(let cluster=0;cluster<35;cluster++){
      const a=cluster*2.39996, radius=79*Math.sqrt(cluster/35)
      const x=128+radius*Math.cos(a), y=128+radius*Math.sin(a)
      for(let j=0;j<32;j++){
        const angle=j*2.39996+a, r=hash(cluster+48,j)/255*28
        const px=x+r*Math.cos(angle),py=y+r*Math.sin(angle)
        c.fillStyle='rgba(48,49,57,.18)'
        c.beginPath()
        c.ellipse(px,py,4+hash(cluster,j+62)/44,2+hash(cluster,j+9)/112,angle,0,Math.PI*2)
        c.fill()
      }
    }
  })
}

function linenCanopy(width:number,depth:number){
  const geometry=new PlaneGeometry(width,depth,24,9)
  const pos=geometry.getAttribute('position')
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),v=pos.getY(i)/depth+.5
    const hem=.065*Math.sin(x*7.8+v*.9)+.025*Math.cos(x*19+.7)
    pos.setXYZ(i,x,-.48*v-.13*Math.sin(v*Math.PI)+(hem*v*v),depth*v)
  }
  geometry.computeVertexNormals()
  const skirt=new PlaneGeometry(width,.32,24,4)
  const seam=skirt.getAttribute('position')
  for(let i=0;i<seam.count;i++){
    const x=seam.getX(i),v=.5-seam.getY(i)/.32
    const hem=.065*Math.sin(x*7.8+.9)+.025*Math.cos(x*19+.7)
    seam.setXYZ(i,x,-.48+hem-.32*v+.054*v*Math.cos(x*6.9),depth+.074*Math.sin(v*Math.PI))
  }
  skirt.computeVertexNormals()
  const sewn=mergeGeometries([geometry,skirt])!
  geometry.dispose();skirt.dispose()
  return sewn
}

export function buildUnblindWorldScenery(scene: Scene, onAssetReady?: () => void) {
  const root = new Group()
  root.name = 'Bible World · limestone quarter'
  scene.add(root)
  const oldBackground = scene.background
  const oldFog = scene.fog
  const sky = new Color('#85aad8')
  // Aerial haze matches the dome near the horizon (#c5d7ed in the render).
  // The old near-white fog at far=96 peaked right at the skyline, so the far
  // ridge and its alpha-tested cypress turned into chalk-white cut-out outlines
  // against the blue sky. Keeping the far ridge inside the fog range and tinting
  // the haze to the sky leaves soft blue-green distant trees instead.
  const fog = new Fog('#c5d6ea', 23, 140)
  scene.background = sky
  scene.fog = fog
  const ambient = new HemisphereLight('#e4efff', '#e0b28e', 1.89)
  // Broad skylight reflected from the limestone facing the shaded side of
  // the street. No second shadow map; fade it with the scene at dusk.
  const bounce = new DirectionalLight('#fff2e4', .64)
  bounce.position.set(8, 4, -13)
  root.add(ambient, bounce)
  const sunlight = new DirectionalLight('#ffecd6', 2.84)
  sunlight.position.set(-33, 39, 23)
  sunlight.target.position.set(0,0,-4)
  sunlight.castShadow=true
  sunlight.shadow.mapSize.set(2048,2048)
  const shadow=sunlight.shadow.camera
  shadow.left=shadow.bottom=-37
  shadow.right=shadow.top=37
  shadow.near=.4
  shadow.far=115
  sunlight.shadow.normalBias=.026
  sunlight.shadow.bias=-.00013
  sunlight.shadow.radius=2.4
  root.add(sunlight,sunlight.target)

  const geometries = new Set<BufferGeometry>()
  const materials = new Set<Material>()
  const textures = new Set<CanvasTexture>()
  const tileCanvases = new Map<Tile, TilePair>()
  const tileTextures = new Map<string,{map:CanvasTexture;bumpMap:CanvasTexture|null}>()
  const materialCache = new Map<string, MeshStandardMaterial>()
  const cube = new BoxGeometry(1, 1, 1)
  const quad = new PlaneGeometry(1, 1)
  const arch = voussoirGeometry()
  const pot = new LatheGeometry([[.145,0],[.184,.045],[.224,.128],[.246,.244],[.238,.315],[.209,.40],[.145,.459],[.125,.504],[.15,.532],[.145,.574],[.105,.584],[.101,.484],[0,.465]].map(([r,y]) => new Vector2(r,y)), 16)
  geometries.add(cube).add(quad).add(arch).add(pot)
  const reusable = new Object3D()
  const cubeInstances = new Map<Material, Matrix4[]>()
  const chamferParts = new Map<Material, BufferGeometry[]>()
  const quadInstances = new Map<Material, Matrix4[]>()
  const archInstances = new Map<Material, Matrix4[]>()
  const potInstances = new Map<Material, Matrix4[]>()
  const fruitInstances = new Map<Material, Matrix4[]>()
  const fruitGeometry=new SphereGeometry(1,9,6)
  geometries.add(fruitGeometry)
  let disposed = false

  function texture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1, color=true) {
    const result = new CanvasTexture(canvas)
    if(color)result.colorSpace = SRGBColorSpace
    result.magFilter = LinearFilter
    result.minFilter = LinearMipmapLinearFilter
    result.anisotropy=4
    result.wrapS = result.wrapT = RepeatWrapping
    result.repeat.set(repeatX, repeatY)
    textures.add(result)
    return result
  }

  function material(tile: Tile, tint: string, repeatX = 1, repeatY = 1) {
    const key = `${tile}:${tint}:${repeatX}:${repeatY}`
    const existing = materialCache.get(key)
    if (existing) return existing
    const canvas = tileCanvases.get(tile) ?? createBibleWorldMaterialTile(tile)
    tileCanvases.set(tile, canvas)
    const textureKey=`${tile}:${repeatX}:${repeatY}`
    const surfaces=tileTextures.get(textureKey)??{
      map:texture(canvas.color,repeatX,repeatY),
      bumpMap:tile==='grass'||tile==='roof'?null:texture(canvas.relief,repeatX,repeatY,false),
    }
    tileTextures.set(textureKey,surfaces)
    const result = new MeshStandardMaterial({ color: tint,...surfaces, roughness:tile==='clay'?.77:.90,
      bumpScale:tile==='stone'?.11:tile==='wall'?.085:tile==='timber'?.026:.016 })
    materialCache.set(key, result)
    materials.add(result)
    return result
  }

  function decal(canvas: HTMLCanvasElement, alphaTest = .40) {
    const result = new MeshStandardMaterial({ map: texture(canvas), side: DoubleSide, alphaTest,
      alphaToCoverage:true, roughness:.83 })
    materials.add(result)
    return result
  }

  let elevation = 0
  function staticInstance(batch: Map<Material, Matrix4[]>, mat: Material, x: number, y: number, z: number, width: number, height: number, depth: number, rx = 0, ry = 0, rz = 0) {
    reusable.position.set(x, y + elevation, z)
    reusable.rotation.set(rx, ry, rz)
    reusable.scale.set(width, height, depth)
    reusable.updateMatrix()
    const group = batch.get(mat) ?? []
    group.push(reusable.matrix.clone())
    batch.set(mat, group)
  }

  function block(mat: Material, x: number, y: number, z: number, width: number, height: number, depth: number, angle = 0) {
    staticInstance(cubeInstances, mat, x, y, z, width, height, depth, 0, 0, angle)
  }

  function easedBlock(mat: Material, x: number, y: number, z: number, w: number, h: number, d: number, bevel: number) {
    const parts = chamferParts.get(mat) ?? []
    parts.push(chamferGeometry(w, h, d, bevel).translate(x, y, z))
    chamferParts.set(mat, parts)
  }

  function plane(mat: Material, x: number, y: number, z: number, width: number, height: number, turn = 0, horizontal = false) {
    if (!mat.transparent) {
      staticInstance(quadInstances, mat, x, y, z, width, height, 1, horizontal ? -Math.PI / 2 : 0, turn)
      return
    }
    const object = new Mesh(quad, mat)
    object.position.set(x, y, z)
    object.scale.set(width, height, 1)
    if (horizontal) object.rotation.x = -Math.PI / 2
    else object.rotation.y = turn
    root.add(object)
  }

  const stone = material('wall', '#f1e2c7', 2, 1)
  const street = material('stone', '#f9eee5', 2.19, 26)
  const grass = material('grass', '#c7c8a0', 31, 31)
  const square = material('stone', '#f6e9dc', 12, 4)
  const sideRoad = material('stone', '#eee2cd', 20, 2)
  const timber = material('timber', '#d1a47f', 1, 1)
  const trim = material('timber', '#dbbc94', 2, 1)
  const dark = material('timber', '#9e907e')
  const step = material('stone', '#f0e3cd')
  const frame = material('wall', '#fff0d7')
  const walls = {
    cream: material('wall', '#f8edda', 2, 1.75),
    rose: material('wall', '#efd5be', 2, 1.75),
    sage: material('wall', '#ece5cb', 2, 1.75),
    butter: material('wall', '#f1ddb7', 2, 1.75),
  }
  const roofs = {
    terracotta: material('roof', '#efd4b0', 2, 2),
    slate: material('roof', '#c0bdae', 2, 2),
    olive: material('roof', '#dfd8b6', 2, 2),
  }
  const houseWindow = decal(windowImage())
  const houseDoor = decal(doorImage())
  const courtyardDoor = decal(doorImage(true))
  const fabrics = [
    decal(textileImage(['#9b5447', '#d6a166', '#e9cfa4'])),
    decal(textileImage(['#567d76', '#bc9b6d', '#e9d7ad'])),
    decal(textileImage(['#ac7850', '#dbab75', '#f4dfb5'])),
  ] as const
  const blades = decal(foliageImage())
  const flowers = [
    decal(foliageImage(['#dab779', '#f1d89c'])),
    decal(foliageImage(['#ae7e73', '#e1b28f'])),
    decal(foliageImage(['#d3c5a3', '#f7e3b7'])),
  ] as const
  const lampGlow = new MeshBasicMaterial({ color: '#eec779' })
  materials.add(lampGlow)
  const shutters = material('timber', '#7b9384', 1, 1)
  const iron = material('timber', '#777976', 1, 1)
  const soil = material('grass', '#c3a281', 1, 1)
  const stoneRim = material('stone', '#ddd2b9')
  const clay = material('clay', '#c99a7d')
  const glazedClay = material('clay', '#90a89b')
  const wicker=material('cloth','#9d744b',5,2.2)
  const fruit=[material('clay','#e75936'),material('clay','#ffc25f'),material('clay','#c13d24')]
  const basket=new LatheGeometry([[.11,0],[.27,.02],[.32,.05],[.38,.15],[.41,.21],[.42,.23],[.41,.257],[.39,.257],[.384,.22],[.34,.13],[.15,.069],[0,.062]].map(([r,y])=>new Vector2(r,y)),18)
  const basketInstances = new Map<Material, Matrix4[]>()
  geometries.add(basket)
  const awning=new MeshStandardMaterial({side:DoubleSide,roughness:.96,
    map:texture(picture(224,128,c=>{
      c.fillStyle='#c2836b';c.fillRect(0,0,224,128)
      for(let x=0;x<224;x+=32){
        c.fillStyle='#b26d58';c.fillRect(x,0,13,128)
        c.fillStyle='#e7c3a2';c.fillRect(x+15,0,5,128)
        c.fillStyle='#dba88a';c.fillRect(x+21,0,2,128)
      }
      c.fillStyle='rgba(98,48,33,.13)'
      for(let y=0;y<128;y+=3)c.fillRect(0,y,224,1)
      c.fillStyle='rgba(249,222,184,.13)'
      for(let x=0;x<224;x+=2)c.fillRect(x,0,1,128)
    })),bumpMap:texture(createBibleWorldMaterialTile('cloth').relief,2,2,false),bumpScale:.02})
  materials.add(awning)
  const contactShadow = new MeshBasicMaterial({
    map: texture(picture(32, 32, (ctx) => {
      for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
        const radius = Math.hypot(Math.max(0, Math.abs(x - 15.5) - 6), Math.max(0, Math.abs(y - 15.5) - 7)) / 9
        const shade = Math.round(Math.max(0, 1 - radius) ** 1.30 * 15) / 42
        ctx.fillStyle = `rgba(80,76,66,${shade})`
        ctx.fillRect(x, y, 1, 1)
      }
    })), transparent: true, depthWrite: false, opacity: .46,
  })
  materials.add(contactShadow)
  const skyMap=texture(skyDomeMap())
  const skyGeometry=new SphereGeometry(99,40,24)
  const skyMaterial=new MeshBasicMaterial({map:skyMap,side:BackSide,fog:false,depthWrite:false,toneMapped:false})
  const dome=new Mesh(skyGeometry,skyMaterial)
  dome.position.set(0,-4,-6)
  // Render last in the opaque pass; covered sky fragments then fail early Z.
  dome.renderOrder=2
  geometries.add(skyGeometry)
  materials.add(skyMaterial)
  root.add(dome)

  // Split only at slope changes. The entire flat city needs very few vertices.
  function conform(geo: PlaneGeometry, x: number, z: number) {
    const pos = geo.getAttribute('position')
    for (let i = 0; i < pos.count; i++) pos.setZ(i, jerusalemHeight(x + pos.getX(i), z - pos.getY(i)))
    geo.computeVertexNormals()
    return geo
  }
  function ground(mat: Material, x: number, z: number, w: number, d: number, y: number, nx: number, nz: number) {
    const mesh = placeGeometry(conform(new PlaneGeometry(w, d, nx, nz), x, z), mat, x, y, z)
    mesh.rotation.x = -Math.PI / 2
    mesh.castShadow = false
  }
  // Non-uniform samples on a single continuous terrain (denser on the sides of the valley).
  const xs = [-94, -44, -24, ...Array.from({length: 13}, (_, i) => -23+i*.45), -10, -6, -5.5, -5, -4.5, -4, 4, 4.5, 5, 5.5, 6, 14,
    ...Array.from({length: 61}, (_, i) => 15 + i*.45), 50, 94]
  const zs = [-100, -36, -19, ...Array.from({length: 15}, (_, i) => -17+i*.5), 0, 14, ...Array.from({length: 12}, (_, i) => 14.5+i*.5), 32, 90]
  const terrain = new PlaneGeometry(1, 1, xs.length - 1, zs.length - 1)
  zs.forEach((z,j)=>xs.forEach((x,i)=>{
    const n=j*xs.length+i
    terrain.getAttribute('position').setXYZ(n,x,-z,jerusalemHeight(x,z))
    terrain.getAttribute('uv').setXY(n,x/188,-z/190)
  }))
  terrain.computeVertexNormals()
  const earth = placeGeometry(terrain, grass, 0, -.04, 0)
  earth.rotation.x = -Math.PI / 2
  earth.castShadow = false
  function paving(key: keyof typeof WORLD_PAVING, mat: Material, y: number) {
    const { x, z, width, depth } = WORLD_PAVING[key]
    ground(mat, x, z, width, depth, y, Math.ceil(width*2), 3)
  }
  const road=WORLD_PAVING.main
  const roadMesh=new PlaneGeometry(road.width,road.depth,12,112)
  const roadUV=roadMesh.getAttribute('uv')
  for(let i=0;i<roadUV.count;i++){
    const u=roadUV.getX(i), v=roadUV.getY(i)
    const x=u*road.width, z=v*road.depth
    const drift=.062*Math.sin(z*.77+x*.86)+.021*Math.cos(z*2.3-x*.6)
    const wear=.055*Math.sin(z*1.07-x*.65)+.018*Math.cos(z*3.12+x*2.7)
    roadUV.setXY(i,u+drift/road.width,v+wear/road.depth)
  }
  const promenade=placeGeometry(conform(roadMesh,road.x,road.z),street,road.x,-.013,road.z)
  promenade.rotation.x=-Math.PI/2
  promenade.castShadow=false
  paving('square', square, -.019)
  paving('southLane', sideRoad, -.018)
  paving('northLane', sideRoad, -.017)
  paving('fountainCourt', material('stone','#efe3d8',3.2,3.1),-.020)
  paving('marketCourt', material('stone','#eee2d4',2.6,5.2),-.020)
  paving('forecourt', material('stone', '#eee2c8', 3, 2), -.009)
  plane(material('stone','#f1e6d9',4.0,10.9),.10,-.026,-1.3,11.65,30.5,0,true)
  for (const x of [-3.11, 3.11]) {
    for (let z = -16; z <= 13.5; z += .86) {
      if (z > -9 && z < 0 || z > 7.1 && z < 10.2 || x<0&&z>=0&&z<=7.5 || x>0&&z<2.9) continue
      block(frame, x, -.03, z, .19, .085, .79)
    }
  }

  function herb(mat: Material, x: number, y: number, z: number, width: number, height: number, angle: number) {
    plane(mat, x, y + height / 2, z, width, height, angle)
    plane(mat, x, y + height / 2, z, width * .91, height * .98, angle + Math.PI / 2)
  }

  function lamp(x: number, y: number, wallZ: number, scale = 1) {
    block(iron, x, y + .18*scale, wallZ + .120, .065*scale, .085*scale, .22)
    block(iron, x, y + .11*scale, wallZ + .225, .18*scale, .067*scale, .15)
    block(lampGlow, x, y, wallZ + .228, .131*scale, .158*scale, .106)
    block(iron, x, y - .10*scale, wallZ + .225, .156*scale, .066*scale, .13)
  }

  function planter(x: number, y: number, z: number, w: number, color: Material) {
    block(timber, x, y + .08, z, w, .16, .22)
    block(trim, x, y + .15, z + .09, w + .05, .043, .058)
    for (const side of [-1, 1]) block(dark, x + side * w * .28, y - .050, z - .048, .08, .125, .122)
    for (let i = 0; i < 3; i++) herb(color, x + (i - 1) * w * .31, y + .13, z, .29, .32 + (i % 2) * .12, i / 3)
  }

  function archFrame(mat: Material, x: number, base: number, z: number, radius: number, rise: number, jambHeight: number, reveal: number, turn = 0) {
    staticInstance(archInstances, mat, x, base + jambHeight, z, radius, rise, reveal, 0, turn)
    const cosine = Math.cos(turn), sine = Math.sin(turn)
    const courses = Math.max(2, Math.ceil(jambHeight / .32))
    const courseHeight = jambHeight / courses
    for (const side of [-1, 1]) for (let layer = 0; layer < courses; layer++) {
      const offset = side * radius * .895
      staticInstance(cubeInstances, mat, x + cosine * offset, base + (layer + .5) * courseHeight, z - sine * offset,
        radius * .211, courseHeight - .012, reveal, 0, turn)
    }
  }

  function roofTerrace(x: number, y: number, z: number, w: number, d: number, cover: Material, height: number) {
    easedBlock(cover, x, y + .07, z, w + .12, .16, d + .12, .055)
    for (const side of [-1, 1]) {
      block(stone, x + side * (w / 2 - .095), y + height / 2, z, .19, height, d)
      block(stone, x, y + height / 2, z + side * (d / 2 - .095), w, height, .19)
      easedBlock(frame, x + side * (w / 2 - .095), y + height + .055, z, .245, .11, d + .05, .027)
      easedBlock(frame, x, y + height + .055, z + side * (d / 2 - .095), w + .05, .11, .245, .027)
    }
  }

  function frontWindow(x: number, y: number, z: number, width: number, height: number) {
    plane(houseWindow, x, y, z, width, height)
    easedBlock(frame, x, y - height * .51, z + .065, width + .23, .115, .24, .036)
  }

  function residence(building: WorldBuilding, index: number) {
    const { x, z, width: w, depth: d, height: h, kind } = building
    const wall = building.id === 'west-north-home' ? walls.butter : walls[building.wall]
    const cover = roofs[building.roof]
    const front = z + d / 2
    const shop = kind === 'shop'
    plane(contactShadow, x + .45, -.003, z - .36, w*1.72, d*1.55, 0, true)
    easedBlock(stone, x, .20, z, w + .04, .40, d + .045, .065)
    easedBlock(wall, x, (h + .40) / 2, z, w, h - .40, d, .096)
    roofTerrace(x, h, z, w, d, cover, .44 + (index % 3) * .11)
    easedBlock(frame, x, h - .245, front + .041, w, .112, .13, .036)
    if (index%3 !== 1) {
      const setback = [0, 2, 4, 7].includes(index) ? .80 : .61
      const upperX = x + (index%2 ? -1 : 1) * w * .17
      easedBlock(wall, upperX, h+setback*.53, z-d*.15, w*.47, setback, d*.48, .07)
      roofTerrace(upperX, h+setback, z-d*.15, w*.47, d*.48, cover, .23)
    }
    const visibleSide = -Math.sign(x)
    for (const sign of [-1, 1]) {
      for (let course = 0; course < 6; course++) {
        if ((course + index)%2 === 0) block(frame, x + sign*(w/2 - .22), .52+course*.54, front+.030, .41, .225, .08)
      }
      const sideX = x + sign * (w / 2+.023)
      const turn = sign * Math.PI / 2
      for (const direction of [-1, 1]) {
        const sideZ = z + direction * (d * .248)
        plane(houseWindow, sideX, h*.57, sideZ, .84, 1.02, turn)
        archFrame(frame, sideX + sign*.04, h*.57 - .48, sideZ, .57, .31, .79, .15, turn)
        easedBlock(frame, sideX, h*.57-.56, sideZ, .23, .13, 1.19, .027)
        if (sign === visibleSide && direction === 1) {
          block(shutters, sideX + .075 * sign, h*.57, sideZ + .54, .074, 1.06, .19)
          if (index === 0 || shop) {
            const runnerZ = sideZ + .77
            block(timber, sideX + sign*.13, h*.70, runnerZ, .15, .065, .71)
            plane(fabrics[index % fabrics.length], sideX + sign*.145, h*.70-.46, runnerZ, .58, .91, turn)
          }
        }
      }
    }
    const doorX = x + (index % 2 ? .36 : -.3)
    plane(building.id === 'west-north-home' ? courtyardDoor : houseDoor, doorX, 1.15, front+.055, 1.05, 2.12)
    archFrame(frame, doorX, .080, front+.045, .70, .43, 1.70, .16)
    easedBlock(step, doorX, .058, front+.105, 1.46, .116, .31, .044)
    plane(step, doorX, -.006, front+.63, 1.47, 1.15, 0, true)
    lamp(doorX + (index % 2 ? .93 : -.93), 1.92, front)
    for (const sign of [-1, 1]) {
      const windowX = x + sign * w*.29
      const windowY = shop ? 1.69 : 2.07
      const width = shop ? 1.19 : .88
      frontWindow(windowX, windowY, front+.051, width, 1.18)
      archFrame(frame, windowX, windowY-.59, front+.055, width*.63, .35, .95, .16)
      if (!shop && (index + sign)%3 === 0) planter(windowX, 1.29, front + .14, .83, flowers[index % flowers.length])
      if (!shop && sign === visibleSide) {
        const jarX = x + sign * w * .35
        staticInstance(potInstances, clay, jarX, .006, front + .105, .83, .93, .83)
        herb(blades, jarX, .40, front+.10, .45, .51, .5)
      }
    }
    if (shop) {
      const canopyMaterial=material('cloth',index%2?'#cca086':'#bb8c77',2.05,1)
      canopyMaterial.side=DoubleSide
      placeGeometry(linenCanopy(4.95,1.24),canopyMaterial,x,2.93,front+.020)
      block(timber, x, 2.64, front+1.18, 4.80, .065, .071)
      for(const side of [-1,1])block(timber,x+side*2.25,2.62,front+.59,.089,.09,1.18)
      for (const side of [-1, 1]) {
        const stallX = x + side*w*.278
        block(timber, stallX, .73, front+.15, 1.64, .115, .30)
        block(dark, stallX, .375, front+.10, 1.50, .66, .19)
        block(timber, stallX, 2.42, front+.305, 1.62, .062, .065)
        plane(fabrics[(index + (side>0 ? 1 : 0)) % fabrics.length], stallX - side*.33, 1.86, front+.318, .66, 1.10)
        staticInstance(potInstances, side < 0 ? glazedClay : clay, stallX + side*.43, .796, front + .173, .62, .67, .62)
        staticInstance(potInstances, clay, stallX + side*.65, .796, front + .13, .39, .49, .39)
      }
      if(building.id==='east-shop'){
        const { side,laneZ,posts,counter,canopyDepth,canopyWidth }=WORLD_MARKET
        const canopy=placeGeometry(linenCanopy(canopyWidth,canopyDepth),awning,side-.030,3.12,laneZ)
        canopy.rotation.y=-Math.PI*.5
        block(timber,side-1.60,2.63,laneZ,.080,.081,5.69)
        for(const post of posts){
          easedBlock(timber,post.x,1.31,post.z,.119,2.65,.121,.026)
          easedBlock(frame,post.x,.15,post.z,post.width,.30,post.depth,.038)
          block(timber,side-.82,2.66,post.z,1.74,.11,.091)
        }
        const {x:counterX,z:counterZ}=counter
        easedBlock(trim,counterX,.91,counterZ,counter.width,.121,counter.depth,.032)
        for(const y of [.28,.46])easedBlock(timber,counterX,y,counterZ,.67,.060,2.39,.018)
        for(const zSign of [-1,1])for(const xSign of [-1,1]){
          easedBlock(timber,counterX+xSign*.27,.46,counterZ+zSign*1.10,.106,.86,.118,.019)
        }
        for(let basketKey=0;basketKey<3;basketKey++){
          const bz=counterZ+(basketKey-1)*.78
          staticInstance(basketInstances,wicker,counterX-.065,.967,bz,.92,.93,.92)
          for(let i=0;i<13;i++){
            const a=i*2.39996
            const r=Math.sqrt(i/13)*.30
            const size=.09+hash(basketKey*6,i+12)/255*.024
            staticInstance(fruitInstances,fruit[i%5===0?(basketKey+1)%3:basketKey],counterX-.065+Math.sin(a)*r,1.18+.214*(1-r/.32),bz+Math.cos(a)*r,size,size*.93,size)
          }
        }
        // An open hanging basket sits above the counter, out of the player's path.
        const basketX=posts[0].x+.08,basketZ=counterZ+.79
        staticInstance(basketInstances,wicker,basketX,1.91,basketZ,.66,1.20,.66)
        for(const sign of [-1,1])block(trim,basketX+.107*sign,2.45,basketZ,.022,.53,.022,-.4*sign)
        herb(flowers[0],basketX,2.14,basketZ,.58,.37,.5)
        staticInstance(potInstances,clay,WORLD_MARKET.pots[0].x,.009,WORLD_MARKET.pots[0].z,1.25,1.43,1.18)
        staticInstance(potInstances,glazedClay,WORLD_MARKET.pots[1].x,.013,WORLD_MARKET.pots[1].z,.94,.98,.95)
        herb(blades,WORLD_MARKET.pots[0].x,.785,WORLD_MARKET.pots[0].z,.50,.58,.23)
        herb(flowers[2],WORLD_MARKET.pots[1].x,.518,WORLD_MARKET.pots[1].z,.68,.69,1.0)
        plane(contactShadow,counterX,-.002,counterZ,1.36,3.03,0,true)
      }
    }
  }

  WORLD_BUILDINGS.forEach((building, index) => {
    if (building.kind !== 'temple') residence(building, index)
  })

  const precinct = new Group()
  precinct.position.set(WORLD_TEMPLE.x, 0, WORLD_TEMPLE.z)
  buildJerusalemTemple(precinct)
  const pools = new Group()
  buildJerusalemPools(pools)
  for (const landmark of [precinct, pools]) {
    landmark.traverse(node => {
      if (!(node instanceof Mesh)) return
      geometries.add(node.geometry)
      for (const mat of [node.material].flat()) materials.add(mat)
    })
    root.add(landmark)
  }
  for (const side of [-1, 1]) {
    const x = side*3.19
    staticInstance(potInstances, side<0 ? clay : glazedClay, x, .008, -19.39, .92, .91, .92)
    herb(blades, x, .45, -19.39, .69, .83, side*.7)
  }

  function placeGeometry(geo: BufferGeometry, mat: Material, x: number, y: number, z: number) {
    geometries.add(geo)
    const mesh = new Mesh(geo, mat)
    mesh.position.set(x, y, z)
    mesh.receiveShadow=true
    mesh.castShadow=!mat.transparent
    root.add(mesh)
    return mesh
  }

  function profile(points: readonly (readonly [number, number])[], sides = 16) {
    return new LatheGeometry(points.map(([radius, height]) => new Vector2(radius, height)), sides)
  }
  const well = WORLD_LANDMARK
  placeGeometry(profile([[0,0],[1.60,0],[1.75,.025],[1.81,.071],[1.80,.115],[1.73,.158],
    [1.58,.17],[1.56,.24],[1.56,.51],[1.60,.54],[1.61,.58],[1.59,.61],
    [1.47,.63],[1.4,.615],[1.33,.59],[1.30,.42],[0,.42]],38),
  frame, well.x, 0, well.z)
  // Segment the cap as individual cut stones rather than drawing one
  // texture over the full basin. The gaps are physical and catch sunlight.
  const capstones=[]
  for(let i=0;i<19;i++){
    const a=i*Math.PI*2/19+.008,b=(i+1)*Math.PI*2/19-.008
    const radii=[1.32,1.667] as const
    const wedge=new Shape()
    wedge.moveTo(radii[0]*Math.cos(a),radii[0]*Math.sin(a))
    wedge.absarc(0,0,radii[0],a,b,false)
    wedge.lineTo(radii[1]*Math.cos(b),radii[1]*Math.sin(b))
    wedge.absarc(0,0,radii[1],b,a,true)
    wedge.closePath()
    capstones.push(new ExtrudeGeometry(wedge,{depth:.101,bevelEnabled:true,bevelSize:.024,bevelThickness:.018,curveSegments:2,bevelSegments:2}).rotateX(-Math.PI/2))
  }
  placeGeometry(mergeGeometries(capstones)!,step,well.x,.60,well.z)
  capstones.forEach(item=>item.dispose())
  plane(contactShadow,well.x+.21,-.002,well.z-.17,4.32,4.1,0,true)
  const water = new MeshStandardMaterial({ color:'#77a1a5',roughness:.30,metalness:.12,emissive:'#0c242e' })
  const waterJet=new MeshStandardMaterial({color:'#d9f2f5',emissive:'#78979c',roughness:.20,metalness:.07,transparent:true,opacity:.59,depthWrite:false})
  const wetEdge=new MeshBasicMaterial({color:'#e2feff',transparent:true,opacity:.66,depthWrite:false})
  materials.add(water).add(waterJet).add(wetEdge)
  placeGeometry(new CylinderGeometry(1.335, 1.335, .015, 38, 1), water, well.x, .677, well.z).castShadow=false
  placeGeometry(profile([[0,.60],[.38,.60],[.38,.736],[.34,.79],[.295,.80],
    [.28,1.03],[.274,1.07],[.282,1.09],[.259,1.39],[.34,1.42],[.405,1.48],
    [.41,1.55],[.38,1.59],[.32,1.61],[.20,1.641],[.10,1.659],
    [.129,1.685],[.152,1.72],[.157,1.78],[.138,1.846],[.105,1.881],[.065,1.901],[0,1.912]], 18),
  frame, well.x, 0, well.z)
  const rim=new TorusGeometry(.13,.011,5,20)
  rim.rotateX(-Math.PI/2)
  geometries.add(rim)
  const rippleMeshes:Mesh[]=[]
  const streams:TubeGeometry[]=[]
  for(let stream=0;stream<4;stream++){
    const azimuth=(stream+.23)*Math.PI/2
    const x=Math.cos(azimuth),z=Math.sin(azimuth)
    const watercourse=new CatmullRomCurve3([
      new Vector3(x*.385,1.538,z*.385),new Vector3(x*.59,1.507,z*.59),new Vector3(x*.79,1.34,z*.79),
      new Vector3(x*.92,1.08,z*.92),new Vector3(x*1.04,.675,z*1.04),
    ])
    streams.push(new TubeGeometry(watercourse,15,.026,6,false))
    const ripple=new Mesh(rim,wetEdge)
    ripple.position.set(well.x+x*1.04,.697,well.z+z*1.04)
    root.add(ripple)
    rippleMeshes.push(ripple)
  }
  placeGeometry(mergeGeometries(streams)!,waterJet,well.x,0,well.z)
  streams.forEach(stream=>stream.dispose())

  const leafMaterial=(color:string)=>{
    const result=new MeshStandardMaterial({color,side:DoubleSide,roughness:.93})
    materials.add(result)
    return result
  }
  const oliveFaces=['#85945f','#adb475','#71855c','#b7b67b'].map(leafMaterial)
  const sprays=decal(oliveSprayImage(),.27)
  const penumbra=new MeshBasicMaterial({map:texture(olivePenumbra()),transparent:true,opacity:.63,depthWrite:false})
  materials.add(penumbra)
  const treeTones = {
    olive: [material('grass','#a5ac82'), material('grass','#c1c6a1'), material('grass','#939d77')],
    amber: [material('grass','#b8b48e'), material('grass','#c9c5a4'), material('grass','#aca782')],
    pine: [material('grass','#91a685'), material('grass','#a8b799'), material('grass','#85977e')],
  } as const
  const treeShadow = new MeshBasicMaterial({map:texture(picture(24,24, (ctx) => {
    for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
      const distance = Math.hypot((x-11.5)/11, (y-11.5)/10)
      if (distance >= 1) continue
      const shade = Math.round((1-distance)**.8 * 8) / 28
      ctx.fillStyle = `rgba(75,80,58,${shade})`
      ctx.fillRect(x,y,1,1)
    }
  })), transparent: true, depthWrite: false, opacity:.52})
  materials.add(treeShadow)
  const crown = new SphereGeometry(1, 11, 7)
  const distantCrown = new IcosahedronGeometry(1)
  const trunk = new CylinderGeometry(.42, .57, 1, 9, 1)
  const leaf=oliveLeafGeometry()
  geometries.add(crown).add(distantCrown).add(trunk).add(leaf)
  const crownInstances = new Map<Material, Matrix4[]>()
  const distantCrownInstances = new Map<Material, Matrix4[]>()
  const trunkInstances = new Map<Material, Matrix4[]>()
  const leafInstances = new Map<Material, Matrix4[]>()
  const sprayInstances = new Map<Material, Matrix4[]>()
  const branchDir=new Vector3(), branchUp=new Vector3(0,1,0)

  function branch(mat:Material, ax:number,ay:number,az:number,bx:number,by:number,bz:number,radius:number) {
    branchDir.set(bx-ax,by-ay,bz-az)
    reusable.position.set((ax+bx)*.5,(ay+by)*.5+elevation,(az+bz)*.5)
    reusable.scale.set(radius,branchDir.length()+.035,radius)
    reusable.quaternion.setFromUnitVectors(branchUp,branchDir.normalize())
    reusable.updateMatrix()
    const group=trunkInstances.get(mat)??[]
    group.push(reusable.matrix.clone());trunkInstances.set(mat,group)
  }

  function tree(x: number, z: number, size: number, shade: keyof typeof treeTones, shadow = true) {
    const [mid, top, low] = treeTones[shade]
    const s = size
    const leaves = shadow ? crownInstances : distantCrownInstances
    if (shadow) {
      // Static soft shadows all use the same ink and may be batched: their
      // overlap order does not change the result.
      staticInstance(quadInstances, treeShadow, x+.56*s, -.011, z-.37*s, 4.2*s, 3.45*s, 1, -Math.PI / 2)
      if(shade!=='pine'){
        staticInstance(quadInstances,penumbra,x+2.22*s,-.006,z-1.69*s,6.73*s,4.96*s,1,-Math.PI/2,0,x*.34)
      }
      branch(timber,x,0,z,x-.055*s,.72*s,z+.03*s,.57*s)
      branch(timber,x-.055*s,.67*s,z+.03*s,x-.20*s,1.67*s,z+.055*s,.47*s)
      if(shade==='pine') branch(timber,x-.20*s,1.61*s,z+.055*s,x,3.15*s,z-.025*s,.33*s)
      else for(let i=0;i<5;i++){
        const a=i*2.39996
        branch(dark,x+Math.cos(a)*.13*s,.06*s,z+Math.sin(a)*.16*s,x+Math.cos(a)*.49*s,.006,z+Math.sin(a)*.54*s,.15*s)
      }
    } else {
      block(timber, x, 1.14*s, z, .48*s, 2.3*s, .49*s)
    }
    const angle = (hash(Math.round(x * 4), Math.round(z * 4)) / 255 - .5) * .60
    const lobe = (mat: Material, dx: number, y: number, dz: number, w: number, h: number, d: number, lean = 0) => {
      staticInstance(leaves, mat, x+dx*s, y*s, z+dz*s, w*s, h*s, d*s, 0, angle, lean)
    }
    if (shade === 'pine') {
      lobe(low, -.10, 2.45, .04, 1.05, 1.23, .86, -.07)
      lobe(mid, .11, 3.29, -.08, .77, 1.39, .65, .06)
      lobe(top, .014, 4.20, -.02, .49, 1.10, .43, .02)
    } else if(!shadow) {
      lobe(low, -.72, 2.72, .14, 1.02, .74, .92, .19)
      lobe(mid, .68, 3.11, -.02, 1.13, .81, 1.03, -.14)
      lobe(top, -.27, 3.60, -.38, 1.26, .93, 1.14, .10)
    } else {
      // Branch termini anchor the matte foliage in actual 3D. Alpha-to-
      // coverage sprigs fill volume; sparse folded leaf geometry completes
      // the edges without round plastic lobes in the foreground.
      const clusters=[[-1.21,2.79,.24],[-.91,3.28,-.39],[-.23,3.71,-.39],[.69,3.23,-.51],
        [1.38,2.90,.43],[.40,3.26,.89],[-.36,3.41,.55],[-1.01,2.79,-.31],[.41,3.60,.16]]
      const streetOlive=shade==='olive'&&Math.abs(x)<8.1&&z>-20
      const foreground=streetOlive&&z>0
      if(streetOlive)clusters.push([1.14,3.55,-.33],[.62,2.74,.18],[-.29,2.92,-.62],[-1.28,3.34,.51])
      if(foreground){
        // Low gnarled arm supporting the overhang above the fountain.
        branch(dark,x-.20*s,1.58*s,z+.056*s,x+.54*s,2.24*s,z-.021*s,.36*s)
        branch(timber,x+.53*s,2.23*s,z-.021*s,x+1.06*s,2.65*s,z-.08*s,.255*s)
        branch(timber,x+1.06*s,2.64*s,z-.08*s,x+1.46*s,2.86*s,z-.19*s,.144*s)
        branch(timber,x+1.04*s,2.65*s,z-.08*s,x+1.23*s,3.04*s,z+.23*s,.091*s)
      }
      const treeSeed=Math.round(x*169+z*53)
      clusters.forEach(([cx,cy,cz],cluster)=>{
        const mx=(cx*.55-.15)*s,my=(cy*.55+.72)*s,mz=(cz*.61+.045)*s
        branch(cluster%2?timber:dark,x-.2*s,1.58*s,z+.056*s,x+mx,my,z+mz,.22*s)
        branch(timber,x+mx,my,z+mz,x+cx*s,cy*s,z+cz*s,.12*s)
        for(let i=0;i<(foreground?14:12);i++){
          const a=(i+.42*cluster)*2.39996+angle
          const extent=.24+(hash(treeSeed+cluster*47,i+8)/255)*.48
          const p=(hash(treeSeed+cluster*31,i+123)/255-.46)*(foreground?.73:1.04)
          const px=cx+Math.cos(a)*extent,py=cy+p,pz=cz+Math.sin(a)*extent
          staticInstance(sprayInstances,sprays,x+px*s,py*s,z+pz*s,
            (1.16+extent*.66)*s,(1.10+extent*.37)*s,1,-.43+.91*p,a,.81*Math.cos(a*.91))
        }
        for(let i=0;i<22;i++){
          const a=(i+.28*cluster)*2.39996
          const b=(hash(treeSeed+cluster*31,i+123)/255-.5)*2.37
          const extent=.44+(hash(treeSeed+cluster*47,i+8)/255)*.44
          const px=cx+Math.cos(a)*extent*Math.cos(b),py=cy+Math.sin(b)*.63,pz=cz+Math.sin(a)*extent*Math.cos(b)
          const length=.15+(hash(treeSeed,i+cluster*13)/255)*.15
          staticInstance(leafInstances,oliveFaces[(i+cluster)%4],x+px*s,py*s,z+pz*s,
            length*.51*s,length*.44*s,length*s,.36+b*.58,a,.29*Math.cos(a*.76))
        }
      })
    }
  }

  WORLD_TREES.forEach(({x,z,size,shade})=>{
    elevation = jerusalemHeight(x,z)
    tree(x,z,size,shade)
  })
  elevation = 0
  // Continuation of the west canopy's shadow: scattered leaves rather than a
  // solid patch. Only the low-contrast silhouette reaches the camera's feet.
  staticInstance(quadInstances,penumbra,-2.37,-.006,11.55,7.62,7.58,1,-Math.PI/2,0,.69)
  staticInstance(quadInstances,penumbra,2.25,-.006,13.65,6.22,4.81,1,-Math.PI/2,0,1.37)
  const hill = new IcosahedronGeometry(1, 2)
  geometries.add(hill)
  const hillInstances = new Map<Material, Matrix4[]>()
  // A belt of raised meadows and a second, cooler ridge create parallax instead
  // of a flat horizon. Both sit wholly beyond the town's collision boundary.
  const nearHills = [material('grass','#d5cbb9'), material('grass','#c6bc9e'), material('grass','#dbd0b8')]
  const farHills = [material('grass','#adb6be'), material('grass','#b9c1c9'), material('grass','#a9b1bb')]
  for (let i = 0; i < 15; i++) {
    if(i>=6&&i<=9)continue
    const angle = i / 15 * Math.PI * 2
    const r = 82 + (i % 3)*3
    staticInstance(hillInstances, nearHills[i % 3], Math.sin(angle)*r, -1.10, Math.cos(angle)*r-5,
      23+(i%3)*3, 3.8+(i%4)*1.0, 16, .06, -angle, .052)
  }
  for (let i = 0; i < 13; i++) {
    const angle = (i+.35) / 13 * Math.PI * 2
    const r = 85 + (i%3)*4
    staticInstance(hillInstances, farHills[i % 3], Math.sin(angle)*r, -.28, Math.cos(angle)*r-5,
      28+(i%3)*3, 7+(i%5)*1.63, 19, -.045, -angle, -.038)
  }

  function ridgeSurface(x:number,t:number,far:boolean) {
    const along=far?x*.049:x*.065
    const shoulder=far?16.2:10.2
    const profile=Math.sin(Math.PI*t)**(far?1.28:1.70)
    const roll=(Math.cos(along*.91)+1)*.5*3.3+Math.sin(along*1.84)*2.1+
      Math.sin(along*3.62+t*2.6)*1.05+Math.sin(along*5.41-t*5.7)*.49+
      .29*Math.sin(11*along+4*t)+.16*Math.cos(21*along-3*t)
    return -1.15+(shoulder+roll)*profile+.35*Math.sin(along*4.84+t*8.0)
  }
  function buildNorthernRidge(far:boolean) {
    const span=far?221:160, start=far?-77:-52, depth=far?64:53
    const geometry=new PlaneGeometry(span,depth,far?72:67,far?12:15)
    const position=geometry.getAttribute('position')
    const colors=new Float32Array(position.count*3)
    const base=new Color(far?'#b4bacb':'#d6b9a2')
    const scrub=new Color(far?'#9da0bc':'#88916d')
    const bright=new Color(far?'#bec5d2':'#edd6ad')
    const blended=new Color()
    for(let i=0;i<position.count;i++){
      const x=position.getX(i),t=.5-position.getY(i)/depth
      const y=ridgeSurface(x,t,far)
      position.setXYZ(i,x,y,start-depth*t)
      const fine=(Math.sin(.77*x+8.4*t)+1)*.25+(Math.cos(x*.18-t*23)+1)*.26
      const vegetation=Math.max(0,Math.min(.83, (fine-.32)*.88))
      blended.copy(base).lerp(scrub,vegetation).lerp(bright,Math.max(0,.63-fine)*.53)
      colors.set([blended.r,blended.g,blended.b],i*3)
    }
    const index=geometry.getIndex()!
    for(let i=0;i<index.count;i+=3){const v=index.getX(i);index.setX(i,index.getX(i+1));index.setX(i+1,v)}
    geometry.setAttribute('color',new Float32BufferAttribute(colors,3))
    geometry.computeVertexNormals()
    const map=texture(createBibleWorldMaterialTile('grass').color,far?12:18,far?7:11)
    const finish=new MeshStandardMaterial({vertexColors:true,roughness:1,map,color:far?'#c7d4ee':'#fae3c7'})
    materials.add(finish)
    placeGeometry(geometry,finish,0,0,0).castShadow=false
  }
  buildNorthernRidge(true)
  buildNorthernRidge(false)
  const dryWall = material('wall', '#c6c2b3', 3, 1)
  const wallCoping = material('stone', '#ccc8b8', 2, 1)
  // The Kidron side is deliberately open outside the wall. The two breaks
  // are navigation passages, not identifications of the historical gates.
  for (const w of JERUSALEM_WALLS) {
    const eastWest = w.width > w.depth
    const length = Math.max(w.width, w.depth)
    const bays = Math.ceil(length/3.4)
    for (let i = 0; i < bays; i++) {
      const u = ((i+.5)/bays-.5)*length
      const x = w.x+(eastWest ? u : 0), z = w.z+(eastWest ? 0 : u)
      block(dryWall,x,w.height/2-.08,z,eastWest ? length/bays : w.width,w.height+.16,eastWest ? w.depth : length/bays)
      block(wallCoping,x,w.height+.06,z,eastWest ? length/bays : w.width+.1,.14,eastWest ? w.depth+.1 : length/bays)
      for (const side of [-1,1]) {
        const k = side*length/bays*.258
        block(stone,x+(eastWest?k:0),w.height+.34,z+(eastWest?0:k),eastWest?.78:.9,.46,eastWest?.92:.78)
      }
    }
  }
  for (const [x,z,w] of [[14.45,-8.9,5.2],[-17.5,-3.4,5.8]]) {
    block(walls.cream,x,4.45,z,1.28,.52,w+.76)
    block(wallCoping,x,4.78,z,1.47,.19,w+.97)
    for (const sign of [-1,1]) {
      const edge=z+sign*(w/2+.5)
      block(stone,x,2.29,edge,1.48,4.66,1)
      block(frame,x,3.14,edge,1.59,.24,1.17)
      block(wallCoping,x,4.83,edge,1.7,.38,1.34)
      for(let j=0;j<5;j++){
        const a = (j+.5)*Math.PI/10
        staticInstance(cubeInstances,frame,x,3.1+Math.sin(a)*1.16,z+sign*Math.cos(a)*(w/2-.04),
          1.29,.4,w*.165,sign*(Math.PI/2-a)*.6)
      }
    }
  }
  // An inhabited upper floor overlooking the southwestern quarter.
  const nightWall = material('wall','#916c53',3,2)
  const linen = material('cloth','#fff0ce')
  const basalt = material('wall','#877565')
  const flour = material('clay','#f2bb71')
  const cup = profile([[0,0],[.068,0],[.069,.017],[.047,.033],[.052,.067],[.085,.134],[.087,.16],[.074,.16],[.06,.104],[.03,.078],[0,.078]])
  const cupInstances = new Map<Material, Matrix4[]>()
  geometries.add(cup)
  const chamber = -9.2
  block(walls.cream,chamber,5.24,14.45,5.8,2.87,3.3)
  block(nightWall,chamber,5.14,16.11,5.06,2.12,.11)
  block(trim,chamber,4.15,16.89,5.56,.22,1.92)
  for (const dx of [-2.55,0,2.55]) {
    block(timber,chamber+dx,5.34,17.66,.17,2.65,.18)
    block(frame,chamber+dx,4.45,17.66,.28,.55,.29)
    block(trim,chamber+dx,6.44,17.66,.35,.25,.34)
  }
  block(timber,chamber,6.63,17.66,5.62,.22,.29)
  roofTerrace(chamber,6.75,15.36,5.92,5.01,roofs.terracotta,.21)
  for (let i = 0; i < 13; i++) block(dark,chamber-2.83+i*.47,6.68,18.01,.13,.16,.64)
  for(const dx of [-1.24,1.24]){
    const x=chamber+dx
    block(linen,x,4.74,17.2,1.95,.1,.8)
    for(const side of [-1,1]){
      block(timber,x+.78*side,4.48,17.24,.09,.46,.48)
      staticInstance(fruitInstances,flour,x+.53*side,4.84,17.37,.18,.065,.15)
    }
    staticInstance(potInstances,clay,x+.23,4.78,17.06,.48,.58,.48)
    // Carved cups, a low bread tray and hanging lamps, visible in the close-up.
    staticInstance(fruitInstances,clay,x-.35,4.795,17.11,.235,.04,.192)
    staticInstance(fruitInstances,flour,x-.35,4.862,17.11,.183,.068,.145)
    for (const side of [-1,1]) {
      staticInstance(cupInstances,glazedClay,x+side*.19,4.79,17.42,1,.95,1)
      staticInstance(fruitInstances,dark,x+.25*side,4.224,17.62,.40,.105,.145)
    }
    block(timber,x,5.96,16.24,2.43,.09,.12)
    block(iron,x-.36,5.78,16.44,.025,.74,.025)
    lamp(x-.36,5.35,16.15,1.3)
    plane(fabrics[0],x-.78,5.52,16.22,.55,1.36)
  }
  // A low, hand-cut rock face, threshold, burial bench and rolled stone.
  // Natural cut limestone has irregular strata, unlike dressed masonry.
  const limestone=texture(picture(192,192,ctx=>{
    const stone=ctx.createImageData(192,192)
    for (let y=0;y<192;y++) for(let x=0;x<192;x++) {
      const t=(x+y*192)*4
      const u=x/192, v=y/192
      const grain=periodicNoise(u,v,47,92)
      const vein=periodicNoise(u,v,6,911)
      const layer=Math.sin(46*v+10*vein)
      const l=205+layer*3.6+grain*14+vein*22+hash(x,y)*.035
      stone.data.set([l,l-6,l-15,255],t)
    }
    ctx.putImageData(stone,0,0)
  }))
  const boulders=['#d2b599','#e2caad','#e2c095','#b69b80'].map(color=>{
    const mat=new MeshStandardMaterial({map:limestone,bumpMap:limestone,bumpScale:.12,roughness:.97,color})
    materials.add(mat)
    return mat
  })
  const crags = new IcosahedronGeometry(1, 1)
  const cragPosition = crags.getAttribute('position')
  for (let i=0;i<cragPosition.count;i++) {
    const x=cragPosition.getX(i), y=cragPosition.getY(i), z=cragPosition.getZ(i)
    const facet=1+.118*Math.sin(6*x+7*y+5*z)+.06*Math.cos(5*z-x)
    cragPosition.setXYZ(i,x*facet,Math.min(.83,y*facet)+x*.09,z*facet)
  }
  crags.computeVertexNormals()
  geometries.add(crags)
  const roughInstances=new Map<Material,Matrix4[]>()
  const rock = (x:number,y:number,z:number,w:number,h:number,d:number,seed:number) => {
    staticInstance(roughInstances, boulders[seed%4],x,y,z,w,h,d,.08*Math.sin(seed),seed*.17,.08*Math.cos(seed))
  }
  const tombY = jerusalemHeight(-23,-32)
  block(dryWall,-23,tombY+1.35,-32.85,8.7,3.03,4.76)
  for(let j=0;j<16;j++) {
    const x=-27.1+(j%8)*1.15
    const h=.7+hash(j,223)/300
    rock(x,tombY+2.76,-31.68-Math.floor(j/8)*1.59,1.42,h,1.48,j)
    if (j<8) herb(blades,x,tombY+2.56+h*.7,-31.6,.87,.52,j)
  }
  for(const side of [-1,1]){
    block(stone,-23+side*2.39,tombY+1.18,-30.18,3.3,2.5,.67)
    for(let j=0;j<3;j++)rock(-23+side*(2.46+j*.8),tombY+.85,-30.2,.81,.95+j*.46,.7,j)
    easedBlock(frame,-23+side*.865,tombY+1.01,-29.83,.32,2.16,.26,.04)
  }
  const openingMat = material('timber','#251a1b')
  block(openingMat,-23,tombY+1.08,-30.44,1.62,2.21,.14)
  easedBlock(stone,-23,tombY+2.56,-30.09,4.7,1.18,.57,.11)
  easedBlock(frame,-23,tombY+2.08,-29.81,2.31,.3,.33,.065)
  block(stone,-23,tombY+.13,-29.92,2.07,.25,1.23)
  block(wallCoping,-23.14,tombY+.42,-30.18,1.06,.45,.35)
  block(linen,-23.22,tombY+.69,-30.14,.8,.12,.39,-.045)
  const disc = placeGeometry(new CylinderGeometry(1.15,1.15,.54,24),boulders[0],-24.83,tombY+1.14,-29.49)
  disc.rotation.set(Math.PI/2,.08,-.12)
  const tombRim = placeGeometry(new CylinderGeometry(1.07,1.12,.11,24),boulders[1],-24.84,tombY+1.14,-29.17)
  tombRim.rotation.copy(disc.rotation)
  // Vegetation follows the outcrops rather than the grid of paved streets.
  for(const [cx,cz,rx,rz] of [[-23,-31,4.6,1.8],[-22.6,-21.6,3.24,2.17],[30.2,-15.3,1.83,1.25]]) {
    for(let i=0;i<62;i++){
      const a=i*2.39996, r=.78+hash(i,137)/510
      const x=cx+rx*r*Math.cos(a), z=cz+rz*r*Math.sin(a)
      if (cz===-31 && Math.abs(x-cx)<1.2 && z>cz) continue
      const y=jerusalemHeight(x,z)
      const size=.22+hash(i,99)/570
      if (i%4===0) rock(x,y-.055,z,size*.48,size*.22,size*.35,i%3)
      else herb(i%4===2?flowers[i%3]:blades,x,y-.06,z,size*.93,size,i*.4)
    }
  }
  // Bare outcrop outside the city. The playable procession remains a separate scene.
  for(let j=0;j<13;j++){
    const a=j*2.4, r=Math.sqrt(j/13)
    rock(-22.6+Math.cos(a)*2.28*r,1.12,-21.6+Math.sin(a)*1.42*r,1.44,1.77-r*.90,1.02,j)
  }
  for(const dx of [-1.8,0,1.8]){
    const y=dx?1.72:2.39, x=-22.6+dx
    block(dark,x,y+1.54,-21.76,.179,3.46,.19)
    block(timber,x,y+2.51,-21.69,1.68,.185,.18)
  }
  // Garden, fieldstone terraces and dry torrent bed on the eastern slope.
  for(let j=0;j<9;j++){
    const a=2.4*j
    rock(30.2+.96*Math.cos(a),.42,-15.3+.5*Math.sin(a),.68,.85-j*.062,.49,j)
  }
  ground(material('grass','#efd5ad',8,1),27,-8.85,27,2.58,-.007,72,3)
  for (let j=0;j<130;j++) {
    const z=-48+hash(j,74)*.295, x=21.85+(hash(j,86)/255-.5)*2.15
    const size=.07+hash(j,63)/970
    staticInstance(fruitInstances, j%3?wallCoping:basalt,x,jerusalemHeight(x,z)-.02,z,size,size*.41,size*.69)
  }
  for (let j=0;j<205;j++) {
    const x = 16+hash(j,27)*.11, z = -39+hash(j,73)*.23
    if (Math.abs(z+8.85)<1.5) continue
    const h=.17+hash(j,53)/720
    herb(j%4?blades:flowers[j%3],x,jerusalemHeight(x,z)-.06,z,h*1.15,h,j)
  }
  // Suburban olive terraces and low southern housing beyond the reservoir.
  for(let row=0;row<3;row++) for(let j=0;j<12;j++){
    const x=j*5.3-29+row*1.2, z=34+row*5.9+Math.sin(j*4.8+row)
    const y=jerusalemHeight(x,z)
    const h=2.74+hash(j,row+90)*.008+row*1.6
    const w=4.55+hash(j,row)*.0027
    if(row===0 && j%3===2) continue
    block((j+row)%3 ? stone : walls.rose,x,y+h/2-.3,z,w,h+.6,4.8)
    block(frame,x,y+h,z,w+.21,.21,5)
    for(const dx of [-1,1]){
      block(shutters,x+dx,y+h-1.18,z-2.44,.67,1.06,.10)
      block(trim,x+dx,y+h-.59,z-2.54,.98,.108,.33)
      block(frame,x+dx,y+h-1.76,z-2.49,.81,.094,.2)
    }
    if(j%2)block(stone,x-.8,y+h+.52,z+.55,1.88,1.08,2.3)
  }
  for (const [x,z,k] of [[-6.4,31.4,1.14],[5,32.1,1.08],[.28,32.67,.95],[-2.7,33,.84],[9.3,29.8,1.08],[13,-42,1.07],[13.8,-46.9,1.29],[14,-38.1,.93],[-2,-49.9,.98]]) {
    elevation=jerusalemHeight(x,z)
    tree(x,z,k,'olive')
  }
  elevation=0
  // Low ashlar retaining wall at the pools; keep walkable edges open.
  for(let i=0;i<9;i++) {
    const x=-9.6+i*2.4
    block(stone,x,-.38,30.68,2.4,2.22,.67)
    block(frame,x,.8,30.68,2.41,.19,.76)
  }
  for (let j=0;j<36;j++) {
    const x = j%2 ? 49 + j*.22 : -36 - j*.25, z = -49+j*2.1
    elevation = jerusalemHeight(x,z)
    tree(x,z,.69+(j%5)*.13,j%4===0?'pine':'olive',false)
  }
  elevation=0
  ground(material('stone','#eedec1',6,4),6,-42,14.4,9.4,-.014,6,4)
  ground(material('stone','#eedec1',3,6),-1.44,-41,3.48,10.7,-.016,3,3)
  ground(material('stone','#ebd6bd',3,4),-12.1,-7.6,8.2,5.54,-.012,4,3)
  ground(material('grass','#f8dfb5',5,4),-23.1,-23.32,10.6,17.9,-.02,20,40)
  // Stepped flagstones climbing up the valley from the pool.
  for (let n=0; n<15; n++) {
    const z=14.12+n*.36
    block(step,0,jerusalemHeight(0,z)-.078,z,6.43,.21,.374)
  }
  // The rocky city edge above the valley; a little scrub frames the overlook.
  for(let i=0;i<44;i++){
    const x=15.86+hash(i,120)/121,z=-38+hash(i,121)/10
    const r=.14+hash(i,122)/430
    rock(x,jerusalemHeight(x,z)-.14,z,r,r*.55,r*.93,i)
  }
  for(let i=0;i<58;i++) {
    const x=38.2+hash(i,33)/60, z=-23.4+hash(i,34)/20
    if (Math.abs(z+17.3)<1.43) continue
    const size=.26+hash(i,55)/680
    herb(i%4?blades:flowers[i%3],x,jerusalemHeight(x,z)-.05,z,size,.88*size,i)
  }
  // The upper city carries beyond the playable district, leaving its lanes open.
  for(let j=0;j<25;j++){
    const x=-35-hash(j,116)/14, z=-40+j*2.71, h=2.05+hash(j,121)/56
    block(j%3 ? walls.cream : walls.rose,x,h*.5,z,5.5,h,5.38)
    block(stone,x,h,z,5.81,.37,5.69)
    for(const offset of [-1.4,0,1.4])block(dark,x+2.76,h*.66,z+offset,.085,.84,.62)
  }
  const cypress=decal(cypressMap(),.38)
  for(let i=0;i<148;i++) {
    const x=16+hash(i,157)*.13, z=-51+hash(i,23)*.32
    if (Math.abs(z+8.85)<1.6 || (x>24 && z>-27 && z<0)) continue
    const size=.43+hash(i,53)/165
    herb(i%3?blades:flowers[i%3],x,jerusalemHeight(x,z)-.06,z,size*.91,size*.48,i)
  }
  for(let i=0;i<66;i++) {
    const x=33+hash(i,134)/24,z=-51+hash(i,145)*.082
    const h=1.31+hash(i,63)/57
    herb(cypress,x,jerusalemHeight(x,z)-.1,z,h*.42,h,i)
  }
  for(let i=0;i<152;i++) {
    const x=(hash(i,117)/255-.5)*82
    const t=.17+hash(i,127)/255*.36
    const z=-52-53*t, y=ridgeSurface(x,t,false)
    if(y<.1)continue
    const h=1.04+hash(i,167)/255*2.17
    const scrub=i%3!==0
    staticInstance(quadInstances,cypress,x,y+h*(scrub?.21:.40),z,h*(scrub?1.27:.44),h*(scrub?.69:1),1,0,0)
  }
  for (const side of [-1,1]) for (let i=0;i<6;i++) {
    const x=side*(7.1+i*1.21), z=-53.6+Math.sin(i*3.5+side)*2
    const height=4.3+hash(i+38,side+16)/255*4.1
    herb(cypress,x,-.04,z,height*.32,height,i*.42)
  }
  // Hand-placed clusters rather than uniform noise; walkable ground and
  // approach zone stay unchanged. Beds are flush with the floor, not barriers.
  const flowerbeds = [
    [-5.1,10.8], [5.2,11.4], [4.57,13.5], [-4.35,4.4],
    [4.55,3.0], [-15.72,-10.3], [12.68,-10.7], [-4.92,-17.4],
    [4.99,-17.4], [-8.42,-9.76], [8.25,-9.72],
  ] as const
  flowerbeds.forEach(([x, z], bed) => {
    const alongRoad = bed < 5
    const w = alongRoad ? .69 : 1.28
    const d = alongRoad ? 2.10 : .82
    plane(soil, x, -.004, z, w, d, 0, true)
    for (const side of [-1, 1]) {
      block(stoneRim, x + side * w * .50, -.012, z, .095, .061, d + .085)
      block(stoneRim, x, -.011, z + side * d * .50, w + .079, .062, .095)
    }
    for (let i = 0; i < 7; i++) {
      const dx = (hash(bed + 13, i + 79) / 255 - .5) * w * .8
      const dz = (hash(bed + 51, i + 27) / 255 - .5) * d * .82
      const mat = i % 3 === 0 ? blades : flowers[(bed + i % 2) % flowers.length]
      herb(mat, x + dx, .02, z + dz, .34 + i%3 * .045, .43 + i%4 * .051, i * .7)
    }
  })
  // Low, walk-through wildflowers at the edge of the paving, avoiding
  // additional solid planters where the player can cross the street.
  const rockGardens=[
    [-2.55,3.52,1.05,.51],[-3.02,5.34,.64,1.45],[3.4,.48,.83,.95],
    [3.19,1.77,.4,.83],[3.08,4.81,.55,1.56],[-4.08,-14.41,1.87,.77],
    [4.46,-14.66,1.94,.78],[-5.41,-17.16,1.93,1.18],[5.63,-17.05,2.36,1.13],
  ]
  rockGardens.forEach(([x,z,w,d],bed)=>{
    staticInstance(quadInstances,treeShadow,x,-.005,z,w+.74,d+.56,1,-Math.PI/2)
    for(let i=0;i<14;i++){
      const dx=(hash(i,bed+32)/255-.5)*w, dz=(hash(bed+42,i)/255-.5)*d
      const size=.21+hash(i,bed+63)/255*.32
      herb(i%2===0?blades:flowers[(i+bed)%3],x+dx,.003,z+dz,size*.91,size,i*1.147)
    }
  })
  for (let i = 0; i < 60; i++) {
    const x = (i%2 ? 1 : -1) * (3.77 + hash(i,32)/255*2.4)
    const z = -15 + hash(i,18)/255*42.5
    if ((z > -9.7 && z < .45) || (z > 6.8 && z < 10.4)) continue
    const size = .28 + hash(i,111)/255*.45
    herb(i%7===0 ? flowers[i % flowers.length] : blades, x, .009 + jerusalemHeight(x,z), z, size*.85, size, i * .8)
  }

  // The material factory shares each family of albedo/relief maps. Merge
  // batches that vary only by dyed colour (timber, clay and olive foliage).
  const tintable = new Set<MeshStandardMaterial>([...materialCache.values(), ...oliveFaces, ...boulders])
  function mountStaticBatch(geometry: BufferGeometry, batch: Map<Material, Matrix4[]>, shadowCaster=true) {
    const groups = new Map<Material | string, [Material, Matrix4[]][]>()
    for (const [mat, matrices] of batch) {
      const key = mat instanceof MeshStandardMaterial && tintable.has(mat)
        ? [mat.map?.id, mat.bumpMap?.id, mat.bumpScale, mat.roughness, mat.side].join('/')
        : mat
      const entries = groups.get(key) ?? []
      entries.push([mat, matrices])
      groups.set(key, entries)
    }
    for (const entries of groups.values()) {
      let mat = entries[0][0]
      if (entries.length > 1 && mat instanceof MeshStandardMaterial) {
        const neutral = mat.clone()
        neutral.color.set(0xffffff)
        materials.add(neutral)
        mat = neutral
      }
      const instanced = new InstancedMesh(geometry, mat, entries.reduce((n, [, transforms]) => n + transforms.length, 0))
      let index = 0
      for (const [source, transforms] of entries) for (const matrix of transforms) {
        instanced.setMatrixAt(index, matrix)
        if (entries.length > 1 && source instanceof MeshStandardMaterial) instanced.setColorAt(index, source.color)
        index++
      }
      instanced.instanceMatrix.needsUpdate = true
      instanced.computeBoundingSphere()
      instanced.receiveShadow=mat instanceof MeshStandardMaterial
      instanced.castShadow=shadowCaster&&instanced.receiveShadow&&!mat.transparent
      root.add(instanced)
    }
    batch.clear()
  }
  mountStaticBatch(cube, cubeInstances)
  mountStaticBatch(quad, quadInstances, false)
  mountStaticBatch(arch, archInstances)
  mountStaticBatch(pot, potInstances)
  mountStaticBatch(cup, cupInstances)
  mountStaticBatch(basket,basketInstances)
  mountStaticBatch(fruitGeometry,fruitInstances)
  mountStaticBatch(hill, hillInstances, false)
  mountStaticBatch(crags,roughInstances)
  mountStaticBatch(crown, crownInstances)
  mountStaticBatch(distantCrown, distantCrownInstances, false)
  mountStaticBatch(trunk, trunkInstances)
  mountStaticBatch(quad, sprayInstances)
  mountStaticBatch(leaf, leafInstances,false)
  for (const [mat, parts] of chamferParts) {
    const geometry = mergeGeometries(parts)
    parts.forEach((item) => item.dispose())
    if (!geometry) continue
    geometries.add(geometry)
    const stonework=new Mesh(geometry,mat)
    stonework.castShadow=true
    stonework.receiveShadow=true
    root.add(stonework)
  }
  chamferParts.clear()

  // The village uses world-space static matrices. Only the four water rings
  // and the separately mounted actors need local transforms every tick.
  root.updateMatrixWorld(true)
  for (const node of root.children) {
    if (node instanceof Mesh && !rippleMeshes.includes(node)) node.matrixAutoUpdate = false
  }
  // 2027 말씀카드함은 정적 배치를 마친 뒤에 더한다. 함과 플로팅 글씨, 금빛 알갱이는
  // 매 프레임 스스로 부유·반짝이므로 matrixAutoUpdate를 꺼 둔 정적 메시와 섞이지 않는다.
  const verseChest = buildVerseChest(root)
  const noon = new Color('#ffffff'), dusk = new Color('#395086'), dawn = new Color('#ffceb2')
  const daylight = new Color('#ffecd6'), moonlight = new Color('#b2caff'), firstLight = new Color('#ffbc79')
  const haze = fog.color.clone(), blueHour = new Color('#47567b'), rose = new Color('#ecd1bb')
  let night = 0, sunrise = 0, previousTime = 0
  onAssetReady?.()
  return {
    floorY: 0,
    animate(time:number,reducedMotion:boolean, visit?: JerusalemSite['id'], cameraX?: number, cameraZ?: number) {
      const rate = reducedMotion ? 1 : 1 - Math.exp(-Math.min(.4,time-previousTime)*2.5)
      previousTime = time
      night += ((visit === 'garden' ? 1 : 0) - night) * rate
      sunrise += ((visit === 'tomb' || visit === 'upper' ? 1 : 0) - sunrise) * rate
      skyMaterial.color.copy(noon).lerp(dusk,night).lerp(dawn,sunrise)
      sunlight.color.copy(daylight).lerp(moonlight,night).lerp(firstLight,sunrise)
      fog.color.copy(haze).lerp(blueHour,night).lerp(rose,sunrise)
      ambient.intensity = 1.89 - night*1.17 - sunrise*.15
      bounce.intensity = .64 - night * .55 - sunrise * .25
      sunlight.intensity = 2.84 - night*2.1 - sunrise*.24
      for(let i=0;i<rippleMeshes.length;i++) {
        const s=reducedMotion?1:1+.34*Math.sin(time*2.3+i*.69)
        rippleMeshes[i].scale.set(s,1,s)
      }

      verseChest.animate(time, reducedMotion, cameraX, cameraZ)
    },
    dispose() {
      if (disposed) return
      disposed = true
      if (scene.background === sky) scene.background = oldBackground
      if (scene.fog === fog) scene.fog = oldFog
      scene.remove(root)
      root.traverse((node) => { if (node instanceof InstancedMesh) node.dispose() })
      verseChest.dispose()
      sunlight.shadow.dispose()
      geometries.forEach((item) => item.dispose())
      materials.forEach((item) => item.dispose())
      textures.forEach((item) => item.dispose())
    },
  }
}
