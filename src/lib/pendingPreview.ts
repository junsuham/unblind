/**
 * Static, read-only preview cards for the `/pending` approval lobby.
 *
 * Every entry here is a hand-written fictional example. `/pending` never queries
 * `posts`, comments or prayer tables, so an unapproved account cannot see any
 * member content — regardless of how the board RLS is configured.
 */
export const PENDING_PREVIEW_BADGE = '샘플 · 읽기 전용'
export const PENDING_PREVIEW_DISCLAIMER = '예시 글 · 실제 사용자 글이 아니에요'

export type PendingPreviewPrayer = {
  readonly id: string
  readonly nickname: string
  readonly initial: string
  readonly when: string
  readonly title: string
  readonly body: string
  readonly prayerCount: number
  readonly commentCount: number
}

export const PENDING_PREVIEW_PRAYERS: readonly PendingPreviewPrayer[] = [
  {
    id: 'sample-journey',
    nickname: '순례자',
    initial: '순',
    when: '방금',
    title: '새 학기 진로 앞에서',
    body: '무엇을 붙잡고 살아야 할지 모르겠어요. 한 걸음씩 인도해 주세요.',
    prayerCount: 24,
    commentCount: 3,
  },
  {
    id: 'sample-family',
    nickname: '베드로F',
    initial: '베',
    when: '2시간 전',
    title: '가족의 회복을 위해',
    body: '오래 닫혀 있던 마음의 문이 조금씩 열리고 있어요. 감사와 기도를 함께 나눠 주세요.',
    prayerCount: 41,
    commentCount: 6,
  },
]
