// North = -Z, east = +X. Positions are viewpoints, not archaeological coordinates.
export const JERUSALEM_SITES = [
  { id: 'siloam', name: '실로암 못', x: 0, z: 19.4, yaw: Math.PI, pitch: .49, distance: 7.8, ref: '요한복음 9:6–11', action: '못가에 머물기', story: '예수님의 말씀을 따라 이곳에 와서 씻은 사람이 눈을 뜨고 돌아갔어요. 북쪽 돌길은 성전으로 올라가는 길이에요.' },
  { id: 'temple', name: '성전 남쪽 계단', x: 0, z: -12.4, yaw: 0, pitch: .13, distance: 7.2, ref: '누가복음 2:41–49', action: '성전 바라보기', story: '유월절에 예루살렘에 올라온 예수님의 가족은 사흘 만에 성전에서 예수님을 찾았어요. 선생들 사이에서 듣기도 하고 묻기도 하셨어요.' },
  { id: 'bethesda', name: '베데스다 못', x: -2.8, z: -42, yaw: -Math.PI / 2, pitch: .52, distance: 8.4, ref: '요한복음 5:1–9', action: '다섯 주랑 살펴보기', story: '못 둘레의 네 주랑과 두 수조 사이의 주랑을 찾아보세요. 예수님은 이곳에서 서른여덟 해 동안 앓던 사람에게 다가가셨어요.' },
  { id: 'upper', name: '다락방', x: -9.2, z: 21.5, yaw: 0, pitch: .12, distance: 6.8, ref: '마가복음 14:12–26', action: '저녁 식탁 바라보기', story: '제자들이 준비한 위층 큰 방에서 예수님은 떡과 잔을 나누셨어요. 식사를 마친 일행은 찬송하며 감람산으로 향했어요.', conjecture: true },
  { id: 'garden', name: '겟세마네', x: 29.6, z: -12.1, yaw: -.16, pitch: .22, distance: 5.2, ref: '마가복음 14:32–42', action: '함께 기도하기', story: '기드론 골짜기를 건너 감람나무 사이에 머물러 보세요. 예수님은 제자들에게 깨어 있기를 부탁하시고 홀로 기도하셨어요.', conjecture: true },
  { id: 'golgotha', name: '골고다', x: -24.2, z: -17.25, yaw: -.35, pitch: .15, distance: 6.5, ref: '요한복음 19:17–20', action: '십자가 앞에 서기', story: '성 밖, 사람들이 오가던 길 가까이에 십자가가 세워졌습니다. 이 길의 끝에서 가까운 동산으로 갈 수 있어요.', conjecture: true },
  { id: 'tomb', name: '빈 무덤', x: -23.95, z: -26.85, yaw: -.17, pitch: .23, distance: 5.45, ref: '요한복음 19:41–42 · 20:1–10', action: '동산의 새벽 보기', story: '십자가가 세워졌던 곳 가까이에 동산과 새 무덤이 있었어요. 안식 후 첫날, 아직 어두울 때 막달라 마리아는 돌이 옮겨진 것을 보았어요.', conjecture: true },
  { id: 'olives', name: '감람산', x: 40.9, z: -17.3, yaw: 1.26, pitch: .23, distance: 6.2, ref: '마가복음 13:1–4', action: '예루살렘 내려다보기', story: '예수님과 제자들이 성전을 마주 보고 앉았던 산이에요. 골짜기 건너편의 높은 돌담 위로 성전 뜰이 보입니다.' },
  { id: 'house', name: '마가의 어머니 마리아의 집', x: -12.7, z: -8.2, yaw: 0, pitch: .19, distance: 5.1, ref: '사도행전 12:12–16', action: '기도 모임 살펴보기', story: '감옥에서 풀려난 베드로가 이 집 대문을 두드렸어요. 안에서는 많은 사람이 함께 기도하고 있었어요.', conjecture: true },
] as const
export type JerusalemSite = typeof JERUSALEM_SITES[number]
export const TOMB_VIEW = JERUSALEM_SITES[6]
export const JERUSALEM_WALLS = [
  { x: 14.45, z: -25.5, width: .96, depth: 28, height: 3.6 },
  { x: 14.45, z: 5.2, width: .96, depth: 23, height: 3.6 },
  { x: -10.7, z: -17.8, width: 7.4, depth: 1, height: 3.45 },
  { x: -17.5, z: -10.3, width: 1, depth: 8, height: 3.45 },
  { x: -17.5, z: 10, width: 1, depth: 21, height: 3.45 },
] as const
export const JERUSALEM_SOLIDS = [
  ...JERUSALEM_WALLS,
  { x: 0, z: 24, width: 8, depth: 6, height: 1.15 },
  { x: 6, z: -42, width: 11, depth: 7, height: 3.1 },
  { x: -23, z: -32.7, width: 9, depth: 5.7, height: 3.9 },
  { x: -22.6, z: -21.6, width: 6.4, depth: 4, height: 2 },
  { x: 30.2, z: -15.25, width: 3, depth: 1.8, height: .8 },
] as const

function slope(t: number) {
  const u = Math.min(1, Math.max(0, t))
  return u * u * (3 - 2 * u)
}

// Shared continuous height field for roads, feet, camera, touch rays and shadows.
export function jerusalemHeight(x: number, z: number) {
  const south = -1.25 * slope((z - 14) / 5.3) * (1 - slope((Math.abs(x) - 4) / 1.9))
  const kidron = -2.55 * slope((x - 15) / 6.9) + 2.95 * slope((x - 22) / 6)
  return south + kidron + 5.85 * slope((x - 32) / 9.6) + 1.2 * slope((-x - 18) / 4.8) * slope((-z - 10) / 7)
}

export function closestJerusalemSite(point: { x: number; z: number }) {
  return JERUSALEM_SITES.find(s => (point.x - s.x) ** 2 + (point.z - s.z) ** 2 <= 2.3 ** 2)
}
