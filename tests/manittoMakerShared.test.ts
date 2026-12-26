import { describe, expect, it } from 'vitest'
import {
  buildManittoMakerRoomStats,
  computeMissionProgress,
  getManittoMakerMission,
  isManittoMakerCapacity,
  isManittoMakerCode,
  isManittoMakerMissionsColumnMissing,
  isManittoMakerMissionId,
  isManittoMakerName,
  isManittoMakerTitle,
  isManittoMakerToken,
  manittoMakerMissions,
  normalizeManittoMakerName,
  sanitizeManittoMakerMissions,
} from '../src/lib/manittoMakerShared'

describe('Manitto Maker room input', () => {
  it('accepts only the generated 12-character room-code format', () => {
    expect(isManittoMakerCode('Ab3_fG4-xyz0')).toBe(true)
    expect(isManittoMakerCode('Ab3_fG4-xyz')).toBe(false)
    expect(isManittoMakerCode('../my-secret')).toBe(false)
  })

  it('normalizes guest names but rejects control characters and oversized names', () => {
    expect(normalizeManittoMakerName('  홍길동   청년부  ')).toBe('홍길동 청년부')
    expect(isManittoMakerName('홍길동 청년부')).toBe(true)
    expect(isManittoMakerName('')).toBe(false)
    expect(isManittoMakerName('a'.repeat(25))).toBe(false)
    expect(isManittoMakerName('홍길동\u0000')).toBe(false)
  })

  it('bounds room titles and capacity', () => {
    expect(isManittoMakerTitle('청년부 마니또')).toBe(true)
    expect(isManittoMakerTitle('x')).toBe(false)
    expect(isManittoMakerTitle('청년부\u202E')).toBe(false)
    expect(isManittoMakerCapacity(3)).toBe(true)
    expect(isManittoMakerCapacity(50)).toBe(true)
    expect(isManittoMakerCapacity(2)).toBe(true)
    expect(isManittoMakerCapacity(1)).toBe(false)
    expect(isManittoMakerCapacity(51)).toBe(false)
    expect(isManittoMakerCapacity(3.5)).toBe(false)
  })

  it('requires a full base64url secret for invitations or private results', () => {
    expect(isManittoMakerToken('a_-'.repeat(14) + '9')).toBe(true)
    expect(isManittoMakerToken('a'.repeat(42))).toBe(false)
    expect(isManittoMakerToken('a'.repeat(42) + '/')).toBe(false)
    expect(isManittoMakerToken(null)).toBe(false)
  })

  it('gives a stable faith-themed mission without passing a personal name', () => {
    const code = 'Ab3_fG4-xyz0'
    const mission = getManittoMakerMission(code)
    expect(getManittoMakerMission(code)).toEqual(mission)
    expect(mission.description.length).toBeGreaterThan(20)
    expect(isManittoMakerMissionId(mission.id)).toBe(true)
  })

  it('keeps the four mission ids stable for progress tracking', () => {
    expect(manittoMakerMissions.map((mission) => mission.id)).toEqual(['pray', 'word', 'serve', 'thanks'])
    expect(manittoMakerMissions.map((mission) => mission.title)).toEqual(['오늘의 중보', '말씀 한 구절', '조용한 섬김', '감사 한 줄'])
    expect(isManittoMakerMissionId('pray')).toBe(true)
    expect(isManittoMakerMissionId('thanks')).toBe(true)
    expect(isManittoMakerMissionId('pray ')).toBe(false)
    expect(isManittoMakerMissionId(null)).toBe(false)
  })

  it('deduplicates, filters and orders completed mission ids', () => {
    expect(sanitizeManittoMakerMissions(['thanks', 'pray', 'pray', 'bogus', 7])).toEqual(['pray', 'thanks'])
    expect(sanitizeManittoMakerMissions(null)).toEqual([])
    expect(computeMissionProgress(['pray', 'word'])).toEqual({ completed: 2, total: 4, percent: 50 })
    expect(computeMissionProgress([])).toEqual({ completed: 0, total: 4, percent: 0 })
    expect(computeMissionProgress(['pray', 'word', 'serve', 'thanks', 'pray'])).toEqual({ completed: 4, total: 4, percent: 100 })
  })

  it('aggregates anonymous room mission stats from the same sanitized mission ids', () => {
    expect(buildManittoMakerRoomStats([
      { completed_missions: ['pray'] },
      { completed_missions: ['thanks', 'pray', 'word', 'serve'] },
      { completed_missions: ['bogus'] },
      {},
    ], true)).toEqual({
      participantCount: 4,
      activeCount: 2,
      totalChecks: 5,
      possibleChecks: 16,
      averagePercent: 31,
    })

    expect(buildManittoMakerRoomStats([{ completed_missions: ['pray'] }], false)).toEqual({
      participantCount: 1,
      activeCount: 0,
      totalChecks: 0,
      possibleChecks: 4,
      averagePercent: 0,
    })

    expect(buildManittoMakerRoomStats([], true)).toEqual({
      participantCount: 0,
      activeCount: 0,
      totalChecks: 0,
      possibleChecks: 0,
      averagePercent: 0,
    })
  })

  it('recognizes PostgREST missing-column errors for the optional mission column', () => {
    expect(isManittoMakerMissionsColumnMissing(null)).toBe(false)
    expect(isManittoMakerMissionsColumnMissing({ code: '42703', message: 'column completed_missions does not exist' })).toBe(true)
    expect(isManittoMakerMissionsColumnMissing({ code: 'PGRST204', message: "Could not find the 'completed_missions' column" })).toBe(true)
    expect(isManittoMakerMissionsColumnMissing({ code: '23505', message: 'duplicate key value' })).toBe(false)
  })
})
