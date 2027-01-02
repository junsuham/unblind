/**
 * Bible World Step 3 — 1st-century synagogue, built entirely from procedural
 * Three.js geometry + CanvasTextures (0 bytes of GLB).
 *
 * Everything is grounded in the archaeological Galilee/Judea synagogue:
 * warm limestone ashlar, engaged columns with carved capitals, lattice
 * windows with slanted morning light, a geometric stone mosaic runner, stepped
 * limestone benches (same footprints and seat height as the old pews), a
 * stone-raised Bima with an olive-wood reading desk and open parchment scroll,
 * a deep indigo Torah ark curtain with gold geometric embroidery (no letters),
 * a brass seven-branch Menorah on the left and a terracotta incense burner
 * (Psalm 141:2) on the right, plus 12 Herodian clay oil-lamp slots and
 * 12 smooth Ebenezer memorial-stone slots on the stepped bench ledges.
 *
 * Deliberately absent: later-century church furniture and symbolism — no red
 * carpet, dark wooden church pews, modern altar / pulpit, stained glass,
 * sanctuary crucifix, East-Asian paper lanterns or any invented lettering.
 */
import {
  AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, ClampToEdgeWrapping, Color, ConeGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry,
  Float32BufferAttribute, Group, IcosahedronGeometry, LatheGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  NoColorSpace, PlaneGeometry, PointLight, Points, PointsMaterial, QuadraticBezierCurve3, RepeatWrapping, Scene, Shape, ShapeGeometry,
  SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector2, Vector3, type BufferAttribute, type Material, type Texture,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { chapelPews, chapelSeats } from '@/lib/prayerChapel'
import {
  resolveSynagogueSlots, SYNAGOGUE_LAMP_SLOT_COUNT, SYNAGOGUE_STONE_SLOT_COUNT,
  type SynagogueOffering,
} from '@/lib/synagogueOfferings'

export const synagogueRenderMetrics = {
  room: { width: 11.15, depth: 11.15, centerZ: -0.3, wallInnerX: 5.43, wallInnerBackZ: -5.835, wallInnerFrontZ: 5.27, ceilingY: 5.85 },
  mosaic: { halfWidth: 1.06, backZ: -4.55, frontZ: 4.75 },
  bench: { halfWidth: 1.45, seatSlabTopY: 0.42, cushionTopY: 0.478, tier2TopY: 0.62, tier3TopY: 0.84, tier3CenterZ: 0.4 },
  bima: { halfWidth: 1.28, frontZ: -4.552, platformTopY: 0.3, deskTopY: 1.01, centerZ: -5.02 },
  ark: { width: 2.72, spring: 1.55, baseY: 0.52, topY: 3.43, curtainZ: -5.78, frameZ: -5.84 },
  arcade: { springY: 3.1, columnZ: [-4.9, -2.4, 0.1, 2.6, 5.05] as const, bayZ: [-3.65, -1.15, 1.35, 3.825] as const },
  sideWindow: { width: 1.18, spring: 0.62, baseY: 1.72 },
} as const

const TILE = { wall: 2.3, bench: 2.2, trim: 1.6, floor: 2.7, wood: 1.3, cloth: 0.55, stone: 0.7 } as const
const TAU = Math.PI * 2

/**
 * World positions of the 24 physical offering slots.
 * Every stepped bench ledge alternates clay lamp · stone · clay lamp · stone
 * (offsets -1.05, -0.35, 0.35, 1.05 across the 2.9 m bench), so each bench
 * reads like the lamps-and-pebbles ledge of the 1st-century synagogue:
 * lamps occupy slots 0–11, memorial stones 12–23.
 */
export function synagogueSlotPositions(): {
  slotIndex: number; kind: 'oil_lamp' | 'memorial_stone'; x: number; y: number; z: number
}[] {
  const spots: { slotIndex: number; kind: 'oil_lamp' | 'memorial_stone'; x: number; y: number; z: number }[] = []
  for (let row = 0; row < 3; row++) {
    for (let side = 0; side < 2; side++) {
      const pew = chapelPews[row * 2 + side]
      if (!pew) continue
      for (let k = 0; k < 2; k++) {
        const lampOffset = k === 0 ? -1.05 : 0.35
        const stoneOffset = k === 0 ? -0.35 : 1.05
        const z = pew.z + synagogueRenderMetrics.bench.tier3CenterZ
        spots.push({
          slotIndex: row * 4 + side * 2 + k, kind: 'oil_lamp',
          x: pew.x + lampOffset, y: synagogueRenderMetrics.bench.tier3TopY, z,
        })
        spots.push({
          slotIndex: SYNAGOGUE_LAMP_SLOT_COUNT + row * 4 + side * 2 + k, kind: 'memorial_stone',
          x: pew.x + stoneOffset, y: synagogueRenderMetrics.bench.tier3TopY, z,
        })
      }
    }
  }
  return spots.sort((a, b) => a.slotIndex - b.slotIndex)
}

/* ------------------------------------------------------------------ */
/* Procedural canvas textures                                          */
/* ------------------------------------------------------------------ */

function rng(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return (state >>> 8) / 0xffffff
  }
}

const css = (r: number, g: number, b: number, a = 1) =>
  `rgba(${Math.max(0, Math.min(255, Math.round(r)))},${Math.max(0, Math.min(255, Math.round(g)))},${Math.max(0, Math.min(255, Math.round(b)))},${a})`

function canvas2d(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return { canvas, ctx: canvas.getContext('2d')! }
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number) {
  const r = Math.min(radius, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

type AshlarPalette = { base: [number, number, number]; mortar: [number, number, number]; seed: number; blockW: number; blockH: number; size: number; gap: number }

function paintAshlar({ base, mortar, seed, blockW, blockH, size, gap }: AshlarPalette) {
  const { canvas: color, ctx } = canvas2d(size, size)
  const { canvas: relief, ctx: bctx } = canvas2d(size, size)
  ctx.fillStyle = css(...mortar)
  ctx.fillRect(0, 0, size, size)
  bctx.fillStyle = '#4b4b4b'
  bctx.fillRect(0, 0, size, size)
  const rows = Math.ceil(size / blockH)
  for (let row = 0; row < rows; row++) {
    const offset = (row % 2) * blockW * 0.5 + ((row * 37) % 17) - 8
    for (let col = -1; col * blockW < size + blockW; col++) {
      const rand = rng(seed + row * 977 + col * 131)
      const bx = col * blockW + offset
      const by = row * blockH
      const tone = (rand() - 0.5) * 22
      const warm = (rand() - 0.5) * 8
      const inset = gap + rand() * 1.4
      const w = blockW - inset * 2, h = blockH - inset * 2
      roundedRect(ctx, bx + inset, by + inset, w, h, 3)
      ctx.fillStyle = css(base[0] + tone + warm, base[1] + tone, base[2] + tone - warm)
      ctx.fill()
      // mottled mineral blobs
      for (let n = 0; n < 3; n++) {
        const cx = bx + inset + w * rand(), cy = by + inset + h * rand(), rad = 10 + rand() * 26
        const blob = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad)
        const dark = rand() > 0.5
        blob.addColorStop(0, dark ? css(base[0] - 28, base[1] - 30, base[2] - 28, 0.16) : css(255, 246, 226, 0.18))
        blob.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = blob
        ctx.fillRect(bx + inset, by + inset, w, h)
      }
      // bevel light & shade
      ctx.strokeStyle = 'rgba(255,248,230,0.42)'
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.moveTo(bx + inset + 2, by + inset + h - 3)
      ctx.lineTo(bx + inset + 2, by + inset + 2)
      ctx.lineTo(bx + inset + w - 3, by + inset + 2)
      ctx.stroke()
      ctx.strokeStyle = 'rgba(112,86,56,0.3)'
      ctx.beginPath()
      ctx.moveTo(bx + inset + w - 2, by + inset + 3)
      ctx.lineTo(bx + inset + w - 2, by + inset + h - 2)
      ctx.lineTo(bx + inset + 3, by + inset + h - 2)
      ctx.stroke()
      // bump relief
      roundedRect(bctx, bx + inset, by + inset, w, h, 4)
      const level = 188 + Math.round((rand() - 0.5) * 22)
      bctx.fillStyle = css(level, level, level)
      bctx.fill()
      bctx.strokeStyle = 'rgba(70,70,70,0.9)'
      bctx.lineWidth = 2
      bctx.stroke()
    }
  }
  // fine grain speckle
  const grain = rng(seed + 55)
  for (let i = 0; i < size * 9; i++) {
    const x = grain() * size, y = grain() * size
    const alpha = 0.04 + grain() * 0.05
    ctx.fillStyle = grain() > 0.5 ? `rgba(255,248,232,${alpha})` : `rgba(92,70,48,${alpha})`
    ctx.fillRect(x, y, 1.4, 1.4)
  }
  return { color, relief }
}

function paintMosaic() {
  const size = 256
  const { canvas, ctx } = canvas2d(size, size)
  const cream = '#e9dcc2', creamWarm = '#dcc9a4', terracotta = '#bf6e4a', terracottaDeep = '#a55a3a', slate = '#4e545e'
  ctx.fillStyle = creamWarm
  ctx.fillRect(0, 0, size, size)
  // side border bands
  for (const [x0, x1] of [[0, 18], [238, 256]] as const) {
    ctx.fillStyle = slate
    ctx.fillRect(x0, 0, x1 - x0, size)
    ctx.fillStyle = cream
    for (let y = 8; y < size; y += 24) ctx.fillRect(x0 + 5, y, x1 - x0 - 10, 8)
  }
  for (const [x0, x1] of [[18, 34], [222, 238]] as const) {
    ctx.fillStyle = cream
    ctx.fillRect(x0, 0, x1 - x0, size)
    ctx.fillStyle = terracotta
    for (let y = 0; y < size; y += 16) {
      ctx.beginPath()
      ctx.moveTo((x0 + x1) / 2, y + 2)
      ctx.lineTo(x1 - 3, y + 8)
      ctx.lineTo((x0 + x1) / 2, y + 14)
      ctx.lineTo(x0 + 3, y + 8)
      ctx.closePath()
      ctx.fill()
    }
  }
  // central diamond lattice on the cream field (44..212)
  const fieldL = 40, fieldR = 216, mid = 128
  ctx.fillStyle = cream
  ctx.fillRect(fieldL, 0, fieldR - fieldL, size)
  const diamond = (rx: number, ry: number, fill?: string, stroke?: string, lineWidth = 1) => {
    ctx.beginPath()
    ctx.moveTo(mid, mid - ry)
    ctx.lineTo(mid + rx, mid)
    ctx.lineTo(mid, mid + ry)
    ctx.lineTo(mid - rx, mid)
    ctx.closePath()
    if (fill) { ctx.fillStyle = fill; ctx.fill() }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke() }
  }
  diamond(86, 126, slate)
  diamond(76, 112, terracottaDeep)
  diamond(68, 100, terracotta)
  diamond(54, 80, cream)
  diamond(44, 64, slate)
  diamond(30, 44, terracottaDeep)
  diamond(22, 32, terracotta)
  diamond(12, 18, cream)
  diamond(6, 9, slate)
  // terracotta triangles between the diamonds at the top/bottom edges
  for (const y of [0, size]) {
    for (const [x0, x1] of [[fieldL, 78], [178, fieldR]] as const) {
      ctx.beginPath()
      ctx.moveTo(x0, y)
      ctx.lineTo(x1, y)
      ctx.lineTo(mid, y === 0 ? 50 : size - 50)
      ctx.closePath()
      ctx.fillStyle = terracottaDeep
      ctx.fill()
      ctx.strokeStyle = slate
      ctx.lineWidth = 3
      ctx.stroke()
      // tiny cream lozenge inside each triangle
      const ty = y === 0 ? 24 : size - 24
      ctx.fillStyle = cream
      ctx.beginPath()
      ctx.moveTo((x0 + x1) / 2, ty - 10); ctx.lineTo((x0 + x1) / 2 + 12, ty); ctx.lineTo((x0 + x1) / 2, ty + 10); ctx.lineTo((x0 + x1) / 2 - 12, ty)
      ctx.closePath(); ctx.fill()
    }
  }
  // slate dots along the border edge
  ctx.fillStyle = slate
  for (let y = 6; y < size; y += 32) { ctx.fillRect(fieldL + 2, y, 5, 5); ctx.fillRect(fieldR - 7, y + 12, 5, 5) }
  // thin grout shadow lines everywhere
  ctx.strokeStyle = 'rgba(40,30,22,0.22)'
  ctx.lineWidth = 1
  for (let y = 0; y < size; y += 8) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(size, y + 0.5); ctx.stroke() }
  for (let x = 0; x < size; x += 8) { ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, size); ctx.stroke() }
  return canvas
}

