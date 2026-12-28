export const worldChatReasons = {
  personal_info: '개인정보 노출·외부 연락 유도',
  attack: '괴롭힘·모욕·위협',
  sexual: '성적 불쾌감',
  cult: '이단·사이비 포교 의심',
  money: '금전 요구',
  self_harm: '자해·위험 발언',
  spam: '도배·광고',
  other: '기타',
} as const

export type WorldChatAction =
  | { action: 'report'; messageId: string; reason: keyof typeof worldChatReasons }
  | { action: 'block'; messageId: string }
  | { action: 'list' }
  | { action: 'unblock'; blockId: string }

export type WorldChatBlock = { blockId: string; nickname: string }
export type WorldChatSafety = (request: WorldChatAction) => Promise<{
  ok: true; duplicate?: boolean; blocks?: WorldChatBlock[]
}>
