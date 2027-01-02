/**
 * 바이블 방탈출 3D — 신약 | 예수님의 공생애 5개 방 전부:
 * jesus-1(갈릴리 해변) · jesus-2(가나 혼인잔치) · jesus-3(들판의 식탁) ·
 * jesus-4(겟세마네의 밤) · jesus-5(새벽의 빈 무덤).
 *
 * 전용 씬 설정과 순수 이동/충돌/근접 판정/문·빛 전환/몰입형 경로·도착 베일 로직.
 * React·Three.js에 의존하지 않는 순수 모듈이라 단위 테스트에서 그대로 검증한다.
 * 단서·정답·힌트·진행 상태는 bibleEscape.ts를 그대로 재사용하고, 여기서는
 * 각 방의 실제 EscapeHotspot.id를 3D 월드 좌표(앵커)에 1:1로 대응시킨다.
 *
 * 방탈출 플레이 화면은 항상 3D 전용이다 — 3D|2D 토글과 캐릭터 선택창은 없앴고,
 * 캐릭터는 바이블 월드(/pray → /pray/chapel?character=…)에서 고른 값을 URL 쿼리와
 * localStorage로 이어받는다. 2D는 WebGL을 그릴 수 없을 때의 내부 안전 폴백일 뿐이다.
 */

import { bibleWorldCharacterHref, parseBibleWorldCharacter, type BibleWorldCharacter } from '@/lib/bibleWorld'

export type Escape3DViewMode = '3d' | '2d'
export type Escape3DRoomId = 'jesus-1' | 'jesus-2' | 'jesus-3' | 'jesus-4' | 'jesus-5'
export type Escape3DSceneKind = 'galilee' | 'cana' | 'field' | 'gethsemane' | 'tomb'

/** 로비 카드의 3D 배지가 테마 전체를 가리킬 때 보여 주는 문구. */
export const ESCAPE_3D_ALL_ROOMS_LABEL = '전체'
/** 몰입형 3D 플레이 경로 접두사 — /escape/<theme> (로비 /escape 는 앱 셸을 유지한다). */
export const ESCAPE_IMMERSIVE_PATH_PREFIX = '/escape/'
/** 회당 두루마리에서 넘어올 때 금빛 전환 베일을 도착 페이지 첫 프레임까지 잇는 세션 플래그. */
export const ESCAPE_ARRIVAL_VEIL_SESSION_KEY = 'unblind-escape-arrival-veil-v1'
export const ESCAPE_ARRIVAL_VEIL_GOLDEN = 'golden'
/** 방탈출 3D 전용 캐릭터 저장 키 — 바이블 월드(URL 캐릭터)에서 이어받은 값을 담아 둔다. */
export const ESCAPE_3D_CHARACTER_STORAGE_KEY = 'unblind-escape-3d-character'
export const ESCAPE_3D_DEFAULT_CHARACTER: BibleWorldCharacter = 'paul'
/** URL 쿼리에서 캐릭터를 찾는 키 — character → avatar → preset 순서. */
export const ESCAPE_3D_CHARACTER_QUERY_KEYS = ['character', 'avatar', 'preset'] as const
/** jerusalem.ts의 closestJerusalemSite와 같은 반경(m). */
export const ESCAPE_3D_INTERACT_RADIUS = 2.3
export const ESCAPE_3D_WALK_SPEED = 2.5
export const ESCAPE_3D_PLAYER_RADIUS = 0.3
export const ESCAPE_3D_DOOR_DURATION_MS = 1800
export const ESCAPE_3D_DEFAULT_AVATAR_PRESET = 'paul'

export type Escape3DPoint = { x: number; z: number }

export type Escape3DCollider = { x: number; z: number; radius: number }

export type Escape3DAnchor = {
  /** EscapeHotspot.id 와 1:1. */
  hotspotId: string
  /** 월드 좌표 — 태그를 투영하고, 탭 판정 구체의 중심이 되는 시각적 위치. */
  x: number
  y: number
  z: number
  /** 2.3m 근접 반경을 재는 바닥 지점. 생략하면 앵커의 x/z. */
  interactX: number
  interactZ: number
  /** 탭(Raycaster) 판정 구체의 반지름. */
  hitRadius: number
  /** 근접했을 때 항상 태그를 함께 보여 줄 앵커(무덤의 세마포·머리 수건). */
  featured?: boolean
  /** 하늘의 달·해 — 걸어가 닿지 않아도 탭으로 살펴볼 수 있다. */
  sky?: boolean
}

