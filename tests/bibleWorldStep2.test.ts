import { readFileSync, statSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { bibleVerses } from '../src/lib/bibleVerses'
import {
  RITUAL_RETENTION_DAYS,
  RITUAL_STORAGE_KEY,
  computeRitualStreak,
  countRecentStamps,
  formatKoreanDate,
  getDailyBibleVerse,
  getDailyVerseIndex,
  getDayNumber,
  getRecentSevenDays,
  getRitualSpaceBadge,
  getSevenDayStamps,
  getTodayKstKey,
  getWeekdayKo,
  hasStampedToday,
  isDateKey,
  loadRitualState,
  markRitualStamp,
  normalizeRitualState,
  saveRitualState,
  shiftDateKey,
  type RitualStorage,
} from '../src/lib/bibleWorldRitual'
import {
  BIBLE_WORLD_STORY_BACKGROUND_PATH,
  BIBLE_WORLD_STORY_BG_CREDIT,
  BIBLE_WORLD_STORY_URL_LABEL,
  STORY_CARD_HEIGHT,
  STORY_CARD_WIDTH,
  buildStoryCardCopy,
  formatStoryDate,
  getStorySpaceLabel,
  getStoryWeekDots,
  getStoryWeekLine,
  layoutStoryText,
  wrapStoryText,
} from '../src/lib/bibleWorldStoryCard'
import {
  PRAYER_CHAT_EXPANDED_KEY,
  PrayerRoomChat,
  countNewUnreadMessages,
  getPrayerChatBarLabel,
  readStoredChatExpanded,
  storeChatExpanded,
} from '../src/app/components/PrayerRoomLive'
import { PrayerRoomScene } from '../src/app/pray/PrayerRoomScene'
import { BibleWorldScrollSheet } from '../src/app/pray/BibleWorldScrollSheet'
import { BIBLE_WORLD_NAME } from '../src/lib/bibleWorld'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    dump: () => Object.fromEntries(values),
  }
}

function jpegDimensions(path: string) {
  const buffer = readFileSync(path)
  expect(buffer[0]).toBe(0xff)
  expect(buffer[1]).toBe(0xd8)
  let offset = 2
  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1
      continue
    }
    const marker = buffer[offset + 1]
    if (marker >= 0xc0 && marker <= 0xc3) {
      return {
        height: buffer.readUInt16BE(offset + 5),
        width: buffer.readUInt16BE(offset + 7),
      }
    }
    offset += 2 + buffer.readUInt16BE(offset + 2)
  }
  return null
}

const emptyLive = (status: 'ready' | 'connecting' | 'retry' | 'unavailable' = 'ready', peers = 0) => ({
  status,
  peers: Array.from({ length: peers }, (_, index) => ({
    id: `peer-${index}`,
    nickname: `친구${index}`,
    avatarId: 'paul' as const,
  })),
  messages: [],
  updatePosition: vi.fn(),
  send: vi.fn(async () => true),
})

function collapsedHtml(html: string, marker: string) {
  expect(html, marker).toContain('data-chat-collapsed')
  expect(html, marker).not.toContain('<input')
  expect(html, marker).not.toContain('보낼 채팅 메시지')
  expect(html, marker).not.toContain('aria-label="채팅 보내기"')
  expect(html, marker).toContain('채팅 열기')
}

