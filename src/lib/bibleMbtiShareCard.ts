import { bibleCharacterImages, type BibleMbtiResult } from './bibleCharacterMbti'

const CARD_WIDTH = 1080
const CARD_HEIGHT = 1350
const SANS = '"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", "Segoe UI", sans-serif'
const font = (weight: number, size: number) => `${weight} ${size}px ${SANS}`

async function waitForMbtiFont() {
  const fonts = typeof document !== 'undefined' ? document.fonts : undefined
  if (!fonts || typeof fonts.load !== 'function') return
  try {
    await Promise.all(
      [700, 800, 900].map((weight) =>
        fonts.load(`${weight} 32px "Pretendard Variable"`, '나와 닮은 성경 인물 UNBLIND'),
      ),
    )
  } catch {
    // Pretendard를 불러오지 못하면 시스템 폰트 폴백으로 그린다.
  }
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

function loadImage(source: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Character image could not be loaded'))
    image.src = source
  })
}

function drawContainedSprite(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight)
  const imageWidth = Math.round(image.naturalWidth * scale)
  const imageHeight = Math.round(image.naturalHeight * scale)
  context.save()
  context.imageSmoothingEnabled = false
  context.drawImage(
    image,
    Math.round(x + (width - imageWidth) / 2),
    Math.round(y + height - imageHeight),
    imageWidth,
    imageHeight,
  )
  context.restore()
}

function canvasToPng(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('Result image could not be created'))
    }, 'image/png')
  })
}

export async function createBibleMbtiShareImage(result: BibleMbtiResult) {
  await document.fonts?.ready
  await waitForMbtiFont()

  const canvas = document.createElement('canvas')
  canvas.width = CARD_WIDTH
  canvas.height = CARD_HEIGHT
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas is unavailable')

  const background = context.createLinearGradient(0, 0, CARD_WIDTH, CARD_HEIGHT)
  background.addColorStop(0, '#0B172F')
  background.addColorStop(0.52, '#071021')
  background.addColorStop(1, '#040813')
  context.fillStyle = background
  context.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT)

  const glow = context.createRadialGradient(540, 280, 40, 540, 280, 690)
  glow.addColorStop(0, 'rgba(238, 224, 188, 0.3)')
  glow.addColorStop(1, 'rgba(238, 224, 188, 0)')
  context.fillStyle = glow
  context.fillRect(0, 0, CARD_WIDTH, 900)

  roundedRect(context, 58, 58, 964, 1234, 66)
  context.fillStyle = 'rgba(11, 23, 47, 0.92)'
  context.fill()
  context.strokeStyle = 'rgba(238, 224, 188, 0.22)'
  context.lineWidth = 2
  context.stroke()

  context.textAlign = 'center'
  context.fillStyle = '#EEE0BC'
  context.font = font(800, 24)
  context.fillText('MY BIBLE CHARACTER TYPE INDICATOR', 540, 116)

  const characterImage = await loadImage(bibleCharacterImages[result.type])
  roundedRect(context, 160, 154, 760, 760, 56)
  context.save()
  context.clip()
  const portraitBackdrop = context.createLinearGradient(0, 154, 0, 914)
  portraitBackdrop.addColorStop(0, '#f6d1a5')
  portraitBackdrop.addColorStop(0.82, '#d6a476')
  portraitBackdrop.addColorStop(0.821, '#b78056')
  portraitBackdrop.addColorStop(1, '#9f684b')
  context.fillStyle = portraitBackdrop
  context.fillRect(160, 154, 760, 760)

  const portraitGlow = context.createRadialGradient(540, 376, 23, 540, 376, 551)
  portraitGlow.addColorStop(0, '#fff1ce')
  portraitGlow.addColorStop(1, 'rgba(255, 241, 206, 0)')
  context.fillStyle = portraitGlow
  context.fillRect(160, 154, 760, 760)
  context.beginPath()
  context.ellipse(540, 837, 203, 21, 0, 0, Math.PI * 2)
  context.fillStyle = 'rgba(5, 12, 26, 0.24)'
  context.fill()
  drawContainedSprite(context, characterImage, 230, 198, 620, 660)
  context.restore()
  roundedRect(context, 160, 154, 760, 760, 56)
  context.strokeStyle = 'rgba(255, 255, 255, 0.18)'
  context.lineWidth = 3
  context.stroke()

  roundedRect(context, 442, 866, 196, 66, 33)
  context.fillStyle = '#EEE0BC'
  context.fill()
  context.fillStyle = '#071021'
  context.font = font(900, 30)
  context.fillText(result.type, 540, 909)

  context.fillStyle = '#9CA6BA'
  context.font = font(700, 24)
  context.fillText('나와 닮은 성경 인물', 540, 982)

  context.fillStyle = '#F5F5F7'
  context.font = font(900, 72)
  context.fillText(result.character.name, 540, 1060)

  context.fillStyle = '#E7D3A4'
  context.font = font(800, 30)
  context.fillText(result.character.tagline, 540, 1112, 840)

  context.fillStyle = '#C9D2E6'
  context.font = font(700, 25)
  context.fillText(result.character.traits.join('  ·  '), 540, 1170, 880)

  context.fillStyle = '#8C97AC'
  context.font = font(700, 21)
  context.fillText(`성향 선명도 ${result.similarity}%`, 540, 1220)
  context.fillStyle = '#F5F5F7'
  context.font = font(900, 25)
  context.fillText('UNBLIND', 540, 1262)

  const blob = await canvasToPng(canvas)
  return new File([blob], `unblind-bible-mbti-${result.type.toLowerCase()}.png`, {
    type: 'image/png',
  })
}
