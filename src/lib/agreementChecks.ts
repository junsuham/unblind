/**
 * The six community promises shown on `/onboarding`.
 * Titles and descriptions are the approved beta agreement copy — keep verbatim.
 */
export const AGREEMENT_CHECKS = [
  {
    id: 'privacy',
    title: '개인 특정 금지',
    description:
      '이름, 사역팀, 직책, 연락처, 구체적인 날짜와 장소처럼 누군가를 특정할 수 있는 정보를 적지 않겠습니다.',
    icon: 'person.crop.circle.badge.xmark',
  },
  {
    id: 'noAttack',
    title: '정죄와 공격 금지',
    description:
      '누군가를 정죄하거나 조롱하거나 공격하지 않고, 고민과 감정을 중심으로 나누겠습니다.',
    icon: 'heart.text.square',
  },
  {
    id: 'noCapture',
    title: '캡처와 외부 공유 금지',
    description:
      '이 공간의 글과 댓글을 캡처하거나 외부로 공유하지 않겠습니다.',
    icon: 'rectangle.on.rectangle.slash',
  },
  {
    id: 'noMisuse',
    title: '악용 금지',
    description:
      '이단/사이비 포교, 금전 요구, 성적 접근, 혐오 표현을 하지 않겠습니다.',
    icon: 'exclamationmark.shield',
  },
  {
    id: 'report',
    title: '위험한 내용 신고',
    description:
      '위험한 글이나 누군가를 해칠 수 있는 내용을 보면 신고하고 운영자의 조치에 협조하겠습니다.',
    icon: 'flag',
  },
  {
    id: 'anonymousLimit',
    title: '익명성 범위 이해',
    description:
      '다른 사용자에게는 익명이지만, 신고 처리와 안전한 운영을 위해 운영자가 최소한의 기록을 확인할 수 있음을 이해합니다.',
    icon: 'lock.shield',
  },
] as const

export type AgreementCheckId = (typeof AGREEMENT_CHECKS)[number]['id']
export type AgreementCheckState = Partial<Record<AgreementCheckId, boolean>>

export const AGREEMENT_CHECK_COUNT = AGREEMENT_CHECKS.length

/** Derived state: the "전체 동의" toggle is ON only while every promise is checked. */
export function isEveryAgreementChecked(state: AgreementCheckState): boolean {
  return AGREEMENT_CHECKS.every((item) => state[item.id] === true)
}

/**
 * Toggling "전체 동의" ON checks all six; toggling it OFF clears all six.
 * Unchecking any single item afterwards makes `isEveryAgreementChecked` false,
 * so the master toggle turns OFF automatically without extra state.
 */
export function toggleEveryAgreement(state: AgreementCheckState): AgreementCheckState {
  if (isEveryAgreementChecked(state)) {
    return {}
  }

  const allChecked: AgreementCheckState = {}

  for (const item of AGREEMENT_CHECKS) {
    allChecked[item.id] = true
  }

  return allChecked
}

export function toggleAgreementCheck(
  state: AgreementCheckState,
  id: AgreementCheckId,
): AgreementCheckState {
  return { ...state, [id]: !state[id] }
}
