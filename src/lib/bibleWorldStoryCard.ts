import type { BibleVerse } from './bibleVerses'
import { getRecentSevenDays, isDateKey, type RitualSpace } from './bibleWorldRitual'

/**
 * 9:16 인스타 스토리 기도 인증 카드 (1080×1920, 클라이언트 Canvas 전용).
 *
 * Nothing is uploaded: the canvas renders the approved 1st-century synagogue
 * artwork with the day's verse, the 7-day olive-oil lamp stamps and the public
 * /bible-world link, then hands back a PNG File for download/share.
 */
export const STORY_CARD_WIDTH = 1080
export const STORY_CARD_HEIGHT = 1920
export const BIBLE_WORLD_STORY_BACKGROUND_PATH = '/bible-world/share/story-bg-9x16.jpg'
export const BIBLE_WORLD_STORY_URL_LABEL = 'unbd.vercel.app/bible-world'
export const BIBLE_WORLD_STORY_BG_CREDIT = '1세기 회당 시안 배경'
export const STORY_CARD_FILE_NAME = 'unblind-bible-world-story-1080x1920.png'
export const STORY_CARD_WEEK_DOTS = 7
export const STORY_TEXT_SIZES = [64, 58, 52, 47, 42, 38, 34] as const
export const STORY_LINE_HEIGHT_RATIO = 1.42

export type StoryCardInput = {
  dateKey: string
  space: RitualSpace
  verse: BibleVerse
  stampedDates: readonly string[]
}

export type StoryCardCopy = {
  eyebrow: string
  dateText: string
  spaceText: string
  verseLabel: string
  verseText: string
  reference: string
  weekDots: boolean[]
  weekLine: string
  urlLabel: string
  credit: string
}

/** 카드용 날짜 `2026.12.28` */
export function formatStoryDate(dateKey: string): string {
  return isDateKey(dateKey) ? dateKey.replace(/-/g, '.') : dateKey
}

export function getStorySpaceLabel(space: RitualSpace): string {
  return space === 'chapel' ? '회당에서 · 조용한 기도' : '예루살렘에서'
}

export function getStoryWeekDots(stampedDates: readonly string[], todayKey: string): boolean[] {
  const stamped = new Set(stampedDates)
  return getRecentSevenDays(todayKey).map((day) => stamped.has(day))
}

export function getStoryWeekLine(stampedDates: readonly string[], todayKey: string): string {
  const count = getStoryWeekDots(stampedDates, todayKey).filter(Boolean).length
  return `최근 7일 중 ${count}일째`
}

export function buildStoryCardCopy(input: StoryCardInput): StoryCardCopy {
  return {
    eyebrow: 'BIBLE WORLD',
    dateText: formatStoryDate(input.dateKey),
    spaceText: getStorySpaceLabel(input.space),
    verseLabel: '오늘의 말씀',
    verseText: input.verse.text,
    reference: input.verse.reference,
    weekDots: getStoryWeekDots(input.stampedDates, input.dateKey),
    weekLine: getStoryWeekLine(input.stampedDates, input.dateKey),
    urlLabel: BIBLE_WORLD_STORY_URL_LABEL,
    credit: BIBLE_WORLD_STORY_BG_CREDIT,
  }
}

export type MeasureText = (text: string) => number

/**
 * 한국어 말씀 본문 자동 줄바꿈. 띄어쓰기 단위로 줄을 채우고, 한 단어가
 * 최대 폭보다 길면 글자 단위로 나눈다.
 */
export function wrapStoryText(text: string, maxWidth: number, measure: MeasureText): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (measure(candidate) <= maxWidth) {
      current = candidate
      continue
    }
    if (current) {
      lines.push(current)
      current = ''
    }
    if (measure(word) <= maxWidth) {
      current = word
      continue
    }
    let chunk = ''
    for (const character of Array.from(word)) {
      if (chunk && measure(chunk + character) > maxWidth) {
        lines.push(chunk)
        chunk = character
      } else {
        chunk += character
      }
    }
    current = chunk
  }
  if (current) lines.push(current)
  return lines
}

export type StoryTextLayout = {
  fontSize: number
  lines: string[]
  lineHeight: number
  blockHeight: number
}

export type StoryTextLayoutOptions = {
  maxWidth: number
  maxHeight: number
  maxLines: number
  sizes?: readonly number[]
  lineHeightRatio?: number
}

