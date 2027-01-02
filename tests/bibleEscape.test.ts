import { describe, expect, it } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { existsSync, readFileSync } from 'node:fs'
import sharp from 'sharp'
import { RoomPlay } from '../src/app/escape/EscapeRoom'
import EscapeLockedNotice from '../src/app/escape/EscapeLockedNotice'
import {
  ESCAPE_HINT_LEVELS,
  ESCAPE_STORAGE_KEY,
  ESCAPE_THEMES,
  ESCAPE_THEME_IDS,
  addElapsed,
  buildShareText,
  collectClue,
  completeRoom,
  createDialValue,
  createProgress,
  formatClock,
  formatElapsed,
  getClue,
  getClueHotspots,
  getNextTheme,
  getOpenTheme,
  getRoom,
  getRoomHints,
  getTheme,
  getThemeProgress,
  isPuzzleSolved,
  isThemeInProgress,
  isThemeLocked,
  isValidThemeId,
  loadProgress,
  normalizeKeyword,
  parseProgress,
  resetTheme,
  revealNextHint,
  saveProgress,
  serializeProgress,
  type EscapeProgress,
  type EscapeRoom,
  type EscapeThemeId,
} from '../src/lib/bibleEscape'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const asset = (webPath: string) => new URL(`../public${webPath}`, import.meta.url)

const expectedShape: { id: EscapeThemeId; title: string; subtitle: string; difficulty: string; minutes: string }[] = [
  { id: 'jesus', title: '신약 | 예수님의 공생애', subtitle: '갈릴리에서 빈 무덤까지', difficulty: '하', minutes: '10~12분' },
  { id: 'old-testament', title: '구약', subtitle: '언약의 열쇠, 출애굽에서 포로기까지', difficulty: '중', minutes: '15~18분' },
  { id: 'acts', title: '신약 | 사도행전', subtitle: '안디옥에서 로마까지', difficulty: '상', minutes: '18~25분' },
]

const correctAnswer = (room: EscapeRoom) => {
  const puzzle = room.puzzle
  switch (puzzle.kind) {
    case 'dial':
      return puzzle.code
    case 'sequence':
      return puzzle.order
    case 'keyword':
      return puzzle.answers[0]
    case 'choice':
      return puzzle.answerId
  }
}

const wrongAnswer = (room: EscapeRoom) => {
  const puzzle = room.puzzle
  switch (puzzle.kind) {
    case 'dial':
      return puzzle.code.replace(/^\d/, (digit) => String((Number(digit) + 1) % 10))
    case 'sequence':
      return [...puzzle.order].reverse().join('|') === puzzle.order.join('|')
        ? puzzle.order.slice(0, -1)
        : [...puzzle.order].reverse()
    case 'keyword':
      return '정답아닌키워드'
    case 'choice':
      return puzzle.options.find((option) => option.id !== puzzle.answerId)?.id ?? ''
  }
}

function mockStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value)
    },
    map,
  }
}

function solvedThemeProgress(themeId: EscapeThemeId): EscapeProgress {
  const theme = getTheme(themeId)
  let progress = addElapsed(createProgress(), themeId, 5 * 60 * 1000)
  theme.rooms.forEach((room) => {
    progress = collectClue(progress, themeId, room.id, room.clues[0].id)
    const outcome = completeRoom(progress, themeId, room.id, 1000)
    progress = outcome.progress
  })
  return progress
}