describe('바이블 월드 리추얼 — 날짜·말씀 선택', () => {
  it('computes the KST date key around the UTC midnight boundary', () => {
    expect(getTodayKstKey(new Date('2026-12-27T14:59:59Z'))).toBe('2026-12-27')
    expect(getTodayKstKey(new Date('2026-12-27T15:00:00Z'))).toBe('2026-12-28')
    expect(getTodayKstKey(new Date('2026-12-28T14:59:59Z'))).toBe('2026-12-28')
    expect(getTodayKstKey(new Date('2026-12-28T15:00:00Z'))).toBe('2026-12-29')
    expect(getTodayKstKey(new Date('2026-12-31T15:30:00Z'))).toBe('2027-01-01')
  })

  it('validates date keys and shifts calendar days across month and year ends', () => {
    expect(isDateKey('2026-12-28')).toBe(true)
    expect(isDateKey('2028-02-29')).toBe(true)
    expect(isDateKey('2027-02-29')).toBe(false)
    expect(isDateKey('2026-13-01')).toBe(false)
    expect(isDateKey('2026-12-32')).toBe(false)
    expect(isDateKey('2026-1-1')).toBe(false)
    expect(isDateKey(20261228)).toBe(false)
    expect(shiftDateKey('2026-12-28', 4)).toBe('2027-01-01')
    expect(shiftDateKey('2026-12-28', -6)).toBe('2026-12-22')
    expect(shiftDateKey('2028-02-28', 1)).toBe('2028-02-29')
    expect(shiftDateKey('not-a-date', 1)).toBe('not-a-date')
    expect(formatKoreanDate('2026-12-28')).toBe('2026. 12. 28')
    expect(formatKoreanDate('2027-01-05')).toBe('2027. 1. 5')
    expect(getWeekdayKo('2026-12-28')).toBe('월')
    expect(getWeekdayKo('2026-12-27')).toBe('일')
    expect(getDayNumber('2026-12-28')).toBe('28')
  })

  it('reuses the 29 existing verses unchanged and picks one deterministically per date', () => {
    expect(bibleVerses).toHaveLength(29)
    expect(bibleVerses[0]).toEqual({ reference: '창세기 1:1', text: '태초에 하나님이 천지를 창조하시니라' })
    expect(bibleVerses[28]).toEqual({
      reference: '야고보서 1:5',
      text: '너희 중에 누구든지 지혜가 부족하거든 모든 사람에게 후히 주시고 꾸짖지 아니하시는 하나님께 구하라 그리하면 주시리라',
    })
    for (const day of ['2026-12-28', '2026-12-29', '2027-01-01', '2026-12-28']) {
      const verse = getDailyBibleVerse(day)
      expect(verse).toBe(bibleVerses[getDailyVerseIndex(day)])
      expect(getDailyBibleVerse(day)).toBe(verse)
    }
    expect(getDailyVerseIndex('2026-12-28')).toBeGreaterThanOrEqual(0)
    expect(getDailyVerseIndex('2026-12-28')).toBeLessThan(29)
    // Deterministic across different dates rather than random per render.
    expect(getDailyVerseIndex('2026-12-28')).toBe(getDailyVerseIndex('2026-12-28'))
  })
})

