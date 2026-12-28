import { findBibleAvatarPreset } from './pixelAvatar'
import { analyzeTextForSafety } from './moderation'

export type PrayerRoomPosition = {
  x: number
  y: number
  facing: 'left' | 'right'
  avatarId: string
  isPraying?: boolean
  /** Only chapel visitors have a depth. Village chat omits it to keep presence separate. */
  chapelZ?: number
}

export type PrayerRoomPeer = PrayerRoomPosition & { id: string; nickname: string }
export type PrayerRoomMessage = { id: string; nickname: string; text: string; sentAt: string; mine?: boolean }
export type PrayerRoomSnapshot = { peers: PrayerRoomPeer[]; messages: PrayerRoomMessage[]; chatSent: boolean }
export type PrayerRoomVersion = 1 | 2 | 3

export const prayerRoomMessageLimit = 160
export const prayerRoomMessageHint = '160자 이내로 써 주세요. 연락처·외부 연락 유도·링크·모욕이나 위협은 보낼 수 없어요.'
export const prayerRoomLiveVersion = 3
export const prayerRoomMaxY = 2240
export const prayerRoomChapelMaxZ = 360
export const prayerRoomBubbleDuration = 10_000

/** Both room RPC lists use the same unique, server-assigned profile nickname. */
export function latestPrayerRoomBubbles(messages: readonly PrayerRoomMessage[], now: number) {
  const bubbles = new Map<string, PrayerRoomMessage>()
  const stamps = new Map<string, number>()
  for (const message of messages) {
    const stamp = Date.parse(message.sentAt)
    if (!Number.isFinite(stamp) || stamp + prayerRoomBubbleDuration <= now || stamp > now + prayerRoomBubbleDuration) continue
    if ((stamps.get(message.nickname) ?? -Infinity) > stamp) continue
    stamps.set(message.nickname, stamp)
    bubbles.set(message.nickname, message)
  }
  return bubbles
}

export function parsePrayerRoomPosition(value: unknown, roomVersion: PrayerRoomVersion = prayerRoomLiveVersion): PrayerRoomPosition | null {
  if (!value || typeof value !== 'object') return null
  const { x, y, facing, avatarId, isPraying, chapelZ } = value as Record<string, unknown>
  const maxY = roomVersion === 1 ? 1120 : prayerRoomMaxY
  if (typeof x !== 'number' || !Number.isFinite(x) || x < 0 || x > 360
    || typeof y !== 'number' || !Number.isFinite(y) || y < 0 || y > maxY
    || (facing !== 'left' && facing !== 'right')
    || typeof avatarId !== 'string' || !findBibleAvatarPreset(avatarId)
    || (isPraying !== undefined && typeof isPraying !== 'boolean')
    || (chapelZ !== undefined && (roomVersion !== prayerRoomLiveVersion || typeof chapelZ !== 'number'
      || !Number.isFinite(chapelZ) || chapelZ < 0 || chapelZ > prayerRoomChapelMaxZ))) return null
  return {
    x: Math.round(x), y: Math.round(y), facing, avatarId,
    ...(typeof isPraying === 'boolean' ? { isPraying } : {}),
    ...(typeof chapelZ === 'number' ? { chapelZ: Math.round(chapelZ) } : {}),
  }
}

export function parsePrayerRoomVisitId(value: unknown): string | null {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
    ? value.toLowerCase()
    : null
}

export function parsePrayerRoomMessage(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.normalize('NFC').trim().replace(/\s+/gu, ' ')
  if (!text || [...text].length > prayerRoomMessageLimit
    || /[\p{Cc}\p{Cf}]/u.test(text)) return null
  // Shared with the route handler. Fold compatibility characters for detection
  // only; keep the displayed wording and don't treat distress alone as abuse.
  const normalized = text.normalize('NFKC')
  if (analyzeTextForSafety(normalized).blockingIssues.length) return null
  const compact = normalized.replace(/[\s\p{P}\p{S}]/gu, '')
  if (/(?:0|82)1[016789]\d{7,8}|카카오톡|카톡|오픈채팅|오픈톡|텔레그램|kakaotalk/iu.test(compact)
    || /(?:연락처|전화번호|폰번호|인스타(?:그램)?|디엠|DM|개인톡|아이디)(?:좀|로|으로|만)?(?:알려|보내|줄게|줘|주세요|주라|하자|해줘|해요|연락|추가)/iu.test(compact)
    || /@\s*[\w.]{2,}|(?:[a-z0-9-]+\s*\.\s*)+(?:com|net|org|kr|me|io|app|gg|ly)(?![a-z])/iu.test(normalized)) return null
  // Keep threats and directed insults distinct from distress/help requests.
  if (/(?:죽여버릴|죽여버린|죽여줄|패버린|패버릴|개새끼|병신새끼|씨발놈|씨발년|너같은쓰레기)/u.test(compact)
    || /(?:너는|너|넌|니가|다들|그냥)(?:좀|제발)?(?:꺼져|닥쳐|죽어라|죽어버려|자살해|병신)/u.test(compact)
    || /^(?:너는|너|넌|다들|그냥)?(?:제발|좀)?(?:죽어|죽어라|죽어버려|자살해|닥쳐|꺼져|꺼져라|병신)$/u.test(compact)) return null
  return text
}
