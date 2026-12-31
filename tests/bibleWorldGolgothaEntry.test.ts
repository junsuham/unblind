import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BibleWorldEntry } from '../src/app/pray/BibleWorldEntry'
import { BibleWorldCharacterPicker } from '../src/app/pray/BibleWorldCharacterPicker'
import { JerusalemMap } from '../src/app/pray/JerusalemMap'
import { JERUSALEM_SITES } from '../src/lib/jerusalem'
import { createWorldPlayer } from '../src/lib/unblindWorld'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const golgothaSite = JERUSALEM_SITES.find(site => site.id === 'golgotha')!
const noop = () => {}

describe('Bible World liquid glass entry and Golgotha portal', () => {
  it('uses the dark optical emblem and drops the old Jerusalem version label', () => {
    const entry = renderToStaticMarkup(createElement(BibleWorldEntry, { visible: true }))
    expect(entry).toContain('/brand/bible-world-emblem-v2.svg')
    expect(entry).toContain('/brand/bible-world-wordmark-2027.svg')
    expect(entry).toContain('alt="BIBLE WORLD"')
    expect(entry).not.toContain('Ver. 1.0')
    expect(entry).not.toContain('bible-world-emblem-v1.svg')
    expect(entry).toContain('바이블 월드')

    const picker = renderToStaticMarkup(createElement(BibleWorldCharacterPicker))
    expect(picker).toContain('/brand/bible-world-emblem-v2.svg')
    expect(picker).not.toContain('bible-world-emblem-v1.svg')

    const entryCss = read('../src/app/pray/BibleWorldEntry.module.css')
    expect(entryCss).toContain('backdrop-filter: blur(28px) saturate(160%);')
  })

  it('draws the N2 open-book emblem and the serif BIBLE WORLD wordmark as font-independent outlines', () => {
    const emblem = read('../public/brand/bible-world-emblem-v2.svg')
    // The old arch-and-cross mark is gone: N2 '열린 말씀' is an open book with dawn light.
    expect(emblem).not.toContain('M56 29.6V54.2')
    expect(emblem).not.toContain('M46.4 39.2h19.2')
    expect(emblem).toContain('id="bwBloom"')
    expect(emblem).toContain('stroke="url(#bwGold)"')
    expect(emblem).not.toContain('<text')

    const wordmark = read('../public/brand/bible-world-wordmark-2027.svg')
    expect(wordmark).toContain('<path')
    expect(wordmark).not.toContain('<text')
    expect(wordmark).toContain('aria-label="BIBLE WORLD"')
    expect(wordmark).toContain('viewBox="0 0 1459 147"')
  })

  it('lets the Golgotha marker on the Jerusalem map start the experience directly', () => {
    const html = renderToStaticMarkup(createElement(JerusalemMap, {
      player: createWorldPlayer('tomb'), running: false, destination: undefined,
      character: 'paul', onClose: noop, onNavigate: noop,
    }))
    // Without a selected place the legend shows instead of the action sheet.
    expect(html).not.toContain('data-golgotha-experience')

    const selected = renderToStaticMarkup(createElement(JerusalemMap, {
      player: createWorldPlayer('tomb'), running: false, destination: golgothaSite,
      character: 'mary', onClose: noop, onNavigate: noop,
    }))
    expect(selected).toContain('data-golgotha-experience')
    expect(selected).toContain('href="/pray/golgotha?character=mary"')
    expect(selected).toContain('골고다 체험 시작')
    expect(selected).toContain('data-start-walk="golgotha"')
  })

  it('opens a Golgotha portal when walking up to the crosses and keeps the court nav to the chapel only', () => {
    const world = read('../src/app/pray/UnblindWorld.tsx')
    expect(world).toContain('data-golgotha-portal')
    expect(world).toContain('data-golgotha-start')
    expect(world).toContain("href={bibleWorldCharacterHref(character, 'golgotha')}")
    expect(world).toContain('character={character}')
    expect(world).not.toContain('styles.trailPortal')
    expect(world).not.toContain('회당에 들어가거나 골고다로 이동할 수 있어요')
    // The temple court no longer bypasses the map with a Golgotha jump link.
    const court = world.slice(world.indexOf('aria-label="성전 앞 광장에서 갈 수 있는 곳"'))
    expect(court.slice(0, court.indexOf('</nav>'))).not.toContain('golgotha')
  })

  it('styles the Golgotha verse sheet and HUD as iOS 26 dark liquid glass', () => {
    const css = read('../src/app/pray/golgotha/GolgothaJourney.module.css')
    expect(css).toContain('backdrop-filter: blur(28px) saturate(160%);')
    expect(css).toContain('env(safe-area-inset-bottom')
    expect(css).not.toContain('background: #30231dea;')
    expect(css).toContain('.reference')
    expect(css).toContain('line-height: 1.72;')
    const journey = read('../src/app/pray/golgotha/GolgothaJourney.tsx')
    expect(journey).toContain('styles.reference')
    expect(journey).toContain('styles.counter')
  })

  it('moves the Golgotha scenery into the dusk palette with the summit rim light', () => {
    const scenery = read('../src/app/pray/golgotha/golgothaScenery.ts')
    expect(scenery).toContain("new Fog('#191b2c'")
    expect(scenery).toContain('float fbm(vec2 p)')
    expect(scenery).toContain("new DirectionalLight('#ff9d5e'")
    const renderer = read('../src/app/pray/golgotha/GolgothaRenderer.ts')
    expect(renderer).toContain('golgotha-summit-halo')
    expect(renderer).toContain('AdditiveBlending')
    const people = read('../src/app/pray/golgotha/golgothaPeople.ts')
    expect(people).toContain('uRimColor')
    expect(people).toContain('const breath=')
  })
})
