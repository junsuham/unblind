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
  ready: boolean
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
  boost: number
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

// 24 high-contrast lane colors for parties up to 24 racers. The first eight are
// the original palette so existing riders keep their identity colors.
export const RACER_COLORS = [
  '#ff8955', '#6fe6ff', '#ffda75', '#9ef197', '#ef92ff', '#a4acff', '#ffd0df', '#81f5db',
  '#ff5d73', '#ffb347', '#b8f24a', '#3ddc97', '#37c8ff', '#5b8cff', '#b07cff', '#ff7ad9',
  '#ffe066', '#7cf5c4', '#ff9e7a', '#c9d1ff', '#d4f56a', '#ff6b9e', '#4fe3e3', '#f2f7fb',
]
export const RACE_PARTY = Object.freeze({ defaultCapacity: 16, maxCapacity: 24 })
export const normalizeRoomCode = (input: string) => input.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
export const raceDuration = (ms: number) => `${(Math.max(0, ms) / 1000).toFixed(2)}초`
