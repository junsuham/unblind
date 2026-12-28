import {
  Box3, BoxGeometry, BufferGeometry, CatmullRomCurve3, Color, DataTexture, Float32BufferAttribute, Group, LinearFilter,
  LinearMipmapLinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion,
  SphereGeometry, SRGBColorSpace, Vector3,
  type Material, type Texture,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { BibleAvatarPreset } from '@/lib/pixelAvatar'
import { WORLD_RUN_SPEED, WORLD_WALK_SPEED } from '@/lib/unblindWorld'

type HairShape = 'curl' | 'flow' | 'braid' | 'wrap' | 'hood' | 'bald'
export type WorldAvatarPose = 'stand' | 'sit' | 'pray' | 'carry'
export type WorldAvatarFrame = {
  heading: number; speed: number; time: number; delta: number; reducedMotion: boolean
  pose?: WorldAvatarPose; seatY?: number
}
type Palette = {
  hair: string; streak: string; coat: string; cloth: string; trim: string; shape: HairShape
  beard?: boolean; cloak?: boolean; band?: boolean
}

// Each figure's hair, textile palette and accessories retain its established Bible character identity.
const palettes: Record<string, Palette> = {
  moses: { hair: '#b9ac9f', streak: '#eee4d4', coat: '#a14f39', cloth: '#e7d4b4', trim: '#b47e55', shape: 'flow', beard: true, cloak: true },
  joseph: { hair: '#39241e', streak: '#714734', coat: '#a74638', cloth: '#ddc49e', trim: '#7f915f', shape: 'curl', band: true },
  david: { hair: '#553126', streak: '#9a5c41', coat: '#a85037', cloth: '#dbac77', trim: '#ddaa63', shape: 'curl', band: true },
  daniel: { hair: '#40271f', streak: '#74472f', coat: '#414b83', cloth: '#e0cfac', trim: '#cc9a55', shape: 'curl', band: true, cloak: true },
  peter: { hair: '#523126', streak: '#8d5f42', coat: '#3f7773', cloth: '#c7a078', trim: '#e2cda7', shape: 'wrap', beard: true, band: true },
  paul: { hair: '#4c2e26', streak: '#794c39', coat: '#634778', cloth: '#dfcaa4', trim: '#b8875b', shape: 'bald', beard: true, cloak: true },
  noah: { hair: '#968677', streak: '#d3c4ad', coat: '#875b3b', cloth: '#776c4f', trim: '#d1c197', shape: 'hood', beard: true, cloak: true },
  joshua: { hair: '#33231d', streak: '#634130', coat: '#45617e', cloth: '#d2a369', trim: '#ba5741', shape: 'curl', band: true },
  elijah: { hair: '#504847', streak: '#8f8580', coat: '#a0522f', cloth: '#dec5a3', trim: '#cb8d53', shape: 'flow', beard: true, cloak: true },
  john: { hair: '#5e362d', streak: '#a56451', coat: '#386679', cloth: '#e3caaa', trim: '#c3a275', shape: 'flow', cloak: true },
  sarah: { hair: '#a58d7a', streak: '#d3ad82', coat: '#995646', cloth: '#e6cfad', trim: '#dec49d', shape: 'wrap', cloak: true },
  rebekah: { hair: '#354c44', streak: '#6d8c80', coat: '#597c69', cloth: '#c6c5a0', trim: '#a9ad7c', shape: 'wrap', cloak: true },
  miriam: { hair: '#416c82', streak: '#74a5bc', coat: '#ae7750', cloth: '#d9b481', trim: '#77a498', shape: 'wrap' },
  ruth: { hair: '#4f392a', streak: '#826147', coat: '#846548', cloth: '#e1c394', trim: '#b4a17b', shape: 'braid' },
  esther: { hair: '#4b2c21', streak: '#926147', coat: '#8b435b', cloth: '#d9ac8b', trim: '#d3a060', shape: 'braid', band: true },
  mary: { hair: '#473023', streak: '#895f41', coat: '#3e626a', cloth: '#e8d2ab', trim: '#bc9a6f', shape: 'braid' },
  lydia: { hair: '#714d78', streak: '#a1739e', coat: '#71456b', cloth: '#99738a', trim: '#dcb577', shape: 'hood', cloak: true },
  priscilla: { hair: '#74463e', streak: '#ab6c50', coat: '#596843', cloth: '#a6634c', trim: '#dec09e', shape: 'wrap' },
  deborah: { hair: '#754a44', streak: '#a46e59', coat: '#657251', cloth: '#9d615e', trim: '#cb9565', shape: 'wrap', band: true },
  hannah: { hair: '#50776e', streak: '#87a99a', coat: '#a66b63', cloth: '#c58a79', trim: '#deb38d', shape: 'hood', cloak: true },
}

const ink = '#322625'
const leather = '#654a3c'
const skinColors: Record<string, string> = {
  moses: '#d9a57e', david: '#df9f70', paul: '#dfaa83', sarah: '#e3af86', noah: '#d8a17a',
  rebekah: '#dca479', mary: '#e5ac86', miriam: '#dda179', esther: '#e9ad83',
  daniel: '#dfa578', elijah: '#db9f74', ruth: '#dfa675', deborah: '#d6a17f',
}
type Surface = 'cloth' | 'hair' | 'skin' | 'leather' | 'trim'
type Voxel = readonly [width: number, height: number, depth: number, x: number, y: number, z: number, color: string, roll?: number, surface?: Surface]

const surfaceOrder: readonly Surface[] = ['cloth', 'hair', 'skin', 'leather', 'trim']
const atlasTileSize = 128
const atlasWidth = atlasTileSize * surfaceOrder.length
const gritAt = (x: number, y: number) => Math.abs(Math.sin(x * 129.71 + y * 311.07 + 55.17) * 43758.5453) % 1
let materialsInUse = 0
let avatarSurfaceAtlas: { color: DataTexture; bump: DataTexture; material: MeshStandardMaterial } | undefined

/** This authored atlas is only microdetail; the main outline and folds are sculpted meshes.
 * Color and bump use the same UVs but independent intensities for each surface. */
function acquireSurfaceAtlas() {
  materialsInUse++
  if (avatarSurfaceAtlas) return avatarSurfaceAtlas.material
  const texels = new Uint8Array(atlasWidth * atlasTileSize * 4)
  const relief = new Uint8Array(texels.length)
  for (let surface = 0; surface < surfaceOrder.length; surface++) {
    for (let y = 0; y < atlasTileSize; y++) for (let x = 0; x < atlasTileSize; x++) {
      const u = x / atlasTileSize, v = y / atlasTileSize
      const grit = gritAt(x, y) - .5
      const wool = Math.cos(x * Math.PI * .375 + .30 * Math.sin(v * 12.56))
      const weft = Math.cos(y * Math.PI * .52 + .14 * Math.cos(u * 18.85))
      const interlace = Math.sin((x + y) * Math.PI * .25)
      const folds = Math.sin((u * 4 + Math.sin(v * 6.28) * .11) * 6.28)
      const locks = Math.sin((u * 18 + v * .5 + .29 * Math.sin(v * 3.14)) * 6.28)
      let tint = 246, bump = 128
      switch (surface) {
        case 0: tint = 239 + 5 * wool + 5 * weft + 3 * interlace + 3 * folds + 5 * grit; bump += wool * 8 + weft * 8 + interlace * 5 + folds * 13; break
        case 1: tint = 240 + 7 * locks + 4 * folds + 3 * grit; bump += 12 * locks + 8 * folds; break
        case 2: tint = 251 + 2 * grit; break
        case 3: tint = 237 + 12 * grit + 3 * weft; bump += 10 * grit + 4 * weft; break
        case 4: tint = 242 + 6 * wool + 6 * interlace + 4 * grit; bump += 8 * wool + 11 * interlace; break
      }
      const i = (y * atlasWidth + surface * atlasTileSize + x) * 4
      texels.set([tint, tint, tint, 255], i)
      relief.set([bump, bump, bump, 255], i)
    }
  }
  const color = new DataTexture(texels, atlasWidth, atlasTileSize)
  const bump = new DataTexture(relief, atlasWidth, atlasTileSize)
  color.colorSpace = SRGBColorSpace
  for (const map of [color, bump]) {
    map.magFilter = LinearFilter
    map.minFilter = LinearMipmapLinearFilter
    map.generateMipmaps = true
    map.anisotropy = 2
    map.needsUpdate = true
  }
  color.name = 'Bible World · woven garment palette'
  bump.name = 'Bible World · cloth and sculpted hair relief'
  const material = new MeshStandardMaterial({ vertexColors: true, map: color, bumpMap: bump, bumpScale: .014, roughness: .94, metalness: 0 })
  avatarSurfaceAtlas = { color, bump, material }
  return material
}

function releaseSurfaceAtlas() {
  if (--materialsInUse !== 0 || !avatarSurfaceAtlas) return
  avatarSurfaceAtlas.color.dispose()
  avatarSurfaceAtlas.bump.dispose()
  avatarSurfaceAtlas.material.dispose()
  avatarSurfaceAtlas = undefined
}

function materialUV(geometry: BufferGeometry, kind: Surface) {
  const uv = geometry.getAttribute('uv'), offset = surfaceOrder.indexOf(kind) * atlasTileSize
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (offset + 3 + uv.getX(i) * (atlasTileSize - 6)) / atlasWidth, (3 + uv.getY(i) * (atlasTileSize - 6)) / atlasTileSize)
  return geometry
}

