import { describe, expect, it } from 'vitest'
import {
  MANITTO_MAKER_STORY_MAX_LENGTH,
  MANITTO_MAKER_STORY_MIN_LENGTH,
  buildAnonymousStoryCard,
  buildManittoMakerSubmissionStats,
  isManittoMakerCapacity,
  isManittoMakerCode,
  isManittoMakerName,
  isManittoMakerStoriesColumnMissing,
  isManittoMakerTitle,
  isManittoMakerToken,
  normalizeManittoMakerName,
  normalizeTwoTruthsInput,
  parseManittoMakerStory,
} from '../src/lib/manittoMakerShared'

const story = {
  truth1: '주일에 김밥을 직접 말아요',
  truth2: '고등학교 때 보컬 동아리였다',
  lie: '겁이 많아서 혼자 밤길을 못 걸어요',
}

describe('Manitto Maker room input', () => {
  it('accepts only the generated 12-character room-code format', () => {
    expect(isManittoMakerCode('Ab3_fG4-xyz0')).toBe(true)
    expect(isManittoMakerCode('Ab3_fG4-xyz')).toBe(false)
    expect(isManittoMakerCode('../my-secret')).toBe(false)
  })

  it('normalizes guest names but rejects control characters and oversized names', () => {
    expect(normalizeManittoMakerName('  홍길동   청년부  ')).toBe('홍길동 청년부')
    expect(isManittoMakerName('홍길동 청년부')).toBe(true)
    expect(isManittoMakerName('')).toBe(false)
    expect(isManittoMakerName('a'.repeat(25))).toBe(false)
    expect(isManittoMakerName('홍길동\u0000')).toBe(false)
  })

  it('bounds room titles and capacity', () => {
    expect(isManittoMakerTitle('청년부 마니또')).toBe(true)
    expect(isManittoMakerTitle('x')).toBe(false)
    expect(isManittoMakerTitle('청년부\u202E')).toBe(false)
    expect(isManittoMakerCapacity(3)).toBe(true)
    expect(isManittoMakerCapacity(50)).toBe(true)
    expect(isManittoMakerCapacity(2)).toBe(true)
    expect(isManittoMakerCapacity(1)).toBe(false)
    expect(isManittoMakerCapacity(51)).toBe(false)
    expect(isManittoMakerCapacity(3.5)).toBe(false)
  })

  it('requires a full base64url secret for invitations or private results', () => {
    expect(isManittoMakerToken('a_-'.repeat(14) + '9')).toBe(true)
    expect(isManittoMakerToken('a'.repeat(42))).toBe(false)
    expect(isManittoMakerToken('a'.repeat(42) + '/')).toBe(false)
    expect(isManittoMakerToken(null)).toBe(false)
  })
})

