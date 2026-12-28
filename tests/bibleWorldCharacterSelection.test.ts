import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { BibleWorldCharacterPicker } from '../src/app/pray/BibleWorldCharacterPicker'
import { GolgothaJourney } from '../src/app/pray/golgotha/GolgothaJourney'
import { bibleWorldCharacterHref, parseBibleWorldCharacter } from '../src/lib/bibleWorld'

describe('Bible World character selection', () => {
  it('validates exact IDs and rejects ambiguous or legacy avatar query values', () => {
    expect(parseBibleWorldCharacter('paul')).toBe('paul')
    expect(parseBibleWorldCharacter('mary')).toBe('mary')
    for (const invalid of [undefined, null, '', 'Mary', 'daniel', 0, ['paul', 'mary'], ['paul']]) {
      expect(parseBibleWorldCharacter(invalid)).toBeNull()
    }
  })

  it('carries the current visit character through both entrances and back to the church door', () => {
    for (const character of ['paul', 'mary'] as const) {
      expect(bibleWorldCharacterHref(character)).toBe(`/pray?character=${character}`)
      expect(bibleWorldCharacterHref(character, 'chapel')).toBe(`/pray/chapel?character=${character}`)
      expect(bibleWorldCharacterHref(character, 'golgotha')).toBe(`/pray/golgotha?character=${character}`)
      expect(bibleWorldCharacterHref(character, 'return')).toBe(`/pray?character=${character}&from=chapel`)
    }
  })

  it('renders both actionable characters with dedicated portraits and no legacy artwork', () => {
    const html = renderToStaticMarkup(createElement(BibleWorldCharacterPicker))
    expect(html).toContain('캐릭터 선택')
    expect(html).toContain('aria-label="바울로 시작하기"')
    expect(html).toContain('aria-label="마리아로 시작하기"')
    expect(html).toContain('href="/pray?character=paul"')
    expect(html).toContain('href="/pray?character=mary"')
    expect(html).not.toContain('/avatars/')
  })

  it('renders the trail return with the selected character, before any 3D JavaScript loads', () => {
    const html = renderToStaticMarkup(createElement(GolgothaJourney, { character: 'mary' }))
    expect(html).toContain('data-trail-avatar-preset="mary"')
    expect(html).toContain('href="/pray?character=mary&amp;from=chapel"')
    expect(html).not.toContain('/avatars/')
  })
})