export type Escape3DSceneConfig = {
  id: Escape3DRoomId
  kind: Escape3DSceneKind
  spawn: { x: number; z: number; heading: number }
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
  colliders: readonly Escape3DCollider[]
  anchors: readonly Escape3DAnchor[]
  /** 겟세마네의 2.3m 황금 근접 링 표시 여부(무덤은 링 없이 태그만). */
  showProximityRing: boolean
}

const GALILEE_ANCHORS: readonly Escape3DAnchor[] = [
  // 그물 더미 — 해변 왼쪽 모래 위에 쌓인 찢어진 그물.
  { hotspotId: 'net', x: -2.55, y: 0.62, z: 1.35, interactX: -2.3, interactZ: 1.4, hitRadius: 1.05 },
  // 나무배 — 물가에 닿아 있는 작은 갈릴리 목선.
  { hotspotId: 'boat', x: 3.0, y: 0.98, z: -1.2, interactX: 2.25, interactZ: -0.35, hitRadius: 1.4 },
  // 노 두 개 — 배 곁 모래 위에 나란히 누운 나무 노.
  { hotspotId: 'oars', x: 0.78, y: 0.24, z: -0.45, interactX: 0.78, interactZ: -0.45, hitRadius: 0.9 },
  // 새벽 등불 — 오른쪽 바위 위에 놓인 1세기 토기 등잔.
  { hotspotId: 'lantern', x: 3.4, y: 0.95, z: 1.95, interactX: 3.1, interactZ: 1.95, hitRadius: 0.85 },
  // 떠오르는 해 — 호수 수평선 위 아침 해. 물가에 다가서거나 하늘을 탭해 살펴본다.
  { hotspotId: 'sun', x: 1.6, y: 7.45, z: -26, interactX: 0.25, interactZ: -2.3, hitRadius: 3.4, sky: true },
]

const GETHSEMANE_ANCHORS: readonly Escape3DAnchor[] = [
  // 감람나무 — 길 왼쪽 큰 감람나무 줄기.
  { hotspotId: 'olive', x: -2.75, y: 1.72, z: 2.72, interactX: -2.35, interactZ: 3.05, hitRadius: 1.15 },
  // 돌 위의 등불 — 기도하신 바위 위의 1세기 토기 등잔.
  { hotspotId: 'lantern', x: -0.25, y: 1.16, z: 1.15, interactX: -0.25, interactZ: 1.2, hitRadius: 0.85 },
  // 평평한 바위 — 등잔이 놓인 바위의 왼쪽 면(장식).
  { hotspotId: 'rock', x: -0.86, y: 0.58, z: 1.32, interactX: -0.95, interactZ: 1.55, hitRadius: 0.8 },
  // 잠든 제자들 — 오른쪽 바위 곁에 모여 잠든 세 제자.
  { hotspotId: 'disciples', x: 2.35, y: 0.98, z: -0.2, interactX: 1.95, interactZ: 0.35, hitRadius: 1.3 },
  // 보름달 — 오른쪽 빈터 위로 보이는 하늘의 달.
  { hotspotId: 'moon', x: 2.9, y: 8.4, z: -26, interactX: 3.55, interactZ: -3.7, hitRadius: 2.3, sky: true },
]

const CANA_ANCHORS: readonly Escape3DAnchor[] = [
  // 돌항아리들 — 마당 왼쪽 돌 선반을 따라 줄지어 선 정결 예식용 돌항아리 여섯.
  { hotspotId: 'jars', x: -2.15, y: 0.78, z: -0.05, interactX: -1.45, interactZ: -0.05, hitRadius: 1.15 },
  // 연회 탁자와 포도주잔 — 마당 오른쪽의 긴 잔치 상.
  { hotspotId: 'table', x: 1.95, y: 0.98, z: -0.1, interactX: 0.7, interactZ: 0.3, hitRadius: 1.25 },
  // 두루마리 초대장 — 오른쪽 앞 전대(詰臺) 위에 펼쳐진 양피지.
  { hotspotId: 'scroll', x: 2.75, y: 0.78, z: 2.65, interactX: 2.0, interactZ: 2.55, hitRadius: 0.85 },
  // 마당 너머 노을 — 담장 너머로 지는 석양. 하늘 앵커라 탭으로도 반응한다.
  { hotspotId: 'sunset', x: -1.4, y: 4.2, z: -24, interactX: -1.2, interactZ: -2.9, hitRadius: 2.1, sky: true },
]

