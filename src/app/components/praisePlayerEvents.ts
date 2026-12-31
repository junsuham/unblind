export const OPEN_PRAISE_PLAYER_EVENT = 'unblind:open-praise-player'
export const PRAISE_PLAYER_COMMAND_EVENT = 'unblind:praise-player-command'

export type PraisePlayerTrack = {
  id: string
  title: string
  artist: string
}

export type OpenPraisePlayerDetail = {
  tracks: PraisePlayerTrack[]
  startIndex?: number
  expanded?: boolean
}

export type PraisePlayerCommand = 'toggle' | 'previous' | 'next'

export type PraisePlayerCommandDetail = {
  type: PraisePlayerCommand
}

export type PraisePlayerState = {
  tracks: PraisePlayerTrack[]
  trackIndex: number
  open: boolean
  expanded: boolean
  playing: boolean
  currentTime: number
  duration: number
}