/** 최대 폭·높이·줄 수에 맞는 가장 큰 글자 크기를 고른다. */
export function layoutStoryText(
  text: string,
  measureAtSize: (fontSize: number) => MeasureText,
  options: StoryTextLayoutOptions,
): StoryTextLayout {
  const sizes = options.sizes?.length ? options.sizes : STORY_TEXT_SIZES
  const ratio = options.lineHeightRatio ?? STORY_LINE_HEIGHT_RATIO
  let fallback: StoryTextLayout | null = null
  for (const fontSize of sizes) {
    const lines = wrapStoryText(text, options.maxWidth, measureAtSize(fontSize))
    const lineHeight = Math.round(fontSize * ratio)
    const blockHeight = lines.length * lineHeight
    const layout = { fontSize, lines, lineHeight, blockHeight }
    fallback = layout
    if (lines.length <= options.maxLines && blockHeight <= options.maxHeight) return layout
  }
  const smallest = sizes[sizes.length - 1] ?? 34
  const last = fallback ?? {
    fontSize: smallest,
    lines: wrapStoryText(text, options.maxWidth, measureAtSize(smallest)),
    lineHeight: Math.round(smallest * ratio),
    blockHeight: 0,
  }
  if (last.lines.length > options.maxLines) {
    const kept = last.lines.slice(0, options.maxLines)
    kept[kept.length - 1] = `${kept[kept.length - 1]}…`
    return { ...last, lines: kept, blockHeight: kept.length * last.lineHeight }
  }
  return last
}

const SANS = '"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", "Segoe UI", sans-serif'
const font = (weight: number, size: number) => `${weight} ${size}px ${SANS}`

async function waitForStoryFont() {
  const fonts = typeof document !== 'undefined' ? document.fonts : undefined
  if (!fonts || typeof fonts.load !== 'function') return
  try {
    await Promise.all(
      [600, 700, 800].map((weight) =>
        fonts.load(`${weight} 32px "Pretendard Variable"`, '오늘의 말씀 BIBLE WORLD 0'),
      ),
    )
  } catch {
    // Pretendard를 불러오지 못하면 시스템 폰트 폴백으로 그린다.
  }
}

function loadImage(source: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('배경 이미지를 불러오지 못했어요.'))
    image.src = source
  })
}

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const safeRadius = Math.min(radius, width / 2, height / 2)
  context.beginPath()
  context.moveTo(x + safeRadius, y)
  context.arcTo(x + width, y, x + width, y + height, safeRadius)
  context.arcTo(x + width, y + height, x, y + height, safeRadius)
  context.arcTo(x, y + height, x, y, safeRadius)
  context.arcTo(x, y, x + width, y, safeRadius)
  context.closePath()
}

function drawCenteredSpacedText(
  context: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  centerY: number,
  spacing: number,
) {
  const characters = Array.from(text)
  const widths = characters.map((character) => context.measureText(character).width)
  const total = widths.reduce((sum, width) => sum + width, 0) + spacing * Math.max(0, characters.length - 1)
  let cursor = centerX - total / 2
  const previousAlign = context.textAlign
  context.textAlign = 'left'
  characters.forEach((character, index) => {
    context.fillText(character, cursor, centerY)
    cursor += widths[index] + spacing
  })
  context.textAlign = previousAlign
}

function drawBackground(context: CanvasRenderingContext2D, image: HTMLImageElement | null) {
  if (image && image.naturalWidth > 0 && image.naturalHeight > 0) {
    const scale = Math.max(STORY_CARD_WIDTH / image.naturalWidth, STORY_CARD_HEIGHT / image.naturalHeight)
    const width = image.naturalWidth * scale
    const height = image.naturalHeight * scale
    context.drawImage(image, (STORY_CARD_WIDTH - width) / 2, (STORY_CARD_HEIGHT - height) / 2, width, height)
  } else {
    const fallback = context.createLinearGradient(0, 0, STORY_CARD_WIDTH, STORY_CARD_HEIGHT)
    fallback.addColorStop(0, '#3a2c20')
    fallback.addColorStop(0.5, '#16294A')
    fallback.addColorStop(1, '#040813')
    context.fillStyle = fallback
    context.fillRect(0, 0, STORY_CARD_WIDTH, STORY_CARD_HEIGHT)
  }
  // Gentle scrim keeps the verse readable over the bright stone hall.
  context.fillStyle = 'rgba(12, 10, 9, 0.26)'
  context.fillRect(0, 0, STORY_CARD_WIDTH, STORY_CARD_HEIGHT)

  const top = context.createLinearGradient(0, 0, 0, 560)
  top.addColorStop(0, 'rgba(10, 8, 7, 0.6)')
  top.addColorStop(1, 'rgba(10, 8, 7, 0)')
  context.fillStyle = top
  context.fillRect(0, 0, STORY_CARD_WIDTH, 560)

  const bottom = context.createLinearGradient(0, 1220, 0, STORY_CARD_HEIGHT)
  bottom.addColorStop(0, 'rgba(9, 8, 10, 0)')
  bottom.addColorStop(0.55, 'rgba(9, 8, 10, 0.66)')
  bottom.addColorStop(1, 'rgba(8, 7, 10, 0.86)')
  context.fillStyle = bottom
  context.fillRect(0, 1220, STORY_CARD_WIDTH, STORY_CARD_HEIGHT - 1220)
}