const FIELD_ANCHORS: readonly Escape3DAnchor[] = [
  // 보리떡 — 보자기 왼쪽 나무 쟁반 위의 떡 다섯.
  { hotspotId: 'bread', x: -1.55, y: 0.42, z: 0.4, interactX: -1.55, interactZ: 1.25, hitRadius: 0.95 },
  // 물고기 — 보자기 안쪽 접시 위의 물고기 두 마리.
  { hotspotId: 'fish', x: -0.95, y: 0.38, z: 0.9, interactX: -0.95, interactZ: 1.7, hitRadius: 0.85 },
  // 바구니 더미 — 오른쪽 풀밭에 쌓아 올린 남은 부스러기를 담은 바구니들.
  { hotspotId: 'baskets', x: 2.35, y: 0.78, z: 0.55, interactX: 1.35, interactZ: 0.95, hitRadius: 1.2 },
  // 오후의 해 — 들판 위로 기우는 해. 하늘 앵커라 탭으로도 반응한다.
  { hotspotId: 'sun', x: 1.9, y: 6.7, z: -26, interactX: 0.6, interactZ: -2.6, hitRadius: 3.0, sky: true },
]

const TOMB_ANCHORS: readonly Escape3DAnchor[] = [
  // 열린 무덤 입구 — 아치 입구 정면.
  { hotspotId: 'entrance', x: 0.05, y: 1.95, z: -4.92, interactX: -1.15, interactZ: -3.65, hitRadius: 1.1 },
  // 굴려진 큰 돌 — 입구 오른쪽으로 굴려진 둥근 돌.
  { hotspotId: 'stone', x: 1.98, y: 1.62, z: -4.28, interactX: 1.78, interactZ: -3.45, hitRadius: 1.3 },
  // 놓여 있던 천 — 무덤 안 돌 선반 위에 놓인 세마포.
  { hotspotId: 'linen', x: -0.33, y: 1.42, z: -5.28, interactX: 0.02, interactZ: -4.0, hitRadius: 0.86, featured: true },
  // 머리 수건 — 세마포와 따로 개켜진 수건.
  { hotspotId: 'napkin', x: 0.58, y: 1.42, z: -5.28, interactX: 0.72, interactZ: -4.0, hitRadius: 0.78, featured: true },
  // 새벽 해 — 왼쪽 언덕 위로 떠오르는 해.
  { hotspotId: 'sunrise', x: -3.9, y: 6.6, z: -21, interactX: -3.35, interactZ: -2.1, hitRadius: 2.4, sky: true },
]