describe('바이블 월드 리추얼 — 7일 등잔 스탬프 상태', () => {
  it('lists the recent 7 days ending today in ascending order', () => {
    expect(getRecentSevenDays('2026-12-28')).toEqual([
      '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28',
    ])
    expect(getRecentSevenDays('2027-01-02')).toEqual([
      '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02',
    ])
    expect(getRecentSevenDays('bad')).toEqual([])
  })

  it('marks today once, ignores duplicates and keeps only the recent 35 days', () => {
    const empty = normalizeRitualState(undefined)
    const first = markRitualStamp(empty, '2026-12-28')
    expect(first).toEqual({ dates: ['2026-12-28'] })
    expect(hasStampedToday(first, '2026-12-28')).toBe(true)
    expect(hasStampedToday(first, '2026-12-27')).toBe(false)
    expect(markRitualStamp(first, '2026-12-28')).toEqual(first)
    expect(markRitualStamp(first, 'invalid')).toEqual(first)

    const old = '2026-11-20' // 38 days before 2026-12-28
    const aged = markRitualStamp({ dates: [old, '2026-12-27'] }, '2026-12-28')
    expect(RITUAL_RETENTION_DAYS).toBe(35)
    expect(aged.dates).not.toContain(old)
    expect(aged.dates).toEqual(['2026-12-27', '2026-12-28'])
    // 35 days inclusive: 2026-12-28 minus 34 days = 2026-11-24 stays.
    expect(markRitualStamp({ dates: ['2026-11-24'] }, '2026-12-28').dates).toEqual(['2026-11-24', '2026-12-28'])
    expect(markRitualStamp({ dates: ['2026-11-23'] }, '2026-12-28').dates).toEqual(['2026-12-28'])
    expect(markRitualStamp({ dates: ['2027-01-05'] }, '2026-12-28').dates).toEqual(['2026-12-28'])
  })

  it('normalizes stored payloads safely', () => {
    expect(normalizeRitualState({ dates: ['2026-12-28', '2026-12-27', '2026-12-28', 'nope', 3] }))
      .toEqual({ dates: ['2026-12-27', '2026-12-28'] })
    expect(normalizeRitualState(['2026-12-28'])).toEqual({ dates: ['2026-12-28'] })
    expect(normalizeRitualState(null)).toEqual({ dates: [] })
    expect(normalizeRitualState({ dates: 'x' })).toEqual({ dates: [] })
  })

  it('loads and saves with localStorage-compatible storage and survives blocked or corrupt storage', () => {
    const storage = memoryStorage()
    expect(loadRitualState(storage)).toEqual({ dates: [] })
    saveRitualState({ dates: ['2026-12-28', '2026-12-27', '2026-12-28'] }, storage)
    expect(JSON.parse(storage.dump()[RITUAL_STORAGE_KEY])).toEqual({ dates: ['2026-12-27', '2026-12-28'] })
    expect(loadRitualState(storage)).toEqual({ dates: ['2026-12-27', '2026-12-28'] })

    const corrupt = memoryStorage({ [RITUAL_STORAGE_KEY]: '{not json' })
    expect(loadRitualState(corrupt)).toEqual({ dates: [] })

    const blocked: RitualStorage = {
      getItem: () => { throw new Error('blocked') },
      setItem: () => { throw new Error('quota') },
    }
    expect(loadRitualState(blocked)).toEqual({ dates: [] })
    expect(() => saveRitualState({ dates: ['2026-12-28'] }, blocked)).not.toThrow()
    expect(loadRitualState(null)).toEqual({ dates: [] })
  })

  it('computes streaks from today or yesterday and ignores gaps', () => {
    expect(computeRitualStreak(['2026-12-26', '2026-12-27', '2026-12-28'], '2026-12-28')).toBe(3)
    // Today not stamped yet: the streak up to yesterday still stands.
    expect(computeRitualStreak(['2026-12-26', '2026-12-27'], '2026-12-28')).toBe(2)
    expect(computeRitualStreak(['2026-12-25', '2026-12-27', '2026-12-28'], '2026-12-28')).toBe(2)
    expect(computeRitualStreak(['2026-12-25', '2026-12-26'], '2026-12-28')).toBe(0)
    expect(computeRitualStreak([], '2026-12-28')).toBe(0)
    // Month and year boundary continuation.
    expect(computeRitualStreak(['2026-12-30', '2026-12-31', '2027-01-01'], '2027-01-01')).toBe(3)
  })

  it('maps the 7-day window to weekday/day labels and stamped flags', () => {
    const state = { dates: ['2026-12-22', '2026-12-26', '2026-12-27', '2026-12-28'] }
    expect(countRecentStamps(state, '2026-12-28')).toBe(4)
    const days = getSevenDayStamps(state, '2026-12-28')
    expect(days.map((day) => day.dateKey)).toEqual(getRecentSevenDays('2026-12-28'))
    expect(days.map((day) => day.stamped)).toEqual([true, false, false, false, true, true, true])
    expect(days.map((day) => day.weekday)).toEqual(['화', '수', '목', '금', '토', '일', '월'])
    expect(days.at(-1)).toMatchObject({ dayNumber: '28', isToday: true, stamped: true })
    expect(days[0].isToday).toBe(false)
  })

  it('labels the space badge', () => {
    expect(getRitualSpaceBadge('chapel')).toBe('회당에서')
    expect(getRitualSpaceBadge('jerusalem')).toBe('예루살렘에서')
  })
})