function paintArkCurtain() {
  const w = 512, h = 768
  const { canvas, ctx } = canvas2d(w, h)
  const base = ctx.createLinearGradient(0, 0, 0, h)
  base.addColorStop(0, '#233c74')
  base.addColorStop(0.55, '#1a2c59')
  base.addColorStop(1, '#122043')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, w, h)
  // vertical woven drape folds
  for (let x = 0; x < w; x += 22) {
    const stripe = ctx.createLinearGradient(x, 0, x + 22, 0)
    stripe.addColorStop(0, 'rgba(4,10,28,0.24)')
    stripe.addColorStop(0.45, 'rgba(110,144,214,0.11)')
    stripe.addColorStop(0.72, 'rgba(4,10,28,0.16)')
    stripe.addColorStop(1, 'rgba(2,6,18,0.3)')
    ctx.fillStyle = stripe
    ctx.fillRect(x, 0, 22, h)
  }
  // fine weave
  ctx.globalAlpha = 0.06
  for (let y = 0; y < h; y += 4) { ctx.fillStyle = y % 8 ? '#c8d6ff' : '#020614'; ctx.fillRect(0, y, w, 1) }
  ctx.globalAlpha = 1

  const gold = '#d7b46c', goldLight = '#f3dfa8', goldDeep = '#a37d3f'
  const line = (x0: number, y0: number, x1: number, y1: number, width: number, color = gold) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke()
  }
  const lozenge = (cx: number, cy: number, rx: number, ry: number, fill?: string, stroke?: string, lw = 3) => {
    ctx.beginPath()
    ctx.moveTo(cx, cy - ry); ctx.lineTo(cx + rx, cy); ctx.lineTo(cx, cy + ry); ctx.lineTo(cx - rx, cy); ctx.closePath()
    if (fill) { ctx.fillStyle = fill; ctx.fill() }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke() }
  }
  // outer & inner borders
  ctx.strokeStyle = gold; ctx.lineWidth = 7; ctx.strokeRect(20, 20, w - 40, h - 40)
  ctx.strokeStyle = goldDeep; ctx.lineWidth = 2; ctx.strokeRect(32, 32, w - 64, h - 64)
  ctx.strokeStyle = goldLight; ctx.lineWidth = 1; ctx.strokeRect(35, 35, w - 70, h - 70)
  // diamond chain border
  for (let x = 58; x < w - 40; x += 30) {
    lozenge(x, 26, 8, 8, gold); lozenge(x, h - 26, 8, 8, gold)
  }
  for (let y = 58; y < h - 40; y += 30) {
    lozenge(26, y, 8, 8, gold); lozenge(w - 26, y, 8, 8, gold)
  }
  // woven header band with zigzag
  ctx.strokeStyle = gold; ctx.lineWidth = 4
  ctx.beginPath()
  for (let x = 44; x <= w - 44; x += 28) {
    const y = 78 + ((x - 44) / 28 % 2 === 0 ? 0 : 18)
    if (x === 44) ctx.moveTo(x, y); else ctx.lineTo(x, y)
  }
  ctx.stroke()
  ctx.beginPath()
  for (let x = 44; x <= w - 44; x += 28) {
    const y = 104 - ((x - 44) / 28 % 2 === 0 ? 0 : 18)
    if (x === 44) ctx.moveTo(x, y); else ctx.lineTo(x, y)
  }
  ctx.stroke()
  line(44, 56, w - 44, 56, 2, goldDeep); line(44, 132, w - 44, 132, 2, goldDeep)

  // central medallion — nested gold lozenges & inner filigree (geometry only)
  const cx = w / 2, cy = 404
  lozenge(cx, cy, 158, 204, undefined, gold, 6)
  lozenge(cx, cy, 142, 184, undefined, goldLight, 2)
  lozenge(cx, cy, 112, 148, '#172a55', gold, 3)
  lozenge(cx, cy, 84, 112, undefined, gold, 4)
  lozenge(cx, cy, 58, 78, '#1d3568', goldLight, 2)
  lozenge(cx, cy, 30, 42, gold, goldDeep, 2)
  lozenge(cx, cy, 12, 17, '#1a2c59', goldLight, 2)
  // filigree lattice inside the medallion ring
  ctx.strokeStyle = 'rgba(215,180,108,0.75)'
  ctx.lineWidth = 1.6
  for (let i = -4; i <= 4; i++) {
    line(cx + i * 22, cy - 140, cx + i * 22, cy + 140, 1)
    line(cx - 130, cy + i * 26, cx + 130, cy + i * 26, 1)
  }
  // cardinal diamonds around the medallion
  for (const [dx, dy] of [[0, -226], [0, 226], [-184, 0], [184, 0]] as const) {
    lozenge(cx + dx, cy + dy, 14, 14, gold, undefined)
    lozenge(cx + dx, cy + dy, 6, 6, '#1a2c59')
  }
  // corner motifs
  for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    lozenge(cx + dx * 150, cy + dy * 218, 20, 20, undefined, gold, 3)
    lozenge(cx + dx * 150, cy + dy * 218, 8, 8, gold)
  }
  // fringe along the bottom
  ctx.fillStyle = goldDeep
  for (let x = 40; x < w - 40; x += 8) {
    ctx.fillRect(x, h - 54, 3, 26)
    ctx.fillStyle = x % 16 === 0 ? gold : goldDeep
  }
  line(34, h - 56, w - 34, h - 56, 3, gold)
  return canvas
}