describe('bible escape room data — 3 themes × 5 rooms', () => {
  it('defines the three themes (송구영신 removed) with their exact titles, subtitles, difficulties, durations and lock policy', () => {
    expect(ESCAPE_THEME_IDS).toEqual(['jesus', 'old-testament', 'acts'])
    expect(ESCAPE_THEMES.map((theme) => ({
      id: theme.id,
      title: theme.title,
      subtitle: theme.subtitle,
      difficulty: theme.difficulty,
      minutes: theme.estimatedMinutes,
    }))).toEqual(expectedShape)

    // 송구영신(new-year) 테마는 목록·타입·라우팅에서 완전히 제거되었다.
    expect(isValidThemeId('new-year')).toBe(false)
    expect(() => getTheme('new-year' as EscapeThemeId)).toThrow()
    expect(() => getRoom('new-year' as EscapeThemeId, 0)).toThrow()
    expect(JSON.stringify(ESCAPE_THEMES)).not.toContain('송구영신')
    expect(JSON.stringify(ESCAPE_THEMES)).not.toContain('new-year')
    expect(JSON.stringify(ESCAPE_THEMES)).not.toContain('newyear')

    // 오픈 정책: 신약 | 예수님의 공생애만 열려 있고 구약·신약 | 사도행전은 잠금(준비 중).
    expect(ESCAPE_THEMES.map((theme) => [theme.id, isThemeLocked(theme)])).toEqual([
      ['jesus', false],
      ['old-testament', true],
      ['acts', true],
    ])
    expect(ESCAPE_THEMES.filter((theme) => !isThemeLocked(theme)).map((theme) => theme.title)).toEqual([
      '신약 | 예수님의 공생애',
    ])

    // 난이도 상·중·하 구분이 실제 테마 분포에 모두 있다.
    expect(new Set(ESCAPE_THEMES.map((theme) => theme.difficulty))).toEqual(new Set(['하', '중', '상']))

    for (const theme of ESCAPE_THEMES) {
      expect(theme.rooms).toHaveLength(5)
      expect(theme.closingMessage.length).toBeGreaterThan(10)
      expect(theme.closingVerse).toMatch(/\(.+ \d+:\d+.*\)$/)
      expect(existsSync(asset(theme.cover)), `${theme.cover} cover should exist`).toBe(true)
      expect(theme.rooms.map((room) => room.index)).toEqual([0, 1, 2, 3, 4])
    }
  })

  it('keeps the five stage titles in order for every theme', () => {
    expect(getTheme('jesus').rooms.map((room) => room.title)).toEqual([
      '갈릴리 해변',
      '가나 혼인잔치',
      '들판의 식탁',
      '겟세마네의 밤',
      '새벽의 빈 무덤',
    ])
    expect(getTheme('old-testament').rooms.map((room) => room.title)).toEqual([
      '시내산과 장막',
      '애굽의 마지막 밤',
      '여리고 성문',
      '다윗의 동굴',
      '바벨론 창문',
    ])
    expect(getTheme('acts').rooms.map((room) => room.title)).toEqual([
      '마가의 다락방',
      '빌립보 감옥의 밤',
      '전도여행 지도',
      '아덴 아레오바고',
      '멜리데 섬과 로마',
    ])
  })

  it('ships 15 unique 800×600 scene images (4:3) under public/escape totaling under 2MB, with the new-year art removed', async () => {
    const files = new Set<string>()
    let totalBytes = 0
    for (const theme of ESCAPE_THEMES) {
      for (const room of theme.rooms) {
        expect(room.scene).toBe(`/escape/${room.id}.jpg`)
        expect(files.has(room.scene)).toBe(false)
        files.add(room.scene)
        const file = asset(room.scene)
        expect(existsSync(file), `${room.scene} should exist`).toBe(true)
        const buffer = readFileSync(file)
        totalBytes += buffer.byteLength
        expect(buffer.byteLength).toBeLessThan(200_000)
        const metadata = await sharp(buffer).metadata()
        expect(metadata).toMatchObject({ format: 'jpeg', width: 800, height: 600 })
        expect(room.sceneAlt.length).toBeGreaterThan(10)
      }
    }
    expect(files.size).toBe(15)
    expect(totalBytes).toBeLessThan(2_000_000)
    for (let i = 1; i <= 5; i += 1) {
      expect(existsSync(asset(`/escape/newyear-${i}.jpg`)), `newyear-${i}.jpg should be gone`).toBe(false)
    }
  })

  it('keeps every hotspot box inside the 0–100% scene, reference-valid and clickable', () => {
    for (const theme of ESCAPE_THEMES) {
      for (const room of theme.rooms) {
        expect(room.hotspots.length).toBeGreaterThanOrEqual(4)
        const ids = room.hotspots.map((spot) => spot.id)
        expect(new Set(ids).size).toBe(ids.length)

        for (const spot of room.hotspots) {
          expect(spot.x, `${room.id}.${spot.id} x`).toBeGreaterThanOrEqual(0)
          expect(spot.y, `${room.id}.${spot.id} y`).toBeGreaterThanOrEqual(0)
          expect(spot.w, `${room.id}.${spot.id} w`).toBeGreaterThanOrEqual(8)
          expect(spot.h, `${room.id}.${spot.id} h`).toBeGreaterThanOrEqual(10)
          expect(spot.x + spot.w, `${room.id}.${spot.id} right`).toBeLessThanOrEqual(100)
          expect(spot.y + spot.h, `${room.id}.${spot.id} bottom`).toBeLessThanOrEqual(100)
          expect(spot.label.length).toBeGreaterThan(1)
          if (spot.clueId) {
            expect(getClue(room, spot.clueId), `${room.id}.${spot.id} clue`).toBeDefined()
          } else {
            expect(spot.flavor?.length ?? 0, `${room.id}.${spot.id} flavor`).toBeGreaterThan(5)
          }
        }

        // 모든 단서는 씬 안에서 찾을 수 있어야 하고, 장식 핫스팟도 최소 1개 있어야 한다.
        const clueIds = room.clues.map((clue) => clue.id)
        expect(new Set(clueIds).size).toBe(clueIds.length)
        expect(getClueHotspots(room).map((spot) => spot.clueId)).toEqual(expect.arrayContaining(clueIds))
        expect(getClueHotspots(room)).toHaveLength(clueIds.length)
        expect(room.hotspots.some((spot) => !spot.clueId)).toBe(true)

        for (const clue of room.clues) {
          expect(clue.icon.length).toBeGreaterThan(0)
          expect(clue.label.length).toBeGreaterThan(1)
          expect(clue.detail.length).toBeGreaterThan(15)
          expect(clue.verse).toMatch(/.+ \d+:\d+/)
        }

        // 핫스팟 박스는 서로 크게 겹치지 않는다(겹침 면적 10% 미만).
        for (let i = 0; i < room.hotspots.length; i += 1) {
          for (let j = i + 1; j < room.hotspots.length; j += 1) {
            const a = room.hotspots[i]
            const b = room.hotspots[j]
            const overlapW = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
            const overlapH = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
            const smaller = Math.min(a.w * a.h, b.w * b.h)
            expect((overlapW * overlapH) / smaller, `${room.id}: ${a.id} vs ${b.id}`).toBeLessThan(0.1)
          }
        }
      }
    }
  })

  it('includes the recalibrated young-adult puzzle ladder — 안드레, 361, 5212, 137, 1203 and the major keyword locks', () => {
    expect(getRoom('jesus', 0)?.puzzle).toMatchObject({ kind: 'keyword', answers: ['안드레'] })
    expect(getRoom('jesus', 1)?.puzzle).toMatchObject({ kind: 'dial', digits: 3, code: '361' })
    expect(getRoom('jesus', 2)?.puzzle).toMatchObject({ kind: 'dial', digits: 4, code: '5212' })
    expect(getRoom('jesus', 3)?.puzzle).toMatchObject({
      kind: 'sequence',
      order: ['enter', 'pray1', 'sleep', 'rise'],
    })
    expect(getRoom('jesus', 4)?.puzzle).toMatchObject({ kind: 'keyword', answers: ['세마포', '세마포천'] })

    expect(getRoom('old-testament', 0)?.puzzle).toMatchObject({
      kind: 'sequence',
      order: ['altar', 'laver', 'holy', 'ark'],
    })
    expect(getRoom('old-testament', 1)?.puzzle).toMatchObject({
      kind: 'sequence',
      order: ['frogs', 'disease', 'hail', 'darkness'],
    })
    expect(getRoom('old-testament', 2)?.puzzle).toMatchObject({ kind: 'dial', digits: 3, code: '137' })
    expect(getRoom('old-testament', 3)?.puzzle).toMatchObject({ kind: 'keyword', answers: ['엔게디', '엔게디광야'] })
    const ot5 = getRoom('old-testament', 4)?.puzzle
    expect(ot5?.kind).toBe('choice')
    if (ot5?.kind === 'choice') {
      expect(ot5.answerId).toBe('a')
      expect(ot5.options).toHaveLength(4)
      expect(ot5.options.find((option) => option.id === ot5.answerId)?.label).toBe('30일 · 하루 3번 · 예루살렘')
      expect(ot5.options.map((option) => option.label)).toEqual([
        '40일 · 하루 3번 · 예루살렘',
        '30일 · 하루 3번 · 예루살렘',
        '30일 · 하루 2번 · 성전',
        '7일 · 하루 3번 · 예루살렘',
      ])
    }

    expect(getRoom('acts', 0)?.puzzle).toMatchObject({ kind: 'dial', digits: 4, code: '1203' })
    expect(getRoom('acts', 1)?.puzzle).toMatchObject({ kind: 'keyword', answers: ['루디아'] })
    expect(getRoom('acts', 2)?.puzzle).toMatchObject({
      kind: 'sequence',
      order: ['cyprus', 'pisidian', 'philippi', 'corinth', 'ephesus'],
    })
    expect(getRoom('acts', 3)?.puzzle).toMatchObject({ kind: 'keyword', answers: ['디오누시오'] })
    expect(getRoom('acts', 4)?.puzzle).toMatchObject({ kind: 'keyword', answers: ['유라굴로'] })

    const kinds = new Set(ESCAPE_THEMES.flatMap((theme) => theme.rooms.map((room) => room.puzzle.kind)))
    expect(kinds).toEqual(new Set(['dial', 'sequence', 'keyword', 'choice']))
    // 청년부 난이도 재설계 기준인 오픈 순서(하·중·상)는 그대로다.
    expect(ESCAPE_THEMES.map((theme) => theme.difficulty)).toEqual(['하', '중', '상'])
  })

  it('never prints the exact keyword answer or literal dial digits inside clue text, prompts, intros or alt text', () => {
    for (const theme of ESCAPE_THEMES) {
      for (const room of theme.rooms) {
        const puzzle = room.puzzle
        const visibleText = [
          room.intro,
          room.sceneAlt,
          puzzle.prompt,
          ...room.clues.flatMap((clue) => [clue.label, clue.detail]),
          ...room.hotspots.flatMap((spot) => [spot.label, spot.flavor ?? '']),
        ].join('\n')

        // 빈칸 채우기 식의 평이한 문제는 금지한다.
        expect(puzzle.prompt, room.id).not.toContain('__')

        if (puzzle.kind === 'keyword') {
          for (const answer of puzzle.answers) {
            expect(visibleText, `${room.id} leaks ${answer}`).not.toContain(answer)
          }
        }
        if (puzzle.kind === 'dial') {
          expect(visibleText, `${room.id} prints an Arabic digit`).not.toMatch(/\d/)
        }
      }
    }

    // 난이도별 대표 금지 표현 (평이한 주일학교 빈칸/직접 노출 방지).
    const jesus1 = getRoom('jesus', 0)!
    expect([jesus1.puzzle.prompt, ...jesus1.clues.map((clue) => clue.detail)].join(' ')).not.toContain('사람을 낚는')
    const jesus2 = getRoom('jesus', 1)!
    expect([jesus2.puzzle.prompt, ...jesus2.clues.map((clue) => clue.detail)].join(' ')).not.toMatch(/여섯|사흘|3|6/)
    const jesus3 = getRoom('jesus', 2)!
    expect([jesus3.puzzle.prompt, ...jesus3.clues.map((clue) => clue.detail)].join(' ')).not.toMatch(/다섯|열두|오천|5|2|12/)
    const ot3 = getRoom('old-testament', 2)!
    expect([ot3.puzzle.prompt, ...ot3.clues.map((clue) => clue.detail)].join(' ')).not.toMatch(/엿새|일곱|6|7|13/)
    const acts1 = getRoom('acts', 0)!
    expect([acts1.puzzle.prompt, ...acts1.clues.map((clue) => clue.detail)].join(' ')).not.toMatch(/120|삼시|세 번/)
  })

  it('shows 반짝임 힌트, 관리자 힌트 and the 3-step 힌트 card only for admins, and portals sheets/modals to document.body', () => {
    const room = getRoom('jesus', 0)!
    const baseProps = {
      room,
      collected: ['net'],
      hintLevel: 0,
      hintsUsed: 0,
      onHotspot: () => undefined,
      onRevealHint: () => undefined,
      onSolve: () => true,
    }
    const userHtml = renderToStaticMarkup(React.createElement(RoomPlay, { ...baseProps, isAdmin: false }))
    const adminHtml = renderToStaticMarkup(React.createElement(RoomPlay, { ...baseProps, isAdmin: true }))

    // 일반 사용자: 힌트 토글·힌트 카드·반짝임·관리자 배지가 전혀 보이지 않는다.
    expect(userHtml).not.toContain('반짝임 힌트')
    expect(userHtml).not.toContain('💡 힌트')
    expect(userHtml).not.toContain('data-reveal-hint')
    expect(userHtml).not.toContain('data-admin-hints')
    expect(userHtml).not.toContain('data-admin-badge')
    expect(userHtml).not.toContain('data-sparkle-toggle')
    expect(userHtml).not.toContain('✨')
    expect(userHtml).toContain('data-hotspot-state="found"')
    expect(userHtml).toContain('data-hotspot-state="clue"')

    // 관리자: 관리자 힌트 배지와 반짝임 힌트 토글, 3단계 힌트 카드가 보인다.
    expect(adminHtml).toContain('관리자 힌트')
    expect(adminHtml).toContain('반짝임 힌트 꺼짐')
    expect(adminHtml).toContain('data-sparkle-toggle')
    expect(adminHtml).toContain('data-admin-hints')
    expect(adminHtml).toContain('data-reveal-hint')
    expect(adminHtml).toContain('힌트 1단계 보기')

    // 포털 렌더 + z-index 상향으로 시트·모달이 탭바 위에 뜨도록 연결되어 있다.
    const roomClient = read('../src/app/escape/EscapeRoom.tsx')
    const css = read('../src/app/escape/escape.module.css')
    expect(roomClient).toContain("import { createPortal } from 'react-dom'")
    expect(roomClient).toContain('createPortal(children, document.body)')
    expect(roomClient).toMatch(/<Portal>\s*<ClueSheet/)
    expect(roomClient).toMatch(/<Portal>\s*<RoomClearModal/)
    expect(roomClient).toContain('useDialogFocusTrap')
    expect(roomClient).toContain('isAdmin = false')
    expect(roomClient).toContain('data-sheet-confirm')
    expect(css).toMatch(/\.modalScrim\s*\{[^}]*z-index:\s*120;/)
    expect(css).toMatch(/\.sheetScrim\s*\{[^}]*z-index:\s*120;/)
    expect(css).toMatch(/\.sheetScrim\s*\{[^}]*padding:\s*16px 14px calc\(24px \+ env\(safe-area-inset-bottom, 0px\)\);/)
    expect(css).toMatch(/\.sheetPanel\s*\{[^}]*max-height:\s*calc\(100dvh - 32px - env\(safe-area-inset-top, 0px\) - env\(safe-area-inset-bottom, 0px\)\);/)
    expect(css).toMatch(/\.modalPanel\s*\{[^}]*max-height:\s*calc\(100dvh - 36px - env\(safe-area-inset-top, 0px\) - env\(safe-area-inset-bottom, 0px\)\);/)
  })

  it('validates every puzzle answer shape, accepting correct answers and rejecting wrong ones', () => {
    for (const theme of ESCAPE_THEMES) {
      for (const room of theme.rooms) {
        const puzzle = room.puzzle
        const right = correctAnswer(room)
        const wrong = wrongAnswer(room)
        expect(isPuzzleSolved(room, right), `${room.id} correct`).toBe(true)
        expect(isPuzzleSolved(room, wrong), `${room.id} wrong`).toBe(false)

        if (puzzle.kind === 'dial') {
          expect(puzzle.code).toMatch(new RegExp(`^\\d{${puzzle.digits}}$`))
          expect(puzzle.wheelLabels).toHaveLength(puzzle.digits)
          expect(createDialValue(room)).toBe('0'.repeat(puzzle.digits))
          expect(isPuzzleSolved(room, '')).toBe(false)
          expect(isPuzzleSolved(room, `${puzzle.code}0`)).toBe(false)
        }
        if (puzzle.kind === 'sequence') {
          expect([...puzzle.displayOrder].sort()).toEqual(puzzle.items.map((item) => item.id).sort())
          expect([...puzzle.order].sort()).toEqual(puzzle.items.map((item) => item.id).sort())
          expect(isPuzzleSolved(room, puzzle.order.slice(0, -1))).toBe(false)
          expect(Array.isArray(right)).toBe(true)
        }
        if (puzzle.kind === 'keyword') {
          expect(puzzle.answers.length).toBeGreaterThan(0)
          expect(isPuzzleSolved(room, `  ${puzzle.answers[0]}! `)).toBe(true)
          expect(isPuzzleSolved(room, '')).toBe(false)
          expect(isPuzzleSolved(room, '   ')).toBe(false)
        }
        if (puzzle.kind === 'choice') {
          expect(puzzle.options.map((option) => option.id)).toContain(puzzle.answerId)
          expect(puzzle.options.length).toBe(4)
          expect(isPuzzleSolved(room, puzzle.answerId)).toBe(true)
          expect(isPuzzleSolved(room, 'z')).toBe(false)
        }
        // 배열 답을 문자열 퍼즐에 넘겨도 안전하게 false.
        if (puzzle.kind !== 'sequence') expect(isPuzzleSolved(room, ['a'])).toBe(false)
      }
    }

    expect(normalizeKeyword(' 구원! ')).toBe('구원')
    expect(normalizeKeyword('다시 살아나심')).toBe('다시살아나심')
    const jesus5 = getRoom('jesus', 4)
    expect(jesus5 && isPuzzleSolved(jesus5, '세마포')).toBe(true)
    expect(jesus5 && isPuzzleSolved(jesus5, ' 세마포! ')).toBe(true)
    expect(jesus5 && isPuzzleSolved(jesus5, '부활')).toBe(false)
  })

  it('provides three escalating hints per room and a cleared message/verse for every room', () => {
    for (const theme of ESCAPE_THEMES) {
      for (const room of theme.rooms) {
        const hints = getRoomHints(room)
        expect(hints).toHaveLength(ESCAPE_HINT_LEVELS)
        expect(new Set(hints).size).toBe(3)
        hints.forEach((hint) => expect(hint.length).toBeGreaterThan(5))
        expect(room.clearedMessage.length).toBeGreaterThan(10)
        expect(room.clearedVerse).toMatch(/\(.+ \d+:\d+.*\)$/)
        expect(room.scripture.length).toBeGreaterThan(3)
        expect(room.intro.length).toBeGreaterThan(10)
        expect(room.sceneAlt.length).toBeGreaterThan(10)
      }
    }
  })
})

