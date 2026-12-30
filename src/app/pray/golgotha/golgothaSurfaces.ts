export type TrailSurface = 'paving' | 'limestone' | 'earth' | 'cedar'

const size = 384
const palettes = {
  // Dusk of Matthew 27:45 — cool slate stone with only a faint ember warmth.
  paving: ['#5d6278', '#7c8196', '#3f4358', '#6a6674'],
  limestone: ['#63647a', '#84838f', '#44455a', '#696673'],
  earth: ['#4b4457', '#665a63', '#312b3c', '#544b56'],
  cedar: ['#43332b', '#5c4636', '#2a201d', '#4a3a30'],
} as const
// Avalanche both coordinates so neighbouring freckles don't line up diagonally.
function rnd(x:number,y:number) {
  let n=Math.imul(x+1657,1779033703)^Math.imul(y+113,1013904223)
  n=Math.imul(n^(n>>>16),0x7feb352d)
  n=Math.imul(n^(n>>>15),0x846ca68b)
  return ((n^(n>>>16))>>>0)/4294967296
}

function makeCanvas() {
  const wrapper = document.createElement('canvas')
  wrapper.width = wrapper.height = size
  return wrapper
}

function stoneShape(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, variant: number) {
  const cut = 2 + variant * 6
  c.beginPath()
  c.moveTo(x + cut, y + 1)
  c.lineTo(x + w * .37, y + rnd(3, variant * 70) * 2)
  c.lineTo(x + w * .420, y + 1 + cut * .38)
  c.lineTo(x + w * .455, y + 1)
  c.lineTo(x + w - cut * .57, y + 1)
  c.quadraticCurveTo(x + w, y + 1, x + w - 1, y + cut * .68)
  c.lineTo(x + w - 1, y + h * .61)
  c.lineTo(x + w - 1.8, y + h - cut)
  c.quadraticCurveTo(x + w - 1, y + h, x + w - cut, y + h - 1)
  c.lineTo(x + w * .42, y + h - 1.6)
  c.lineTo(x + cut * .57, y + h - 1)
  c.quadraticCurveTo(x + 1, y + h - 1, x + .8, y + h - cut)
  c.lineTo(x + .6, y + cut * .90)
  c.closePath()
}

