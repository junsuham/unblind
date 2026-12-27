import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import sharp from 'sharp'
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
  getRoom,
  getRoomHints,
  getTheme,
  getThemeProgress,
  isPuzzleSolved,
  isThemeInProgress,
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
  { id: 'new-year', title: '송구영신 · 새해의 문', subtitle: '한 해를 감사로 마치고 새해를 새롭게 여는 밤', difficulty: '중', minutes: '10~12분' },
  { id: 'jesus', title: '예수님의 공생애', subtitle: '갈릴리에서 빈 무덤까지', difficulty: '하', minutes: '8~10분' },
  { id: 'old-testament', title: '구약', subtitle: '언약의 열쇠, 출애굽에서 포로기까지', difficulty: '중', minutes: '12~15분' },
  { id: 'acts', title: '사도행전', subtitle: '안디옥에서 로마까지', difficulty: '상', minutes: '15~20분' },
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

describe('bible escape room data — 4 themes × 5 rooms', () => {
  it('defines the four themes (with the seasonal 송구영신 theme first) with their exact titles, subtitles, difficulties and durations', () => {
    expect(ESCAPE_THEME_IDS).toEqual(['new-year', 'jesus', 'old-testament', 'acts'])
    expect(ESCAPE_THEMES.map((theme) => ({
      id: theme.id,
      title: theme.title,
      subtitle: theme.subtitle,
      difficulty: theme.difficulty,
      minutes: theme.estimatedMinutes,
    }))).toEqual(expectedShape)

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
    expect(getTheme('new-year').rooms.map((room) => room.title)).toEqual([
      '에벤에셀의 돌단',
      '감사의 등불과 방',
      '새 옷을 입는 거울의 방',
      '파수꾼의 새벽 망대',
      '새 아침의 문',
    ])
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

  it('ships 20 unique 800×600 scene images (4:3) under public/escape totaling under 2MB', async () => {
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
    expect(files.size).toBe(20)
    expect(totalBytes).toBeLessThan(2_000_000)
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

  it('includes the user-facing puzzle mechanics — dial 5212, three prayers, 6·7·7, 120, 276 and the 송구영신 theme', () => {
    const jesus3 = getRoom('jesus', 2)
    expect(jesus3?.puzzle).toMatchObject({ kind: 'dial', digits: 4, code: '5212' })
    const jesus4 = getRoom('jesus', 3)
    expect(jesus4?.puzzle.kind).toBe('sequence')
    if (jesus4?.puzzle.kind === 'sequence') expect(jesus4.puzzle.order).toEqual(['p1', 'p2', 'p3'])
    const ot3 = getRoom('old-testament', 2)
    expect(ot3?.puzzle).toMatchObject({ kind: 'dial', digits: 3, code: '677' })
    const acts1 = getRoom('acts', 0)
    expect(acts1?.puzzle).toMatchObject({ kind: 'dial', digits: 3, code: '120' })
    const acts5 = getRoom('acts', 4)
    expect(acts5?.puzzle).toMatchObject({ kind: 'dial', digits: 3, code: '276' })

    // 송구영신 · 새해의 문 — 5개 방이 네 가지 퍼즐 유형을 모두 사용한다.
    expect(getRoom('new-year', 0)?.puzzle).toMatchObject({ kind: 'dial', digits: 4, code: '2013' })
    expect(getRoom('new-year', 1)?.puzzle).toMatchObject({
      kind: 'sequence',
      order: ['rejoice', 'pray', 'thanks', 'voice'],
    })
    expect(getRoom('new-year', 2)?.puzzle).toMatchObject({ kind: 'keyword', answers: ['새것', '새것이되었도다', '보라새것이되었도다'] })
    expect(getRoom('new-year', 3)?.puzzle).toMatchObject({ kind: 'dial', digits: 3, code: '122' })
    expect(getRoom('new-year', 4)?.puzzle).toMatchObject({ kind: 'choice', answerId: 'a' })

    const kinds = new Set(ESCAPE_THEMES.flatMap((theme) => theme.rooms.map((room) => room.puzzle.kind)))
    expect(kinds).toEqual(new Set(['dial', 'sequence', 'keyword', 'choice']))
    const newYearKinds = new Set(getTheme('new-year').rooms.map((room) => room.puzzle.kind))
    expect(newYearKinds).toEqual(new Set(['dial', 'sequence', 'keyword', 'choice']))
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
    expect(jesus5 && isPuzzleSolved(jesus5, '부활')).toBe(true)
    expect(jesus5 && isPuzzleSolved(jesus5, '다시 살아나심')).toBe(true)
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
    expect(withHints).toContain('바이블 방탈출 — 예수님의 공생애 (난이도 하)')
    expect(withHints).toContain('8분 12초 · 노힌트 ✨')
    expect(withHints).toContain('갈릴리에서 빈 무덤까지')
    expect(withHints).toContain(theme.closingVerse)
    expect(withHints).toContain('언블라인드 · 바이블 방탈출')

    const hinted = buildShareText(getTheme('acts'), { elapsedMs: 900_000, hintsUsed: 2 })
    expect(hinted).toContain('난이도 상')
    expect(hinted).toContain('힌트 2개')
  })

  it('chains the theme order new-year → jesus → old-testament → acts → none and validates theme ids', () => {
    expect(getNextTheme('new-year')?.id).toBe('jesus')
    expect(getNextTheme('jesus')?.id).toBe('old-testament')
    expect(getNextTheme('old-testament')?.id).toBe('acts')
    expect(getNextTheme('acts')).toBeNull()
    expect(isValidThemeId('new-year')).toBe(true)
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

    expect(lobbyPage).toContain('await requireBetaUser()')
    expect(lobbyPage).toContain('topTitle="바이블 방탈출"')
    expect(lobbyPage).toContain('topBackHref="/"')
    expect(lobbyPage).toContain('<BottomTabBar active="home" />')
    expect(lobbyPage).toContain('<EscapeLobby />')

    expect(roomPage).toContain('await requireBetaUser()')
    expect(roomPage).toContain('notFound()')
    expect(roomPage).toContain('topTitle="바이블 방탈출"')
    expect(roomPage).toContain('topBackHref="/escape"')
    expect(roomPage).toContain('<BottomTabBar active="home" />')
    expect(roomPage).toContain('<EscapeRoom themeId={themeData.id} />')

    // 포인트 앤 클릭: 씬 위의 % 핫스팟 버튼 + aria-label + 단서 인벤토리 + 퍼즐 + 3단계 힌트 + 결과 복사.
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
    expect(roomClient).toContain('노힌트 클리어')
    expect(roomClient).toContain('다음 난이도')
    expect(roomClient).toContain('다시 하기')
    expect(roomClient).toContain("localStorage")

    // 로비: 테마 카드, 난이도 칩, 예상 시간, 최고 기록/이어하기 표시와 실제 개수 기반 칩.
    expect(lobbyClient).toContain('ESCAPE_THEMES.map')
    expect(lobbyClient).toContain('난이도 {theme.difficulty}')
    expect(lobbyClient).toContain('theme.estimatedMinutes')
    expect(lobbyClient).toContain('최고 기록')
    expect(lobbyClient).toContain('이어하기')
    expect(lobbyClient).toContain('{themeCount}개 테마')
    expect(lobbyClient).toContain('{roomCount}개 방')
    expect(lobbyClient).not.toContain('3개 테마')
    expect(lobbyClient).not.toContain('15개 방')

    // CSS: 4:3 씬, 반짝임 힌트 애니메이션, 모션 최소화, focus-visible, 탭 영역.
    expect(css).toMatch(/\.sceneFrame\s*\{[^}]*aspect-ratio:\s*4 \/ 3;/)
    expect(css).toMatch(/\.hotspot\s*\{[^}]*position:\s*absolute;/)
    expect(css).toContain('@media (prefers-reduced-motion: reduce)')
    expect(css).toMatch(/\.hotspot:focus-visible\s*\{[^}]*outline:/)
    expect(css).toMatch(/\.primaryButton:focus-visible[\s\S]*?outline:/)
  })
})

describe('송구영신 · 새해의 문 — young-adult (대학청년부) difficulty calibration', () => {
  const theme = getTheme('new-year')

  it('is positioned as a 중 (medium) seasonal theme with five rooms and a year-end → new-year arc', () => {
    expect(theme.difficulty).toBe('중')
    expect(theme.estimatedMinutes).toBe('10~12분')
    expect(theme.subtitle).toContain('한 해')
    expect(theme.subtitle).toContain('새해')
    expect(theme.closingVerse).toContain('보라 내가 만물을 새롭게 하노라')
    expect(theme.closingVerse).toMatch(/요한계시록 21:5/)

    const scriptures = theme.rooms.map((room) => room.scripture)
    expect(scriptures[0]).toContain('사무엘상 7')
    expect(scriptures[1]).toContain('데살로니가전서 5:16-18')
    expect(scriptures[2]).toContain('고린도후서 5:17')
    expect(scriptures[3]).toContain('시편 130:5-6')
    expect(scriptures[3]).toContain('이사야 60:1')
    expect(scriptures[4]).toContain('요한계시록 21:5')
    expect(scriptures[4]).toContain('예레미야 29:11')
  })

  it('never uses a spoon-fed fill-in-the-blank prompt or prints the lock answer in a clue', () => {
    for (const room of theme.rooms) {
      const puzzle = room.puzzle
      const allClueText = room.clues.map((clue) => `${clue.label} ${clue.detail}`).join(' ')
      // 빈칸 채우기 프롬프트(___ / ______)나 정답을 그대로 괄호로 알려 주는 문구가 없다.
      expect(puzzle.prompt, `${room.id} blank prompt`).not.toMatch(/_{2,}/)
      if (puzzle.kind === 'keyword') {
        for (const answer of puzzle.answers) {
          expect(puzzle.prompt, `${room.id} prompt leaks ${answer}`).not.toContain(answer)
          expect(allClueText, `${room.id} clues leak ${answer}`).not.toContain(answer)
        }
      }
      if (puzzle.kind === 'dial') {
        expect(allClueText, `${room.id} clues leak code`).not.toContain(puzzle.code)
        expect(puzzle.prompt, `${room.id} prompt leaks code`).not.toContain(puzzle.code)
      }
      if (puzzle.kind === 'choice') {
        // 정답 보기 문구가 단서에 통째로 적혀 있지 않다 — 두 단서를 합쳐야 완성된다.
        const correctLabel = puzzle.options.find((option) => option.id === puzzle.answerId)?.label ?? ''
        expect(allClueText).not.toContain(correctLabel)
      }
    }
  })

  it('room 1 — dial 2013 deduces 20 years, 1 lamb and 3 circuit cities from separate clues', () => {
    const room = getRoom('new-year', 0)
    expect(room?.title).toBe('에벤에셀의 돌단')
    expect(room?.puzzle).toMatchObject({ kind: 'dial', digits: 3 + 1, code: '2013' })
    const clues = Object.fromEntries((room?.clues ?? []).map((clue) => [clue.id, clue.detail]))
    expect(clues.ebenezer).toContain('이십 년')
    expect(clues.ebenezer).toContain('에벤에셀')
    expect(clues.offering).toContain('어린 양 하나')
    for (const city of ['벧엘', '길갈', '미스바']) expect(clues.circuit).toContain(city)
    // 라마는 '집'이라 순회 성읍에서 빠지는 현실적인 함정.
    expect(clues.circuit).toContain('라마')
    expect(clues.circuit).toContain('자기 집이 있는')
    expect(clues.water).toContain('종일 금식')
    expect(isPuzzleSolved(room!, '2013')).toBe(true)
    expect(isPuzzleSolved(room!, '2014')).toBe(false)
  })

  it('room 2 — sequence requires matching each clue to its verse order (16 → 17 → 18)', () => {
    const room = getRoom('new-year', 1)
    expect(room?.title).toBe('감사의 등불과 방')
    if (room?.puzzle.kind !== 'sequence') throw new Error('expected sequence')
    expect(room.puzzle.items.map((item) => item.label)).toEqual([
      '항상 기뻐하라',
      '쉬지 말고 기도하라',
      '범사에 감사하라',
      '이것이 그리스도 예수 안에서 너희를 향하신 하나님의 뜻이니라',
    ])
    expect(room.puzzle.order).toEqual(['rejoice', 'pray', 'thanks', 'voice'])
    expect(room.puzzle.displayOrder).not.toEqual(room.puzzle.order)
    // 각 단서가 가리키는 절(16·17·18)이 순서의 근거다.
    expect(room.clues.find((clue) => clue.id === 'rejoice')?.verse).toBe('데살로니가전서 5:16')
    expect(room.clues.find((clue) => clue.id === 'pray')?.verse).toBe('데살로니가전서 5:17')
    expect(room.clues.find((clue) => clue.id === 'thanks')?.verse).toBe('데살로니가전서 5:18')
    expect(room.clues.find((clue) => clue.id === 'load')?.verse).toBe('데살로니가전서 5:18')
    expect(room.scripture).toBe('데살로니가전서 5:16-18')
  })

  it('room 3 — keyword 새것 with 개역개정 고린도후서 5:17 wording kept out of clues', () => {
    const room = getRoom('new-year', 2)
    expect(room?.title).toBe('새 옷을 입는 거울의 방')
    expect(isPuzzleSolved(room!, '새것')).toBe(true)
    expect(isPuzzleSolved(room!, '새 것')).toBe(true)
    expect(isPuzzleSolved(room!, '새것이 되었도다')).toBe(true)
    expect(isPuzzleSolved(room!, '보라 새 것이 되었도다')).toBe(true)
    expect(isPuzzleSolved(room!, '피조물')).toBe(false)
    expect(room?.clearedVerse).toBe(
      '그런즉 누구든지 그리스도 안에 있으면 새로운 피조물이라 이전 것은 지나갔으니 보라 새 것이 되었도다 (고린도후서 5:17)',
    )
  })

  it('room 4 — dial 122: midnight is 12 and the quoted 시편 130:6 has 아침 exactly twice', () => {
    const room = getRoom('new-year', 3)
    expect(room?.title).toBe('파수꾼의 새벽 망대')
    expect(room?.puzzle).toMatchObject({ kind: 'dial', digits: 3, code: '122' })
    const hourglass = room?.clues.find((clue) => clue.id === 'hourglass')
    expect(hourglass?.verse).toBe('시편 130:6')
    const quotedVerse = hourglass?.detail.split('— 시편 130편 6절')[0] ?? ''
    expect(quotedVerse).toContain('파수꾼이 아침을 기다림보다')
    const morningCount = quotedVerse.split('아침').length - 1
    expect(morningCount).toBe(2)
    // 단서는 '아침'의 횟수(2)를 직접 적지 않고 세어 보라고만 안내한다.
    expect(hourglass?.detail).not.toContain('두 번')
    expect(hourglass?.detail).toContain('몇 번')
    const bell = room?.clues.find((clue) => clue.id === 'bell')
    expect(bell?.detail).toContain('밤 열두 시')
    expect(bell?.detail).toContain('자정')
  })

  it('room 5 — choice joins two clue halves of 예레미야 29:11 (개역개정) with a realistic old-wording red herring', () => {
    const room = getRoom('new-year', 4)
    expect(room?.title).toBe('새 아침의 문')
    if (room?.puzzle.kind !== 'choice') throw new Error('expected choice')
    expect(room.puzzle.options).toHaveLength(4)
    const correct = room.puzzle.options.find((option) => option.id === room.puzzle.answerId)
    expect(correct?.label).toBe('평안이요 재앙이 아니니라 너희에게 미래와 희망을 주는 것이니라')
    const scroll = room.clues.find((clue) => clue.id === 'scroll')?.detail ?? ''
    const dove = room.clues.find((clue) => clue.id === 'promise')?.detail ?? ''
    expect(scroll).toContain('평안이요 재앙이 아니니라')
    expect(scroll).not.toContain('미래와 희망')
    expect(dove).toContain('너희에게 미래와 희망을 주는 것이니라')
    expect(dove).not.toContain('평안이요')
    // 옛 개역한글 워딩을 기억하는 사람을 위한 현실적인 함정 보기.
    const oldWording = room.puzzle.options.find((option) => option.id === 'b')
    expect(oldWording?.label).toContain('소망을 주는 생각이니라')
    expect(oldWording?.label).not.toContain('미래와 희망')
    expect(isPuzzleSolved(room!, 'a')).toBe(true)
    expect(isPuzzleSolved(room!, 'b')).toBe(false)
  })

  it('shares the 계 21:5 closing promise in the theme closing verse and room 5', () => {
    const last = getRoom('new-year', 4)
    expect(theme.closingVerse).toContain('보라 내가 만물을 새롭게 하노라')
    expect(last?.clearedVerse).toContain('보라 내가 만물을 새롭게 하노라')
    expect(last?.clearedVerse).toMatch(/요한계시록 21:5\)$/)
  })
})
