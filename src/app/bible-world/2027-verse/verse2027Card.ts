import {
  VERSE_2027_CAPSULE, VERSE_2027_CARD_HEIGHT, VERSE_2027_CARD_WIDTH, VERSE_2027_TRANSLATION,
  verse2027NameLine, type Verse2027, type VerseSkin,
} from '@/lib/verse2027'

export const VERSE_CARD_SERIF = '"Noto Serif KR", "Noto Serif CJK KR", "Nanum Myeongjo", "AppleMyungjo", Batang, serif'
export const VERSE_CARD_SANS = '"Pretendard Variable", Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", "Noto Sans CJK KR", sans-serif'

/** 승인 시안 A(다크 · 라이트)와 같은 카드 판넬 기하 — 1080×1920 기준. */
export const VERSE_CARD_PANEL = { x: 96, y: 352, width: 888, height: 1158, radius: 62 } as const

const INK: Record<VerseSkin, {
  panelTop: string; panelBottom: string; panelEdge: string; rim: string; rimSoft: string;
  capsule: string; capsuleLine: string; mark: string; name: string; text: string; textShadow: string;
  rule: string; reference: string; translation: string; brand: string; glow: string;
}> = {
  dark: {
    panelTop: 'rgba(30, 41, 68, 0.52)', panelBottom: 'rgba(14, 21, 42, 0.58)',
    panelEdge: 'rgba(238, 224, 188, 0.46)', rim: 'rgba(255, 255, 255, 0.22)', rimSoft: 'rgba(238, 224, 188, 0.10)',
    capsule: '#E9D6A6', capsuleLine: 'rgba(231, 211, 164, 0.62)', mark: '#E7D3A4', name: 'rgba(233, 216, 174, 0.88)',
    text: '#F6F2E7', textShadow: 'rgba(0, 0, 0, 0.45)', rule: 'rgba(231, 211, 164, 0.6)',
    reference: '#F3E3BC', translation: 'rgba(176, 186, 208, 0.92)', brand: 'rgba(233, 214, 166, 0.9)',
    glow: 'rgba(238, 224, 188, 0.16)',
  },
  light: {
    panelTop: 'rgba(247, 249, 253, 0.58)', panelBottom: 'rgba(228, 234, 245, 0.56)',
    panelEdge: 'rgba(190, 158, 96, 0.55)', rim: 'rgba(255, 255, 255, 0.9)', rimSoft: 'rgba(158, 125, 63, 0.14)',
    capsule: '#8C6D31', capsuleLine: 'rgba(176, 142, 80, 0.66)', mark: '#9C7A3C', name: 'rgba(122, 96, 44, 0.92)',
    text: '#16233F', textShadow: 'rgba(255, 255, 255, 0)', rule: 'rgba(160, 126, 64, 0.62)',
    reference: '#1B2B4D', translation: 'rgba(92, 104, 128, 0.95)', brand: 'rgba(120, 94, 44, 0.92)',
    glow: 'rgba(255, 255, 255, 0.55)',
  },
}

/** 본문 줄 수와 가장 긴 줄에 맞춰 카드 안 글씨 크기(1080 기준 px)를 정한다. */
export function verseCardFontSize(verse: Pick<Verse2027, 'lines'>) {
  const longest = Math.max(...verse.lines.map((line) => Array.from(line).length), 1)
  const byWidth = 760 / longest
  const byHeight = 486 / (verse.lines.length * 1.72)
  return Math.max(34, Math.min(56, byWidth, byHeight))
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function spacedText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number) {
  // letterSpacing 속성이 있으면 그대로, 없으면 글자 하나씩 직접 배치한다.
  const context = ctx as CanvasRenderingContext2D & { letterSpacing?: string }
  if (typeof context.letterSpacing === 'string') {
    context.letterSpacing = `${spacing}px`
    ctx.textAlign = 'left'
    const width = ctx.measureText(text).width
    ctx.fillText(text, x - width / 2, y)
    context.letterSpacing = '0px'
    return
  }
  const chars = Array.from(text)
  const widths = chars.map((char) => ctx.measureText(char).width)
  const total = widths.reduce((sum, width) => sum + width, 0) + spacing * (chars.length - 1)
  let cursor = x - total / 2
  ctx.textAlign = 'left'
  chars.forEach((char, index) => {
    ctx.fillText(char, cursor, y)
    cursor += widths[index] + spacing
  })
}