function drawGoldFrame(context: CanvasRenderingContext2D) {
  context.save()
  context.strokeStyle = 'rgba(236, 214, 164, 0.8)'
  context.lineWidth = 3
  roundedRect(context, 44, 44, STORY_CARD_WIDTH - 88, STORY_CARD_HEIGHT - 88, 34)
  context.stroke()
  context.strokeStyle = 'rgba(236, 214, 164, 0.44)'
  context.lineWidth = 1.5
  roundedRect(context, 60, 60, STORY_CARD_WIDTH - 120, STORY_CARD_HEIGHT - 120, 24)
  context.stroke()
  context.restore()
}

function drawLampDot(context: CanvasRenderingContext2D, x: number, y: number, lit: boolean) {
  context.save()
  if (lit) {
    const glow = context.createRadialGradient(x, y, 2, x, y, 44)
    glow.addColorStop(0, 'rgba(255, 222, 150, 0.55)')
    glow.addColorStop(1, 'rgba(255, 222, 150, 0)')
    context.fillStyle = glow
    context.beginPath()
    context.arc(x, y, 44, 0, Math.PI * 2)
    context.fill()

    const lamp = context.createLinearGradient(x - 16, y - 16, x + 16, y + 16)
    lamp.addColorStop(0, '#fff0c4')
    lamp.addColorStop(0.55, '#edc47a')
    lamp.addColorStop(1, '#c58d3c')
    context.fillStyle = lamp
    context.beginPath()
    context.arc(x, y, 16, 0, Math.PI * 2)
    context.fill()
    context.strokeStyle = 'rgba(255, 248, 226, 0.9)'
    context.lineWidth = 1.5
    context.stroke()
    // 작은 등잔 불꽃: 점등된 올리브유 등잔 위로 은은한 불꽃.
    context.fillStyle = 'rgba(255, 240, 196, 0.95)'
    context.beginPath()
    context.ellipse(x, y - 27, 5.5, 10, 0, 0, Math.PI * 2)
    context.fill()
  } else {
    context.strokeStyle = 'rgba(236, 214, 164, 0.4)'
    context.lineWidth = 2
    context.beginPath()
    context.arc(x, y, 15, 0, Math.PI * 2)
    context.stroke()
    context.fillStyle = 'rgba(236, 214, 164, 0.14)'
    context.beginPath()
    context.arc(x, y, 6, 0, Math.PI * 2)
    context.fill()
  }
  context.restore()
}

function drawDivider(context: CanvasRenderingContext2D, y: number) {
  context.save()
  context.strokeStyle = 'rgba(236, 214, 164, 0.62)'
  context.lineWidth = 1.5
  context.beginPath()
  context.moveTo(400, y)
  context.lineTo(522, y)
  context.moveTo(558, y)
  context.lineTo(680, y)
  context.stroke()
  context.fillStyle = 'rgba(236, 214, 164, 0.85)'
  context.save()
  context.translate(540, y)
  context.rotate(Math.PI / 4)
  context.fillRect(-5, -5, 10, 10)
  context.restore()
  context.restore()
}