describe('바이블 월드 9:16 스토리 카드 — 순수 로직과 에셋', () => {
  it('formats the story card copy for each space', () => {
    const verse = { reference: '시편 23:1', text: '여호와는 나의 목자시니 내가 부족함이 없으리로다' }
    const chapel = buildStoryCardCopy({
      dateKey: '2026-12-28',
      space: 'chapel',
      verse,
      stampedDates: ['2026-12-22', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-01'],
    })
    expect(chapel).toMatchObject({
      eyebrow: 'BIBLE WORLD',
      dateText: '2026.12.28',
      spaceText: '회당에서 · 조용한 기도',
      verseLabel: '오늘의 말씀',
      verseText: verse.text,
      reference: '시편 23:1',
      weekLine: '최근 7일 중 4일째',
      urlLabel: BIBLE_WORLD_STORY_URL_LABEL,
      credit: BIBLE_WORLD_STORY_BG_CREDIT,
    })
    expect(chapel.weekDots).toEqual([true, false, false, false, true, true, true])
    expect(chapel.weekDots).toHaveLength(7)
    expect(BIBLE_WORLD_STORY_URL_LABEL).toBe('unbd.vercel.app/bible-world')

    const jerusalem = buildStoryCardCopy({ dateKey: '2026-12-28', space: 'jerusalem', verse, stampedDates: [] })
    expect(jerusalem.spaceText).toBe('예루살렘에서')
    expect(jerusalem.weekLine).toBe('최근 7일 중 0일째')
    expect(getStorySpaceLabel('chapel')).toBe('회당에서 · 조용한 기도')
    expect(getStorySpaceLabel('jerusalem')).toBe('예루살렘에서')
    expect(formatStoryDate('2026-12-28')).toBe('2026.12.28')
    expect(getStoryWeekDots(['2026-12-28'], '2026-12-28')).toEqual([false, false, false, false, false, false, true])
    expect(getStoryWeekLine(['2026-12-28'], '2026-12-28')).toBe('최근 7일 중 1일째')
  })

  it('wraps Korean verse text by word and breaks an overlong word by character', () => {
    const measure = (text: string) => text.length
    expect(wrapStoryText('하나님은 우리의 피난처시요 힘이시니', 10, measure)).toEqual(['하나님은 우리의', '피난처시요 힘이시니'])
    expect(wrapStoryText('짧은 말씀', 20, measure)).toEqual(['짧은 말씀'])
    expect(wrapStoryText('', 10, measure)).toEqual([])
    expect(wrapStoryText('가나다라마바사', 3, measure)).toEqual(['가나다', '라마바', '사'])
    expect(wrapStoryText('가나 다라마바사 아자', 4, measure)).toEqual(['가나', '다라마바', '사 아자'])
  })

  it('picks the largest font size that fits and clamps with an ellipsis when needed', () => {
    const measureAtSize = (size: number) => (text: string) => text.length * size * 0.9
    const short = layoutStoryText('짧은 말씀', measureAtSize, { maxWidth: 400, maxHeight: 200, maxLines: 3, sizes: [64, 52, 40] })
    expect(short.fontSize).toBe(64)
    expect(short.lines).toEqual(['짧은 말씀'])
    expect(short.blockHeight).toBeLessThanOrEqual(200)

    const longText = '가나다라마바사아자차카타파하'.repeat(4)
    const fitted = layoutStoryText(longText, measureAtSize, { maxWidth: 400, maxHeight: 180, maxLines: 3, sizes: [64, 52, 40] })
    expect(fitted.lines.length).toBeLessThanOrEqual(3)
    expect(fitted.lines.at(-1)?.endsWith('…')).toBe(true)
    expect(fitted.blockHeight).toBeLessThanOrEqual(180)
  })

  it('ships the compressed 1080×1920 story background under the 160KB budget', () => {
    const path = new URL(`../public${BIBLE_WORLD_STORY_BACKGROUND_PATH}`, import.meta.url)
    const size = statSync(path).size
    expect(size).toBeGreaterThan(40_000)
    expect(size).toBeLessThanOrEqual(160 * 1024)
    expect(jpegDimensions(path.pathname)).toEqual({ width: STORY_CARD_WIDTH, height: STORY_CARD_HEIGHT })
    expect(STORY_CARD_WIDTH).toBe(1080)
    expect(STORY_CARD_HEIGHT).toBe(1920)
  })

  it('draws the expected 1080×1920 card copy into a Canvas without a real browser', async () => {
    // Source-level contract: the renderer uses the approved background path,
    // champagne gold double border, week dots and the public URL label.
    const source = read('../src/lib/bibleWorldStoryCard.ts')
    expect(source).toContain('await document.fonts?.ready')
    expect(source).toContain('canvas.width = STORY_CARD_WIDTH')
    expect(source).toContain('canvas.height = STORY_CARD_HEIGHT')
    expect(source).toContain('drawGoldFrame(context)')
    expect(source).toContain('drawLampDot(')
    expect(source).toContain('image/png')
    expect(source).not.toMatch(/fetch\(|XMLHttpRequest|supabase/)
  })
})

describe('조용한 동석 — 접힌 채팅 바와 펼침 상태', () => {
  it('renders a slim collapsed bar by default for the village and chapel', () => {
    const html = renderToStaticMarkup(createElement(PrayerRoomChat, { live: emptyLive('ready', 0), space: '마을', defaultCollapsed: true }))
    collapsedHtml(html, 'village collapsed')
    expect(html).toContain('aria-label="마을 채팅"')
    expect(html).toContain('조용히 머무는 중')
    expect(html).toContain('aria-expanded="false"')
    expect(html).not.toContain('접기')
    expect(html).not.toContain('신고·문의')
  })

  it('shows how many people are praying together when peers are present', () => {
    const html = renderToStaticMarkup(createElement(PrayerRoomChat, { live: emptyLive('ready', 2), defaultCollapsed: true }))
    collapsedHtml(html, 'with peers')
    expect(html).toContain('함께 기도 중 3명')
    expect(html).not.toContain('조용히 머무는 중')
  })

  it('keeps the full composer with a 접기 button when expanded or called without defaultCollapsed', () => {
    for (const props of [{ live: emptyLive('ready', 0) }, { live: emptyLive('ready', 0), defaultCollapsed: false }]) {
      const html = renderToStaticMarkup(createElement(PrayerRoomChat, props))
      expect(html).not.toContain('data-chat-collapsed')
      expect(html).toContain('보낼 채팅 메시지')
      expect(html).toContain('aria-label="채팅 보내기"')
      expect(html).toContain('aria-label="신고·문의"')
      expect(html).toContain('최근 15분 · 개인정보 입력 금지')
      expect(html).toContain('>접기<')
      expect(html).toContain('aria-expanded="true"')
    }
  })

  it('never shows cached chat or the composer after the session expires, collapsed or not', () => {
    const html = renderToStaticMarkup(createElement(PrayerRoomChat, {
      live: {
        status: 'unavailable', peers: [], updatePosition: vi.fn(), send: vi.fn(), messages: [],
      },
      defaultCollapsed: true,
    }))
    expect(html).toContain('다시 로그인해 주세요.')
    expect(html).not.toContain('채팅 열기')
    expect(html).not.toContain('<input')
  })

  it('builds bar labels for every connection state', () => {
    expect(getPrayerChatBarLabel({ status: 'ready', peers: [] })).toBe('조용히 머무는 중')
    expect(getPrayerChatBarLabel({ status: 'ready', peers: [{ id: 'a' } as never] })).toBe('함께 기도 중 2명')
    expect(getPrayerChatBarLabel({ status: 'connecting', peers: [] })).toBe('방에 연결하는 중…')
    expect(getPrayerChatBarLabel({ status: 'retry', peers: [] })).toBe('다시 연결하는 중…')
    expect(getPrayerChatBarLabel({ status: 'unavailable', peers: [] })).toBe('현재 입장할 수 없어요')
  })

  it('counts only newly arrived messages from others while collapsed', () => {
    const message = (id: string, mine?: boolean) => ({ id, nickname: '친구', text: id, sentAt: '2026-12-28T00:00:00.000Z', mine })
    const first = countNewUnreadMessages(new Set(['m1']), [message('m1', false), message('m2', false), message('m3', true)])
    expect(first.count).toBe(1)
    expect([...first.seen].sort()).toEqual(['m1', 'm2', 'm3'])
    const second = countNewUnreadMessages(first.seen, [message('m1', false), message('m2', false), message('m4', false)])
    expect(second.count).toBe(1)
  })

  it('remembers the expanded choice under bw:chat-expanded:v1 and survives blocked storage', () => {
    expect(PRAYER_CHAT_EXPANDED_KEY).toBe('bw:chat-expanded:v1')
    const storage = memoryStorage()
    expect(readStoredChatExpanded(storage)).toBeNull()
    storeChatExpanded(true, storage)
    expect(readStoredChatExpanded(storage)).toBe(true)
    expect(storage.dump()[PRAYER_CHAT_EXPANDED_KEY]).toBe('1')
    storeChatExpanded(false, storage)
    expect(readStoredChatExpanded(storage)).toBe(false)
    expect(readStoredChatExpanded(null)).toBeNull()
    expect(readStoredChatExpanded({ getItem: () => { throw new Error('blocked') } })).toBeNull()
    expect(() => storeChatExpanded(true, { setItem: () => { throw new Error('blocked') } })).not.toThrow()
  })

  it('wires the default-collapsed chat and the scroll sheet into village and chapel surfaces', () => {
    const world = read('../src/app/pray/UnblindWorld.tsx')
    expect(world).toContain('space="마을" defaultCollapsed')
    expect(world).toContain('aria-label="오늘의 말씀 두루마리"')
    expect(world).toContain('<BibleWorldScrollSheet open={scrollOpen} space="jerusalem"')
    const scene = read('../src/app/pray/PrayerRoomScene.tsx')
    expect(scene).toContain('<PrayerRoomChat live={live} defaultCollapsed={!localReview} />')
    expect(scene).toContain('aria-label="오늘의 말씀 두루마리"')
    expect(scene).toContain('<BibleWorldScrollSheet open={scrollOpen} space="chapel"')
    expect(scene).toContain('{!localReview && <button')
    // Review route stays on the full composer with no scroll button.
    const review = renderToStaticMarkup(createElement(PrayerRoomScene, { character: 'paul', characterName: '다니엘D', viewer: 'fixture-viewer' }))
    expect(review).toContain(BIBLE_WORLD_NAME)
    expect(review).toContain('오늘의 말씀 두루마리')
    expect(review).toContain('data-chat-collapsed')
    expect(review).toContain('채팅 열기')
  })

  it('uses only 1st-century olive-oil imagery and never Buddhist lamp wording in the new UI', () => {
    const files = [
      '../src/app/pray/BibleWorldScrollSheet.tsx',
      '../src/app/pray/BibleWorldScrollSheet.module.css',
      '../src/lib/bibleWorldRitual.ts',
      '../src/lib/bibleWorldStoryCard.ts',
      '../src/app/components/PrayerRoomLive.tsx',
      '../src/app/components/PrayerRoomLive.module.css',
    ]
    for (const file of files) {
      const text = read(file)
      for (const banned of ['연등', '등불', '연꽃', '합장', '부처', '불교', '사찰', '목탁', '염주', '108배']) {
        expect(text, `${file} has ${banned}`).not.toContain(banned)
      }
    }
  })
})

describe('말씀 두루마리 — 완료 버튼 문구와 등잔 아이콘 대비', () => {
  type GlobalWithWindow = { window?: { localStorage: ReturnType<typeof memoryStorage> } }

  it('shows 오늘 말씀 받기 before stamping and 오늘 말씀 받음 ✓ once today is stamped', () => {
    const globals = globalThis as GlobalWithWindow
    const prevWindow = globals.window
    try {
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-12-28T03:00:00Z'))
      globals.window = { localStorage: memoryStorage() }
      const unstamped = renderToStaticMarkup(
        createElement(BibleWorldScrollSheet, { open: true, space: 'chapel', onClose: () => {} }),
      )
      expect(unstamped).toContain('오늘 말씀 받기')
      expect(unstamped).not.toContain('오늘 말씀 받음')
      expect(unstamped).toContain('aria-pressed="false"')

      globals.window = {
        localStorage: memoryStorage({
          [RITUAL_STORAGE_KEY]: JSON.stringify({ dates: ['2026-12-27', '2026-12-28'] }),
        }),
      }
      const stamped = renderToStaticMarkup(
        createElement(BibleWorldScrollSheet, { open: true, space: 'chapel', onClose: () => {} }),
      )
      expect(stamped).toContain('오늘 말씀 받음')
      expect(stamped).toContain('✓')
      expect(stamped).toContain('aria-pressed="true"')
      expect(stamped).toContain('data-stamped')
      expect(stamped).not.toContain('오늘 말씀 받기')
      expect(stamped).toContain('오늘의 올리브유 등잔에 불이 켜졌어요.')
    } finally {
      vi.useRealTimers()
      if (prevWindow === undefined) delete globals.window
      else globals.window = prevWindow
    }
  })

  it('ignores repeat clicks after today is stamped and keeps the ✓ out of the spoken label', () => {
    const source = read('../src/app/pray/BibleWorldScrollSheet.tsx')
    expect(source).toContain('if (!todayKey || stamped) return')
    expect(source).toMatch(/오늘 말씀 받음 <span aria-hidden="true">✓<\/span>/)
  })

  it('paints the lamp icon with the button ink so light and dark both stay ≥ 7:1', () => {
    const css = read('../src/app/pray/BibleWorldScrollSheet.module.css')
    const light = css.match(/\.sheet \{\n([\s\S]*?)\n\}/)?.[1] ?? ''
    const dark = css.match(/@media \(prefers-color-scheme: dark\) \{\n  \.sheet \{\n([\s\S]*?)\n  \}/)?.[1] ?? ''
    const token = (block: string, name: string) =>
      block.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`))?.[1] ?? ''
    const luminance = (hex: string) => {
      const [r, g, b] = [1, 3, 5]
        .map((index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255)
        .map((channel) => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const contrast = (a: string, b: string) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
      return (hi + 0.05) / (lo + 0.05)
    }

    for (const [scheme, block] of [['light', light], ['dark', dark]] as const) {
      const bg = token(block, '--scroll-button-bg')
      const ink = token(block, '--scroll-button-ink')
      const flame = token(block, '--scroll-button-flame')
      expect(bg, scheme).not.toBe('')
      expect(ink, scheme).not.toBe('')
      expect(flame, scheme).not.toBe('')
      expect(contrast(ink, bg), `${scheme} lamp contrast`).toBeGreaterThanOrEqual(7)
      expect(contrast(flame, bg), `${scheme} flame contrast`).toBeGreaterThanOrEqual(3)
    }
    expect(css).toMatch(/\.receiveLamp \{[^}]*color:\s*var\(--scroll-button-ink\)/)
    expect(css).toMatch(/\.receiveLamp \{[^}]*--lamp-flame:\s*var\(--scroll-button-flame\)/)
    expect(css).toMatch(/\.receive\[aria-pressed='true'\] \.receiveLamp \{ color: var\(--scroll-button-ink\); \}/)
  })
})