export const ESCAPE_3D_SCENES: readonly Escape3DSceneConfig[] = [
  {
    id: 'jesus-1',
    kind: 'galilee',
    spawn: { x: 0.25, z: 5.2, heading: Math.PI },
    bounds: { minX: -4.5, maxX: 4.5, minZ: -2.55, maxZ: 6.9 },
    colliders: [
      { x: -2.5, z: 1.35, radius: 0.52 }, // 그물 더미
      { x: 3.0, z: -1.2, radius: 0.92 }, // 나무배
      { x: 3.4, z: 1.95, radius: 0.46 }, // 등불 바위
      { x: -3.95, z: 4.7, radius: 0.55 }, // 왼쪽 감람나무
      { x: -4.2, z: -1.1, radius: 0.5 }, // 물가 왼쪽 감람나무
      { x: -3.6, z: -1.3, radius: 0.42 }, // 물가 왼쪽 바위
      { x: 4.25, z: 0.9, radius: 0.45 }, // 오른쪽 바위
    ],
    anchors: GALILEE_ANCHORS,
    showProximityRing: true,
  },
  {
    id: 'jesus-2',
    kind: 'cana',
    spawn: { x: 0.1, z: 5.15, heading: Math.PI },
    bounds: { minX: -4.4, maxX: 4.4, minZ: -3.65, maxZ: 6.7 },
    colliders: [
      { x: -2.45, z: -0.05, radius: 0.9 }, // 돌항아리 여섯
      { x: 1.95, z: -0.1, radius: 1.05 }, // 연회 탁자
      { x: 2.75, z: 2.65, radius: 0.55 }, // 두루마리 전대
      { x: -3.75, z: -2.75, radius: 0.46 }, // 왼쪽 앞 큰 토기 항아리
      { x: 3.85, z: -1.5, radius: 0.5 }, // 오른쪽 벤치
      { x: -1.47, z: -4.35, radius: 0.5 }, // 성문 왼쪽 기둥
      { x: 1.47, z: -4.35, radius: 0.5 }, // 성문 오른쪽 기둥
      { x: -4.18, z: 2.9, radius: 0.28 }, // 천막 줄 왼쪽 기둥
      { x: 4.18, z: 2.7, radius: 0.28 }, // 천막 줄 오른쪽 기둥
    ],
    anchors: CANA_ANCHORS,
    showProximityRing: true,
  },
  {
    id: 'jesus-3',
    kind: 'field',
    spawn: { x: 0, z: 5.05, heading: Math.PI },
    bounds: { minX: -4.5, maxX: 4.5, minZ: -3.6, maxZ: 6.8 },
    colliders: [
      { x: 2.35, z: 0.6, radius: 0.95 }, // 바구니 더미
      { x: -1.52, z: -4.35, radius: 0.52 }, // 들판 문 왼쪽 기둥
      { x: 1.52, z: -4.35, radius: 0.52 }, // 들판 문 오른쪽 기둥
      { x: -4.05, z: 2.1, radius: 0.5 }, // 왼쪽 감람나무
      { x: 4.1, z: 2.45, radius: 0.5 }, // 오른쪽 감람나무
      { x: -3.85, z: -1.9, radius: 0.4 }, // 왼쪽 바위
      { x: 4.0, z: -1.85, radius: 0.44 }, // 오른쪽 바위
    ],
    anchors: FIELD_ANCHORS,
    showProximityRing: true,
  },
  {
    id: 'jesus-4',
    kind: 'gethsemane',
    spawn: { x: 0.15, z: 5.35, heading: Math.PI },
    bounds: { minX: -4.3, maxX: 4.3, minZ: -5.35, maxZ: 6.9 },
    colliders: [
      { x: -0.25, z: 1.15, radius: 0.78 }, // 기도하신 바위
      { x: -3.05, z: 2.9, radius: 0.58 }, // 왼쪽 큰 감람나무
      { x: 3.05, z: 1.55, radius: 0.52 }, // 오른쪽 감람나무
      { x: -2.35, z: -2.55, radius: 0.48 }, // 안쪽 왼쪽 감람나무
      { x: 2.95, z: -3.35, radius: 0.5 }, // 안쪽 오른쪽 감람나무
      { x: 2.45, z: -0.15, radius: 1.02 }, // 잠든 제자들 무리
      { x: -1.72, z: -5.55, radius: 0.55 }, // 성문 왼쪽 기둥
      { x: 1.72, z: -5.55, radius: 0.55 }, // 성문 오른쪽 기둥
    ],
    anchors: GETHSEMANE_ANCHORS,
    showProximityRing: true,
  },
  {
    id: 'jesus-5',
    kind: 'tomb',
    spawn: { x: 0.1, z: 4.55, heading: Math.PI },
    bounds: { minX: -4.4, maxX: 4.4, minZ: -4.05, maxZ: 6.0 },
    colliders: [
      { x: 1.98, z: -3.95, radius: 0.82 }, // 굴려진 큰 돌
      { x: -3.1, z: 2.25, radius: 0.5 }, // 왼쪽 감람나무
      { x: 3.25, z: 2.65, radius: 0.5 }, // 오른쪽 감람나무
      { x: -2.9, z: -3.35, radius: 0.85 }, // 입구 왼쪽 바위
      { x: 3.75, z: -3.4, radius: 0.8 }, // 입구 오른쪽 바위
    ],
    anchors: TOMB_ANCHORS,
    showProximityRing: false,
  },
] as const

