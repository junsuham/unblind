export type GolgothaPoint = { x: number; y: number; z: number }

// Fictional landscape composed for a walk, not a reconstruction of the historical route.
export const GOLGOTHA_PATH: readonly GolgothaPoint[] = [
  { x: 0, y: 0, z: 2 }, { x: 0, y: 0, z: -9 }, { x: -3, y: .4, z: -20 },
  { x: -6, y: 1.35, z: -29 }, { x: 1, y: 3.1, z: -37 }, { x: 8, y: 5.35, z: -48 },
  { x: 4, y: 7.4, z: -59 }, { x: -2, y: 8.45, z: -68 },
]

export const GOLGOTHA_STOPS = [
  { id: 'threshold', progress: 0, title: '길의 시작', reading: '요한복음 19:16–17', summary: '예수님은 십자가를 지고 성 밖으로 향하셨습니다. 이곳에서는 그 길을 따라 천천히 걸으며 묵상합니다.', reflection: '서두르지 않아도 됩니다. 중간에 멈추거나 마을로 돌아갈 수 있어요.' },
  { id: 'gate', progress: .14, title: '성문 앞', reading: '마가복음 15:15–20', summary: '마가는 재판 뒤 예수님이 채찍질과 조롱을 당하고 끌려 나가셨다고 전합니다. 성문을 나서는 길목에서 병사들이 말없이 앞을 가리킵니다.', reflection: '힘을 쥔 사람이 타인을 어떻게 대하는지 생각해 보세요.' },
  { id: 'street', progress: .225, title: '사람들 사이로', reading: '마가복음 15:16–20 · 누가복음 23:27', summary: '누군가는 비웃으며 손가락질하고, 누군가는 말없이 길을 비켜섭니다. 예수님을 슬퍼하며 뒤따르던 이들도 있었습니다.', reflection: '다른 이의 고통을 마주할 때, 나는 어떤 표정으로 서 있나요?' },
  { id: 'simon', progress: .46, title: '짐을 나눈 사람', reading: '누가복음 23:26', summary: '지나가던 구레네 사람 시몬이 십자가를 지고 예수님 뒤를 따랐습니다.', reflection: '오늘 내가 함께 들어줄 수 있는 짐은 무엇일까요?' },
  { id: 'climb', progress: .66, title: '돌길 오르막', reading: '요한복음 19:17', summary: '성벽이 멀어지고 바람이 부는 돌길이 이어집니다. 굽이마다 발걸음을 고르며 언덕으로 올라갑니다.', reflection: '이 장면의 지형과 인물 배치는 본문을 바탕으로 구성한 창작 연출입니다.' },
  { id: 'summit', progress: 1, title: '골고다 정상', reading: '요한복음 19:17–18', summary: '언덕에 도착했습니다. 여기서는 더 이상 걷지 않고, 빈 십자가 앞에서 잠시 멈춥니다.', reflection: '지금 마음에 남은 것을 조용히 기도로 올려 보세요.' },
] as const

const distances = GOLGOTHA_PATH.reduce<number[]>((result, point, index) => {
  if (index === 0) return [0]
  const a = GOLGOTHA_PATH[index - 1]
  result.push(result[index - 1] + Math.hypot(point.x - a.x, point.y - a.y, point.z - a.z))
  return result
}, [])
export const GOLGOTHA_LENGTH = distances[distances.length - 1]
export const GOLGOTHA_LATERAL_LIMIT = .94
export const GOLGOTHA_WALK_SPEED = 1.67

function limit(value: number, lower: number, upper: number) {
  return Number.isFinite(value) ? Math.max(lower, Math.min(upper, value)) : 0
}

function pointAt(progress: number): GolgothaPoint {
  const distance = limit(progress, 0, 1) * GOLGOTHA_LENGTH
  let edge = distances.findIndex(check => check >= distance)
  if (edge === -1) edge = GOLGOTHA_PATH.length - 1
  edge = Math.max(1, edge)
  const start = GOLGOTHA_PATH[edge - 1], end = GOLGOTHA_PATH[edge]
  const ratio = (distance - distances[edge - 1]) / (distances[edge] - distances[edge - 1])
  return { x: start.x + (end.x - start.x) * ratio, y: start.y + (end.y - start.y) * ratio, z: start.z + (end.z - start.z) * ratio }
}

export function sampleGolgothaPath(progress: number, lateral = 0): GolgothaPoint & { heading: number } {
  const fraction = limit(progress, 0, 1)
  const p = pointAt(fraction)
  const before = pointAt(fraction - .012), after = pointAt(fraction + .012)
  const dx = after.x - before.x, dz = after.z - before.z
  const run = Math.hypot(dx, dz) || 1
  const offset = limit(lateral, -GOLGOTHA_LATERAL_LIMIT, GOLGOTHA_LATERAL_LIMIT)
  return { ...p, x: p.x - dz / run * offset, z: p.z + dx / run * offset, heading: Math.atan2(dx, dz) }
}

export function stepGolgothaTrail(progress: number, direction: number, seconds: number, attended: ReadonlySet<number>) {
  const from = limit(progress, 0, 1)
  const pace = from >= .55 ? .82 : 1
  const distance = limit(direction, -1, 1) * limit(seconds, 0, .08) * GOLGOTHA_WALK_SPEED * pace
  const next = limit(from + distance / GOLGOTHA_LENGTH, 0, 1)
  const station = next > from ? GOLGOTHA_STOPS.findIndex((stop, index) => stop.progress > from && stop.progress <= next && !attended.has(index)) : -1
  return station < 0 ? { progress: next, station: null } : { progress: GOLGOTHA_STOPS[station].progress, station }
}
