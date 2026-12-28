import type { BibleEpisodeSite } from './bibleEpisodeState'

/** Editorial copy only. No direct quotation or invented first-person speech. */
export const story = {
  title: '사울을 믿어 준 사람',
  reference: '사도행전 9:26–30',
  introduction: '사울이 예루살렘에 왔을 때, 제자들은 그를 만나기 두려워했습니다. 무엇이 그들의 마음을 열었을까요?',
  setting: '여러 시대를 한 지도에 담은 상징 세계입니다. 바울과 마리아는 관찰자의 모습이며, 네 탐험 지점은 실제 사건의 위치를 뜻하지 않습니다.',
  ending: '바나바는 사울을 사도들에게 데려가 그의 이야기를 전했습니다. 사울은 예루살렘에서 제자들과 어울려 다녔습니다. 목숨을 위협받게 되자 동료들은 그를 가이사랴로 데려간 뒤 다소로 보냈습니다.',
  next: '다음 여정 · 바나바는 왜 다소에서 사울을 다시 찾았을까요? 사도행전 11:25–26',
}
export const records = {
  house: {
    motif: '닫힌 문', observation: '문 옆 등불은 어느 쪽에 있었나요? 집을 마주 보고 왼쪽부터 그림을 이으세요.',
    title: '제자들이 물러서다', reference: '사도행전 8:3 · 9:26',
    text: '사울은 한때 교회를 박해했습니다. 예루살렘의 제자들은 그가 제자가 되었다는 말을 믿지 못했고, 가까이하려는 그를 두려워했습니다.',
    clues: ['아치 창', '등불', '두 짝의 문'],
  },
  bethesda: {
    motif: '두 못을 잇는 길', observation: '두 수조 사이에 있던 길을 찾아보세요. 물결이 끊기지 않게 왼쪽부터 이으세요.',
    title: '바나바가 나서다', reference: '사도행전 9:27',
    text: '바나바는 사울을 사도들에게 데려갔습니다. 사울이 길에서 주님을 만난 일과 다메섹에서 예수님의 이름으로 담대하게 말한 일을 전했습니다.',
    clues: ['지붕 아래 길', '둥근 물결', '갈대가 핀 물가'],
  },
  temple: {
    motif: '함께 걷는 계단', observation: '계단 위에 입구가 몇 개였나요? 돌담과 계단이 끊기지 않게 왼쪽부터 이으세요.',
    title: '함께 길을 걷다', reference: '사도행전 9:28–29',
    text: '사울은 예루살렘에서 제자들과 함께 다니며 주님의 이름으로 담대하게 말했습니다. 그러나 논쟁 뒤에 그를 해치려는 사람들도 생겼습니다.',
    clues: ['낮은 돌계단', '위층 기둥', '나란한 입구'],
  },
} as const satisfies Record<BibleEpisodeSite, { motif: string; observation: string; title: string; reference: string; text: string; clues: readonly string[] }>

export const finalOrder: readonly BibleEpisodeSite[] = ['temple', 'house', 'bethesda']