/** 몰입형 3D 플레이 화면(/escape/<theme>)인지 — 로비(/escape)는 앱 셸을 유지한다. */
export function isImmersiveEscapePath(pathname: string | null | undefined): boolean {
  if (typeof pathname !== 'string') return false
  const path = pathname.split(/[?#]/)[0] ?? ''
  return path.startsWith(ESCAPE_IMMERSIVE_PATH_PREFIX) && path.length > ESCAPE_IMMERSIVE_PATH_PREFIX.length
}

export function isEscape3DRoom(roomId: string): roomId is Escape3DRoomId {
  return ESCAPE_3D_SCENES.some((scene) => scene.id === roomId)
}

export function getEscape3DScene(roomId: string): Escape3DSceneConfig | null {
  return ESCAPE_3D_SCENES.find((scene) => scene.id === roomId) ?? null
}

export function getEscape3DAnchor(scene: Escape3DSceneConfig, hotspotId: string): Escape3DAnchor | undefined {
  return scene.anchors.find((anchor) => anchor.hotspotId === hotspotId)
}

// ── 로비 3D 배지 판정 ──────────────────────────────────────────────────────

export type Escape3DThemeLike = { rooms: readonly { id: string }[] }

/** 테마 안에 3D로 열리는 방이 하나라도 있는지 — 로비 카드의 3D 배지 판정. */
export function hasEscape3DRooms(theme: Escape3DThemeLike | null | undefined): boolean {
  return Boolean(theme?.rooms?.some((room) => isEscape3DRoom(room.id)))
}

/** 3D로 열리는 방 번호(1부터) 목록 — 예: 1·2·3·4·5. */
export function escape3DRoomNumbers(theme: Escape3DThemeLike | null | undefined): number[] {
  if (!theme?.rooms) return []
  const numbers: number[] = []
  theme.rooms.forEach((room, index) => {
    if (isEscape3DRoom(room.id)) numbers.push(index + 1)
  })
  return numbers
}

/** 테마의 모든 방이 3D로 열리는지 — 신약 | 예수님의 공생애 5개 방이 전부 3D다. */
export function allEscape3DRooms(theme: Escape3DThemeLike | null | undefined): boolean {
  const rooms = theme?.rooms
  if (!rooms?.length) return false
  return rooms.every((room) => isEscape3DRoom(room.id))
}

/** 로비 카드 3D 배지의 방 표기 — 전부 3D면 '전체 5개 방', 일부면 '1·4·5번 방'. */
export function escape3DBadgeRoomsLabel(theme: Escape3DThemeLike | null | undefined): string {
  const rooms = theme?.rooms
  if (!rooms?.length) return ''
  if (allEscape3DRooms(theme)) return `${ESCAPE_3D_ALL_ROOMS_LABEL} ${rooms.length}개 방`
  return `${escape3DRoomNumbers(theme).join('·')}번 방`
}

/** 로비 카드 3D 배지 칩 전체를 읽어 주는 접근성 문구 — 예: '3D · 전체 5개 방'. */
export function escape3DBadgeLabel(theme: Escape3DThemeLike | null | undefined): string | null {
  if (!hasEscape3DRooms(theme)) return null
  return `3D · ${escape3DBadgeRoomsLabel(theme)}`
}

// ── 이동 · 충돌 ────────────────────────────────────────────────────────────

export type Escape3DPlayerState = {
  x: number
  z: number
  heading: number
  speed: number
}

export type Escape3DMoveInput = { x: number; z: number }

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const finite = (value: number, fallback = 0) => (Number.isFinite(value) ? value : fallback)

/** 원형 충돌체와 방 경계 안으로 좌표를 밀어 넣는다. */
export function clampEscape3DWalk(
  scene: Escape3DSceneConfig,
  x: number,
  z: number,
  playerRadius: number = ESCAPE_3D_PLAYER_RADIUS,
): Escape3DPoint {
  const radius = Math.max(0, finite(playerRadius, ESCAPE_3D_PLAYER_RADIUS))
  const { minX, maxX, minZ, maxZ } = scene.bounds
  let px = clamp(finite(x, scene.spawn.x), minX + radius, maxX - radius)
  let pz = clamp(finite(z, scene.spawn.z), minZ + radius, maxZ - radius)

  // 두 번 반복해 모서리에서 두 원 사이로 밀려나는 경우까지 안정적으로 수습한다.
  for (let pass = 0; pass < 2; pass++) {
    for (const solid of scene.colliders) {
      const limit = solid.radius + radius
      const dx = px - solid.x
      const dz = pz - solid.z
      const distance = Math.hypot(dx, dz)
      if (distance >= limit) continue
      if (distance < 1e-5) {
        // 정확히 중심에 있는 비정상 좌표는 스폰 방향으로 되민다.
        const fallbackX = scene.spawn.x - solid.x
        const fallbackZ = scene.spawn.z - solid.z
        const fallbackLength = Math.hypot(fallbackX, fallbackZ) || 1
        px = solid.x + (fallbackX / fallbackLength) * limit
        pz = solid.z + (fallbackZ / fallbackLength) * limit
      } else {
        const push = limit - distance
        px += (dx / distance) * push
        pz += (dz / distance) * push
      }
      px = clamp(px, minX + radius, maxX - radius)
      pz = clamp(pz, minZ + radius, maxZ - radius)
    }
  }
  return { x: px, z: pz }
}

/**
 * 카메라 기준 이동 입력(x: 오른쪽, z: 앞쪽)을 월드 이동으로 바꾼다.
 * 3D 카메라는 북쪽(-Z)을 바라보므로 앞쪽 입력은 -Z로 간다.
 */
export function stepEscape3DPlayer(
  scene: Escape3DSceneConfig,
  player: Escape3DPlayerState,
  input: Escape3DMoveInput,
  dt: number,
  speed: number = ESCAPE_3D_WALK_SPEED,
): Escape3DPlayerState {
  const seconds = clamp(finite(dt), 0, 0.1)
  const rawX = clamp(finite(input.x), -1, 1)
  const rawZ = clamp(finite(input.z), -1, 1)
  const magnitude = Math.hypot(rawX, rawZ)
  if (!seconds || magnitude <= 0.075) {
    return player.speed === 0 ? player : { ...player, speed: 0 }
  }
  const strength = Math.min(1, (magnitude - 0.075) / 0.925)
  const dirX = rawX / magnitude
  const dirZ = rawZ / magnitude
  // 앞쪽(+z 입력) → 월드 -Z. 좌우는 그대로 +X.
  const worldX = dirX
  const worldZ = -dirZ
  const step = Math.max(0, finite(speed, ESCAPE_3D_WALK_SPEED)) * strength * seconds
  const next = clampEscape3DWalk(scene, player.x + worldX * step, player.z + worldZ * step)
  return {
    x: next.x,
    z: next.z,
    heading: Math.atan2(worldX, worldZ),
    speed: step / seconds,
  }
}

// ── 근접 앵커 ──────────────────────────────────────────────────────────────

export type Escape3DNearbyAnchor = { anchor: Escape3DAnchor; distance: number }

/** 방 안에서 2.3m 안에 들어온 앵커를 가까운 순으로 반환한다. */
export function nearbyEscape3DAnchors(
  scene: Escape3DSceneConfig,
  point: Escape3DPoint,
  radius: number = ESCAPE_3D_INTERACT_RADIUS,
): Escape3DNearbyAnchor[] {
  const px = finite(point.x, scene.spawn.x)
  const pz = finite(point.z, scene.spawn.z)
  const limit = Math.max(0, finite(radius, ESCAPE_3D_INTERACT_RADIUS))
  const result: Escape3DNearbyAnchor[] = []
  for (const anchor of scene.anchors) {
    const distance = Math.hypot(px - anchor.interactX, pz - anchor.interactZ)
    if (distance <= limit) result.push({ anchor, distance })
  }
  result.sort((a, b) => a.distance - b.distance || a.anchor.hotspotId.localeCompare(b.anchor.hotspotId))
  return result
}

/** 반경 안에서 가장 가까운 앵커 — 살펴보기 버튼과 근접 링의 대상. */
export function closestEscape3DAnchor(
  scene: Escape3DSceneConfig,
  point: Escape3DPoint,
  radius: number = ESCAPE_3D_INTERACT_RADIUS,
): Escape3DNearbyAnchor | null {
  return nearbyEscape3DAnchors(scene, point, radius)[0] ?? null
}

/**
 * 화면에 띄울 월드 태그 목록 — 가장 가까운 앵커 + 근접한 featured 앵커(무덤의 세마포·머리 수건).
 */
export function visibleEscape3DTagAnchors(
  scene: Escape3DSceneConfig,
  point: Escape3DPoint,
  radius: number = ESCAPE_3D_INTERACT_RADIUS,
): Escape3DNearbyAnchor[] {
  const nearby = nearbyEscape3DAnchors(scene, point, radius)
  if (nearby.length === 0) return nearby
  const active = nearby[0]
  const rest = nearby.slice(1).filter((entry) => entry.anchor.featured)
  return [active, ...rest]
}

// ── 문 · 새벽 빛 전환 ──────────────────────────────────────────────────────

export type Escape3DTransition = {
  /** 0(닫힘) → 1(완전히 열림). */
  progress: number
  /** 겟세마네 나무 문이 열린 각도(라디안). */
  doorAngle: number
  /** 아치로 쏟아지는 황금 새벽 빛의 세기(0..1). */
  dawn: number
}

const smoothStep = (t: number) => t * t * (3 - 2 * t)

export function escape3DDoorProgress(
  solved: boolean,
  elapsedMs: number,
  durationMs: number = ESCAPE_3D_DOOR_DURATION_MS,
): number {
  if (!solved) return 0
  const duration = Math.max(1, finite(durationMs, ESCAPE_3D_DOOR_DURATION_MS))
  const t = clamp(finite(elapsedMs) / duration, 0, 1)
  return smoothStep(t)
}

export function escape3DTransition(
  solved: boolean,
  elapsedMs: number,
  durationMs: number = ESCAPE_3D_DOOR_DURATION_MS,
): Escape3DTransition {
  const progress = escape3DDoorProgress(solved, elapsedMs, durationMs)
  return {
    progress,
    doorAngle: progress * 1.18,
    dawn: progress,
  }
}

// ── 3D 전용 보기 모드 (2D는 WebGL 실패 시 내부 안전 폴백일 뿐) ──────────────

export type Escape3DViewStorage = Pick<Storage, 'getItem' | 'setItem'>
export type Escape3DSessionStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export function parseEscape3DViewMode(raw: string | null | undefined): Escape3DViewMode {
  return raw === '2d' ? '2d' : '3d'
}

// ── 3D 캐릭터 선택 저장 · 해석 (바울 · 마리아) ──────────────────────────

export function saveEscape3DCharacter(
  storage: Escape3DViewStorage | null | undefined,
  character: BibleWorldCharacter,
): boolean {
  if (!storage) return false
  try {
    storage.setItem(ESCAPE_3D_CHARACTER_STORAGE_KEY, parseBibleWorldCharacter(character) ?? ESCAPE_3D_DEFAULT_CHARACTER)
    return true
  } catch {
    return false
  }
}

export function loadEscape3DCharacter(storage: Escape3DViewStorage | null | undefined): BibleWorldCharacter {
  if (!storage) return ESCAPE_3D_DEFAULT_CHARACTER
  try {
    return parseBibleWorldCharacter(storage.getItem(ESCAPE_3D_CHARACTER_STORAGE_KEY)) ?? ESCAPE_3D_DEFAULT_CHARACTER
  } catch {
    return ESCAPE_3D_DEFAULT_CHARACTER
  }
}

/** URL 쿼리(`?character=paul|mary`, `?avatar=`, `?preset=`)에서 지원 캐릭터만 읽는다. */
export function escape3DCharacterFromQuery(query: string | URLSearchParams | null | undefined): BibleWorldCharacter | null {
  if (!query) return null
  try {
    const params =
      typeof query === 'string' ? new URLSearchParams(query.startsWith('?') ? query.slice(1) : query) : query
    for (const key of ESCAPE_3D_CHARACTER_QUERY_KEYS) {
      const parsed = parseBibleWorldCharacter(params.get(key))
      if (parsed) return parsed
    }
  } catch {
    /* 잘못된 쿼리 문자열은 무시하고 저장값/기본값으로 간다. */
  }
  return null
}

export type Escape3DCharacterLookup = {
  query?: string | URLSearchParams | null
  storage?: Escape3DViewStorage | null
}

/** 초기 캐릭터 결정: URL 쿼리 → localStorage 저장값 → 기본 paul. */
export function resolveEscape3DCharacter(options: Escape3DCharacterLookup = {}): BibleWorldCharacter {
  return escape3DCharacterFromQuery(options.query) ?? loadEscape3DCharacter(options.storage)
}

/**
 * 회당 두루마리(`?from=chapel`)를 타고 바로 들어왔는지 읽는다.
 * `from`은 문자열 또는 검색 파라미터 배열(Next searchParams)일 수 있다.
 */
export function escapeEntryFromChapel(from: string | readonly string[] | null | undefined): boolean {
  const value = Array.isArray(from) ? from[0] : from
  return value === 'chapel'
}

/**
 * 방탈출 뒤로가기 목적지.
 * 회당에서 바로 들어왔으면 같은 캐릭터로 회당(`/pray/chapel?character=…`)에 돌아가고,
 * 일반 진입이면 기존 로비(`/escape`)로 간다.
 */
export function escapeBackHref(fromChapel: boolean, character: BibleWorldCharacter = ESCAPE_3D_DEFAULT_CHARACTER): string {
  return fromChapel ? bibleWorldCharacterHref(character, 'chapel') : '/escape'
}

/**
 * 지금 이 방을 3D로 그릴지 결정한다.
 * 3D 지원 방은 항상 3D로 열린다(사용자가 2D를 고르는 길은 없앴다).
 * 지원하지 않는 방이거나 WebGL 실패 폴백이 걸렸을 때만 2D로 내려간다.
 */
export function resolveEscape3DViewMode(
  roomId: string,
  options: { fallback?: boolean } = {},
): Escape3DViewMode {
  if (!isEscape3DRoom(roomId)) return '2d'
  if (options.fallback) return '2d'
  return '3d'
}

// ── 회당 → 방탈출 금빛 도착 베일 (sessionStorage) ────────────────────────────

/** 회당 두루마리에서 넘어오는 순간 — 도착 페이지 첫 프레임까지 금빛 베일을 잇는다. */
export function markEscapeArrivalVeil(
  storage: Escape3DSessionStorage | null | undefined,
  kind: string = ESCAPE_ARRIVAL_VEIL_GOLDEN,
): boolean {
  if (!storage) return false
  try {
    storage.setItem(ESCAPE_ARRIVAL_VEIL_SESSION_KEY, kind)
    return true
  } catch {
    return false
  }
}

/** 도착 페이지가 베일 종류를 읽고 플래그를 비운다 — 남아 있다가 다음 진입에 새지 않게. */
export function consumeEscapeArrivalVeil(
  storage: Escape3DSessionStorage | null | undefined,
): 'golden' | null {
  if (!storage) return null
  try {
    const value = storage.getItem(ESCAPE_ARRIVAL_VEIL_SESSION_KEY)
    storage.removeItem(ESCAPE_ARRIVAL_VEIL_SESSION_KEY)
    return value === ESCAPE_ARRIVAL_VEIL_GOLDEN ? 'golden' : null
  } catch {
    return null
  }
}

// ── 화면 태그 투영 클램프 ──────────────────────────────────────────────────

export type Escape3DTagClampOptions = {
  /** 상단 HUD 아래로 들어와야 하는 안전선(px). */
  safeTop?: number
  /** 하단 HUD/시트 위로 들어와야 하는 안전선(px). */
  safeBottom?: number
  padding?: number
  tagWidth?: number
  tagHeight?: number
}

export type Escape3DTagPosition = { left: number; top: number; clamped: boolean }

/** 투영된 월드 태그 중심 좌표를 안전한 화면 영역 안으로 가둔다. */
export function clampEscape3DTagPosition(
  left: number,
  top: number,
  viewport: { width: number; height: number },
  options: Escape3DTagClampOptions = {},
): Escape3DTagPosition {
  const width = Math.max(0, finite(viewport.width))
  const height = Math.max(0, finite(viewport.height))
  const padding = options.padding ?? 8
  const halfWidth = (options.tagWidth ?? 0) / 2
  const halfHeight = (options.tagHeight ?? 0) / 2
  const safeTop = options.safeTop ?? 132
  const safeBottom = options.safeBottom ?? 178
  const minLeft = padding + halfWidth
  const maxLeft = Math.max(minLeft, width - padding - halfWidth)
  const minTop = safeTop + halfHeight
  const maxTop = Math.max(minTop, height - safeBottom - halfHeight)
  const rawLeft = finite(left, minLeft)
  const rawTop = finite(top, minTop)
  const clampedLeft = clamp(rawLeft, minLeft, maxLeft)
  const clampedTop = clamp(rawTop, minTop, maxTop)
  return {
    left: clampedLeft,
    top: clampedTop,
    clamped: clampedLeft !== rawLeft || clampedTop !== rawTop,
  }
}