describe('bible escape progress — localStorage persistence and pure state transitions', () => {
  it('starts empty and serializes/parses a round trip', () => {
    const empty = createProgress()
    expect(empty.themes).toEqual({})
    expect(parseProgress(null)).toEqual(empty)
    expect(parseProgress('not-json')).toEqual(empty)
    expect(parseProgress('{"themes":{"unknown":{"roomIndex":2}}}')).toEqual(empty)

    const collected = collectClue(createProgress(), 'jesus', 'jesus-1', 'net')
    const withHint = revealNextHint(collected, 'jesus', 'jesus-1').progress
    const elapsed = addElapsed(withHint, 'jesus', 42_000)
    const roundTrip = parseProgress(serializeProgress(elapsed))
    expect(roundTrip).toEqual(elapsed)
    expect(getThemeProgress(roundTrip, 'jesus')).toMatchObject({
      roomIndex: 0,
      hintsUsed: 1,
      elapsedMs: 42_000,
      collected: { 'jesus-1': ['net'] },
      hintLevels: { 'jesus-1': 1 },
    })
  })

  it('loads and saves through the storage interface and survives storage failures', () => {
    const storage = mockStorage()
    const progress = addElapsed(collectClue(createProgress(), 'acts', 'acts-1', 'wind'), 'acts', 5_000)
    expect(saveProgress(storage, progress)).toBe(true)
    expect(storage.map.has(ESCAPE_STORAGE_KEY)).toBe(true)
    expect(loadProgress(storage)).toEqual(progress)

    const broken = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    }
    expect(loadProgress(broken).themes).toEqual({})
    expect(saveProgress(broken, progress)).toBe(false)
    expect(loadProgress(null)).toEqual(createProgress())
    expect(saveProgress(undefined, progress)).toBe(false)
  })

  it('sanitizes corrupted storage entries and drops unknown clues/rooms', () => {
    const raw = JSON.stringify({
      version: 1,
      themes: {
        jesus: {
          roomIndex: 99,
          collected: { 'jesus-1': ['net', 'not-a-clue'], 'jesus-999': ['net'] },
          hintLevels: { 'jesus-1': 9 },
          hintsUsed: -3,
          elapsedMs: 'oops',
          clearedRooms: ['jesus-1', 'ghost'],
          completed: true,
          best: { elapsedMs: 1000, hintsUsed: 0, achievedAt: 5 },
        },
        nope: { roomIndex: 1 },
      },
    })
    const parsed = parseProgress(raw)
    expect(Object.keys(parsed.themes)).toEqual(['jesus'])
    const jesus = getThemeProgress(parsed, 'jesus')
    expect(jesus.roomIndex).toBe(4)
    expect(jesus.collected).toEqual({ 'jesus-1': ['net'] })
    expect(jesus.hintLevels).toEqual({ 'jesus-1': 3 })
    expect(jesus.hintsUsed).toBe(0)
    expect(jesus.elapsedMs).toBe(0)
    expect(jesus.clearedRooms).toEqual(['jesus-1'])
    expect(jesus.best).toEqual({ elapsedMs: 1000, hintsUsed: 0, achievedAt: 5 })
  })

  it('collects clues once, ignores unknown clues, and never mutates the input progress', () => {
    const start = createProgress()
    const once = collectClue(start, 'jesus', 'jesus-1', 'net')
    expect(start.themes.jesus).toBeUndefined()
    expect(getThemeProgress(once, 'jesus').collected['jesus-1']).toEqual(['net'])

    const twice = collectClue(once, 'jesus', 'jesus-1', 'net')
    expect(getThemeProgress(twice, 'jesus').collected['jesus-1']).toEqual(['net'])

    const ignored = collectClue(once, 'jesus', 'jesus-1', 'nope')
    expect(ignored).toBe(once)
    const ignoredRoom = collectClue(once, 'jesus', 'jesus-9', 'net')
    expect(ignoredRoom).toBe(once)

    const second = collectClue(once, 'jesus', 'jesus-1', 'boat')
    expect(getThemeProgress(second, 'jesus').collected['jesus-1']).toEqual(['net', 'boat'])
  })

  it('reveals three hint levels in order, counts usage, and stops after the third', () => {
    let progress = createProgress()
    const levels: number[] = []
    for (let i = 0; i < 4; i += 1) {
      const outcome = revealNextHint(progress, 'old-testament', 'ot-1')
      levels.push(outcome.level)
      if (i < 3) {
        expect(outcome.revealed).toBe(true)
        expect(outcome.hint).toBe(getRoom('old-testament', 0)?.hints[i])
      } else {
        expect(outcome.revealed).toBe(false)
        expect(outcome.hint).toBeNull()
        expect(outcome.progress).toBe(progress)
      }
      progress = outcome.progress
    }
    expect(levels).toEqual([1, 2, 3, 3])
    expect(getThemeProgress(progress, 'old-testament').hintsUsed).toBe(3)
    expect(getThemeProgress(progress, 'old-testament').hintLevels['ot-1']).toBe(3)

    const unknown = revealNextHint(progress, 'old-testament', 'ghost')
    expect(unknown.revealed).toBe(false)
  })

  it('accumulates only positive elapsed time', () => {
    const base = createProgress()
    expect(addElapsed(base, 'jesus', 0)).toBe(base)
    expect(addElapsed(base, 'jesus', -100)).toBe(base)
    expect(addElapsed(base, 'jesus', Number.NaN)).toBe(base)
    const timed = addElapsed(addElapsed(base, 'jesus', 1500), 'jesus', 2500)
    expect(getThemeProgress(timed, 'jesus').elapsedMs).toBe(4000)
  })

  it('completes a theme across its five rooms and records the first best as new', () => {
    const theme = getTheme('jesus')
    let progress = addElapsed(createProgress(), 'jesus', 8 * 60 * 1000)
    const first = completeRoom(progress, 'jesus', theme.rooms[0].id, 100)
    expect(first.themeCompleted).toBe(false)
    expect(first.newBest).toBe(false)
    progress = first.progress
    expect(getThemeProgress(progress, 'jesus').roomIndex).toBe(1)
    expect(isThemeInProgress(progress, 'jesus')).toBe(true)

    for (let index = 1; index < theme.rooms.length; index += 1) {
      const outcome = completeRoom(progress, 'jesus', theme.rooms[index].id, 100)
      progress = outcome.progress
      if (index < theme.rooms.length - 1) {
        expect(outcome.themeCompleted).toBe(false)
        expect(getThemeProgress(progress, 'jesus').roomIndex).toBe(index + 1)
      } else {
        expect(outcome.themeCompleted).toBe(true)
        expect(outcome.newBest).toBe(true)
        expect(outcome.result).toEqual({ elapsedMs: 480_000, hintsUsed: 0 })
      }
    }

    const done = getThemeProgress(progress, 'jesus')
    expect(done.completed).toBe(true)
    expect(done.roomIndex).toBe(4)
    expect(done.clearedRooms).toEqual(theme.rooms.map((room) => room.id))
    expect(done.lastResult).toEqual({ elapsedMs: 480_000, hintsUsed: 0 })
    expect(done.best).toEqual({ elapsedMs: 480_000, hintsUsed: 0, achievedAt: 100 })
    expect(isThemeInProgress(progress, 'jesus')).toBe(false)
  })

  it('keeps only a better best on later runs and resetTheme preserves the best record', () => {
    let progress = solvedThemeProgress('jesus')
    const firstBest = getThemeProgress(progress, 'jesus').best
    expect(firstBest?.elapsedMs).toBe(5 * 60 * 1000)

    // 다시 하기: 진행은 초기화, 최고 기록은 유지.
    progress = resetTheme(progress, 'jesus')
    const reset = getThemeProgress(progress, 'jesus')
    expect(reset.best).toEqual(firstBest)
    expect(reset.completed).toBe(false)
    expect(reset.roomIndex).toBe(0)
    expect(reset.clearedRooms).toEqual([])
    expect(reset.collected).toEqual({})
    expect(reset.hintLevels).toEqual({})
    expect(reset.hintsUsed).toBe(0)
    expect(reset.elapsedMs).toBe(0)
    expect(reset.lastResult).toBeNull()

    // 더 느린 두 번째 도전은 최고 기록을 갱신하지 않는다.
    let slower = addElapsed(resetTheme(createProgress(), 'jesus'), 'jesus', 9 * 60 * 1000)
    let lastOutcome: ReturnType<typeof completeRoom> | null = null
    for (const room of getTheme('jesus').rooms) {
      lastOutcome = completeRoom(slower, 'jesus', room.id, 200)
      slower = lastOutcome.progress
    }
    // 기존 best가 없는 새 진행이므로 이번에도 최고 기록으로 잡힌다.
    expect(lastOutcome?.newBest).toBe(true)

    // 기존 최고 기록(5분)이 있는 상태에서 느린 재도전은 갱신 실패.
    progress = resetTheme(progress, 'jesus')
    progress.themes.jesus = { ...(progress.themes.jesus as NonNullable<typeof progress.themes.jesus>), best: firstBest }
    let slower2 = addElapsed(progress, 'jesus', 9 * 60 * 1000)
    let slowerOutcome: ReturnType<typeof completeRoom> | null = null
    for (const room of getTheme('jesus').rooms) {
      slowerOutcome = completeRoom(slower2, 'jesus', room.id, 200)
      slower2 = slowerOutcome.progress
    }
    expect(slowerOutcome?.newBest).toBe(false)
    expect(getThemeProgress(slower2, 'jesus').best).toEqual(firstBest)
    expect(getThemeProgress(slower2, 'jesus').lastResult?.elapsedMs).toBe(9 * 60 * 1000)

    // 같은 시간이라도 힌트가 적으면 갱신된다.
    let tie = createProgress()
    tie.themes.jesus = {
      ...getThemeProgress(resetTheme(progress, 'jesus'), 'jesus'),
      best: { ...(firstBest as NonNullable<typeof firstBest>), hintsUsed: 2 },
    }
    tie = addElapsed(tie, 'jesus', 5 * 60 * 1000)
    let tieOutcome: ReturnType<typeof completeRoom> | null = null
    for (const room of getTheme('jesus').rooms) {
      tieOutcome = completeRoom(tie, 'jesus', room.id, 300)
      tie = tieOutcome.progress
    }
    expect(tieOutcome?.newBest).toBe(true)
    expect(getThemeProgress(tie, 'jesus').best).toEqual({ elapsedMs: 300_000, hintsUsed: 0, achievedAt: 300 })
  })

  it('is safe with unknown rooms and ignores negative elapsed', () => {
    const base = createProgress()
    const outcome = completeRoom(base, 'acts', 'ghost', 1)
    expect(outcome.themeCompleted).toBe(false)
    expect(outcome.newBest).toBe(false)
    expect(outcome.progress).toBe(base)
  })
})

