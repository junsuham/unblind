import { describe, expect, it } from 'vitest'
import {
  faithMoodOptions,
  getKoreaDate,
  getMonthRange,
  isFaithMood,
  isFaithWeather,
  isYearMonth,
  toStoredFaithMood,
} from '../src/lib/dailyFaith'
import { isPrayerStage, prayerStageOrder } from '../src/lib/prayerJourney'

describe('daily faith helpers', () => {
  it('uses the Korea calendar date at UTC day boundaries', () => {
    expect(getKoreaDate(new Date('2026-07-22T15:30:00.000Z'))).toBe('2026-07-23')
  })

  it('validates check-in choices and offers the seven home moods in one row', () => {
    expect(isFaithMood('grateful')).toBe(true)
    expect(isFaithMood('joy')).toBe(true)
    expect(isFaithMood('lethargic')).toBe(true)
    expect(isFaithMood('angry')).toBe(false)
    expect(faithMoodOptions.map((option) => option.shortLabel)).toEqual([
      '기쁨', '평안', '감사', '지침', '무기력', '불안', '외로움',
    ])
    expect(isFaithWeather('sunny')).toBe(true)
    expect(isFaithWeather('storm')).toBe(false)
  })

  it('maps the two added moods onto the legacy check constraint without changing the schema', () => {
    expect(toStoredFaithMood('joy')).toBe('grateful')
    expect(toStoredFaithMood('lethargic')).toBe('tired')
    expect(toStoredFaithMood('peaceful')).toBe('peaceful')
    expect(toStoredFaithMood('anxious')).toBe('anxious')
  })

  it('calculates a complete month range including leap years', () => {
    expect(isYearMonth('2028-02')).toBe(true)
    expect(isYearMonth('2028-13')).toBe(false)
    expect(getMonthRange('2028-02')).toEqual({
      start: '2028-02-01',
      end: '2028-02-29',
    })
  })
})

describe('prayer journey', () => {
  it('keeps the journey in a forward-only order', () => {
    expect(prayerStageOrder).toEqual(['requested', 'praying', 'answered', 'grateful'])
    expect(prayerStageOrder.every(isPrayerStage)).toBe(true)
    expect(isPrayerStage('urgent')).toBe(false)
  })
})
