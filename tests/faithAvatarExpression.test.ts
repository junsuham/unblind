import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { faithMoodOptions } from '../src/lib/dailyFaith'
import {
  faithExpressionAtlasSrc,
  faithExpressionFrames,
  getFaithExpression,
} from '../src/lib/faithAvatarExpression'

describe('private home avatar expression', () => {
  it('keeps the six-frame atlas and maps the two added moods to the closest expression', () => {
    expect(getFaithExpression(null)).toEqual({ frame: 0, mood: 'neutral', label: undefined })
    expect(faithExpressionFrames).toEqual(['neutral', 'peaceful', 'grateful', 'tired', 'anxious', 'lonely'])
    const legacyMoods = faithMoodOptions.filter(({ value }) => !['joy', 'lethargic'].includes(value))
    for (const { value, shortLabel } of legacyMoods) {
      expect(getFaithExpression(value)).toEqual({
        frame: faithExpressionFrames.indexOf(value),
        mood: value,
        label: shortLabel,
      })
    }
    expect(getFaithExpression('joy')).toEqual({ frame: 2, mood: 'grateful', label: '기쁨' })
    expect(getFaithExpression('lethargic')).toEqual({ frame: 3, mood: 'tired', label: '무기력' })
  })

  it('uses only the character name in the asset URL and does not pass the mood to the prayer room', () => {
    expect(faithExpressionAtlasSrc('daniel')).toBe('/avatars/bible-expressions-v2/daniel.webp')
    const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
    const home = read('../src/app/components/FaithAvatar.tsx')
    expect(home).toMatch(/<FaithAvatarSprite[^>]+mood=\{mood\}/)
    const prayer = read('../src/app/pray/PrayerRoomScene.tsx')
    expect(prayer).toContain('avatar={character}')
    expect(prayer).toContain('<PrayerChapelStage')
    expect(prayer).not.toMatch(/\bmood\b|faithMood|bibleExpression|useFaithAvatar|storageScope/)
  })

  it('keeps Korean accessible names on the seven mood chips and drops the weather badge', () => {
    const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
    const home = read('../src/app/components/FaithAvatar.tsx')
    const checkin = read('../src/app/components/DailyFaithCheckIn.tsx')
    expect(checkin.match(/aria-label=\{option.label\}/g)).toHaveLength(1)
    expect(checkin).not.toMatch(/>\s*\{option.label\}\s*</)
    // The old emoji picker buttons and the separate submit check are gone.
    expect(home).not.toContain('🕹️')
    expect(home).not.toContain('🖼️')
    expect(checkin).not.toContain('오늘 체크인 남기기')
    expect(checkin).not.toContain('>📝<')
    // My character tile opens the unified studio; the weather badge is removed from the home cover.
    expect(home).toContain('aria-haspopup="dialog"')
    expect(home).toContain('aria-label={`내 캐릭터 ${avatar.name} · ${scene.name} · 캐릭터와 배경 바꾸기`}')
    expect(home).not.toContain('weatherNames')
    expect(home).not.toContain('FaithWeatherIcon')
  })
})