// Material maps are generated from original shapes and dry surface tones, not
// the concept screen. Paint albedo and shallow height separately so the seams
// and grain react to the actual light, rather than baked directional shading.
export function paintTrailMaterial(surface: TrailSurface) {
  const albedo = makeCanvas(), relief = makeCanvas()
  const c = albedo.getContext('2d')!, b = relief.getContext('2d')!
  const [base, pale, dark, ochre] = palettes[surface]
  c.fillStyle = surface === 'paving' || surface === 'limestone' ? dark : base
  b.fillStyle = '#666666'
  c.fillRect(0, 0, size, size)
  b.fillRect(0, 0, size, size)

  if (surface === 'paving' || surface === 'limestone') {
    const bands = surface === 'paving' ? [0, 90, 192, 276, 384] : [0, 55, 118, 192, 249, 320, 384]
    const span = surface === 'paving' ? 3 : 4
    for (let row = 0; row < bands.length - 1; row++) {
      const start = bands[row] + 1, h = bands[row + 1] - bands[row] - 2
      const offset = (row % 2 ? 48 : 0) + Math.floor(rnd(row, 29) * 32)
      const seam = (k: number) => (k * size / span) + offset + Math.floor((rnd((k + span) % span, row) - .5) * 38)
      for (let col = -2; col < span + 1; col++) {
        const x = seam(col) + .9, w = seam(col + 1) - x - .8
        const flavor = (col + span) % span
        if (x >= size || x + w < 0) continue
        const v = rnd(row, flavor + 40), tint = c.createLinearGradient(x, start, x + w, start + h)
        tint.addColorStop(0, v > .56 ? pale : base)
        tint.addColorStop(.27, v > .75 ? pale : v > .24 ? base : ochre)
        tint.addColorStop(.85, v > .67 ? pale : v < .24 ? ochre : base)
        tint.addColorStop(1, ochre)
        c.fillStyle = tint
        stoneShape(c, x, start, w, h, v)
        c.fill()
        b.fillStyle = '#afafaf'
        stoneShape(b, x, start, w, h, v)
        b.fill()
        b.fillStyle = '#c8c8c8'
        stoneShape(b, x + 2.1, start + 2.2, w - 4.2, h - 4.4, v)
        b.fill()
        for (let fleck = 0; fleck < 17; fleck++) {
          const px = x + 7 + rnd(fleck + 59, row * 19 + flavor) * (w - 14)
          const py = start + 6 + rnd(fleck + 11, row * 29 + flavor) * (h - 12)
          const r = 3 + rnd(row * 30 + flavor, fleck + 15) * 16
          const stain = c.createRadialGradient(px, py, .5, px, py, r)
          stain.addColorStop(0, fleck % 2 ? '#875e481e' : '#fff8e029')
          stain.addColorStop(1, '#a88a7000')
          c.fillStyle = stain
          c.fillRect(px - r, py - r, r * 2, r * 2)
        }
        if(v>.43) {
          const origin=x+w*(.27+.45*rnd(row,flavor+32))
          for(const brush of [c,b]) {
            brush.beginPath()
            brush.moveTo(origin,start+h)
            for(let step=1;step<=6;step++) {
              brush.lineTo(origin+step*1.8+rnd(row+step,flavor)*8,start+h-step*(2+v*1.8))
            }
            brush.lineWidth=brush===c?.9:1.4
            brush.strokeStyle=brush===c?'#6e4c383d':'#888888'
            brush.stroke()
          }
        }
      }
    }
  } else if (surface === 'earth') {
    // Wind-worn dust and eroded stone share a tile, but not a flat color.
    for(let i=0;i<230;i++){
      const x=rnd(i,46)*size,y=rnd(48,i)*size,r=4+rnd(i,16)*46
      const patch=c.createRadialGradient(x,y,0,x,y,r)
      patch.addColorStop(0,i%3===0?'#835f424b':'#f4d6a637')
      patch.addColorStop(1,'#bf986900')
      c.fillStyle=patch
      c.fillRect(x-r,y-r,2*r,2*r)
    }
  } else if (surface === 'cedar') {
    for (let y = 0; y < size; y += 3) {
      const grain = rnd(y, 35), lift = Math.sin(y * .17) * 4
      for (const brush of [c, b]) {
        brush.beginPath()
        brush.moveTo(0, y)
        brush.bezierCurveTo(102, y, 143, y + lift, 186, y + lift)
        brush.bezierCurveTo(262, y + lift, 275, y, size, y)
        brush.lineWidth = .5 + grain
        brush.globalAlpha = .11 + grain * .14
        brush.strokeStyle = brush === c ? grain > .5 ? pale : dark : grain > .5 ? '#bfbfbf' : '#454545'
        brush.stroke()
        brush.globalAlpha = 1
      }
    }
  }

  const noiseCount = surface === 'earth' ? 4200 : surface === 'cedar' ? 660 : 3200
  for (let i = 0; i < noiseCount; i++) {
    const x = rnd(i, 71) * size, y = rnd(i, 47) * size, r = rnd(i, 21)
    c.globalAlpha = surface === 'earth' ? .14 + r * .11 : .11 + r * .095
    b.globalAlpha = .18 + r * .11
    c.fillStyle = i % 3 ? dark : pale
    b.fillStyle = i % 3 ? '#6d6d6d' : '#cfcfcf'
    c.fillRect(x, y, .55 + r * 1.7, .47 + r * 1.0)
    b.fillRect(x, y, .55 + r * 1.7, .47 + r * 1.0)
  }
  return { albedo, relief }
}