describe('진짜 진짜 가짜 story input', () => {
  it('trims, collapses whitespace and strips control characters from each sentence', () => {
    const result = normalizeTwoTruthsInput({
      truth1: '  주일에   김밥을\u0000 직접 말아요  ',
      truth2: '고등학교 때\t보컬 동아리였다',
      lie: '겁이 많아서 혼자 밤길을\u200B 못 걸어요',
    })
    expect(result).toEqual({
      ok: true,
      value: story,
    })
  })

  it('accepts the 2-character minimum and the 120-character maximum', () => {
    const min = normalizeTwoTruthsInput({ truth1: '가나', truth2: '다라', lie: '마바' })
    expect(min.ok).toBe(true)
    const max = normalizeTwoTruthsInput({
      truth1: '가'.repeat(MANITTO_MAKER_STORY_MAX_LENGTH),
      truth2: '나'.repeat(MANITTO_MAKER_STORY_MAX_LENGTH),
      lie: '다'.repeat(MANITTO_MAKER_STORY_MAX_LENGTH),
    })
    expect(max.ok).toBe(true)
  })

  it('rejects missing values, non-strings, and sentences outside 2~120 characters', () => {
    expect(normalizeTwoTruthsInput(null)).toEqual({ ok: false, error: '진짜 이야기 2개와 가짜 이야기 1개를 모두 입력해 주세요.' })
    expect(normalizeTwoTruthsInput({ ...story, truth1: 123 })).toEqual({ ok: false, error: '진짜 이야기 1을 입력해 주세요.' })
    expect(normalizeTwoTruthsInput({ ...story, lie: undefined })).toEqual({ ok: false, error: '가짜 이야기 1을 입력해 주세요.' })
    expect(normalizeTwoTruthsInput({ ...story, truth2: null })).toEqual({ ok: false, error: '진짜 이야기 2를 입력해 주세요.' })
    expect(normalizeTwoTruthsInput({ ...story, truth1: '   ' })).toEqual({
      ok: false,
      error: `진짜 이야기 1은 ${MANITTO_MAKER_STORY_MIN_LENGTH}~${MANITTO_MAKER_STORY_MAX_LENGTH}자로 입력해 주세요.`,
    })
    expect(normalizeTwoTruthsInput({ ...story, truth2: '이' })).toEqual({
      ok: false,
      error: `진짜 이야기 2는 ${MANITTO_MAKER_STORY_MIN_LENGTH}~${MANITTO_MAKER_STORY_MAX_LENGTH}자로 입력해 주세요.`,
    })
    expect(normalizeTwoTruthsInput({ ...story, lie: '가'.repeat(MANITTO_MAKER_STORY_MAX_LENGTH + 1) }).ok).toBe(false)
  })

  it('rejects identical sentences so the lie is never the same as a truth', () => {
    const duplicateMessage = '세 이야기는 서로 다른 내용이어야 해요. 진짜 이야기 2개와 가짜 이야기 1개를 각각 다르게 써 주세요.'
    expect(normalizeTwoTruthsInput({ truth1: '같은 이야기', truth2: '같은 이야기', lie: '다른 이야기' })).toEqual({ ok: false, error: duplicateMessage })
    expect(normalizeTwoTruthsInput({ truth1: '같은 이야기', truth2: '다른 이야기', lie: '  같은   이야기 ' })).toEqual({ ok: false, error: duplicateMessage })
    expect(normalizeTwoTruthsInput({ truth1: '가나', truth2: '다라', lie: '가나' })).toEqual({ ok: false, error: duplicateMessage })
  })

  it('reads only complete stored stories and keeps their update time', () => {
    expect(parseManittoMakerStory({ ...story, updatedAt: '2026-12-27T05:00:00.000Z' })).toEqual({
      ...story,
      updatedAt: '2026-12-27T05:00:00.000Z',
    })
    expect(parseManittoMakerStory({ ...story, extra: 'ignored' })).toEqual(story)
    expect(parseManittoMakerStory(null)).toBeNull()
    expect(parseManittoMakerStory({})).toBeNull()
    expect(parseManittoMakerStory({ truth1: '하나', truth2: '둘' })).toBeNull()
    expect(parseManittoMakerStory({ truth1: '', truth2: '둘', lie: '셋' })).toBeNull()
    expect(parseManittoMakerStory('문자열')).toBeNull()
    expect(parseManittoMakerStory([story])).toBeNull()
  })
})