function paintParchment() {
  const w = 256, h = 192
  const { canvas, ctx } = canvas2d(w, h)
  const base = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * 0.72)
  base.addColorStop(0, '#f5e8c4')
  base.addColorStop(0.72, '#ead8ac')
  base.addColorStop(1, '#cfb27c')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, w, h)
  const rand = rng(4242)
  // fibers
  for (let i = 0; i < 90; i++) {
    ctx.strokeStyle = rand() > 0.5 ? 'rgba(255,250,235,0.4)' : 'rgba(150,116,72,0.18)'
    ctx.lineWidth = 0.8
    const y = rand() * h
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y + (rand() - 0.5) * 6); ctx.stroke()
  }
  // abstract ink strokes — column-like lines, never readable letters
  ctx.strokeStyle = 'rgba(84,56,32,0.62)'
  for (let col = 0; col < 2; col++) {
    const x0 = 28 + col * 118
    for (let row = 0; row < 7; row++) {
      const y = 30 + row * 20
      ctx.lineWidth = 2.2
      ctx.beginPath()
      ctx.moveTo(x0, y)
      let x = x0
      while (x < x0 + 86 - (row === 6 ? 30 : 0)) {
        const step = 4 + rand() * 7
        ctx.lineTo(x + step, y + (rand() - 0.5) * 3.4)
        x += step
      }
      ctx.stroke()
    }
    ctx.strokeStyle = 'rgba(84,56,32,0.4)'; ctx.lineWidth = 1.4
    ctx.beginPath(); ctx.moveTo(x0 + 108, 26); ctx.lineTo(x0 + 108, 154); ctx.stroke()
    ctx.strokeStyle = 'rgba(84,56,32,0.62)'
  }
  // rolled edges
  for (const y of [8, h - 22]) {
    ctx.fillStyle = 'rgba(120,86,44,0.22)'
    ctx.fillRect(0, y, w, 10)
  }
  return canvas
}

function paintTerracotta() {
  const size = 128
  const { canvas, ctx } = canvas2d(size, size)
  ctx.fillStyle = '#c0764d'
  ctx.fillRect(0, 0, size, size)
  const rand = rng(88)
  for (let i = 0; i < 46; i++) {
    const x = rand() * size, y = rand() * size, r = 8 + rand() * 22
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    const dark = rand() > 0.5
    g.addColorStop(0, dark ? 'rgba(110,54,30,0.22)' : 'rgba(238,176,128,0.26)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
  }
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = 'rgba(70,36,20,0.25)'
    ctx.fillRect(rand() * size, rand() * size, 1.5, 1.5)
  }
  return canvas
}

function paintCloth() {
  const size = 128
  const { canvas, ctx } = canvas2d(size, size)
  ctx.fillStyle = '#e4d3b2'
  ctx.fillRect(0, 0, size, size)
  for (let y = 0; y < size; y += 4) { ctx.fillStyle = y % 8 ? 'rgba(255,248,224,0.4)' : 'rgba(128,102,66,0.2)'; ctx.fillRect(0, y, size, 1.6) }
  for (let x = 0; x < size; x += 4) { ctx.fillStyle = x % 8 ? 'rgba(255,248,224,0.3)' : 'rgba(128,102,66,0.18)'; ctx.fillRect(x, 0, 1.6, size) }
  return canvas
}

function paintWood() {
  const size = 256
  const { canvas, ctx } = canvas2d(size, size)
  ctx.fillStyle = '#a36e3f'
  ctx.fillRect(0, 0, size, size)
  const rand = rng(301)
  for (let i = 0; i < 44; i++) {
    const y = rand() * size
    ctx.strokeStyle = rand() > 0.5 ? 'rgba(86,50,24,0.42)' : 'rgba(206,152,98,0.32)'
    ctx.lineWidth = 1 + rand() * 2.4
    ctx.beginPath()
    ctx.moveTo(0, y)
    for (let x = 0; x <= size; x += 32) ctx.lineTo(x, y + Math.sin(x * 0.03 + i) * (2 + rand() * 5))
    ctx.stroke()
  }
  return canvas
}

function paintWindowLattice() {
  const w = 256, h = 384
  const { canvas, ctx } = canvas2d(w, h)
  const glow = ctx.createRadialGradient(w / 2, h * 0.52, 12, w / 2, h * 0.52, h * 0.62)
  glow.addColorStop(0, '#fffaf0')
  glow.addColorStop(0.45, '#fff0cc')
  glow.addColorStop(1, '#f3c987')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, w, h)
  // soft warm bokeh
  const rand = rng(12)
  for (let i = 0; i < 16; i++) {
    const x = rand() * w, y = rand() * h, r = 16 + rand() * 44
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, 'rgba(255,255,246,0.5)'); g.addColorStop(1, 'rgba(255,255,246,0)')
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h)
  }
  // diagonal lattice (criss-cross) like the carved stone lattice window
  const lattice = (color: string, width: number) => {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.beginPath()
    for (let k = -h; k < w + h; k += 44) {
      ctx.moveTo(k, 0); ctx.lineTo(k + h * 0.62, h)
      ctx.moveTo(k, h); ctx.lineTo(k + h * 0.62, 0)
    }
    ctx.stroke()
  }
  lattice('rgba(255,244,214,0.55)', 2.2)
  lattice('#7b5937', 6)
  lattice('#a47a4b', 1.8)
  ctx.strokeStyle = '#6d4d30'; ctx.lineWidth = 12; ctx.strokeRect(6, 6, w - 12, h - 12)
  return canvas
}

