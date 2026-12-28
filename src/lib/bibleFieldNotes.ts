import type { BibleEpisodeSite } from './bibleEpisodeState'

// Coordinates describe the game's meshes, not the archaeological location.
type Point = readonly [number, number, number]
export type FieldView = { from: Point; to: Point }
type Study = { from: Point; details: readonly { at: Point; name: string; note: string }[] }

export const fieldNotes: Record<BibleEpisodeSite, Study> = {
  house: {
    from: [-12.7, 1.9, -6.8],
    details: [
      { at: [-13.93,1.92,-10.27], name: '작은 등불', note: '문을 비춘 등불이 보입니다. 낯선 방문자를 맞는 쪽에서 바라보세요.' },
      { at: [-13,1.22,-10.3], name: '닫힌 대문', note: '이 문은 두려움을 나타내는 비유입니다. 사울이 여기서 기다렸다는 기록은 없습니다.' },
      { at: [-10.78,2.07,-10.3], name: '둥근 창', note: '창 너머에 있는 사람들은 사울의 과거를 알고 있었습니다. 이제 문 밖의 시선으로 돌아가 보세요.' },
    ],
  },
  bethesda: {
    from: [-2.4, 5.6, -42],
    details: [
      { at: [4,.17,-43.5], name: '북쪽 수조', note: '왼쪽 물가와 맞은편 물가 사이를 보세요. 두 물을 가르는 곳이 있습니다.' },
      { at: [4,1.85,-42], name: '가운데 주랑', note: '두 수조 사이에 길이 이어집니다. 서로를 모르는 사람들 사이에는 누가 설 수 있을까요?' },
      { at: [4,.17,-40.5], name: '남쪽 수조', note: '반대편까지 시선을 옮겼습니다. 두 물가는 서로를 이어 준 사람을 기억하는 장치입니다.' },
    ],
  },
  temple: {
    from: [0,2.6,-13],
    details: [
      { at: [-2.25,.3,-16.6], name: '낮은 돌계단', note: '계단 아래에서 두 사람이 나란히 걸을 자리를 찾아보세요.' },
      { at: [0,1.9,-19.4], name: '나란한 입구', note: '하나의 계단에서 문이 둘로 갈립니다. 서로 다른 출발점도 같은 길로 이어질 수 있어요.' },
      { at: [2.35,4.5,-19.9], name: '위층 기둥', note: '기둥을 따라 시선을 옮겨 보세요. 이곳은 사울이 함께 다닌 도시를 상징합니다.' },
    ],
  },
}
