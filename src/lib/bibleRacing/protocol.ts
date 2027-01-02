export type RacePhase = 'lobby' | 'countdown' | 'racing' | 'results'
export type RaceRole = 'host' | 'player'
export type RaceMultiplier = 1 | 2 | 3
export type RaceMapId = 'ararat' | 'sinai' | 'red-sea' | 'galilee'
export type RaceItem = 'shield' | 'wind' | 'golden'
export type RacerEffect = 'wind' | 'golden'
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
  | { type: 'ping'; clientMs: number }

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
export const normalizeRoomCode = (input: string) => input.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
export const raceDuration = (ms: number) => `${(Math.max(0, ms) / 1000).toFixed(2)}초`