describe('bible escape formatting, navigation and routes', () => {
  it('formats elapsed time and clock values', () => {
    expect(formatElapsed(0)).toBe('0초')
    expect(formatElapsed(8_000)).toBe('8초')
    expect(formatElapsed(5 * 60_000 + 9_000)).toBe('5분 9초')
    expect(formatElapsed(60 * 60_000 + 5 * 60_000)).toBe('1시간 5분')
    expect(formatClock(0)).toBe('0:00')
    expect(formatClock(62_000)).toBe('1:02')
    expect(formatClock(600_000)).toBe('10:00')
  })

  it('builds a share text with time, hint badge, subtitle and closing verse', () => {
    const theme = getTheme('jesus')
    const withHints = buildShareText(theme, { elapsedMs: 8 * 60_000 + 12_000, hintsUsed: 0 })
    expect(withHints).toContain('바이블 방탈출 — 신약 | 예수님의 공생애 (난이도 하)')
    expect(withHints).toContain('8분 12초 · 노힌트 ✨')
    expect(withHints).toContain('갈릴리에서 빈 무덤까지')
    expect(withHints).toContain(theme.closingVerse)
    expect(withHints).toContain('언블라인드 · 바이블 방탈출')

    const hinted = buildShareText(getTheme('acts'), { elapsedMs: 900_000, hintsUsed: 2 })
    expect(hinted).toContain('바이블 방탈출 — 신약 | 사도행전 (난이도 상)')
    expect(hinted).toContain('난이도 상')
    expect(hinted).toContain('힌트 2개')

    // 일반 사용자에게는 힌트 선택권이 없으므로 노힌트/힌트 문구를 넣지 않는다.
    const userShare = buildShareText(theme, { elapsedMs: 8 * 60_000 + 12_000, hintsUsed: 0 }, { showHints: false })
    expect(userShare).toContain('바이블 방탈출 — 신약 | 예수님의 공생애 (난이도 하)')
    expect(userShare).toContain('⏱ 8분 12초')
    expect(userShare).not.toContain('노힌트')
    expect(userShare).not.toContain('힌트')
    expect(userShare).toContain(theme.closingVerse)
  })

  it('chains only open themes (jesus → none while 구약·신약 | 사도행전 are locked) and validates theme ids', () => {
    expect(getNextTheme('jesus')).toBeNull()
    expect(getNextTheme('old-testament')).toBeNull()
    expect(getNextTheme('acts')).toBeNull()
    expect(isValidThemeId('new-year')).toBe(false)
    expect(isValidThemeId('jesus')).toBe(true)
    expect(isValidThemeId('old-testament')).toBe(true)
    expect(isValidThemeId('acts')).toBe(true)
    expect(isValidThemeId('bogus')).toBe(false)
    expect(() => getTheme('bogus' as EscapeThemeId)).toThrow()
  })

  it('wires the /escape lobby and /escape/[theme] room routes into AppShell with the home tab bar', () => {
    const lobbyPage = read('../src/app/escape/page.tsx')
    const roomPage = read('../src/app/escape/[theme]/page.tsx')
    const roomClient = read('../src/app/escape/EscapeRoom.tsx')
    const lobbyClient = read('../src/app/escape/EscapeLobby.tsx')
    const css = read('../src/app/escape/escape.module.css')

    // 로비와 방 모두 게스트에게 열려 있다 — 로그인으로 리다이렉트하는 requireBetaUser를 쓰지 않는다.
    expect(lobbyPage).toContain('await getOptionalBetaUser()')
    expect(lobbyPage).not.toContain('requireBetaUser')
    expect(lobbyPage).toContain('topTitle="바이블 방탈출"')
    expect(lobbyPage).toContain('topBackHref="/"')
    expect(lobbyPage).toContain('<BottomTabBar active="home" />')
    expect(lobbyPage).toContain('<EscapeLobby />')

    expect(roomPage).toContain('await getOptionalBetaUser()')
    expect(roomPage).not.toContain('requireBetaUser')
    expect(roomPage).toContain('isCurrentUserAdmin()')
    expect(roomPage).toContain('notFound()')
    expect(roomPage).toContain('isThemeLocked(themeData)')
    expect(roomPage).toContain('<EscapeLockedNotice theme={themeData} />')
    expect(roomPage).toContain('topTitle="바이블 방탈출"')
    expect(roomPage).toContain('topBackHref={backHref}')
    expect(roomPage).toContain('<BottomTabBar active="home" />')
    expect(roomPage).toContain('const isAdmin = session ? await isCurrentUserAdmin() : false')
    expect(roomPage).toContain('<EscapeRoom')
    expect(roomPage).toContain('themeId={themeData.id}')
    expect(roomPage).toContain('isAdmin={isAdmin}')
    expect(roomPage).toContain('fromChapel={fromChapel}')
    expect(roomPage).toContain('initialCharacter={initialCharacter}')

    // 포인트 앤 클릭: 씬 위의 % 핫스팟 버튼 + aria-label + 단서 인벤토리 + 퍼즐 + 관리자 전용 힌트 + 결과 복사.
    expect(roomClient).toContain('data-hotspot={spot.id}')
    expect(roomClient).toContain('aria-label={ariaLabel}')
    expect(roomClient).toContain('left: `${spot.x}%`')
    expect(roomClient).toContain('width: `${spot.w}%`')
    expect(roomClient).toContain('단서 인벤토리')
    expect(roomClient).toContain('잠긴 문')
    expect(roomClient).toContain('revealNextHint')
    expect(roomClient).toContain('buildShareText')
    expect(roomClient).toContain("navigator.clipboard.writeText")
    expect(roomClient).toContain("document.execCommand('copy')")
    expect(roomClient).toContain("typeof navigator.share === 'function'")
    expect(roomClient).toContain('{isAdmin && result.hintsUsed === 0 &&')
    expect(roomClient).toContain("{isAdmin && (\n                <div className={styles.statBox}>") 
    expect(roomClient).toContain('showHints: isAdmin')
    expect(roomClient).toContain('다음 난이도')
    expect(roomClient).toContain('다시 하기')
    expect(roomClient).toContain("localStorage")

    // 관리자 확인 헬퍼는 쿠키 또는 Supabase 관리자 역할로 판정하며 리다이렉트하지 않는다.
    const adminAuth = read('../src/lib/adminAuth.ts')
    expect(adminAuth).toContain('export async function isCurrentUserAdmin(): Promise<boolean>')
    expect(adminAuth).toContain("cookieStore.get('admin_session')?.value")
    expect(adminAuth).toContain('isAdminUser(user)')
    expect(adminAuth).not.toMatch(/isCurrentUserAdmin[\s\S]*redirect\(/)

    // 로비: 테마 카드, 난이도 칩, 예상 시간, 최고 기록/이어하기 표시와 실제 개수 기반 칩.
    expect(lobbyClient).toContain('ESCAPE_THEMES.map')
    expect(lobbyClient).toContain('난이도 {theme.difficulty}')
    expect(lobbyClient).toContain('theme.estimatedMinutes')
    expect(lobbyClient).toContain('최고 기록')
    expect(lobbyClient).toContain('이어하기')
    expect(lobbyClient).toContain('{themeCount}개 테마')
    expect(lobbyClient).toContain('{openRoomCount}개 방 오픈')
    expect(lobbyClient).toContain('{lockedThemeCount}개 준비 중')
    expect(lobbyClient).not.toContain('3개 테마')
    expect(lobbyClient).not.toContain('15개 방')
    expect(lobbyClient).not.toContain('송구영신')
    expect(lobbyClient).not.toContain('new-year')
    expect(lobbyPage).not.toContain('송구영신')

    // CSS: 4:3 씬, 반짝임 힌트 애니메이션, 모션 최소화, focus-visible, 탭 영역.
    expect(css).toMatch(/\.sceneFrame\s*\{[^}]*aspect-ratio:\s*4 \/ 3;/)
    expect(css).toMatch(/\.hotspot\s*\{[^}]*position:\s*absolute;/)
    expect(css).toContain('@media (prefers-reduced-motion: reduce)')
    expect(css).toMatch(/\.hotspot:focus-visible\s*\{[^}]*outline:/)
    expect(css).toMatch(/\.primaryButton:focus-visible[\s\S]*?outline:/)
  })
})

describe('테마 오픈 정책 — 잠금 가드와 송구영신 저장 데이터 호환', () => {
  it('locks 구약 and 신약 | 사도행전 while keeping 신약 | 예수님의 공생애 fully open', () => {
    expect(isThemeLocked(getTheme('jesus'))).toBe(false)
    expect(isThemeLocked(getTheme('old-testament'))).toBe(true)
    expect(isThemeLocked(getTheme('acts'))).toBe(true)

    // 오픈 테마만 방으로 들어올 수 있고, 잠긴 테마·제거된 테마·모르는 id는 열리지 않는다.
    expect(getOpenTheme('jesus')?.id).toBe('jesus')
    expect(getOpenTheme('old-testament')).toBeNull()
    expect(getOpenTheme('acts')).toBeNull()
    expect(getOpenTheme('new-year')).toBeNull()
    expect(getOpenTheme('bogus')).toBeNull()

    // 오픈 테마의 5개 방(jesus-1~5)과 정답·단서·힌트 로직은 그대로 살아 있다.
    const jesus = getTheme('jesus')
    expect(jesus.rooms.map((room) => room.id)).toEqual(['jesus-1', 'jesus-2', 'jesus-3', 'jesus-4', 'jesus-5'])
    expect(getRoom('jesus', 0)?.puzzle).toMatchObject({ kind: 'keyword', answers: ['안드레'] })
    expect(getRoom('jesus', 3)?.puzzle).toMatchObject({ kind: 'sequence', order: ['enter', 'pray1', 'sleep', 'rise'] })
    expect(getRoom('jesus', 4)?.puzzle).toMatchObject({ kind: 'keyword', answers: ['세마포', '세마포천'] })
  })

  it('blocks direct /escape/[theme] entry to locked themes at the route and again in the client', () => {
    const roomPage = read('../src/app/escape/[theme]/page.tsx')
    const roomClient = read('../src/app/escape/EscapeRoom.tsx')
    const lobby = read('../src/app/escape/EscapeLobby.tsx')

    // 라우트 가드: 잠금 테마는 EscapeRoom을 렌더하지 않고 안내 화면만 보여 준다.
    const guardStart = roomPage.indexOf('if (isThemeLocked(themeData))')
    const adminStart = roomPage.indexOf('const isAdmin')
    expect(guardStart).toBeGreaterThan(-1)
    expect(adminStart).toBeGreaterThan(guardStart)
    const lockedBranch = roomPage.slice(guardStart, adminStart)
    expect(lockedBranch).toContain('<EscapeLockedNotice theme={themeData} />')
    expect(lockedBranch).not.toContain('<EscapeRoom')

    // 클라이언트 이중 가드: EscapeRoom에 잠금 테마가 직접 들어와도 방을 열지 않는다.
    expect(roomClient).toContain('if (isThemeLocked(theme)) return <EscapeLockedNotice theme={theme} />')
    // 모르는 id·제거된 new-year id는 notFound()로 404 처리된다.
    expect(roomPage).toContain('if (!isValidThemeId(theme)) notFound()')

    // 로비: 잠긴 테마 카드는 링크가 아니라 준비 중 카드로 렌더한다.
    expect(lobby).toContain('if (isThemeLocked(theme)) return renderLockedThemeCard(theme, index)')
    const cardStart = lobby.indexOf('function renderLockedThemeCard')
    const countStart = lobby.indexOf('const themeCount')
    expect(cardStart).toBeGreaterThan(-1)
    expect(countStart).toBeGreaterThan(cardStart)
    const lockedCard = lobby.slice(cardStart, countStart)
    expect(lockedCard).toContain('data-theme-locked="true"')
    expect(lockedCard).toContain('aria-disabled="true"')
    expect(lockedCard).toContain('준비 중')
    expect(lockedCard).toContain('오픈 예정')
    expect(lockedCard).toContain('<LockGlyph')
    expect(lockedCard).not.toContain('<Link')
    expect(lockedCard).not.toContain('href=')
  })

  it('renders the locked notice without any room, clue or puzzle content', () => {
    const html = renderToStaticMarkup(React.createElement(EscapeLockedNotice, { theme: getTheme('old-testament') }))
    expect(html).toContain('data-escape-locked="old-testament"')
    expect(html).toContain('구약')
    expect(html).toContain('준비 중')
    expect(html).toContain('테마 목록으로 돌아가기')
    expect(html).toContain('href="/escape"')
    expect(html).not.toContain('단서 인벤토리')
    expect(html).not.toContain('잠긴 문')
    expect(html).not.toContain('시내산과 장막')

    const acts = renderToStaticMarkup(React.createElement(EscapeLockedNotice, { theme: getTheme('acts') }))
    expect(acts).toContain('data-escape-locked="acts"')
    expect(acts).toContain('신약 | 사도행전')
  })

  it('ignores legacy 송구영신(new-year) progress in localStorage without crashing and keeps other themes', () => {
    const legacyRaw = JSON.stringify({
      version: 1,
      themes: {
        'new-year': {
          roomIndex: 3,
          collected: { 'newyear-1': ['ebenezer'], 'newyear-2': ['rejoice'] },
          hintLevels: { 'newyear-1': 2 },
          hintsUsed: 2,
          elapsedMs: 120_000,
          clearedRooms: ['newyear-1', 'newyear-2'],
          completed: false,
          lastResult: null,
          best: { elapsedMs: 90_000, hintsUsed: 1, achievedAt: 5 },
        },
        jesus: {
          roomIndex: 1,
          collected: { 'jesus-1': ['net'] },
          hintLevels: {},
          hintsUsed: 0,
          elapsedMs: 30_000,
          clearedRooms: ['jesus-1'],
          completed: false,
          lastResult: null,
          best: null,
        },
      },
    })

    const parsed = parseProgress(legacyRaw)
    expect(Object.keys(parsed.themes)).toEqual(['jesus'])
    expect((parsed.themes as Record<string, unknown>)['new-year']).toBeUndefined()
    expect(getThemeProgress(parsed, 'jesus')).toMatchObject({ roomIndex: 1, clearedRooms: ['jesus-1'], elapsedMs: 30_000 })

    // 저장소에서 읽어도 크래시 없이 옛 테마만 조용히 버리고, 다음 저장에도 되살아나지 않는다.
    const storage = mockStorage()
    storage.setItem(ESCAPE_STORAGE_KEY, legacyRaw)
    const loaded = loadProgress(storage)
    expect(loaded).toEqual(parsed)
    expect(saveProgress(storage, loaded)).toBe(true)
    const resaved = JSON.parse(storage.map.get(ESCAPE_STORAGE_KEY) as string)
    expect(Object.keys(resaved.themes)).toEqual(['jesus'])
    expect(resaved.themes['new-year']).toBeUndefined()

    // 송구영신 데이터만 있던 사용자·망가진 옛 데이터도 빈 진행으로 안전하게 폴백한다.
    const onlyLegacy = mockStorage()
    onlyLegacy.setItem(
      ESCAPE_STORAGE_KEY,
      JSON.stringify({ version: 1, themes: { 'new-year': { roomIndex: 4, completed: true } } }),
    )
    expect(loadProgress(onlyLegacy)).toEqual(createProgress())
    expect(parseProgress(JSON.stringify({ version: 1, themes: { 'new-year': 'broken', jesus: null } }))).toEqual(createProgress())
    expect(() => parseProgress('{"themes":{"new-year":{"roomIndex":"oops"}}}')).not.toThrow()
  })

  it('keeps the removed 송구영신 theme out of every escape source file', () => {
    const files = [
      '../src/lib/bibleEscape.ts',
      '../src/app/escape/page.tsx',
      '../src/app/escape/[theme]/page.tsx',
      '../src/app/escape/EscapeLobby.tsx',
      '../src/app/escape/EscapeRoom.tsx',
      '../src/app/escape/EscapeLockedNotice.tsx',
      '../src/app/escape/escape.module.css',
    ]
    for (const file of files) {
      const source = read(file)
      expect(source, file).not.toContain('송구영신')
      expect(source, file).not.toContain('new-year')
      expect(source, file).not.toContain('newyear')
    }
  })
})