export function drawBibleWorldStoryCard(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement | null,
  copy: StoryCardCopy,
) {
  context.save()
  context.textAlign = 'center'
  context.textBaseline = 'middle'

  drawBackground(context, image)
  drawGoldFrame(context)

  // ---------- 상단: BIBLE WORLD · 날짜 · 공간 ----------
  context.save()
  context.shadowColor = 'rgba(0, 0, 0, 0.62)'
  context.shadowBlur = 10
  context.shadowOffsetY = 3
  context.fillStyle = '#f2d9a8'
  context.font = font(800, 34)
  drawCenteredSpacedText(context, copy.eyebrow, 540, 162, 9)
  drawDivider(context, 208)
  context.fillStyle = 'rgba(247, 233, 207, 0.92)'
  context.font = font(700, 30)
  context.fillText(copy.dateText, 540, 266)
  context.fillStyle = '#fff3da'
  context.font = font(800, 46)
  context.fillText(copy.spaceText, 540, 344, 880)
  context.restore()

  // ---------- 중앙: 말씀 두루마리 패널 ----------
  const quote = `\u201C${copy.verseText}\u201D`
  const layout = layoutStoryText(
    quote,
    (size) => {
      context.font = font(700, size)
      return (text) => context.measureText(text).width
    },
    { maxWidth: 760, maxHeight: 430, maxLines: 6 },
  )
  const panelWidth = 912
  const panelX = (STORY_CARD_WIDTH - panelWidth) / 2
  const panelHeight = 136 + layout.blockHeight + 52 + 44 + 64
  const panelY = Math.round(930 - panelHeight / 2)

  context.save()
  context.shadowColor = 'rgba(0, 0, 0, 0.45)'
  context.shadowBlur = 30
  context.shadowOffsetY = 12
  roundedRect(context, panelX, panelY, panelWidth, panelHeight, 36)
  context.fillStyle = 'rgba(15, 20, 34, 0.72)'
  context.fill()
  context.restore()
  roundedRect(context, panelX, panelY, panelWidth, panelHeight, 36)
  context.strokeStyle = 'rgba(236, 214, 164, 0.56)'
  context.lineWidth = 2.5
  context.stroke()
  roundedRect(context, panelX + 14, panelY + 14, panelWidth - 28, panelHeight - 28, 26)
  context.strokeStyle = 'rgba(236, 214, 164, 0.2)'
  context.lineWidth = 1
  context.stroke()

  context.save()
  context.shadowColor = 'rgba(0, 0, 0, 0.55)'
  context.shadowBlur = 8
  context.shadowOffsetY = 3
  context.fillStyle = '#e7c88f'
  context.font = font(700, 30)
  context.fillText(copy.verseLabel, 540, panelY + 62)

  context.fillStyle = '#fff6e4'
  context.font = font(700, layout.fontSize)
  const textStart = panelY + 128
  layout.lines.forEach((line, index) => {
    context.fillText(line, 540, textStart + layout.lineHeight * index + layout.lineHeight / 2, 800)
  })
  context.fillStyle = '#e9ca90'
  context.font = font(700, 32)
  context.fillText(copy.reference, 540, panelY + 128 + layout.blockHeight + 52, 780)
  context.restore()

  // ---------- 7일 올리브유 등잔 도장 ----------
  const dotY = panelY + panelHeight + 104
  const spacing = 74
  const startX = 540 - (spacing * (STORY_CARD_WEEK_DOTS - 1)) / 2
  copy.weekDots.slice(0, STORY_CARD_WEEK_DOTS).forEach((lit, index) => {
    drawLampDot(context, startX + spacing * index, dotY, lit)
  })

  context.save()
  context.shadowColor = 'rgba(0, 0, 0, 0.55)'
  context.shadowBlur = 8
  context.shadowOffsetY = 2
  context.fillStyle = '#f4e3c2'
  context.font = font(700, 34)
  context.fillText(copy.weekLine, 540, dotY + 90, 820)
  context.restore()

  // ---------- 하단: 공개 링크 · 배경 안내 배지 ----------
  context.save()
  context.shadowColor = 'rgba(0, 0, 0, 0.6)'
  context.shadowBlur = 10
  context.shadowOffsetY = 3
  context.fillStyle = 'rgba(236, 214, 164, 0.55)'
  context.fillRect(440, 1668, 200, 1.5)
  context.fillStyle = '#fff2d6'
  context.font = font(800, 34)
  drawCenteredSpacedText(context, copy.urlLabel, 540, 1734, 1.5)
  context.restore()

  context.save()
  context.font = font(600, 22)
  const creditWidth = context.measureText(copy.credit).width + 44
  roundedRect(context, 540 - creditWidth / 2, 1802, creditWidth, 40, 20)
  context.fillStyle = 'rgba(10, 10, 14, 0.42)'
  context.fill()
  context.strokeStyle = 'rgba(236, 214, 164, 0.24)'
  context.lineWidth = 1
  context.stroke()
  context.fillStyle = 'rgba(255, 243, 219, 0.66)'
  context.fillText(copy.credit, 540, 1823)
  context.restore()

  context.restore()
}

function canvasToPngBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('스토리 카드 이미지를 만들지 못했어요.'))
    }, 'image/png')
  })
}

export async function createBibleWorldStoryCard(input: StoryCardInput): Promise<File> {
  await document.fonts?.ready
  await waitForStoryFont()

  const canvas = document.createElement('canvas')
  canvas.width = STORY_CARD_WIDTH
  canvas.height = STORY_CARD_HEIGHT
  const context = canvas.getContext('2d')
  if (!context) throw new Error('이 브라우저에서는 스토리 카드를 만들 수 없어요.')

  const copy = buildStoryCardCopy(input)
  let background: HTMLImageElement | null = null
  try {
    background = await loadImage(BIBLE_WORLD_STORY_BACKGROUND_PATH)
  } catch {
    // The warm gradient fallback still yields a complete card.
    background = null
  }
  drawBibleWorldStoryCard(context, background, copy)

  const blob = await canvasToPngBlob(canvas)
  return new File([blob], STORY_CARD_FILE_NAME, { type: 'image/png' })
}