function tone(tint: string, multiplier: number) {
  return `#${new Color(tint).multiplyScalar(multiplier).getHexString()}`
}

function blend(base: string, accent: string, weight: number) {
  return `#${new Color(base).lerp(new Color(accent), weight).getHexString()}`
}

type Ring = readonly [y: number, halfWidth: number, halfDepth: number, x?: number, z?: number]
type Point = readonly [number, number, number]
type Axis = 0 | 1 | 2
const axes: readonly Axis[] = [0, 1, 2]

/** A 44-triangle softened box: broad faces, one chamfer ring, and continuous corner normals. */
function softBox(width: number, height: number, depth: number, radius: number) {
  const half = [width / 2, height / 2, depth / 2]
  const core = half.map(extent => extent - radius)
  const position: number[] = [], normal: number[] = [], uv: number[] = [], indices: number[] = []
  const outside = new Vector3(), p0 = new Vector3(), p1 = new Vector3(), p2 = new Vector3(), tangent = new Vector3()
  function polygon(corners: Point[], outward: Point) {
    p0.fromArray(corners[0]); p1.fromArray(corners[1]); p2.fromArray(corners[2])
    outside.fromArray(outward)
    if (tangent.subVectors(p1, p0).cross(p2.sub(p0)).dot(outside) < 0) corners.reverse()
    const dominant: Axis = outward[1] !== 0 && !outward[0] && !outward[2] ? 1 : outward[2] !== 0 ? 2 : 0
    const uAxis = dominant === 0 ? 2 : 0
    const vAxis = dominant === 1 ? 2 : 1
    const offset = position.length / 3
    for (const corner of corners) {
      position.push(...corner)
      for (const axis of axes) normal.push(Math.sign(corner[axis]) * Math.max(0, Math.abs(corner[axis]) - core[axis]) / radius)
      uv.push(corner[uAxis] / (2 * half[uAxis]) + .5, corner[vAxis] / (2 * half[vAxis]) + .5)
    }
    for (let i = 1; i < corners.length - 1; i++) indices.push(offset, offset + i, offset + i + 1)
  }

  for (const axis of axes) {
    const u = axes[(axis + 1) % 3], v = axes[(axis + 2) % 3]
    for (const sign of [-1, 1]) {
      const outward = [0, 0, 0] as [number, number, number]
      outward[axis] = sign
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
        const corner = [...outward] as [number, number, number]
        corner[axis] *= half[axis]; corner[u] = a * core[u]; corner[v] = b * core[v]
        return corner
      })
      polygon(corners, outward)
    }
  }

  for (const edge of axes) {
    const a = axes[(edge + 1) % 3], b = axes[(edge + 2) % 3]
    for (const aSign of [-1, 1]) for (const bSign of [-1, 1]) {
      const outward = [0, 0, 0] as [number, number, number]
      outward[a] = aSign; outward[b] = bSign
      const corners = [[-1, a], [1, a], [1, b], [-1, b]].map(([end, face]) => {
        const corner = [0, 0, 0] as [number, number, number]
        corner[a] = aSign * (face === a ? half[a] : core[a])
        corner[b] = bSign * (face === b ? half[b] : core[b])
        corner[edge] = end * core[edge]
        return corner
      })
      polygon(corners, outward)
    }
  }

  for (const xSign of [-1, 1]) for (const ySign of [-1, 1]) for (const zSign of [-1, 1]) {
    const signs = [xSign, ySign, zSign] as const
    const corners = axes.map(face => axes.map(axis => signs[axis] * (axis === face ? half[axis] : core[axis])) as [number, number, number])
    polygon(corners, signs)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  return geometry
}

function partSoftness(name: string, w: number, h: number, d: number) {
  if (name === 'avatar-torso') return d >= .20 && h >= .18 ? .22 : 0
  if (name === 'avatar-sleeve') return w >= .095 && h >= .06 && d >= .095 ? .30 : 0
  if (name === 'avatar-tunic-hem' || name === 'avatar-shin') return h >= .14 && d >= .15 ? .19 : 0
  if (name === 'avatar-sandal') return w >= .12 && d >= .23 && h > .04 ? .43 : 0
  if (name === 'avatar-cloak-folds' || name === 'avatar-textile-edging' || name === 'avatar-shoulder-strap') {
    return w >= .17 && h >= .075 && d >= .095 ? .25 : 0
  }
  return .20
}

function paintVertices(geometry: BufferGeometry, tint: string, modulate?: (color: Color, x: number, y: number, z: number, i: number) => void) {
  const positions = geometry.getAttribute('position')
  const base = new Color(tint), color = new Color()
  const values = new Float32Array(positions.count * 3)
  for (let i = 0; i < positions.count; i++) {
    color.copy(base)
    modulate?.(color, positions.getX(i), positions.getY(i), positions.getZ(i), i)
    values.set([color.r, color.g, color.b], i * 3)
  }
  geometry.setAttribute('color', new Float32BufferAttribute(values, 3))
  return geometry
}

/** Duplicate the UV seam, not the highlight. */
function finishProfile(geometry: BufferGeometry, sides: number, rows: number) {
  geometry.computeVertexNormals()
  const normals = geometry.getAttribute('normal'), step = sides + 1, avg = new Vector3()
  for (let row = 0; row < rows; row++) {
    const start = row * step, end = start + sides
    avg.set(normals.getX(start) + normals.getX(end), normals.getY(start) + normals.getY(end), normals.getZ(start) + normals.getZ(end)).normalize()
    normals.setXYZ(start,avg.x,avg.y,avg.z)
    normals.setXYZ(end,avg.x,avg.y,avg.z)
  }
  return geometry
}