function paintRadialGlow() {
  const size = 96
  const { canvas, ctx } = canvas2d(size, size)
  const c = size / 2
  const g = ctx.createRadialGradient(c, c, 0, c, c, c)
  g.addColorStop(0, 'rgba(255,244,208,1)')
  g.addColorStop(0.22, 'rgba(255,219,150,0.72)')
  g.addColorStop(0.5, 'rgba(255,182,96,0.26)')
  g.addColorStop(1, 'rgba(255,150,60,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  return canvas
}

function paintSmoke() {
  const size = 96
  const { canvas, ctx } = canvas2d(size, size)
  const rand = rng(191)
  for (let i = 0; i < 7; i++) {
    const x = size * (0.3 + rand() * 0.4), y = size * (0.25 + rand() * 0.5), r = size * (0.2 + rand() * 0.22)
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, 'rgba(250,244,232,0.34)')
    g.addColorStop(0.6, 'rgba(244,236,222,0.14)')
    g.addColorStop(1, 'rgba(240,230,214,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
  }
  return canvas
}

function paintLightShaft() {
  const w = 128, h = 64
  const { canvas, ctx } = canvas2d(w, h)
  const beam = ctx.createLinearGradient(0, 0, w, 0)
  beam.addColorStop(0, 'rgba(255,243,210,0.95)')
  beam.addColorStop(0.18, 'rgba(255,236,190,0.62)')
  beam.addColorStop(0.55, 'rgba(255,229,172,0.22)')
  beam.addColorStop(1, 'rgba(255,224,160,0)')
  ctx.fillStyle = beam
  ctx.fillRect(0, 0, w, h)
  const fade = ctx.createLinearGradient(0, 0, 0, h)
  fade.addColorStop(0, 'rgba(0,0,0,0)')
  fade.addColorStop(0.3, 'rgba(0,0,0,1)')
  fade.addColorStop(0.7, 'rgba(0,0,0,1)')
  fade.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.globalCompositeOperation = 'destination-in'
  ctx.fillStyle = fade
  ctx.fillRect(0, 0, w, h)
  ctx.globalCompositeOperation = 'source-over'
  return canvas
}

function paintFloorOverlay(floorSize: number) {
  const size = 1024
  const { canvas, ctx } = canvas2d(size, size)
  const px = (x: number) => (x + floorSize / 2) / floorSize * size
  const py = (z: number) => (z - (synagogueRenderMetrics.room.centerZ - floorSize / 2)) / floorSize * size
  const contact = (x: number, z: number, wide: number, deep: number, opacity: number) => {
    ctx.save()
    ctx.translate(px(x), py(z))
    ctx.scale(Math.abs(px(wide) - px(0)) / 2, Math.abs(py(deep) - py(0)) / 2)
    const g = ctx.createRadialGradient(0, 0, 0.08, 0, 0, 1)
    g.addColorStop(0, `rgba(54,36,20,${opacity})`)
    g.addColorStop(0.58, `rgba(54,36,20,${opacity * 0.6})`)
    g.addColorStop(1, 'rgba(54,36,20,0)')
    ctx.fillStyle = g
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  // soft shadow under each stepped bench block
  for (const { x, z } of chapelPews) contact(x + 0.1, z + 0.16, 1.95, 0.8, 0.3)
  contact(0, -5.02, 1.7, 1.0, 0.34)
  contact(0, -4.5, 1.55, 0.4, 0.2)
  // wall base ambient occlusion strips
  const strip = (g: CanvasGradient, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = g
    ctx.fillRect(x, y, w, h)
  }
  const floorLeft = px(-5.575), floorRight = px(5.575), floorTop = py(synagogueRenderMetrics.room.centerZ - floorSize / 2)
  const fullW = floorRight - floorLeft, fullH = py(synagogueRenderMetrics.room.centerZ + floorSize / 2) - floorTop
  const leftG = ctx.createLinearGradient(floorLeft, 0, px(-4.2), 0)
  leftG.addColorStop(0, 'rgba(46,30,16,0.34)'); leftG.addColorStop(1, 'rgba(46,30,16,0)')
  strip(leftG, floorLeft, floorTop, px(-4.2) - floorLeft, fullH)
  const rightG = ctx.createLinearGradient(floorRight, 0, px(4.2), 0)
  rightG.addColorStop(0, 'rgba(46,30,16,0.3)'); rightG.addColorStop(1, 'rgba(46,30,16,0)')
  strip(rightG, px(4.2), floorTop, floorRight - px(4.2), fullH)
  const backG = ctx.createLinearGradient(0, floorTop, 0, py(-4.3))
  backG.addColorStop(0, 'rgba(46,30,16,0.36)'); backG.addColorStop(1, 'rgba(46,30,16,0)')
  strip(backG, floorLeft, floorTop, fullW, py(-4.3) - floorTop)

  // warm morning patches from the left wall lattice windows (sun from upper-left)
  for (const zc of synagogueRenderMetrics.arcade.bayZ) {
    const x0 = -5.3, x1 = -1.3, slant = -1.15
    const g = ctx.createLinearGradient(px(x0), 0, px(x1), 0)
    g.addColorStop(0, 'rgba(255,231,178,0.42)')
    g.addColorStop(0.55, 'rgba(255,224,160,0.24)')
    g.addColorStop(1, 'rgba(255,220,150,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(px(x0), py(zc - 0.62))
    ctx.lineTo(px(x0), py(zc + 0.62))
    ctx.lineTo(px(x1), py(zc + 0.62 + slant))
    ctx.lineTo(px(x1), py(zc - 0.62 + slant))
    ctx.closePath()
    ctx.fill()
    // inner brighter core
    const core = ctx.createLinearGradient(px(x0), 0, px(-2.9), 0)
    core.addColorStop(0, 'rgba(255,244,214,0.36)')
    core.addColorStop(1, 'rgba(255,240,200,0)')
    ctx.fillStyle = core
    ctx.beginPath()
    ctx.moveTo(px(x0), py(zc - 0.28))
    ctx.lineTo(px(x0), py(zc + 0.28))
    ctx.lineTo(px(-2.9), py(zc + 0.28 + slant * 0.72))
    ctx.lineTo(px(-2.9), py(zc - 0.28 + slant * 0.72))
    ctx.closePath()
    ctx.fill()
  }
  // faint bounce wash along the right wall
  for (const zc of synagogueRenderMetrics.arcade.bayZ) {
    ctx.save()
    ctx.translate(px(5.1), py(zc))
    ctx.scale(1.4, 1.1)
    const g = ctx.createRadialGradient(0, 0, 0.05, 0, 0, 1)
    g.addColorStop(0, 'rgba(255,230,184,0.16)')
    g.addColorStop(1, 'rgba(255,230,184,0)')
    ctx.fillStyle = g
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  // glow spilling down from the ark and the high back windows
  contact(0, -5.3, 1.5, 0.75, 0.18)
  return canvas
}

/* ------------------------------------------------------------------ */
/* Geometry helpers                                                    */
/* ------------------------------------------------------------------ */

export function archShape(width: number, spring: number) {
  const radius = width / 2
  const shape = new Shape()
  shape.moveTo(-radius, 0)
  shape.lineTo(radius, 0)
  shape.lineTo(radius, spring)
  shape.absarc(0, spring, radius, 0, Math.PI, false)
  shape.lineTo(-radius, 0)
  return shape
}

export function archRingShape(width: number, spring: number, thickness: number) {
  const outer = archShape(width + thickness * 2, spring)
  const hole = new Shape()
  const r = width / 2
  hole.moveTo(-r, 0)
  hole.lineTo(-r, spring)
  hole.absarc(0, spring, r, Math.PI, 0, true)
  hole.lineTo(r, 0)
  hole.closePath()
  outer.holes.push(hole)
  return outer
}

function scaleUV(geometry: BufferGeometry, su: number, sv: number) {
  const uv = geometry.getAttribute('uv')
  if (!uv) return geometry
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv)
  uv.needsUpdate = true
  return geometry
}

/** World-scale box UVs: each face uses the two axes perpendicular to its normal. */
function triplanarUV(geometry: BufferGeometry, tile: number, ox = 0, oy = 0, oz = 0) {
  const pos = geometry.getAttribute('position'), nor = geometry.getAttribute('normal'), uv = geometry.getAttribute('uv')
  if (!pos || !nor || !uv) return geometry
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i))
    const x = pos.getX(i) + ox, y = pos.getY(i) + oy, z = pos.getZ(i) + oz
    if (nx >= ny && nx >= nz) uv.setXY(i, z / tile, y / tile)
    else if (ny >= nx && ny >= nz) uv.setXY(i, x / tile, z / tile)
    else uv.setXY(i, x / tile, y / tile)
  }
  uv.needsUpdate = true
  return geometry
}

function rotate(geometry: BufferGeometry, rx = 0, ry = 0, rz = 0) {
  if (rx) geometry.rotateX(rx)
  if (ry) geometry.rotateY(ry)
  if (rz) geometry.rotateZ(rz)
  return geometry
}

/* ------------------------------------------------------------------ */
/* Environment builder                                                 */
/* ------------------------------------------------------------------ */

type StaticPart = {
  geometry: BufferGeometry
  material: Material
  cast: boolean
  occluder: boolean
  pewIndex?: number
}

export type SynagogueEnvironment = {
  root: Group
  occluders: Mesh[]
  pewVolumes: Map<Mesh, number>
  setOfferings: (offerings: readonly SynagogueOffering[]) => void
  update: (timeMs: number, reduceMotion: boolean) => void
  dispose: () => void
}