describe('anonymous story card', () => {
  const roomId = '00000000-0000-4000-8000-000000000003'
  const authorId = '00000000-0000-4000-8000-000000000004'

  it('returns the same shuffled order for the same room and author', () => {
    const first = buildAnonymousStoryCard(authorId, roomId, story)
    const second = buildAnonymousStoryCard(authorId, roomId, { ...story })
    expect(first).toEqual(second)
    expect(first.statements).toHaveLength(3)
  })

  it('only ever exposes three statements and never the truth/lie keys', () => {
    const card = buildAnonymousStoryCard(authorId, roomId, story)
    expect(Object.keys(card)).toEqual(['statements'])
    expect(card.statements).toHaveLength(3)
    expect([...card.statements].sort()).toEqual([story.truth1, story.truth2, story.lie].sort())
    const serialized = JSON.stringify(card)
    for (const forbidden of ['truth1', 'truth2', '"lie"', 'isLie', 'lieIndex', 'authorId', authorId, roomId]) {
      expect(serialized).not.toContain(forbidden)
    }
    expect(Object.keys(card)).not.toContain('isLie')
  })

  it('deterministically mixes truth and lie positions across authors and rooms', () => {
    const orders = new Set<string>()
    const liePositions = new Set<number>()
    for (let index = 0; index < 180; index += 1) {
      const card = buildAnonymousStoryCard(`author-${index}`, roomId, story)
      const order = card.statements.map((statement) => Object.values(story).indexOf(statement)).join('')
      orders.add(order)
      liePositions.add(card.statements.indexOf(story.lie))
    }
    expect([...orders].sort()).toEqual(['012', '021', '102', '120', '201', '210'])
    expect([...liePositions].sort()).toEqual([0, 1, 2])

    // A different room produces a different key for the same author.
    const differentRoom = buildAnonymousStoryCard(authorId, '00000000-0000-4000-8000-000000000009', story)
    expect(differentRoom.statements).toHaveLength(3)
    let differs = differentRoom.statements.join('|') !== buildAnonymousStoryCard(authorId, roomId, story).statements.join('|')
    for (let index = 0; !differs && index < 40; index += 1) {
      const a = buildAnonymousStoryCard(`author-${index}`, roomId, story).statements.join('|')
      const b = buildAnonymousStoryCard(`author-${index}`, '00000000-0000-4000-8000-000000000009', story).statements.join('|')
      if (a !== b) differs = true
    }
    expect(differs).toBe(true)
  })
})

describe('submission stats and missing-column fallback', () => {
  it('counts only complete stories and reports a rounded percentage', () => {
    expect(buildManittoMakerSubmissionStats([
      { two_truths_one_lie: { ...story, updatedAt: '2026-12-27T05:00:00.000Z' } },
      { two_truths_one_lie: null },
      { two_truths_one_lie: { truth1: '하나' } },
      {},
    ], true)).toEqual({ participantCount: 4, submittedCount: 1, percent: 25 })

    expect(buildManittoMakerSubmissionStats([
      { two_truths_one_lie: story },
      { two_truths_one_lie: null },
      {},
    ], true)).toEqual({ participantCount: 3, submittedCount: 1, percent: 33 })

    expect(buildManittoMakerSubmissionStats([{ two_truths_one_lie: story }], true)).toEqual({
      participantCount: 1,
      submittedCount: 1,
      percent: 100,
    })
  })

  it('reports zero submissions when the story column is unavailable or nobody joined', () => {
    expect(buildManittoMakerSubmissionStats([{ two_truths_one_lie: story }], false)).toEqual({
      participantCount: 1,
      submittedCount: 0,
      percent: 0,
    })
    expect(buildManittoMakerSubmissionStats([], true)).toEqual({ participantCount: 0, submittedCount: 0, percent: 0 })
  })

  it('recognizes PostgREST missing-column errors for the optional story column', () => {
    expect(isManittoMakerStoriesColumnMissing(null)).toBe(false)
    expect(isManittoMakerStoriesColumnMissing({ code: '42703', message: 'column manitto_maker_participants.two_truths_one_lie does not exist' })).toBe(true)
    expect(isManittoMakerStoriesColumnMissing({ code: 'PGRST204', message: "Could not find the 'two_truths_one_lie' column of 'manitto_maker_participants' in the schema cache" })).toBe(true)
    expect(isManittoMakerStoriesColumnMissing({ message: 'column two_truths_one_lie does not exist' })).toBe(true)
    expect(isManittoMakerStoriesColumnMissing({ code: '23505', message: 'duplicate key value' })).toBe(false)
    expect(isManittoMakerStoriesColumnMissing({ code: '500', message: 'database unavailable' })).toBe(false)
  })
})
