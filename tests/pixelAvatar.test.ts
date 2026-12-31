import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { bibleAvatarPresets } from '../src/lib/pixelAvatar'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('shared Bible pixel avatars', () => {
  it.each(bibleAvatarPresets)('ships a small transparent image for $name', async ({ src }) => {
    const file = readFileSync(new URL(`../public${src}`, import.meta.url))
    const image = sharp(file)
    const metadata = await image.metadata()
    const channels = await image.stats()
    expect(metadata).toMatchObject({ format: 'webp', width: 192, height: 224, hasAlpha: true })
    expect(channels.channels[3]?.min).toBe(0)
    expect(channels.channels[3]?.max).toBe(255)
    expect(file.byteLength).toBeLessThan(150_000)
  })

  it('keeps the home avatar independent of the authored Bible World characters', () => {
    expect(read('../src/app/components/FaithAvatarSprite.tsx')).toContain('src={avatar.src}')
    const avatar = read('../src/app/components/FaithAvatar.tsx')
    const room = read('../src/app/pray/PrayerRoomScene.tsx')
    expect(avatar).toContain('useFaithAvatar(storageScope, characterName)')
    expect(avatar).not.toContain('PixelAvatarCanvas')
    expect(avatar).toContain('<FaithAvatarSprite avatar={avatar}')
    for (const scene of [room, read('../src/app/pray/UnblindWorld.tsx'), read('../src/app/pray/golgotha/GolgothaJourney.tsx')]) {
      expect(scene).not.toMatch(/useFaithAvatar|FaithAvatarSprite|PixelAvatarCanvas|bible-prayer-v1|prayerRoomPoseSrc|fallbackAvatar/)
    }
    const chapel = read('../src/app/pray/prayerChapelRenderer.ts')
    expect(chapel).not.toContain('createWorldAvatar')
    expect(chapel).toContain('bibleWorldRenderSize')
    expect(chapel).not.toContain('/prayer/prayer-room-reference-v2.png')
    const chapelStyles = read('../src/app/pray/PrayerRoomScene.module.css')
    expect(chapelStyles).not.toMatch(/prayer-room-reference|pew-pixel|fallbackPews|pixelated/)
    expect(read('../src/app/pray/PrayerChapelStage.tsx')).toMatch(/if \(!painted && didDraw && avatarStatus === 'ready'\)[\s\S]+setMode\('3d'\)/)
  })

  it('keeps the check-in choices without the removed copy or accessories', () => {
    const checkin = read('../src/app/components/DailyFaithCheckIn.tsx')
    for (const copy of ['오늘 마음은 어떤가요?', '신앙의 날씨는요?', '오늘의 신앙 체크인']) {
      expect(checkin).not.toContain(copy)
    }
    expect(checkin).toContain('faithMoodOptions.map')
    expect(checkin).not.toContain('faithWeatherOptions.map')
    const avatar = read('../src/app/components/FaithAvatar.tsx')
    for (const copy of ['얼굴 장식', '망토·스카프', '손 소품', '색상 미리보기', 'appearanceFromPhoto']) {
      expect(avatar).not.toContain(copy)
    }
  })

  it('saves a tapped preset and background straight away without file import or a ChatGPT connection', () => {
    const avatar = read('../src/app/components/FaithAvatar.tsx')
    expect(avatar).toContain('캐릭터 선택')
    expect(avatar).toContain('saveBibleAvatarPreset(storageScope, preset.id)')
    expect(avatar).toContain('saveBibleAvatarSceneId(storageScope, option.id')
    expect(avatar).not.toContain('draft')
    expect(avatar).not.toMatch(/fetch\(|chatgpt\.com|type="file"|FormData/)
  })
})