export function createSynagogueEnvironment(options: {
  scene: Scene
  maxAnisotropy?: number
  offerings?: readonly SynagogueOffering[]
  onChange?: () => void
}): SynagogueEnvironment {
  const { scene } = options
  const anisotropy = Math.max(1, Math.min(4, options.maxAnisotropy ?? 1))
  const metrics = synagogueRenderMetrics
  const root = new Group()
  root.name = 'bible-world-synagogue'
  scene.add(root)

  const ownedGeometries = new Set<BufferGeometry>()
  const ownedMaterials = new Set<Material>()
  const ownedTextures = new Set<Texture>()
  const staticParts: StaticPart[] = []
  const occluders: Mesh[] = []
  const pewVolumes = new Map<Mesh, number>()

  const texture = (canvas: HTMLCanvasElement, { repeat = true, srgb = true }: { repeat?: boolean; srgb?: boolean } = {}) => {
    const map = new CanvasTexture(canvas)
    map.colorSpace = srgb ? SRGBColorSpace : NoColorSpace
    map.wrapS = map.wrapT = repeat ? RepeatWrapping : ClampToEdgeWrapping
    map.magFilter = LinearFilter
    map.minFilter = LinearMipmapLinearFilter
    map.anisotropy = anisotropy
    ownedTextures.add(map)
    return map
  }

  /* ---------- textures & materials ---------- */
  const wallPaint = paintAshlar({ base: [216, 195, 162], mortar: [156, 130, 100], seed: 101, blockW: 128, blockH: 102, size: 512, gap: 3 })
  const benchPaint = paintAshlar({ base: [224, 205, 172], mortar: [160, 134, 104], seed: 707, blockW: 128, blockH: 64, size: 256, gap: 2.6 })
  const trimPaint = paintAshlar({ base: [233, 216, 187], mortar: [176, 150, 118], seed: 313, blockW: 64, blockH: 64, size: 256, gap: 1.8 })
  const floorPaint = paintAshlar({ base: [207, 188, 155], mortar: [144, 118, 88], seed: 919, blockW: 170, blockH: 128, size: 512, gap: 3.4 })

  const wallTex = texture(wallPaint.color), wallBump = texture(wallPaint.relief, { srgb: false })
  const benchTex = texture(benchPaint.color), benchBump = texture(benchPaint.relief, { srgb: false })
  const trimTex = texture(trimPaint.color), trimBump = texture(trimPaint.relief, { srgb: false })
  const floorTex = texture(floorPaint.color), floorBump = texture(floorPaint.relief, { srgb: false })

  const material = <T extends Material>(mat: T): T => { ownedMaterials.add(mat); return mat }
  const wallMat = material(new MeshStandardMaterial({ map: wallTex, bumpMap: wallBump, bumpScale: 0.022, roughness: 0.94 }))
  const benchMat = material(new MeshStandardMaterial({ map: benchTex, bumpMap: benchBump, bumpScale: 0.024, roughness: 0.93 }))
  const trimMat = material(new MeshStandardMaterial({ map: trimTex, bumpMap: trimBump, bumpScale: 0.02, roughness: 0.9 }))
  const floorMat = material(new MeshStandardMaterial({ map: floorTex, bumpMap: floorBump, bumpScale: 0.02, roughness: 0.9 }))
  const baseMat = material(new MeshStandardMaterial({ color: new Color('#5c4a38'), roughness: 0.96 }))

  const mosaicTex = texture(paintMosaic(), { repeat: true })
  mosaicTex.wrapS = ClampToEdgeWrapping
  mosaicTex.repeat.set(1, 7)
  const mosaicMat = material(new MeshStandardMaterial({ map: mosaicTex, roughness: 0.86 }))

  const curtainTex = texture(paintArkCurtain(), { repeat: false })
  const curtainMat = material(new MeshStandardMaterial({ map: curtainTex, roughness: 0.86 }))

  const parchmentTex = texture(paintParchment(), { repeat: false })
  const parchmentMat = material(new MeshStandardMaterial({ map: parchmentTex, roughness: 0.85, side: DoubleSide }))

  const terracottaTex = texture(paintTerracotta())
  const terracottaMat = material(new MeshStandardMaterial({ map: terracottaTex, roughness: 0.88 }))

  const clothTex = texture(paintCloth())
  const clothMat = material(new MeshStandardMaterial({ map: clothTex, roughness: 0.95 }))

  const woodTex = texture(paintWood())
  const woodMat = material(new MeshStandardMaterial({ map: woodTex, roughness: 0.72 }))
  const ceilingMat = material(new MeshStandardMaterial({ map: woodTex, color: new Color('#9c8266'), roughness: 0.82 }))

  const windowTex = texture(paintWindowLattice(), { repeat: false })
  const windowMat = material(new MeshBasicMaterial({ map: windowTex, toneMapped: true }))

  const brassMat = material(new MeshStandardMaterial({ color: new Color('#c79a52'), metalness: 0.82, roughness: 0.34 }))
  const pebbleMat = material(new MeshStandardMaterial({ map: trimTex, color: new Color('#bdb3a2'), roughness: 0.78 }))
  const coalMat = material(new MeshStandardMaterial({ color: new Color('#3a2a22'), roughness: 0.95 }))

  const glowTex = texture(paintRadialGlow(), { repeat: false })
  const smokeTex = texture(paintSmoke(), { repeat: false })
  const shaftTex = texture(paintLightShaft(), { repeat: false })

  const flameBrightMat = material(new MeshBasicMaterial({ color: new Color('#fff3c4') }))
  const glowMat = material(new SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: 0.85, color: new Color('#ffd28a') }))
  const lampGlowMat = material(new SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: 0.7, color: new Color('#ffcf88') }))
  const shaftMat = material(new MeshBasicMaterial({
    map: shaftTex, transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: 0.58, side: DoubleSide, toneMapped: false,
  }))

  /* ---------- part helpers ---------- */
  const roundedCache = new Map<string, RoundedBoxGeometry>()
  function roundedGeometry(w: number, h: number, d: number, radius: number) {
    const key = `${w}/${h}/${d}/${radius}`
    let geometry = roundedCache.get(key)
    if (!geometry) {
      geometry = new RoundedBoxGeometry(w, h, d, 2, radius)
      roundedCache.set(key, geometry)
      ownedGeometries.add(geometry)
    }
    return geometry.clone()
  }

  function push(geometry: BufferGeometry, mat: Material, opts: { cast?: boolean; occluder?: boolean; pewIndex?: number } = {}) {
    ownedGeometries.add(geometry)
    staticParts.push({ geometry, material: mat, cast: opts.cast ?? false, occluder: opts.occluder ?? false, pewIndex: opts.pewIndex })
    return geometry
  }

  function block(w: number, h: number, d: number, x: number, y: number, z: number, mat: Material, opts: {
    cast?: boolean; occluder?: boolean; pewIndex?: number; bevel?: number; tile?: number; rx?: number; ry?: number; rz?: number
  } = {}) {
    const geometry = opts.bevel
      ? roundedGeometry(w, h, d, opts.bevel)
      : new BoxGeometry(w, h, d)
    if (opts.tile) triplanarUV(geometry, opts.tile, x, y, z)
    rotate(geometry, opts.rx ?? 0, opts.ry ?? 0, opts.rz ?? 0)
    geometry.translate(x, y, z)
    return push(geometry, mat, opts)
  }

  function cylinder(rt: number, rb: number, h: number, segments: number, x: number, y: number, z: number, mat: Material, opts: {
    cast?: boolean; occluder?: boolean; tile?: number; rx?: number; ry?: number; rz?: number
  } = {}) {
    const geometry = new CylinderGeometry(rt, rb, h, segments)
    if (opts.tile) scaleUV(geometry, (TAU * Math.max(rt, rb)) / opts.tile, h / opts.tile)
    rotate(geometry, opts.rx ?? 0, opts.ry ?? 0, opts.rz ?? 0)
    geometry.translate(x, y, z)
    return push(geometry, mat, opts)
  }

  function archRing(width: number, spring: number, thickness: number, depth: number, x: number, y: number, z: number, mat: Material, rotationY: number, opts: { cast?: boolean; occluder?: boolean } = {}) {
    const geometry = new ExtrudeGeometry(archRingShape(width, spring, thickness), { depth, bevelEnabled: false, curveSegments: 20 })
    scaleUV(geometry, 1 / TILE.trim, 1 / TILE.trim)
    geometry.rotateY(rotationY)
    geometry.translate(x, y, z)
    push(geometry, mat, opts)
  }

  function archGlass(width: number, spring: number, x: number, y: number, z: number, rotationY: number) {
    const geometry = new ShapeGeometry(archShape(width, spring), 20)
    const pos = geometry.getAttribute('position'), uv = geometry.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, 0.5 + pos.getX(i) / width, pos.getY(i) / (spring + width / 2))
    }
    geometry.rotateY(rotationY)
    geometry.translate(x, y, z)
    push(geometry, windowMat)
  }

  /* ---------- room shell: floor, mosaic runner, walls, ceiling ---------- */
  const floorSize = metrics.room.depth
  {
    const floor = new PlaneGeometry(floorSize, floorSize)
    scaleUV(floor, floorSize / TILE.floor, floorSize / TILE.floor)
    rotate(floor, -Math.PI / 2)
    floor.translate(0, 0, metrics.room.centerZ)
    push(floor, floorMat)
    block(11.7, 0.26, 11.6, 0, -0.14, metrics.room.centerZ, baseMat, { tile: 2 })
  }
  {
    const runner = new PlaneGeometry(metrics.mosaic.halfWidth * 2, metrics.mosaic.frontZ - metrics.mosaic.backZ)
    rotate(runner, -Math.PI / 2)
    runner.translate(0, 0.004, (metrics.mosaic.frontZ + metrics.mosaic.backZ) / 2)
    push(runner, mosaicMat)
  }
  // walls — inner faces carry the warm ashlar courses
  block(11.4, 5.9, 0.25, 0, 2.95, -5.96, wallMat, { tile: TILE.wall, occluder: true })
  block(0.24, 5.9, 11.1, -5.55, 2.95, -0.28, wallMat, { tile: TILE.wall, occluder: true })
  block(0.24, 5.9, 11.1, 5.55, 2.95, -0.28, wallMat, { tile: TILE.wall, occluder: true })
  // base plinth
  block(11.0, 0.24, 0.1, 0, 0.12, -5.79, trimMat, { tile: TILE.trim })
  block(0.1, 0.24, 11.0, -5.38, 0.12, -0.28, trimMat, { tile: TILE.trim })
  block(0.1, 0.24, 11.0, 5.38, 0.12, -0.28, trimMat, { tile: TILE.trim })
  // timber ceiling with rafters
  block(11.5, 0.18, 11.2, 0, 5.94, -0.28, ceilingMat, { tile: 1.6 })
  for (const z of [-5.2, -3.65, -2.1, -0.55, 1.0, 2.55, 4.1]) {
    block(10.95, 0.22, 0.26, 0, 5.74, z, ceilingMat, { tile: 1.6 })
  }
  block(0.3, 0.26, 10.9, 0, 5.63, -0.28, ceilingMat, { tile: 1.6 })

  /* ---------- floor light & ambient-occlusion overlay ---------- */
  {
    const overlayTex = texture(paintFloorOverlay(floorSize), { repeat: false })
    const overlayMat = material(new MeshBasicMaterial({
      map: overlayTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, toneMapped: false,
    }))
    const overlay = new PlaneGeometry(floorSize, floorSize)
    rotate(overlay, -Math.PI / 2)
    overlay.translate(0, 0.009, metrics.room.centerZ)
    push(overlay, overlayMat)
  }

  /* ---------- side arcades: engaged columns, blind arches, lattice windows ---------- */
  const columnZ = metrics.arcade.columnZ
  for (const sign of [-1, 1] as const) {
    const wallX = sign * 5.19
    for (const z of columnZ) {
      block(0.56, 0.16, 0.56, wallX, 0.08, z, trimMat, { tile: TILE.trim, cast: true })
      cylinder(0.3, 0.32, 0.07, 16, wallX, 0.195, z, trimMat, { tile: TILE.trim, cast: true })
      cylinder(0.24, 0.29, 0.07, 16, wallX, 0.265, z, trimMat, { tile: TILE.trim, cast: true })
      cylinder(0.205, 0.235, 2.48, 14, wallX, 1.54, z, trimMat, { tile: TILE.trim, cast: true })
      cylinder(0.24, 0.24, 0.05, 14, wallX, 2.805, z, trimMat, { tile: TILE.trim })
      // carved capital: echinus, pulvinus block, abacus
      cylinder(0.31, 0.215, 0.14, 14, wallX, 2.9, z, trimMat, { tile: TILE.trim, cast: true })
      block(0.44, 0.09, 0.44, wallX, 3.005, z, trimMat, { tile: TILE.trim, bevel: 0.02 })
      block(0.6, 0.12, 0.6, wallX, 3.08, z, trimMat, { tile: TILE.trim, bevel: 0.022, cast: true })
    }
    // arches spanning the columns along the wall
    for (let i = 0; i < columnZ.length - 1; i++) {
      const za = columnZ[i], zb = columnZ[i + 1]
      const span = zb - za - 0.42
      const midZ = (za + zb) / 2
      archRing(span, 0, 0.24, 0.3, sign * 5.42, metrics.arcade.springY, midZ, trimMat, sign > 0 ? -Math.PI / 2 : Math.PI / 2, { cast: true })
    }
    // arched lattice windows in each bay
    for (const bayZ of metrics.arcade.bayZ) {
      const { width, spring, baseY } = metrics.sideWindow
      archRing(width, spring, 0.14, 0.13, sign * 5.42, baseY, bayZ, trimMat, sign > 0 ? -Math.PI / 2 : Math.PI / 2)
      archGlass(width, spring, sign * 5.395, baseY, bayZ, sign > 0 ? -Math.PI / 2 : Math.PI / 2)
      block(0.22, 0.09, width + 0.34, sign * 5.32, baseY - 0.045, bayZ, trimMat, { tile: TILE.trim })
      // small stone sill corbel
      block(0.16, 0.12, width, sign * 5.34, baseY - 0.15, bayZ, trimMat, { tile: TILE.trim })
    }
  }

  /* ---------- back wall: Torah ark (Aron), high windows, Bima ---------- */
  {
    const ark = metrics.ark
    // stone niche frame (protruding ring)
    archRing(ark.width, ark.spring, 0.34, 0.28, 0, ark.baseY, ark.frameZ, trimMat, 0)
    // deep indigo curtain with gold geometric embroidery
    const curtain = new ShapeGeometry(archShape(ark.width, ark.spring), 24)
    const pos = curtain.getAttribute('position'), uv = curtain.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, 0.5 + pos.getX(i) / ark.width, pos.getY(i) / (ark.spring + ark.width / 2))
    }
    curtain.translate(0, ark.baseY, ark.curtainZ)
    push(curtain, curtainMat)
    // flanking engaged columns beside the ark
    for (const sign of [-1, 1] as const) {
      const x = sign * 1.82
      block(0.44, 0.15, 0.44, x, 0.075, -5.74, trimMat, { tile: TILE.trim, cast: true })
      cylinder(0.15, 0.175, 2.6, 12, x, 1.45, -5.74, trimMat, { tile: TILE.trim, cast: true })
      cylinder(0.24, 0.17, 0.12, 12, x, 2.82, -5.74, trimMat, { tile: TILE.trim, cast: true })
      block(0.48, 0.11, 0.48, x, 2.935, -5.74, trimMat, { tile: TILE.trim, bevel: 0.02, cast: true })
    }
    // cornice and keystone above the ark arch
    block(3.9, 0.16, 0.24, 0, 3.62, -5.78, trimMat, { tile: TILE.trim })
    block(0.3, 0.36, 0.3, 0, 3.46, -5.74, trimMat, { tile: TILE.trim, bevel: 0.024 })

    // high arched lattice windows on the back wall
    const high = [
      { x: 0, width: 1.04, spring: 0.52, baseY: 4.05 },
      { x: -3.45, width: 0.94, spring: 0.56, baseY: 3.62 },
      { x: 3.45, width: 0.94, spring: 0.56, baseY: 3.62 },
    ]
    for (const w of high) {
      archRing(w.width, w.spring, 0.13, 0.1, w.x, w.baseY, -5.84, trimMat, 0)
      archGlass(w.width, w.spring, w.x, w.baseY, -5.795, 0)
      block(w.width + 0.3, 0.085, 0.2, w.x, w.baseY - 0.042, -5.75, trimMat, { tile: TILE.trim })
    }

    // raised stone platform: lower step + upper platform within the old altar footprint
    const b = metrics.bima
    block(b.halfWidth * 2, 0.15, 0.3, 0, 0.075, -4.7, benchMat, { tile: TILE.bench, occluder: true, cast: true, bevel: 0.018 })
    block(b.halfWidth * 2, 0.3, 0.98, 0, 0.15, -5.34, benchMat, { tile: TILE.bench, occluder: true, cast: true, bevel: 0.018 })

    // olive-wood Bima reading desk on the platform
    const deskZ = b.centerZ
    for (const x of [-0.52, 0.52]) {
      for (const z of [deskZ - 0.22, deskZ + 0.22]) block(0.075, 0.64, 0.075, x, 0.62, z, woodMat, { tile: TILE.wood, cast: true })
    }
    block(1.06, 0.075, 0.05, 0, 0.9, deskZ - 0.22, woodMat, { tile: TILE.wood })
    block(1.06, 0.075, 0.05, 0, 0.9, deskZ + 0.22, woodMat, { tile: TILE.wood })
    block(0.05, 0.075, 0.44, -0.52, 0.9, deskZ, woodMat, { tile: TILE.wood })
    block(0.05, 0.075, 0.44, 0.52, 0.9, deskZ, woodMat, { tile: TILE.wood })
    block(1.1, 0.045, 0.5, 0, 0.45, deskZ, woodMat, { tile: TILE.wood })
    block(1.3, 0.07, 0.66, 0, 0.975, deskZ, woodMat, { tile: TILE.wood, bevel: 0.02, cast: true, occluder: true })

    // open parchment scroll with wooden rollers
    const sheet = new PlaneGeometry(0.78, 0.46)
    rotate(sheet, -Math.PI / 2)
    sheet.translate(0, 1.028, deskZ + 0.015)
    push(sheet, parchmentMat)
    for (const x of [-0.41, 0.41]) {
      cylinder(0.05, 0.05, 0.5, 12, x, 1.068, deskZ + 0.015, parchmentMat, { rx: Math.PI / 2 })
      cylinder(0.022, 0.022, 0.64, 8, x, 1.068, deskZ + 0.015, woodMat, { rx: Math.PI / 2 })
    }
  }

  /* ---------- golden aura around the open scroll — the doorway to Bible Escape ----------
   * Same warm additive tone as the Jerusalem verse chest: a soft halo lying on the
   * parchment, a faint rising bloom behind the rollers, one warm point light and
   * slowly rising dust motes. All procedural — no new GLB or texture files. */
  const scrollGlowMat = material(new MeshBasicMaterial({
    map: glowTex, color: new Color('#ffd58f'), transparent: true, blending: AdditiveBlending,
    depthWrite: false, opacity: 0.34, toneMapped: false,
  }))
  const scrollHaloGeometry = new PlaneGeometry(1.5, 1.0)
  ownedGeometries.add(scrollHaloGeometry)
  const scrollHalo = new Mesh(scrollHaloGeometry, scrollGlowMat)
  scrollHalo.rotation.x = -Math.PI / 2
  scrollHalo.position.set(0, 1.055, metrics.bima.centerZ + 0.015)
  root.add(scrollHalo)

  const scrollBloomMat = material(scrollGlowMat.clone())
  scrollBloomMat.opacity = 0.2
  const scrollBloomGeometry = new PlaneGeometry(1.05, 1.55)
  ownedGeometries.add(scrollBloomGeometry)
  const scrollBloom = new Mesh(scrollBloomGeometry, scrollBloomMat)
  scrollBloom.position.set(0, 1.42, metrics.bima.centerZ - 0.03)
  scrollBloom.rotation.x = -0.2
  root.add(scrollBloom)

  // A soft camera-facing golden haze behind the scroll (billboard, radial falloff) so the
  // scroll still reads as a lit doorway from the entrance, without a hard-edged shape.
  const scrollAuraMat = material(new SpriteMaterial({
    map: glowTex, color: new Color('#ffb552'), transparent: true, blending: AdditiveBlending,
    depthWrite: false, opacity: 0.34, toneMapped: false,
  }))
  const scrollAura = new Sprite(scrollAuraMat)
  scrollAura.position.set(0, 1.33, metrics.bima.centerZ - 0.04)
  scrollAura.scale.set(1.65, 1.45, 1)
  root.add(scrollAura)

  const scrollLight = new PointLight('#ffcf86', 2.4, 3.6, 2)
  scrollLight.position.set(0, 1.35, metrics.bima.centerZ + 0.28)
  root.add(scrollLight)

  const scrollSparkCount = 28
  const scrollSparkSeeds = Array.from({ length: scrollSparkCount }, (_, i) => {
    const random = rng(8100 + i * 41)
    return {
      x: (random() - .5) * .8, z: metrics.bima.centerZ + 0.015 + (random() - .5) * .34,
      phase: random(), speed: .14 + random() * .16, sway: random() * TAU,
    }
  })
  const scrollSparkPositions = new Float32Array(scrollSparkCount * 3)
  for (let i = 0; i < scrollSparkCount; i++) {
    const seed = scrollSparkSeeds[i]
    scrollSparkPositions[i * 3] = seed.x
    scrollSparkPositions[i * 3 + 1] = 1.09 + seed.phase * .95
    scrollSparkPositions[i * 3 + 2] = seed.z
  }
  const scrollSparkGeometry = new BufferGeometry()
  scrollSparkGeometry.setAttribute('position', new Float32BufferAttribute(scrollSparkPositions, 3))
  ownedGeometries.add(scrollSparkGeometry)
  const scrollSparkMaterial = material(new PointsMaterial({
    map: glowTex, color: new Color('#ffdca0'), size: .11, sizeAttenuation: true, transparent: true,
    blending: AdditiveBlending, depthWrite: false, opacity: .9, toneMapped: false,
  }))
  const scrollSparks = new Points(scrollSparkGeometry, scrollSparkMaterial)
  scrollSparks.frustumCulled = false
  root.add(scrollSparks)

  /* ---------- stepped limestone benches + linen cushions ---------- */
  chapelPews.forEach(({ x, z }, pewIndex) => {
    const m = metrics.bench
    const width = m.halfWidth * 2
    // seat slab — top at 0.42 so the 0.058 cushion meets chapelSeatHeight (0.475)
    block(width, m.seatSlabTopY, 0.6, x, m.seatSlabTopY / 2, z - 0.18, benchMat, {
      tile: TILE.bench, bevel: 0.022, cast: true, occluder: true, pewIndex,
    })
    // second step (back rest lower tier)
    block(width, m.tier2TopY, 0.2, x, m.tier2TopY / 2, z + 0.22, benchMat, {
      tile: TILE.bench, bevel: 0.018, cast: true, occluder: true, pewIndex,
    })
    // third step — ledge for lamps / memorial stones, top at 0.98
    block(width, m.tier3TopY, 0.16, x, m.tier3TopY / 2, z + m.tier3CenterZ, benchMat, {
      tile: TILE.bench, bevel: 0.016, cast: true, occluder: true, pewIndex,
    })
    // thin woven linen cushions on the two seat anchors
    for (const slot of [0, 1]) {
      const seat = chapelSeats[pewIndex * 2 + slot]
      if (!seat) continue
      block(0.78, 0.058, 0.52, seat.x, m.seatSlabTopY + 0.029, seat.z, clothMat, { tile: TILE.cloth, bevel: 0.027 })
    }
  })

  /* ---------- brass seven-branch Menorah (left of the ark) ---------- */
  const menorahFlames: { x: number; y: number; z: number }[] = []
  {
    const mx = -1.02, my = metrics.bima.platformTopY, mz = -5.3
    cylinder(0.28, 0.32, 0.07, 16, mx, my + 0.035, mz, brassMat, { cast: true })
    cylinder(0.12, 0.17, 0.11, 12, mx, my + 0.125, mz, brassMat)
    cylinder(0.048, 0.062, 1.2, 10, mx, my + 0.78, mz, brassMat, { cast: true })
    // central cup
    cylinder(0.058, 0.04, 0.065, 10, mx, my + 1.41, mz, brassMat)
    menorahFlames.push({ x: mx, y: my + 1.475, z: mz })
    // six curved branches
    const arms = [
      { dx: 0.15, start: 1.28 }, { dx: 0.28, start: 1.19 }, { dx: 0.39, start: 1.1 },
    ]
    for (const { dx, start } of arms) {
      for (const sign of [-1, 1] as const) {
        const curve = new QuadraticBezierCurve3(
          new Vector3(0, start, 0),
          new Vector3(sign * dx * 1.08, start - 0.08, 0),
          new Vector3(sign * dx, 1.37, 0),
        )
        const tube = new TubeGeometry(curve, 16, 0.019, 6, false)
        tube.translate(mx, my, mz)
        push(tube, brassMat)
        cylinder(0.048, 0.034, 0.055, 8, mx + sign * dx, my + 1.395, mz, brassMat)
        menorahFlames.push({ x: mx + sign * dx, y: my + 1.46, z: mz })
      }
    }
    // seven small flames (merged static)
    const flameParts = menorahFlames.map(({ x, y, z }) => {
      const g = new SphereGeometry(1, 8, 6)
      g.scale(0.02, 0.044, 0.02)
      g.translate(x, y, z)
      return g
    })
    const mergedFlames = mergeGeometries(flameParts)
    flameParts.forEach((part) => part.dispose())
    if (mergedFlames) push(mergedFlames, flameBrightMat)
  }

  /* ---------- terracotta incense burner (right of the ark) + rising smoke ---------- */
  const smokePuffs: { sprite: Sprite; material: SpriteMaterial; phase: number; speed: number; baseX: number; baseY: number; baseZ: number }[] = []
  {
    const bx = 1.02, by = metrics.bima.platformTopY, bz = -5.28
    cylinder(0.2, 0.23, 0.05, 14, bx, by + 0.025, bz, pebbleMat)
    const profile = [
      new Vector2(0.05, 0), new Vector2(0.13, 0.025), new Vector2(0.175, 0.1),
      new Vector2(0.19, 0.2), new Vector2(0.168, 0.255), new Vector2(0.196, 0.28), new Vector2(0.17, 0.29),
    ]
    const pot = new LatheGeometry(profile, 18)
    scaleUV(pot, (TAU * 0.19) / 0.55, 0.3 / 0.55)
    pot.translate(bx, by + 0.05, bz)
    push(pot, terracottaMat)
    for (const [dx, dz] of [[-0.03, 0.02], [0.04, -0.02], [0.01, 0.05]] as const) {
      const coal = new SphereGeometry(0.028, 6, 5)
      coal.translate(bx + dx, by + 0.335, bz + dz)
      push(coal, coalMat)
    }
    for (let i = 0; i < 7; i++) {
      const smokeMat = material(new SpriteMaterial({
        map: smokeTex, transparent: true, depthWrite: false, opacity: 0.38, color: new Color('#f5efe6'),
      }))
      const sprite = new Sprite(smokeMat)
      sprite.position.set(bx, by + 0.42, bz)
      root.add(sprite)
      smokePuffs.push({
        sprite, material: smokeMat, phase: i / 7, speed: 0.85 + (i % 3) * 0.08,
        baseX: bx, baseY: by + 0.4, baseZ: bz,
      })
    }
  }

  /* ---------- soft diagonal morning light shafts from the left lattice windows ---------- */
  {
    for (const z of [-3.65, -1.15, 1.35, 3.825] as const) {
      const from = new Vector3(-5.25, 2.72, z)
      const to = new Vector3(-1.65, 0.06, z - 1.25)
      const dir = to.clone().sub(from)
      const length = dir.length()
      dir.normalize()
      // Build the shaft in the screen-facing vertical plane: local X along the
      // beam, local Y across it, local Z facing the room's entrance (+z).
      const xAxis = new Vector3(dir.x, dir.y, 0).normalize()
      if (Math.abs(dir.x) < 1e-3) xAxis.set(0.8, -0.6, 0)
      const yAxis = new Vector3(-xAxis.y, xAxis.x, 0)
      const zAxis = new Vector3().crossVectors(xAxis, yAxis).normalize()
      if (zAxis.z < 0) zAxis.multiplyScalar(-1)
      const geometry = new PlaneGeometry(1, 1)
      const basis = [xAxis, yAxis, zAxis]
      const sx = length * 0.94, sy = z < 0 ? 1.35 : 1.15
      // write basis + scale + midpoint into the geometry directly
      const pos = geometry.getAttribute('position')
      for (let i = 0; i < pos.count; i++) {
        const lx = pos.getX(i) * sx, ly = pos.getY(i) * sy
        const wx = from.x + dir.x * length * 0.5 + basis[0].x * lx + basis[1].x * ly
        const wy = from.y + dir.y * length * 0.5 + basis[0].y * lx + basis[1].y * ly
        const wz = z + dir.z * length * 0.5 + basis[0].z * lx + basis[1].z * ly
        pos.setXYZ(i, wx, wy, wz)
      }
      pos.needsUpdate = true
      geometry.computeVertexNormals()
      push(geometry, shaftMat)
    }
  }

  /* ---------- merge static parts into a handful of draw calls ---------- */
  {
    const batches = new Map<string, { material: Material; cast: boolean; geometries: BufferGeometry[] }>()
    for (const part of staticParts) {
      if (part.occluder || part.pewIndex !== undefined) {
        const mesh = new Mesh(part.geometry, part.material)
        mesh.updateMatrixWorld(true)
        occluders.push(mesh)
        if (part.pewIndex !== undefined) pewVolumes.set(mesh, part.pewIndex)
      }
      const key = `${part.material.uuid}/${part.cast ? 1 : 0}`
      const batch = batches.get(key) ?? { material: part.material, cast: part.cast, geometries: [] }
      batch.geometries.push(part.geometry)
      batches.set(key, batch)
    }
    for (const batch of batches.values()) {
      if (batch.geometries.length === 1) {
        const mesh = new Mesh(batch.geometries[0], batch.material)
        mesh.castShadow = batch.cast
        mesh.receiveShadow = true
        root.add(mesh)
        continue
      }
      const clones = batch.geometries.map((geometry) => (geometry.index ? geometry.toNonIndexed() : geometry.clone()))
      const merged = mergeGeometries(clones)
      clones.forEach((clone) => clone.dispose())
      if (!merged) {
        for (const geometry of batch.geometries) {
          const mesh = new Mesh(geometry, batch.material)
          mesh.castShadow = batch.cast
          mesh.receiveShadow = true
          root.add(mesh)
        }
        continue
      }
      ownedGeometries.add(merged)
      const mesh = new Mesh(merged, batch.material)
      mesh.castShadow = batch.cast
      mesh.receiveShadow = true
      root.add(mesh)
    }
  }

  /* ---------- dynamic offering slots: 12 clay oil lamps + 12 memorial stones ---------- */
  const slotSpots = synagogueSlotPositions()
  const lampBodyGeometry = (() => {
    const bowl = new LatheGeometry([
      new Vector2(0.0, 0.004), new Vector2(0.042, 0.0), new Vector2(0.068, 0.018),
      new Vector2(0.078, 0.046), new Vector2(0.062, 0.052), new Vector2(0.052, 0.044),
    ], 12)
    scaleUV(bowl, (TAU * 0.078) / 0.4, 0.06 / 0.4)
    const spout = new ConeGeometry(0.03, 0.088, 8)
    rotate(spout, Math.PI / 2, 0, 0)
    spout.translate(0, 0.032, 0.1)
    scaleUV(spout, 1.4, 1.4)
    const handle = new TorusGeometry(0.026, 0.008, 6, 10, Math.PI)
    handle.translate(0, 0.052, -0.076)
    scaleUV(handle, 1.2, 1.2)
    const wick = new CylinderGeometry(0.008, 0.008, 0.03, 6)
    rotate(wick, Math.PI / 2 - 0.25, 0, 0)
    wick.translate(0, 0.04, 0.142)
    const merged = mergeGeometries([bowl, spout, handle].map((g) => (g.index ? g.toNonIndexed() : g)))
    bowl.dispose(); spout.dispose(); handle.dispose(); wick.dispose()
    if (merged) ownedGeometries.add(merged)
    return merged ?? new SphereGeometry(0.07, 10, 8)
  })()
  const flameGeometry = (() => {
    const g = new SphereGeometry(1, 8, 6)
    g.scale(0.017, 0.036, 0.017)
    ownedGeometries.add(g)
    return g
  })()
  const stoneGeometry = (() => {
    const g = new IcosahedronGeometry(1, 2)
    ownedGeometries.add(g)
    return g
  })()

  type LampSlot = { group: Group; flame: Mesh; glow: Sprite; baseScale: number }
  const lampSlots: LampSlot[] = []
  type StoneSlot = { group: Group }
  const stoneSlots: StoneSlot[] = []

  for (const spot of slotSpots) {
    const group = new Group()
    group.position.set(spot.x, spot.y, spot.z)
    if (spot.kind === 'oil_lamp') {
      // Spout always faces the central aisle: +x from the left benches, -x from the right.
      group.rotation.y = spot.x < 0 ? Math.PI / 2 : -Math.PI / 2
      const body = new Mesh(lampBodyGeometry, terracottaMat)
      body.castShadow = false
      group.add(body)
      const flame = new Mesh(flameGeometry, flameBrightMat)
      flame.position.set(0, 0.085, 0.142)
      group.add(flame)
      const glow = new Sprite(lampGlowMat)
      glow.position.set(0, 0.1, 0.142)
      glow.scale.setScalar(0.3)
      group.add(glow)
      root.add(group)
      lampSlots.push({ group, flame, glow, baseScale: 1 })
    } else {
      const index = spot.slotIndex - SYNAGOGUE_LAMP_SLOT_COUNT
      const rand = rng(500 + index * 37)
      const main = new Mesh(stoneGeometry, pebbleMat)
      const sy = 0.04 + rand() * 0.014
      main.scale.set(0.075 + rand() * 0.03, sy, 0.06 + rand() * 0.02)
      main.position.set((rand() - 0.5) * 0.08, sy * 0.92, (rand() - 0.5) * 0.04)
      main.rotation.y = rand() * TAU
      group.add(main)
      if (index % 3 !== 0) {
        const small = new Mesh(stoneGeometry, pebbleMat)
        const ss = 0.028 + rand() * 0.012
        small.scale.set(ss * 1.2, ss * 0.8, ss)
        small.position.set(0.085 + (rand() - 0.5) * 0.03, ss * 0.78, 0.03 + (rand() - 0.5) * 0.03)
        small.rotation.y = rand() * TAU
        group.add(small)
      }
      root.add(group)
      stoneSlots.push({ group })
    }
  }

  /* ---------- glowing sprites: menorah flames ---------- */
  const menorahGlows: { sprite: Sprite; base: number }[] = []
  for (const flame of menorahFlames) {
    const sprite = new Sprite(glowMat)
    sprite.position.set(flame.x, flame.y + 0.025, flame.z)
    sprite.scale.setScalar(0.32)
    root.add(sprite)
    menorahGlows.push({ sprite, base: 0.32 })
  }

  /* ---------- slot visibility ---------- */
  function setOfferings(offerings: readonly SynagogueOffering[]) {
    const slots = resolveSynagogueSlots(offerings)
    for (let i = 0; i < SYNAGOGUE_LAMP_SLOT_COUNT; i++) {
      const lamp = lampSlots[i]
      const state = slots[i]
      if (!lamp || !state) continue
      lamp.group.visible = state.lit
      lamp.flame.visible = state.lit
      lamp.glow.visible = state.lit
      const scale = state.decor ? 0.72 : state.mine ? 1.12 : 1
      lamp.baseScale = scale
      lamp.flame.scale.setScalar(scale)
      lamp.glow.scale.setScalar(state.decor ? 0.24 : state.mine ? 0.34 : 0.3)
    }
    for (let i = 0; i < SYNAGOGUE_STONE_SLOT_COUNT; i++) {
      const stone = stoneSlots[i]
      const state = slots[SYNAGOGUE_LAMP_SLOT_COUNT + i]
      if (!stone || !state) continue
      stone.group.visible = state.lit
    }
    options.onChange?.()
  }

  /* ---------- animation: incense smoke, flame flicker ---------- */
  function update(timeMs: number, reduceMotion: boolean) {
    const t = timeMs / 1000
    // The scroll's golden aura breathes gently and its dust motes drift upward.
    const aura = reduceMotion ? 0.5 : 0.5 + 0.5 * Math.sin(t * 1.5)
    scrollGlowMat.opacity = 0.3 + 0.1 * aura
    scrollBloomMat.opacity = 0.16 + 0.08 * aura
    scrollAuraMat.opacity = 0.28 + 0.12 * aura
    scrollLight.intensity = 2.1 + 0.55 * aura
    if (!reduceMotion) {
      const sparkPosition = scrollSparkGeometry.getAttribute('position') as BufferAttribute
      for (let i = 0; i < scrollSparkCount; i++) {
        const seed = scrollSparkSeeds[i]
        const rise = (seed.phase + t * seed.speed) % 1
        sparkPosition.setX(i, seed.x + Math.sin(t * .7 + seed.sway) * .05)
        sparkPosition.setY(i, 1.09 + rise * .95)
        sparkPosition.setZ(i, seed.z + Math.cos(t * .6 + seed.sway) * .04)
      }
      sparkPosition.needsUpdate = true
    }
    for (let i = 0; i < smokePuffs.length; i++) {
      const puff = smokePuffs[i]
      const progress = reduceMotion ? (puff.phase + 0.35) % 1 : ((t * 0.085 * puff.speed + puff.phase) % 1)
      const p = progress
      const rise = 1.55
      puff.sprite.position.set(
        puff.baseX + Math.sin(p * 5.6 + i * 1.3) * (0.1 + 0.2 * p),
        puff.baseY + p * rise,
        puff.baseZ + Math.cos(p * 4.4 + i * 0.7) * 0.08 * p,
      )
      const size = 0.22 + p * 0.6
      puff.sprite.scale.set(size, size * 1.15, 1)
      puff.material.opacity = Math.sin(Math.PI * Math.min(1, p * 1.04)) * 0.4 * (1 - p * 0.3)
    }
    if (!reduceMotion) {
      for (let i = 0; i < lampSlots.length; i++) {
        const lamp = lampSlots[i]
        if (!lamp.group.visible) continue
        const flicker = 1 + Math.sin(t * 9 + i * 2.1) * 0.12 + Math.sin(t * 15.7 + i) * 0.05
        lamp.flame.scale.y = lamp.baseScale * flicker
        lamp.glow.scale.setScalar((lamp.glow.scale.x > 0.27 ? 0.3 : 0.24) * (0.94 + 0.06 * flicker))
      }
      for (let i = 0; i < menorahGlows.length; i++) {
        const glow = menorahGlows[i]
        glow.sprite.scale.setScalar(glow.base * (0.93 + 0.09 * Math.sin(t * 7.3 + i * 1.9)))
      }
    }
  }

  function dispose() {
    root.removeFromParent()
    smokePuffs.forEach(({ sprite, material: smokeMaterial }) => { sprite.removeFromParent(); smokeMaterial.dispose() })
    menorahGlows.forEach(({ sprite }) => sprite.removeFromParent())
    ownedGeometries.forEach((geometry) => geometry.dispose())
    ownedMaterials.forEach((mat) => mat.dispose())
    ownedTextures.forEach((tex) => tex.dispose())
    roundedCache.forEach((geometry) => geometry.dispose())
    ownedGeometries.clear(); ownedMaterials.clear(); ownedTextures.clear(); roundedCache.clear()
  }

  setOfferings(options.offerings ?? [])

  return { root, occluders, pewVolumes, setOfferings, update, dispose }
}