/** A closed rounded profile, welded around the seam so lighting flows over cloth and skin. */
function loft(rings: readonly Ring[], sides = 12, folds = 0) {
  const positions: number[] = [], uvs: number[] = [], index: number[] = []
  const step = sides + 1
  for (let ring = 0; ring < rings.length; ring++) {
    const [y, rx, rz, x = 0, z = 0] = rings[ring]
    for (let side = 0; side <= sides; side++) {
      const angle = side * 2 * Math.PI / sides
      const shaped = 1 + Math.sin(angle * 5 + ring * .56) * folds * (1 - ring / rings.length)
      const height = y + Math.cos(angle * 3 + .44) * folds * .14 * (ring === 0 ? 1 : .17)
      positions.push(x + rx * Math.sin(angle) * shaped, height, z + rz * Math.cos(angle) * shaped)
      uvs.push(side / sides, ring / (rings.length - 1))
      if (ring > 0 && side < sides) {
        const upper = ring * step + side, next = upper + 1
        index.push(upper - step, next - step, next, upper - step, next, upper)
      }
    }
  }
  for (const isTop of [false, true]) {
    const [y, , , x = 0, z = 0] = rings[isTop ? rings.length - 1 : 0]
    const center = positions.length / 3, start = isTop ? (rings.length - 1) * step : 0
    positions.push(x, y, z); uvs.push(.5, .5)
    for (let side = 0; side < sides; side++) {
      const curr = start + side, next = curr + 1
      if (isTop) index.push(center, curr, next)
      else index.push(center, next, curr)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(index)
  return finishProfile(geometry,sides,rings.length)
}

function oval(w: number, h: number, d: number, x: number, y: number, z: number, tint: string, roll = 0, yaw = 0, sides = 8, rings = 5) {
  const geometry = new SphereGeometry(.5, sides, rings)
  geometry.scale(w, h, d)
  if (roll) geometry.rotateZ(roll)
  if (yaw) geometry.rotateY(yaw)
  geometry.translate(x, y, z)
  return paintVertices(geometry, tint)
}

/** Tapered elliptic sweep for woven locks and fingers. Vertex tones shape the
 * main lobes when microtexture mips away, e.g. looking from the village gate. */
function curvedDetail(points: readonly Point[], radii: readonly number[], tint: string, accent: string, width = .65, steps = 11, sides = 7) {
  const path = new CatmullRomCurve3(points.map(point => new Vector3(...point)))
  const frames = path.computeFrenetFrames(steps, false)
  const vertices: number[] = [], uvs: number[] = [], index: number[] = [], colors: number[] = []
  const base = new Color(tint), light = new Color(accent), color = new Color(), along = new Vector3(), across = new Vector3()
  for (let row = 0; row <= steps; row++) {
    const t = row / steps, p = path.getPointAt(t)
    const u = t * (radii.length - 1), left = Math.floor(u)
    const r = radii[left] + ((radii[left + 1] ?? radii[left]) - radii[left]) * (u - left)
    for (let side = 0; side <= sides; side++) {
      const angle = side / sides * 2 * Math.PI
      along.copy(frames.normals[row]).multiplyScalar(r * Math.cos(angle))
      across.copy(frames.binormals[row]).multiplyScalar(r * width * Math.sin(angle)).add(along).add(p)
      vertices.push(across.x, across.y, across.z)
      uvs.push(side / sides, t)
      color.copy(base).lerp(light, .12 + Math.max(0, Math.cos(angle + .4)) * .37)
      colors.push(color.r, color.g, color.b)
      if (row && side < sides) {
        const a = (row - 1) * (sides + 1) + side, b = a + sides + 1
        index.push(a, a + 1, b + 1, a, b + 1, b)
      }
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geo.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geo.setIndex(index)
  return finishProfile(geo,sides,steps + 1)
}

function garmentBody(tint: string, contrasting: string) {
  const mesh = loft([
    [-.042, .235, .170, 0, -.012], [.035, .247, .178], [.114, .220, .157], [.167, .213, .151], [.224, .218, .172],
    [.313, .245, .188, -.003, .001], [.370, .258, .177, .002, -.004], [.416, .210, .142, 0, -.009], [.459, .087, .080, 0, -.013],
  ], 16, .055)
  const warm = new Color(contrasting)
  return paintVertices(mesh, tint, (color, x, y, z) => {
    const shoulder = Math.min(1, Math.max(0, (y - .258 - x * .20) / .140))
    const fold = Math.sin(Math.atan2(x, z) * 5 + y * 13)
    const gathered = Math.max(0, 1 - Math.abs(y - .145) * 17)
    color.lerp(warm, shoulder * .5).multiplyScalar(.95 + fold * .030 - gathered * .022)
  })
}

function clothFall(y0: number, y1: number, width0: number, width1: number, tint: string, trim: string, phase = 0, edged = false) {
  const position: number[] = [], uv: number[] = [], indices: number[] = []
  const columns = 8, rows = 4
  const rowsize = columns + 1
  const layer = rowsize * (rows + 1)
  for (let side = 0; side < 2; side++) {
    for (let row = 0; row <= rows; row++) for (let column = 0; column <= columns; column++) {
      const t = row / rows, u = 2 * column / columns - 1
      const x = u * (width0 + (width1 - width0) * t)
      const y = y0 + (y1 - y0) * t - .031 * (1 - u * u) * (1 - t) + u * .013
      const z = -.025 - (1 - u * u) * .039 - (1 - t) * .061 + Math.sin(u * 7 + t + phase) * .036 * (.42 + .58 * (1 - t)) + side * .016
      position.push(x, y, z); uv.push(column / columns, t)
      if (row > 0 && column < columns) {
        const a = side * layer + row * rowsize + column, b = a - rowsize
        if (side === 0) indices.push(b, a, a + 1, b, a + 1, b + 1)
        else indices.push(b, a + 1, a, b, b + 1, a + 1)
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const piping = new Color(trim)
  return paintVertices(geometry, tint, (color, x, y, z) => {
    if (edged && y < y0 + .008) color.lerp(piping, .26)
    color.multiplyScalar(.95 + Math.sin(x * 29 + y * 9 + phase) * .039 - z * .07)
  })
}

function makeFace(avatar: BibleAvatarPreset, p: Palette, skin: string) {
  const elder = p.beard || avatar.id === 'sarah'
  const jaw = elder ? 1.075 : .98
  const skinTone = new Color('#cc8b71')
  const parts = [paintVertices(loft([
    [.044, .055, .068, 0, .055],
    [.067, .108 * jaw, .114, 0, .050],
    [.109, .151 * jaw, .159, 0, .037],
    [.184, .204, .198, 0, .023],
    [.267, .231, .215, 0, .010],
    [.346, .240, .219, 0, -.003],
    [.421, .228, .211, 0, -.014],
    [.504, .185, .183, 0, -.027],
    [.564, .120, .137, 0, -.036],
    [.599, .052, .070, 0, -.040],
  ], 14), skin, (color, x, y, z) => {
    const cheek = Math.max(0, 1 - Math.hypot((Math.abs(x) - .159) * 8, (y - .228) * 12, (z - .15) * 7))
    color.lerp(skinTone, cheek * .25).multiplyScalar(.95 + y * .09)
  })]
  const whites = '#f0e2cd'
  const iris = elder ? '#51392f' : blend('#523730', p.hair, .25)
  const lid = blend(ink, p.hair, .24)
  const brow = blend(p.hair, '#5c3b2e', elder ? .34 : .22)
  const eyeH = elder ? .039 : .047
  const eyeY = .324
  const face = (w: number,h: number,d: number,x: number,y: number,z: number,tint: string,roll = 0,yaw = 0,sides = 8,bands = 5) =>
    parts.push(oval(w,h,d,x,y,z,tint,roll,yaw,sides,bands))
  for (const side of [-1, 1] as const) {
    // Sculpted eyelids and inset brown irises follow the cheek, independent of sprite files.
    const x = side * .098
    face(.106,.125,.083,side*.220,.242,-.005,skin,side*.11,side*.18,8,5)
    face(.047,.067,.029,side*.267,.245,.011,blend(skin,'#ad6751',.30),side*.10,side*.30,6,3)
    face(.091,eyeH+.008,.037,x,eyeY,.204,lid,side*.058,side*.28,8,4)
    face(.082,eyeH,.034,x,eyeY-.003,.211,whites,side*.052,side*.28,8,4)
    face(.043,eyeH-.004,.022,x+side*.009,eyeY-.002,.229,blend(iris,'#2d221f',.44),0,side*.25,8,5)
    face(.011,.011,.010,x+side*.001,eyeY+.008,.240,'#f8eadb',0,0,4,3)
    face(.087,.018,.022,x,eyeY+.073,.193,brow,side*.16,side*.26,8,3)
  }
  face(.060,.111,.075,0,.263,.227,blend(skin,'#d59479',.11),0,0,9,5)
  if (p.beard) {
    face(.357,.244,.195,0,.114,.141,p.hair,0,0,11,6)
    for (const side of [-1,1] as const) face(.122,.131,.102,side*.163,.198,.115,p.hair,side*.28,side*.26,7,4)
  }
  const lip = blend(skin,'#805041',.69)
  face(.083,.018,.019,0,p.beard ? .186 : .172,p.beard ? .247 : .216,lip,.025,0,8,3)
  return parts.map((part, index) => materialUV(part, p.beard && index >= parts.length - 4 && index < parts.length - 1 ? 'hair' : 'skin'))
}

function makeHair(avatar: BibleAvatarPreset, p: Palette) {
  const cloth = p.shape === 'hood' || p.shape === 'wrap'
  const curly = p.shape === 'curl'
  const braided = p.shape === 'braid'
  const parts: BufferGeometry[] = []
  const shade = blend(p.hair,p.streak,cloth ? .24 : .18)
  const strand = (w:number,h:number,d:number,x:number,y:number,z:number,roll:number,color = p.hair,yaw = 0,sides = 8,bands = 5) =>
    parts.push(oval(w,h,d,x,y,z,color,roll,yaw,sides,bands))
  if (p.shape === 'bald') {
    strand(.476,.206,.357,-.008,.313,-.097,.035,p.hair,0,12,6)
    for (const side of [-1,1] as const) strand(.104,.232,.210,side*.200,.308,-.019,side*.20,p.hair,side*.22)
    return parts.map(part => materialUV(part, 'hair'))
  }
  const highlights = new Color(p.streak)
  const cap = loft(cloth ? [
    [.094,.191,.132,0,-.151],[.162,.237,.175,-.004,-.116],[.254,.269,.197,-.006,-.092],
    [.369,.272,.223,-.005,-.058],[.465,.267,.236,-.007,-.026],[.550,.225,.195,-.013,-.019],
    [.623,.163,.141,-.029,-.025],[.665,.084,.084,-.044,-.034],[.681,.028,.034,-.049,-.041],
  ] : [
    [.207,.176,.148,0,-.125],[.275,.232,.177,-.003,-.085],[.367,.250,.205,-.006,-.052],
    [.457,.268,.230,-.012,-.016],[.537,.243,.209,-.024,-.004],
    [.607,.192,.165,-.040,-.014],[.662,.115,.113,-.053,-.026],[.684,.038,.049,-.061,-.038],
  ], braided ? 16 : 13, curly ? .045 : braided ? .020 : 0)
  parts.push(paintVertices(cap, p.hair, (color,x,y,z) => {
    const sheen = Math.max(0, 1 - Math.abs(x * 5.1 + z * 2 + y * .77)) * (cloth ? .14 : .10)
    color.lerp(highlights,sheen).multiplyScalar(.94 + y * .09)
  }))
  if (cloth) {
    const lining = blend(p.hair,'#55382e',.74)
    for (const side of [-1,1] as const) {
      strand(.166,.515,.115,side*.209,.282,.054,side*.075,shade,side*.18)
      strand(.079,.307,.082,side*.190,.338,.104,side*-.13,lining,side*.21,8,5)
      strand(.112,.382,.068,side*.232,.246,.107,-side*.15,p.hair,side*.26,8,5)
    }
    strand(.477,.111,.234,-.018,.451,.107,.09,blend(p.hair,p.streak,.31),0,12,5)
    if (avatar.gender === 'female') strand(.293,.358,.126,-.043,.044,-.166,-.10,shade,0,10,6)
  } else {
    const long = braided || ['elijah', 'john', 'moses'].includes(avatar.id)
    // Overlapping, varied masses give the impression of swept locks without raster hair texture.
    strand(.295,curly?.168:.132,.142,-.105,.470,.169,.48,shade,-.28,11,6)
    strand(.191,.168,.123,.114,.467,.167,-.48,p.hair,.29,10,5)
    strand(.158,curly?.204:.185,.119,-.203,.388,.087,.21,p.hair,-.29,10,5)
    if (curly) {
      strand(.205,.177,.192,.139,.558,-.063,.23,shade,.19,10,6)
      strand(.170,.143,.194,-.141,.568,-.094,-.34,shade,0,9,5)
      strand(.131,.145,.158,.176,.334,-.135,.26,p.hair,0,9,5)
    }
    if (braided) {
      // The center part sweeps into the nape before the three weaves overlap.
      for (const side of [-1, 1] as const) {
        for (let lock = 0; lock < 3; lock++) {
          const y = lock * .052
          parts.push(curvedDetail([
            [side * (.018 + lock * .025), .674 - y * .28, .004 + lock * .055],
            [side * (.115 + lock * .055), .596 - y * .31, .056 - lock * .018],
            [side * (.224 + lock * .012), .452 - y * .63, -.067 - lock * .039],
            [side * (.181 + lock * .017), .306 - y * .48, -.226],
            [side * (.039 + lock * .019), .225, -.260 - lock * .006],
          ], [.012, .052, .058, .053, .013], p.hair, p.streak, .55, 8, 6))
        }
        for (let lock = 0; lock < 2; lock++) parts.push(curvedDetail([
          [side * (.047 + lock*.043), .674 - lock*.004, -.053],
          [side * (.073 + lock*.052), .590, -.174 - lock*.004],
          [side * (.093 + lock*.065), .462, -.241 + lock*.007],
          [side * (.085 + lock*.058), .331, -.256 + lock*.004],
          [side * (.016 + lock*.025), .230, -.261],
        ], [.004,.040,.044,.046,.007],p.hair,p.streak,.67,9,6))
      }
      for (let phase = 0; phase < 3; phase++) {
        const points = Array.from({ length: 10 }, (_, i): Point => {
          const t = i / 9, a = Math.PI * (t * 4.6 + phase * 2 / 3)
          return [.014 + t * .045 + Math.sin(a) * (.047 - t * .036), .247 - t * .445, -.244 - Math.cos(a) * (.050 - t * .033) + t * .038]
        })
        parts.push(curvedDetail(points, [.049, .063, .060, .045, .030, .011], blend(p.hair,p.streak,phase * .045),p.streak,.89,18,6))
      }
      strand(.081,.035,.060,.059,-.186,-.207,.12,blend(p.trim,p.hair,.49),0,8,4)
      strand(.074,.100,.055,.066,-.236,-.203,.22,p.hair,0,8,5)
    } else if (long) {
      strand(.184,.440,.138,.205,.287,-.072,-.25,p.hair, .32,9,6)
      strand(.174,.367,.138,-.205,.300,-.082,.19,shade,-.22,9,6)
    }
  }
  if (p.band) {
    if (cloth) strand(.469,.053,.231,0,.475,.106,-.05,p.trim,0,12,4)
    else strand(.458,.047,.224,-.016,.501,.136,.07,p.trim,0,12,4)
  }
  if (avatar.id === 'esther') {
    strand(.053,.063,.044,.020,.510,.249,.12,'#d7ae69',0,8,5)
    strand(.032,.040,.024,.020,.510,.269,.12,'#855171',0,8,5)
    for (const side of [-1,1] as const) strand(.036,.060,.036,side*.251,.181,.095,side*.16,p.trim,0,8,4)
  }
  return parts.map(part => materialUV(part, cloth ? 'cloth' : 'hair'))
}

export function createWorldAvatar(avatar: BibleAvatarPreset, onReady?: () => void) {
  const p = palettes[avatar.id] ?? palettes.david
  const skin = blend(skinColors[avatar.id] ?? '#e5aa7e', '#ffe0b4', .17)
  const skinShade = tone(skin, .79)
  const coatShade = tone(p.coat, .62), coatLight = tone(p.coat, 1.34)
  const longRobe = avatar.gender === 'female' || avatar.id === 'john'
  const tunic = longRobe || avatar.id === 'david'
  const braided = p.shape === 'braid'
  const root = new Group()
  const rig = new Group()
  const upper = new Group()
  const head = new Group()
  root.name = `world-avatar-${avatar.id}`
  rig.name = 'avatar-rig'
  head.name = 'avatar-head'
  root.add(rig)
  rig.add(upper)
  upper.position.y = .61
  upper.add(head)
  // The neck meets the collar naturally without changing the animation pivot contract.
  head.position.y = .476
  head.scale.set(.945,.946,.945)
  // The local origin is the upper chest/shoulder contact point, not the model's feet.
  const crossAnchor = new Group()
  crossAnchor.name = 'avatar-cross-anchor'
  crossAnchor.position.set(.328, .452, .038)
  crossAnchor.visible = false
  upper.add(crossAnchor)

  const geometries: BufferGeometry[] = []
  const materials: Material[] = []
  const textures: Texture[] = []
  const matte = acquireSurfaceAtlas()

  // One draw call per moving part; all the sculpted contours are merged into the rig.
  function batch(parent: Group, name: string, voxels: readonly Voxel[], defaultSurface: Surface = 'cloth', sculpted: BufferGeometry[] = []) {
    const parts = voxels.map(([w, h, d, x, y, z, tint, roll, surface]) => {
      const kind = surface ?? (tint === skin || tint === skinShade ? 'skin'
        : tint === leather || tint === ink ? 'leather' : tint === p.trim ? 'trim' : defaultSurface)
      const isClothing = kind === 'cloth' && h > .085 && d > .104 && name !== 'avatar-torso'
      const amount = partSoftness(name, w, h, d)
      const geometry = kind === 'skin' ? new SphereGeometry(.5, 7, 4).scale(w * 1.06, h, d * 1.06)
        : isClothing ? loft([
          [-h*.50,w*.403,d*.405],[-h*.31,w*.469,d*.457],[h*.17,w*.500,d*.500],[h*.50,w*.365,d*.383],
        ], 8, .026)
          : amount >= .24 ? softBox(w, h, d, Math.min(w, h, d) * amount) : new BoxGeometry(w,h,d)
      paintVertices(geometry, tint, (color, vx, vy, vz) => {
        const lower = Math.max(0,Math.min(1, (vy + h * .5) / h))
        color.multiplyScalar(.95 + lower * .06 + (isClothing ? Math.cos(Math.atan2(vx,vz) * 4) * .018 : 0))
      })
      if (roll) geometry.rotateZ(roll)
      geometry.translate(x, y, z)
      return materialUV(geometry, kind)
    })
    const subGeometries = [...parts, ...sculpted]
    const geometry = mergeGeometries(subGeometries)!
    subGeometries.forEach(part => part.dispose())
    const mesh = new Mesh(geometry, matte)
    mesh.name = name
    mesh.castShadow = true
    mesh.receiveShadow = true
    geometries.push(geometry)
    parent.add(mesh)
  }

  const shadowSize = 32
  const shadowPixels = new Uint8Array(shadowSize * shadowSize * 4)
  for (let i = 0; i < shadowSize * shadowSize; i++) {
    const radius = Math.hypot((i % shadowSize - 15.5) / 16, (Math.floor(i / shadowSize) - 15.5) / 16)
    const alpha = 83 * Math.max(0, 1 - radius ** 2) ** 1.7
    shadowPixels.set([37, 31, 31, Math.round(alpha)], i * 4)
  }
  const shadowTexture = new DataTexture(shadowPixels, shadowSize, shadowSize)
  shadowTexture.minFilter = shadowTexture.magFilter = LinearFilter
  shadowTexture.needsUpdate = true
  const shadowMaterial = new MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false, alphaTest: .03 })
  const shadowGeometry = new PlaneGeometry(1.28, .86)
  shadowGeometry.rotateX(-Math.PI / 2)
  const shadow = new Mesh(shadowGeometry, shadowMaterial)
  shadow.position.y = .025
  root.add(shadow)
  textures.push(shadowTexture)
  geometries.push(shadowGeometry)
  materials.push(shadowMaterial)

  const dyedCloth = blend(p.coat, p.cloth, longRobe ? .07 : .16)
  batch(upper, 'avatar-torso', [
    ...(!braided ? [[.063, .041, .023, -.046, .150, .197, blend(p.trim,'#89634b',.41)]] as Voxel[] : []),
    ...(avatar.id === 'john' || avatar.id === 'david' ? [
      [.075, .397, .032, -.018, .259, .197, coatShade, .57],
      [.050, .390, .046, -.024, .261, .209, p.coat, .57],
      [.020, .329, .019, -.033, .274, .229, coatLight, .57],
    ] as Voxel[] : []),
    ...(avatar.id === 'joseph' ? [
      [.073, .235, .026, -.146, .259, -.174, '#a86149'],
      [.070, .241, .023, -.052, .261, -.186, '#c69462'],
      [.077, .238, .023, .048, .259, -.182, '#718565'],
      [.069, .225, .026, .144, .262, -.165, '#a86149'],
    ] as Voxel[] : []),
  ], 'cloth', [
    materialUV(garmentBody(dyedCloth, p.coat), 'cloth'),
    materialUV(paintVertices(loft([[.116,.221,.160,0,.006],[.129,.234,.170,0,.006],[.147,.231,.169,0,.006],[.165,.225,.166,0,.007]],16,.028), blend(leather,p.trim,.41),
      (color,x,y,z) => color.multiplyScalar(.89 + .1 * Math.abs(Math.sin(x*55+y*30+z*20)))),'trim'),
    materialUV(paintVertices(loft([[.382,.077,.073,0,.018],[.432,.089,.085,0,.022],[.468,.088,.080,0,.024],[.526,.083,.079,0,.028]],12), skin), 'skin'),
  ])

  const robeApron = new Group()
  robeApron.name = 'avatar-robe-drape'
  robeApron.position.y = .060
  if (longRobe) {
    upper.add(robeApron)
    batch(robeApron, 'avatar-flowing-tunic', [], 'cloth', [
      materialUV(paintVertices(loft([
        [-.356,.293,.171,-.006,.006],[-.339,.319,.200,-.004,.011],[-.293,.310,.201,-.003,.014],
        [-.207,.279,.195,-.003,.019],[-.102,.253,.183,0,.014],[.012,.228,.158,0,.003],[.078,.215,.151,0,.006],
      ],18,.15), dyedCloth, (color,x,y,z) => {
        color.multiplyScalar(.93 + Math.cos(Math.atan2(x,z)*5+y*4)*.081)
        if(y<-.343)color.lerp(new Color(p.trim),.13)
      }), 'cloth'),
      materialUV(paintVertices(loft([
        [-.409,.310,.186,-.007,.006],[-.395,.310,.189,-.008,.006],[-.357,.310,.190,-.005,.006],
        [-.314,.288,.184,-.004,.011],[-.270,.278,.172,-.003,.007],
      ],16,.095),p.cloth,(color,x,y,z)=>color.multiplyScalar(.9+Math.cos(Math.atan2(x,z)*5+y*12)*.062)), 'cloth'),
    ])
  }

  const cape = new Group()
  cape.name = 'avatar-cape'
  cape.position.set(0, .378, -.247)
  upper.add(cape)
  const hem = new Group()
  hem.name = 'avatar-cape-hem'
  hem.position.set(0,-.257,-.046)
  if (p.cloak) {
    batch(cape, 'avatar-cloak-folds', avatar.id === 'paul' ? [
      [.130, .297, .087, .060, -.250, -.125, '#c3a476', -.46],
      [.117, .039, .108, .111, -.128, -.126, '#9f7956', -.46],
      [.104, .036, .106, .006, -.378, -.129, '#9b7652', -.46],
      [.133, .033, .113, .060, -.251, -.130, leather, -.46],
    ] : [], 'cloth', [
      materialUV(clothFall(-.276, .062, .243, .266, p.coat, p.trim), 'cloth'),
    ])
    cape.add(hem)
    batch(hem, 'avatar-textile-edging', [], 'cloth', [
      materialUV(clothFall(-.241, .002, .241, .253, p.coat, p.trim, -.20, true), 'cloth'),
    ])
  } else if (!braided) {
    batch(cape, 'avatar-shoulder-strap', avatar.id === 'joseph' ? [
      [.453, .027, .102, .00, -.206, -.013, p.trim],
      [.087, .093, .061, .180, -.159, -.073, leather],
      [.074, .021, .064, .180, -.127, -.073, p.trim],
    ] : [
      [.062, .357, .072, .027, -.16, -.02, leather, -.61],
      [.029, .34, .045, .045, -.149, -.061, '#82634b', -.61, 'leather'],
      [.082, .080, .079, .077, -.165, -.037, p.trim],
      [.035, .038, .081, .077, -.165, -.041, leather],
      ...(avatar.id === 'david' ? [
        [.223, .085, .101, .157, -.262, -.109, '#876247', -.29, 'leather'],
        [.039, .189, .063, .070, -.165, -.109, '#9c7149', -.37, 'leather'],
        [.039, .169, .064, .244, -.143, -.113, '#936747', -.24, 'leather'],
        [.208, .029, .061, .160, -.096, -.115, p.trim, .18],
        [.013, .161, .019, .121, -.174, -.156, '#d7b787', -.24],
        [.013, .158, .019, .167, -.167, -.154, '#d7b787', -.24],
        [.013, .149, .019, .204, -.151, -.155, '#d7b787', -.24],
      ] as Voxel[] : [
        [.223, .166, .109, .173, -.260, -.086, leather, .12],
        [.218, .075, .122, .172, -.225, -.085, '#927251', .12, 'leather'],
        [.04, .068, .042, .192, -.246, -.156, p.trim, .12],
        [.183, .023, .118, .191, -.334, -.088, ink, .12],
      ] as Voxel[]),
    ])
  }

  batch(head, 'avatar-head-sculpt', [], 'skin', [
    ...makeFace(avatar, p, skin), ...makeHair(avatar, p),
  ])

  function sleeve(side: number, length: number) {
    const upperWidth = longRobe ? .091 : .101
    return materialUV(paintVertices(loft([
      [-length * .61,.069,.069,side*.020,.014],
      [-length * .51,.077,.074,side*.016,.016],
      [-length * .38,.083,.078,side*.012,.016],
      [-length * .22,upperWidth,.084,side*.010,.005],
      [-length * .08,upperWidth+.006,.087,side*.004,0],
      [length*.03,.066,.067,0,0],
    ], 12,.079),p.coat,(color,x,y,z)=>{
      color.multiplyScalar(.89+(1+y/length)*.09+Math.cos(Math.atan2(x,z)*4+y*15)*.043)
    }),'cloth')
  }

  function lowerSleeve(length: number, cuff: number) {
    return materialUV(paintVertices(loft([
      [-length,.055,.062,0,.018],[-length+.014,.067,.065,0,.015],[-length*.60,.065,.070,0,.013],
      [-length*.28,.066,.072,0,.014],[.006,.061,.064,0,.008],
    ], 12,.060),p.cloth,(color,x,y,z)=> {
      if (y < -length + cuff) color.lerp(new Color(p.trim),.4)
      color.multiplyScalar(.91+Math.cos(Math.atan2(x,z)*4 + y*22)*.055)
    }),'cloth')
  }

  function fingers(side: number, y: number, z: number, x = 0, relaxed = true) {
    const palm: BufferGeometry[] = [
      oval(.104,.081,.078,x,y+.01,z,skin,-side*.16,0,9,5),
      oval(.029,.060,.031,x+side*.039,y-.012,z+.026,skinShade,side*.23,-side*.18,7,4),
    ]
    for (let digit = 0; digit < 4; digit++) {
      const dx = (digit - 1.5) * .019
      const depth = relaxed ? (1 - Math.abs(digit-1.5)/5)*.026 : .005
      const height = relaxed ? .030 + (2 - Math.abs(digit-1.5))*.008 : .070 + (2-Math.abs(digit-1.5))*.010
      palm.push(oval(.023,height,.027,x+dx,y-height*.51-.019,z+depth,blend(skin,skinShade,.10),side*.05,0,5,3))
    }
    return palm.map(part => materialUV(part,'skin'))
  }

  const arms = ([-1, 1] as const).map(side => {
    const arm = new Group()
    arm.name = side < 0 ? 'avatar-arm-left' : 'avatar-arm-right'
    arm.position.set(side * .248, .360, .005)
    upper.add(arm)
    batch(arm, 'avatar-sleeve', [], 'cloth', [
      sleeve(side,.273), lowerSleeve(.145,.017).translate(side*.014,-.128,0),
      ...fingers(-side,-.288,.020,side*.019),
    ])
    return arm
  })

  // Build the detailed two-bone sleeves only for the prayer and carrying poses.
  const limbDown = new Vector3(0, -1, 0)
  // The avatar looks along +Z, so +X is its anatomical left (screen-left when viewed from behind).
  // Relative to the bowed torso this gives a gentle rise at the front, while the longer end trails along Z.
  const carriedAxis = new Vector3(-.057, .592, .804).normalize()
  const motionAxis = new Vector3(), shaftInRoot = new Vector3(), crossbarAxis = new Vector3(), timberNormal = new Vector3()
  const inverseTorso = new Quaternion(), timberBasis = new Matrix4()
  const handAim = new Vector3(), fromShaft = new Vector3(), reachAxis = new Vector3()
  const elbow = new Vector3(), hand = new Vector3(), pole = new Vector3(), segment = new Vector3()
  const carryUpperLength = .165, carryForeLength = .215
  let loadedArms: ReturnType<typeof makeLoadedArms> | undefined
  let prayerHands: Group | undefined
  function makeLoadedArms() {
    return ([-1, 1] as const).map((side, index) => {
      const isLeft = side > 0
      const shoulder = new Group(), forearm = new Group()
      shoulder.name = isLeft ? 'avatar-loaded-shoulder-left' : 'avatar-loaded-shoulder-right'
      forearm.name = isLeft ? 'avatar-loaded-forearm-left' : 'avatar-loaded-forearm-right'
      shoulder.position.copy(arms[index].position)
      shoulder.position.x += side*.045
      upper.add(shoulder, forearm)
      batch(shoulder, 'avatar-sleeve', [], 'cloth', [
        sleeve(side,.220), lowerSleeve(.098,.015).translate(0,-.087,.002),
      ])
      batch(forearm, 'avatar-sleeve', [], 'cloth', [lowerSleeve(.174,.019)])
      const grip = new Group()
      grip.name = isLeft ? 'avatar-wood-grip-left' : 'avatar-balance-hand-right'
      grip.position.y = -carryForeLength
      forearm.add(grip)
      batch(grip, 'avatar-palm', [], 'skin', fingers(-side,.024,.006))
      return { shoulder, forearm, side, isLeft, grip }
    })
  }

  function makePrayerHands() {
    const prayer = new Group()
    prayer.name = 'avatar-clasped-hands'
    prayer.position.set(.002,.385,.329)
    prayer.rotation.set(-.17,0,.035)
    upper.add(prayer)
    const parts = ([-1,1] as const).flatMap(side => fingers(side, -.012, 0, -.021 * side,false)
      .map(part => part.rotateZ(Math.PI).rotateY(side*.13)))
    batch(prayer,'avatar-prayer-palms',[],'skin',parts)
    return prayer
  }

  function placeLoadedArms(carrying: boolean, praying: boolean, phase: number) {
    const visible = carrying || praying
    if (visible) loadedArms ??= makeLoadedArms()
    if (praying) prayerHands ??= makePrayerHands()
    if (prayerHands) prayerHands.visible = praying
    for (const arm of arms) arm.visible = !visible
    if (!loadedArms) return
    for (const { shoulder, forearm, side, isLeft, grip } of loadedArms) {
      shoulder.visible = forearm.visible = visible
      grip.visible = carrying
      if (!visible) continue
      if (praying) {
        handAim.set(side*.042,.366,.323)
      } else if (isLeft) {
        // Same-side palm cups the forward timber a short distance ahead of the shoulder.
        handAim.copy(crossAnchor.position).addScaledVector(motionAxis, .258)
        fromShaft.copy(shoulder.position).sub(handAim)
        fromShaft.addScaledVector(motionAxis, -fromShaft.dot(motionAxis)).normalize()
        handAim.addScaledVector(fromShaft, .106)
      } else {
        // The opposite hand rests against the front belt for balance. On this longitudinal carry,
        // a second grip would require stretching that arm across the full width of the torso.
        handAim.set(-.116 - Math.cos(phase) * .018 * gait, .233, .205 + Math.sin(phase) * .026 * gait)
      }
      reachAxis.subVectors(handAim, shoulder.position)
      const distance = Math.max(.075, Math.min(carryUpperLength + carryForeLength - .002, reachAxis.length()))
      reachAxis.normalize()
      hand.copy(shoulder.position).addScaledVector(reachAxis, distance)
      const alongReach = (carryUpperLength ** 2 - carryForeLength ** 2 + distance ** 2) / (2 * distance)
      const outward = Math.sqrt(Math.max(0, carryUpperLength ** 2 - alongReach ** 2))
      pole.set(side * (praying ? .31 : .66), -.72, isLeft ? -.27 : -.14).addScaledVector(reachAxis, -pole.dot(reachAxis)).normalize()
      elbow.copy(shoulder.position).addScaledVector(reachAxis, alongReach).addScaledVector(pole, outward)
      shoulder.quaternion.setFromUnitVectors(limbDown, segment.subVectors(elbow, shoulder.position).normalize())
      forearm.position.copy(elbow)
      forearm.quaternion.setFromUnitVectors(limbDown, segment.subVectors(hand, elbow).normalize())
    }
  }

  const thighLength = .27
  const shinLength = .272
  const hipHeight = .615
  const legs = ([-1, 1] as const).map(side => {
    const thigh = new Group(), knee = new Group(), foot = new Group()
    thigh.name = side < 0 ? 'avatar-leg-left' : 'avatar-leg-right'
    knee.name = side < 0 ? 'avatar-knee-left' : 'avatar-knee-right'
    foot.name = side < 0 ? 'avatar-foot-left' : 'avatar-foot-right'
    thigh.position.set(side * .137, hipHeight, 0)
    knee.position.y = -thighLength
    foot.position.y = -shinLength
    rig.add(thigh)
    thigh.add(knee)
    knee.add(foot)
    batch(thigh, 'avatar-tunic-hem', longRobe ? [
      [.172,.250,.166,side*.003,-.117,.005,blend(p.cloth,p.coat,.38)],
    ] : tunic ? [
      [.240, .247, .227, side * .002, -.117, .009, p.cloth],
      [.217, .020, .212, side * .002, -.223, .007, blend(p.cloth,p.trim,.41), side * .05, 'trim'],
    ] : [
      [.211, .244, .280, side * .006, -.109, .005, p.cloth],
      [.188, .028, .225, side * .008, -.222, .007, blend(p.cloth,p.coat,.43), side * .06, 'trim'],
    ])
    batch(knee, 'avatar-shin', longRobe ? [
      [.134, .256, .134, -.002, -.115, .003, skin],
      [.145, .045, .138, 0, -.209, .004, leather],
    ] : [
      [.133, .257, .141, 0, -.120, .003, skin],
      [.142, .067, .149, 0, -.208, .005, leather],
    ])
    batch(foot, 'avatar-sandal', [],'leather', [
      materialUV(paintVertices(loft([
        [-.070,.067,.108,0,.056],[-.060,.086,.144,0,.053],[-.040,.083,.142,0,.052],[-.033,.080,.137,0,.052],
      ],12),leather), 'leather'),
      materialUV(oval(.143,.066,.248,0,-.017,.049,skin,0,0,9,5),'skin'),
      ...([[-.059,.098,.104],[-.060,.065,.024]] as const).map(([x,w,z]) =>
        materialUV(curvedDetail([
          [x,-.038,z-.014],[x*.58,.010,z-.018],[w*.25,.025,z+.006],[w*.60,.006,z+.016],
          [w*.70,-.039,z+.007],
        ], [.015,.026,.029,.025,.015],leather,'#a88660',.53,7,6),'leather')),
    ])
    return { thigh, knee, foot }
  })

  root.updateMatrixWorld(true)
  const markerHeight = new Box3().setFromObject(head).max.y + .16
  let disposed = false

  let yaw = 0, initialized = false, stride = 0, gait = 0, run = 0
  let sit = 0, pray = 0, carry = 0
  const tau = Math.PI * 2
  const clamp = (value: number, a: number, b: number) => Math.min(b, Math.max(a, value))
  function update(state: WorldAvatarFrame) {
    if (disposed) return
    const dt = clamp(Number.isFinite(state.delta) ? state.delta : 0, 0, .06)
    const pose = state.pose ?? 'stand'
    const speed = pose === 'sit' || pose === 'pray' ? 0 : clamp(Number.isFinite(state.speed) ? state.speed : 0, 0, 12)
    const heading = Number.isFinite(state.heading) ? state.heading : yaw
    const rotation = Math.atan2(Math.sin(heading - yaw), Math.cos(heading - yaw))
    const first = !initialized
    yaw = first || state.reducedMotion ? heading : yaw + rotation * (1 - Math.exp(-dt * 17))
    initialized = true
    root.rotation.y = yaw

    const easing = 1 - Math.exp(-dt * 15)
    const poseEasing = first || state.reducedMotion ? 1 : 1 - Math.exp(-dt * 12)
    sit += ((pose === 'sit' ? 1 : 0) - sit) * poseEasing
    pray += ((pose === 'pray' ? 1 : 0) - pray) * poseEasing
    carry += ((pose === 'carry' ? 1 : 0) - carry) * poseEasing
    const seatY = clamp(Number.isFinite(state.seatY) ? state.seatY! : .48, .33, .58)
    const seated = Math.min(1, sit + pray)
    const walkGoal = speed < .08 ? 0 : clamp(speed / 1.62, 0, 1)
    gait = state.reducedMotion ? 0 : gait + (walkGoal - gait) * easing
    const runGoal = clamp((speed - WORLD_WALK_SPEED) / (WORLD_RUN_SPEED - WORLD_WALK_SPEED), 0, 1) * (1 - carry)
    run = state.reducedMotion ? 0 : run + (runGoal - run) * easing
    if (!state.reducedMotion && speed >= .08) stride = (stride + dt * speed / (2 + run * .48 - carry * .45)) % 1
    const phase = stride * tau
    const time = Number.isFinite(state.time) ? state.time : 0
    const breathe = state.reducedMotion ? 0 : Math.sin(time * 2.45) * (1 - gait) * .009
    const bob = Math.cos(phase * 2) * (.014 + run * .014) * gait * (1 - carry * .18)
      + Math.cos(phase) * .017 * gait * carry
    // Lower the hips during a stride so the reach remains inside the actual two-bone length.
    const walkHeight = bob - (.065 + run * .045) * gait - carry * .054
    rig.position.y = walkHeight * (1 - seated) + (seatY - hipHeight) * sit + (.319 - hipHeight) * pray
    upper.rotation.set(-run * .13 + carry * (.41 + Math.sin(phase - .24) * .031 * gait) + sit * .095 + pray * .30,
      Math.sin(phase) * .112 * gait * (1 - seated - carry * .74),
      -Math.sin(phase) * .045 * gait * (1 - seated) - carry * .089)
    head.rotation.set(run * .065 + breathe + carry * .268 + pray * .33,
      Math.cos(phase) * .035 * gait * (1 - seated) + carry * .069,
      Math.sin(phase) * .029 * gait * (1 - seated) + carry * .074)
    cape.rotation.x = p.cloak ? gait * .108 + run * .12 + Math.sin(phase - .65) * .055 * gait + breathe - sit * .29 : 0
    hem.rotation.x = p.cloak ? gait * .075 + Math.sin(phase - 1.14) * .086 * gait + breathe * 1.15 : 0
    cape.rotation.z = p.cloak ? Math.sin(phase - .60) * .034 * gait : 0
    if (longRobe) {
      robeApron.rotation.x = -sit * 1.05 - pray * .66 + Math.sin(phase - .56) * .077 * gait * (1 - seated)
      robeApron.rotation.z = Math.sin(phase - .92) * .037 * gait * (1 - seated)
      robeApron.scale.y = 1 - sit * .20 - pray * .13
    }
    crossAnchor.visible = pose === 'carry'
    if (crossAnchor.visible) {
      motionAxis.copy(carriedAxis)
      motionAxis.y += Math.sin(phase) * .030 * gait * carry
      motionAxis.z += Math.cos(phase) * .024 * gait * carry
      motionAxis.normalize()
      // Solve roll in the avatar-root frame so the crossbar stays level even while the torso sways.
      shaftInRoot.copy(motionAxis).applyQuaternion(upper.quaternion)
      inverseTorso.copy(upper.quaternion).invert()
      crossbarAxis.set(shaftInRoot.z, 0, -shaftInRoot.x).normalize().applyQuaternion(inverseTorso)
      timberNormal.crossVectors(crossbarAxis, motionAxis).normalize()
      crossAnchor.quaternion.setFromRotationMatrix(timberBasis.makeBasis(crossbarAxis, motionAxis, timberNormal))
    }
    placeLoadedArms(crossAnchor.visible, pray > .54, phase)

    // Shortening the stance slightly for running keeps a distinct quick, higher-step gait.
    const stance = .59 - run * .082 + carry * .104
    legs.forEach(({ thigh, knee, foot }, index) => {
      const cycle = (stride + index * .5) % 1
      const part = cycle < stance ? cycle / stance : (cycle - stance) / (1 - stance)
      const reach = (.23 + run * .05 - carry * .025) * gait
      const strideZ = (cycle < stance ? 1 - 2 * part : -Math.cos(part * Math.PI)) * reach
      const lift = cycle < stance ? 0 : Math.sin(part * Math.PI) * (.12 + run * .076 - carry * .030) * gait
      const down = hipHeight + walkHeight - .074 - lift
      const a = thighLength, b = shinLength
      const bend = -Math.acos(clamp((strideZ * strideZ + down * down - a * a - b * b) / (2 * a * b), -1, 1))
      const angle = Math.atan2(strideZ, down) - Math.atan2(b * Math.sin(bend), a + b * Math.cos(bend))
      // Downward shin and forward thigh set the seated ankle at the same ground height as standing.
      const seatThigh = -Math.acos(clamp((seatY - .074 - shinLength) / thighLength, -.20, .94))
      thigh.rotation.x = angle * (1 - seated) + seatThigh * sit - .52 * pray
      knee.rotation.x = bend * (1 - seated) - seatThigh * sit + 2.02 * pray
      foot.rotation.x = -thigh.rotation.x - knee.rotation.x - 2.53 * pray
      const side = index === 0 ? -1 : 1
      const freeArms = Math.max(0, 1 - seated - carry)
      const freeSwing = Math.cos(phase + index * Math.PI + .42) * (.45 + run * .28) * gait - run * .18 + breathe
      arms[index].rotation.x = freeSwing * freeArms - sit * .59 - pray * 1.06 - carry * (index === 0 ? 1.56 : 2.03)
      arms[index].rotation.y = side * .12 * pray + carry * (index === 0 ? .52 : -.17)
      arms[index].rotation.z = side * (.065 + run * .039) * freeArms - side * (.28 * sit + .38 * pray)
        + carry * (index === 0 ? .84 : .04)
    })
  }

  onReady?.()
  return {
    root,
    markerHeight,
    crossAnchor,
    update,
    dispose() {
      if (disposed) return
      disposed = true
      geometries.forEach(geometry => geometry.dispose())
      materials.forEach(material => material.dispose())
      textures.forEach(texture => texture.dispose())
      releaseSurfaceAtlas()
      root.clear()
    },
  }
}
