'use client'

import {
  OPEN_PRAISE_PLAYER_EVENT,
  PRAISE_PLAYER_COMMAND_EVENT,
  type OpenPraisePlayerDetail,
  type PraisePlayerCommand,
  type PraisePlayerCommandDetail,
  type PraisePlayerState,
  type PraisePlayerTrack,
} from './praisePlayerEvents'

const EMPTY_STATE: PraisePlayerState = {
  tracks: [],
  trackIndex: 0,
  open: false,
  expanded: true,
  playing: false,
  currentTime: 0,
  duration: 180,
}

let snapshot: PraisePlayerState = EMPTY_STATE
const listeners = new Set<() => void>()

function sameTracks(left: PraisePlayerTrack[], right: PraisePlayerTrack[]) {
  if (left === right) return true
  if (left.length !== right.length) return false
  return left.every((track, index) => (
    track.id === right[index].id
    && track.title === right[index].title
    && track.artist === right[index].artist
  ))
}

function sameSnapshot(left: PraisePlayerState, right: PraisePlayerState) {
  return left.open === right.open
    && left.expanded === right.expanded
    && left.playing === right.playing
    && left.trackIndex === right.trackIndex
    && left.currentTime === right.currentTime
    && left.duration === right.duration
    && sameTracks(left.tracks, right.tracks)
}

function emit() {
  listeners.forEach((listener) => listener())
}

export function subscribePraisePlayer(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getPraisePlayerSnapshot() {
  return snapshot
}

export function getServerPraisePlayerSnapshot() {
  return EMPTY_STATE
}

export function syncPraisePlayerState(next: PraisePlayerState) {
  if (sameSnapshot(snapshot, next)) return
  snapshot = next
  emit()
}

export function openPraisePlayer(
  tracks: PraisePlayerTrack[],
  options: { startIndex?: number; expanded?: boolean } = {},
) {
  if (!tracks.length || typeof window === 'undefined') return
  const detail: OpenPraisePlayerDetail = {
    tracks,
    startIndex: Math.min(Math.max(options.startIndex ?? 0, 0), tracks.length - 1),
    expanded: options.expanded ?? true,
  }
  window.dispatchEvent(new CustomEvent<OpenPraisePlayerDetail>(OPEN_PRAISE_PLAYER_EVENT, { detail }))
}

export function sendPraisePlayerCommand(type: PraisePlayerCommand) {
  if (typeof window === 'undefined') return
  const detail: PraisePlayerCommandDetail = { type }
  window.dispatchEvent(new CustomEvent<PraisePlayerCommandDetail>(PRAISE_PLAYER_COMMAND_EVENT, { detail }))
}
