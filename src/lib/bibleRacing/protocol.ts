export type RacePhase = 'lobby' | 'countdown' | 'racing' | 'results'
export type RaceRole = 'host' | 'player'
export type RaceMultiplier = 1 | 2 | 3
export type RaceMapId = 'ararat' | 'sinai' | 'red-sea' | 'galilee'
export type RaceItem = 'shield' | 'wind' | 'golden'
export type RacerEffect = 'wind' | 'golden'
// A live "📍 여기!" ping from one phone. `id` is the racer/player id; the
// highlight stays on the big screen until `expiresAt` (server epoch ms).
export type ActivePing = { id: string; expiresAt: number }
// Compact summary of the racer directly ahead/behind on the phone's mini lane.
// `gapMeters` is relative to the viewer: negative = ahead, positive = behind.
export type NearbyRacer = {
  id: string
  name: string
  rank: number
  slot: number
  gapMeters: number
  s: number
}

export type Racer = {
  id: string
  name: string
  slot: number
  // Lobby-only fields are omitted from racing/results snapshots to keep them small.
  ready?: boolean
  connected: boolean
  x: number
  s: number
  height: number
  speed: number
  steer: number
  checkpoint: number
  finishMs: number | null
  status: 'waiting' | 'racing' | 'finished' | 'dnf' | 'left'
  rank: number
  event: string | null
  eventId: number
  // Boost charge is only needed by the phone controller that owns the racer.
  boost?: number
  // Party fields are optional so older cached snapshots stay readable.
  drafting?: boolean
  item?: RaceItem | null
  shield?: boolean
  effect?: RacerEffect | null
  boostTime?: number
  rubberband?: number
  // Owner-only: server epoch ms when this racer may send the next "여기!" ping.
  pingReadyAt?: number
}

export type RaceRoom = {
  code: string
  phase: RacePhase
  round: number
  capacity: number
  minimum: number
  multiplier: RaceMultiplier
  mapId: RaceMapId
  courseLength: number
  hostConnected: boolean
  startsAt: number | null
  endsAt: number | null
  serverMs: number
  // Host snapshots carry every racer. Phone snapshots carry only the owner's
  // racer in `players` plus these two race-wide summaries so a 50-player room
  // does not ship 50 full racer objects to every phone at 5 Hz.
  totalRacers?: number
  leadS?: number
  // Phone-only extras (optional so older snapshots stay readable):
  // the single racer directly ahead/behind, plus the distance to the leader.
  ahead?: NearbyRacer | null
  behind?: NearbyRacer | null
  leadGapMeters?: number
  // Host-only: racers currently pinging, newest last (max 8, 2.5 s TTL).
  activePings?: ActivePing[]
  players: Racer[]
}

export type RaceSession = {code: string; token: string; role: RaceRole; playerId: string | null}
export type RaceMessage =
  | ({ type: 'session' } & RaceSession)
  | { type: 'state'; room: RaceRoom }
  | { type: 'error'; code: string; message: string }
  | { type: 'pong'; clientMs: number; serverMs: number }
  | { type: 'closed'; reason: string }

export type RaceCommand =
  | { type: 'create'; multiplier?: RaceMultiplier; mapId?: RaceMapId }
  | { type: 'start' | 'rematch' | 'close' | 'leave' }
  | { type: 'join'; code: string; name: string }
  | { type: 'resume'; code: string; token: string }
  | { type: 'ready'; ready: boolean }
  | { type: 'input'; seq: number; steer: number; boost: boolean; brake: boolean; active: boolean; clientMs: number }
  // clientMs present = latency probe (answered with pong, any phase).
  // { type: 'ping' } alone = "📍 여기!" cheer from a racing phone (5 s server cooldown).
  | { type: 'ping'; clientMs?: number }

// 50 high-contrast lane colors for parties up to 50 racers. The first eight are
// the original palette and slots 8–23 keep the 24-player palette unchanged, so
// existing riders keep their identity colors; slots 24–49 add 26 hues that stay
// ≥16 ΔE (CIELAB) apart from every earlier color and from each other.
export const RACER_COLORS = [
  '#ff8955', '#6fe6ff', '#ffda75', '#9ef197', '#ef92ff', '#a4acff', '#ffd0df', '#81f5db',
  '#ff5d73', '#ffb347', '#b8f24a', '#3ddc97', '#37c8ff', '#5b8cff', '#b07cff', '#ff7ad9',
  '#ffe066', '#7cf5c4', '#ff9e7a', '#c9d1ff', '#d4f56a', '#ff6b9e', '#4fe3e3', '#f2f7fb',
  '#31ed60', '#f63228', '#d343db', '#ec9cd0', '#f6ec28', '#f628a3', '#dcec9c', '#f6939d',
  '#28a3f6', '#81e160', '#f6287a', '#e1a760', '#e16d60', '#d09cec', '#f66628', '#4af78f',
  '#87f74a', '#f75b4a', '#f6c228', '#db43b5', '#baf5b7', '#6c73f9', '#f68f28', '#937ee7',
  '#e160a7', '#bde77e',
]
export const RACE_PARTY = Object.freeze({ defaultCapacity: 16, maxCapacity: 50 })
export { PING_RULES } from './racePulse.mjs'

// Korean colour name for a slot colour (e.g. #ff8955 → 코랄 오렌지), shown on the
// phone so a racer can find "their colour" on the big screen at a glance.
export function racerColorName(hex: string): string {
  const value = /^#[0-9a-f]{6}$/i.test(hex) ? hex : '#ffffff'
  const r = parseInt(value.slice(1, 3), 16) / 255
  const g = parseInt(value.slice(3, 5), 16) / 255
  const b = parseInt(value.slice(5, 7), 16) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (d < 0.08) return l > 0.86 ? '아이스 화이트' : l > 0.6 ? '실버 그레이' : '스모크 그레이'
  const s = d / (1 - Math.abs(2 * l - 1))
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  h = (h * 60 + 360) % 360
  if (s < 0.28) return l > 0.78 ? '페일 화이트' : '실버 그레이'
  if (h < 14 || h >= 345) return '레드'
  if (h < 42) return '코랄 오렌지'
  if (h < 70) return '골드 옐로'
  if (h < 140) return '라임 그린'
  if (h < 180) return '민트'
  if (h < 225) return '스카이 블루'
  if (h < 262) return '로열 블루'
  if (h < 300) return '바이올렛'
  if (h < 335) return '마젠타 핑크'
  return '로즈 핑크'
}
export const normalizeRoomCode = (input: string) => input.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
export const raceDuration = (ms: number) => `${(Math.max(0, ms) / 1000).toFixed(2)}초`
