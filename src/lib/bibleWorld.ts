export const BIBLE_WORLD_NAME = '바이블 월드'
export const BIBLE_WORLD_SCENE_REVISION = 'jerusalem-1-04-avatar-look'
export const BIBLE_WORLD_ENTRY_MIN_MS = 950
export const BIBLE_WORLD_LOAD_LIMIT_MS = 10_000
/** Display name for guests who walk in without signing in. */
export const BIBLE_WORLD_GUEST_NAME = '나그네'

export const BIBLE_WORLD_CHARACTERS = [
  { id: 'paul', name: '바울', portrait: `/bible-world/art-v1/paul-preview.webp?v=${BIBLE_WORLD_SCENE_REVISION}` },
  { id: 'mary', name: '마리아', portrait: `/bible-world/art-v1/mary-preview.webp?v=${BIBLE_WORLD_SCENE_REVISION}` },
] as const

export type BibleWorldCharacter = typeof BIBLE_WORLD_CHARACTERS[number]['id']

export function parseBibleWorldCharacter(value: unknown): BibleWorldCharacter | null {
  return value === 'paul' || value === 'mary' ? value : null
}

/** The selection lives only in this visit's world URLs, never in home avatar storage. */
export function bibleWorldCharacterHref(character: BibleWorldCharacter, room: 'village' | 'chapel' | 'golgotha' | 'return' | 'tomb' = 'village') {
  const route = room === 'chapel' ? '/pray/chapel' : room === 'golgotha' ? '/pray/golgotha' : '/pray'
  return `${route}?character=${character}${room === 'return' ? '&from=chapel' : room === 'tomb' ? '&from=tomb' : ''}`
}