/** 승인 시안의 열린 책 라인 마크(책갈피 선 + 위 점). */
export function drawVerseCardMark(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string, lineWidth: number) {
  const w = size, h = size * .72
  ctx.save()
  ctx.translate(cx, cy)
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = lineWidth
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(0, -h * .1)
  ctx.bezierCurveTo(-w * .16, -h * .3, -w * .34, -h * .34, -w * .5, -h * .3)
  ctx.lineTo(-w * .5, h * .34)
  ctx.bezierCurveTo(-w * .34, h * .3, -w * .16, h * .34, 0, h * .52)
  ctx.bezierCurveTo(w * .16, h * .34, w * .34, h * .3, w * .5, h * .34)
  ctx.lineTo(w * .5, -h * .3)
  ctx.bezierCurveTo(w * .34, -h * .34, w * .16, -h * .3, 0, -h * .1)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(0, -h * .1)
  ctx.lineTo(0, h * .52)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(0, -h * .62)
  ctx.lineTo(0, -h * .34)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(0, -h * .78, lineWidth * .85, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

export type VerseCardDrawInput = {
  verse: Verse2027
  name: string
  skin: VerseSkin
  background?: CanvasImageSource | null
}

/** 1080×1920 말씀카드 한 장을 그린다. 브라우저 저장(PNG)과 공유 이미지가 같은 그림을 쓴다. */
export function drawVerse2027Card(ctx: CanvasRenderingContext2D, input: VerseCardDrawInput) {
  const W = VERSE_2027_CARD_WIDTH, H = VERSE_2027_CARD_HEIGHT
  const { verse, skin } = input
  const ink = INK[skin]
  ctx.save()
  ctx.clearRect(0, 0, W, H)
  // 1. 배경(승인 시안 A 원본을 1080×1920으로 경량화한 것)
  if (input.background) {
    ctx.drawImage(input.background, 0, 0, W, H)
  } else {
    const fallback = ctx.createLinearGradient(0, 0, 0, H)
    if (skin === 'dark') { fallback.addColorStop(0, '#0B172F'); fallback.addColorStop(.55, '#0E1F3E'); fallback.addColorStop(1, '#0B172F') }
    else { fallback.addColorStop(0, '#f4f7fc'); fallback.addColorStop(.55, '#e6edf7'); fallback.addColorStop(1, '#dfe8f5') }
    ctx.fillStyle = fallback
    ctx.fillRect(0, 0, W, H)
  }

  const panel = VERSE_CARD_PANEL
  // 2. 프로스티드(블러) 패널: 같은 배경을 조금 확대해 흐리게 깐다.
  ctx.save()
  roundedRect(ctx, panel.x, panel.y, panel.width, panel.height, panel.radius)
  ctx.clip()
  const canBlur = 'filter' in ctx
  if (input.background && canBlur) {
    ctx.save()
    ;(ctx as CanvasRenderingContext2D & { filter: string }).filter = 'blur(34px) saturate(1.25)'
    ctx.drawImage(input.background, -80, -80, W + 160, H + 160)
    ctx.restore()
  }
  const glass = ctx.createLinearGradient(0, panel.y, 0, panel.y + panel.height)
  glass.addColorStop(0, ink.panelTop)
  glass.addColorStop(1, ink.panelBottom)
  ctx.fillStyle = glass
  ctx.fillRect(panel.x, panel.y, panel.width, panel.height)
  // 위쪽 유리 하이라이트
  const sheen = ctx.createLinearGradient(0, panel.y, 0, panel.y + 300)
  sheen.addColorStop(0, ink.glow)
  sheen.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = sheen
  ctx.fillRect(panel.x, panel.y, panel.width, 300)
  ctx.restore()

  // 3. 유리 테두리(샴페인골드 헤어라인)와 안쪽 하이라이트
  roundedRect(ctx, panel.x + 1, panel.y + 1, panel.width - 2, panel.height - 2, panel.radius - 1)
  ctx.strokeStyle = ink.panelEdge
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.save()
  roundedRect(ctx, panel.x, panel.y, panel.width, panel.height, panel.radius)
  ctx.clip()
  const rim = ctx.createLinearGradient(panel.x, panel.y, panel.x + panel.width, panel.y + panel.height)
  rim.addColorStop(0, ink.rim)
  rim.addColorStop(.28, ink.rimSoft)
  rim.addColorStop(.7, 'rgba(255,255,255,0)')
  rim.addColorStop(1, ink.rimSoft)
  ctx.strokeStyle = rim
  ctx.lineWidth = 5
  roundedRect(ctx, panel.x + 2.5, panel.y + 2.5, panel.width - 5, panel.height - 5, panel.radius - 2.5)
  ctx.stroke()
  ctx.restore()

  const cx = panel.x + panel.width / 2
  ctx.textBaseline = 'alphabetic'

  // 4. 상단 캡슐 "2027 MY VERSE"
  const capsuleW = 356, capsuleH = 64, capsuleY = panel.y + 112
  roundedRect(ctx, cx - capsuleW / 2, capsuleY, capsuleW, capsuleH, capsuleH / 2)
  ctx.strokeStyle = ink.capsuleLine
  ctx.lineWidth = 1.6
  ctx.stroke()
  ctx.fillStyle = ink.capsule
  ctx.font = `600 25px ${VERSE_CARD_SERIF}`
  ctx.textBaseline = 'middle'
  spacedText(ctx, VERSE_2027_CAPSULE, cx, capsuleY + capsuleH / 2 + 1, 6)
  ctx.textBaseline = 'alphabetic'

  // 5. 열린 책 라인 마크
  drawVerseCardMark(ctx, cx, panel.y + 248, 84, ink.mark, 3.2)

  // 6. 이름 한 줄
  ctx.fillStyle = ink.name
  ctx.font = `500 25px ${VERSE_CARD_SERIF}`
  ctx.textAlign = 'center'
  ctx.fillText(verse2027NameLine(input.name), cx, panel.y + 336)

  // 7. 개역한글 본문
  const fontSize = verseCardFontSize(verse)
  const lineHeight = fontSize * 1.72
  const blockHeight = lineHeight * verse.lines.length
  const blockTop = panel.y + 388 + Math.max(0, (486 - blockHeight) / 2)
  ctx.fillStyle = ink.text
  ctx.font = `600 ${fontSize}px ${VERSE_CARD_SERIF}`
  ctx.textAlign = 'center'
  ctx.shadowColor = ink.textShadow
  ctx.shadowBlur = 10
  ctx.shadowOffsetY = 2
  verse.lines.forEach((line, index) => {
    ctx.fillText(line, cx, blockTop + lineHeight * index + fontSize * .86)
  })
  ctx.shadowColor = 'transparent'
  ctx.shadowBlur = 0
  ctx.shadowOffsetY = 0

  // 8. 구분선 · 장절 · 역본
  const ruleY = panel.y + 922
  ctx.strokeStyle = ink.rule
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(cx - 64, ruleY)
  ctx.lineTo(cx + 64, ruleY)
  ctx.stroke()

  ctx.fillStyle = ink.reference
  ctx.font = `800 37px ${VERSE_CARD_SANS}`
  ctx.fillText(verse.reference, cx, ruleY + 72)
  ctx.fillStyle = ink.translation
  ctx.font = `500 24px ${VERSE_CARD_SANS}`
  ctx.fillText(VERSE_2027_TRANSLATION, cx, ruleY + 124)

  // 9. 하단 브랜드
  ctx.fillStyle = ink.brand
  ctx.font = `500 26px ${VERSE_CARD_SERIF}`
  ctx.textBaseline = 'middle'
  spacedText(ctx, 'UNBLIND · BIBLE WORLD', cx, panel.y + panel.height - 70, 8)
  ctx.textBaseline = 'alphabetic'
  ctx.restore()
}

/** 화면 밖 1080×1920 캔버스에 카드를 그리고 PNG Blob으로 만든다. */
export async function renderVerse2027CardBlob(input: VerseCardDrawInput): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = VERSE_2027_CARD_WIDTH
  canvas.height = VERSE_2027_CARD_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas 2d context unavailable')
  // 서체가 준비된 뒤 그린다(네트워크가 없으면 시스템 명조로 떨어진다).
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts
  if (fonts?.load) {
    const sample = input.verse.lines.join(' ')
    await Promise.race([
      Promise.allSettled([
        fonts.load(`600 52px "Noto Serif KR"`, sample),
        fonts.load(`800 37px "Pretendard Variable"`, input.verse.reference),
      ]),
      new Promise((resolve) => setTimeout(resolve, 1800)),
    ])
  }
  const background = input.background === undefined ? await loadBackground(input.skin) : input.background
  drawVerse2027Card(ctx, { ...input, background })
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('이미지를 만들지 못했어요.')), 'image/png')
  })
}

export function loadBackground(skin: VerseSkin): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image()
    image.decoding = 'async'
    image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = () => resolve(null)
    image.src = skin === 'light' ? '/bible-world/verse-2027/bg-light.webp' : '/bible-world/verse-2027/bg-dark.webp'
  })
}
