import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  ESCAPE_STORAGE_KEY,
  getClue,
  getClueHotspots,
  getRoom,
  getTheme,
  isPuzzleSolved,
} from '../src/lib/bibleEscape'
import {
  ESCAPE_3D_CHARACTERS,
  ESCAPE_3D_CHARACTER_STORAGE_KEY,
  ESCAPE_3D_DEFAULT_CHARACTER,
  ESCAPE_3D_DEFAULT_VIEW_MODE,
  ESCAPE_3D_DOOR_DURATION_MS,
  ESCAPE_3D_INTERACT_RADIUS,
  ESCAPE_3D_PLAYER_RADIUS,
  ESCAPE_3D_SCENES,
  ESCAPE_3D_VIEW_MODE_STORAGE_KEY,
  ESCAPE_3D_WALK_SPEED,
  clampEscape3DTagPosition,
  clampEscape3DWalk,
  closestEscape3DAnchor,
  escape3DCharacterFromQuery,
  escape3DDoorProgress,
  escape3DRoomNumbers,
  escape3DTransition,
  getEscape3DAnchor,
  getEscape3DScene,
  hasEscape3DRooms,
  isEscape3DRoom,
  loadEscape3DCharacter,
  loadEscape3DViewMode,
  nearbyEscape3DAnchors,
  parseEscape3DViewMode,
  resolveEscape3DCharacter,
  resolveEscape3DViewMode,
  saveEscape3DCharacter,
  saveEscape3DViewMode,
  stepEscape3DPlayer,
  visibleEscape3DTagAnchors,
  type Escape3DPlayerState,
  type Escape3DSceneConfig,
  type Escape3DViewMode,
} from '../src/lib/escapeWorld3D'
import { BIBLE_WORLD_CHARACTERS } from '../src/lib/bibleWorld'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value)
    },
  }
}

const galilee = getEscape3DScene('jesus-1') as Escape3DSceneConfig
const gethsemane = getEscape3DScene('jesus-4') as Escape3DSceneConfig
const tomb = getEscape3DScene('jesus-5') as Escape3DSceneConfig

const player = (x: number, z: number, heading = Math.PI): Escape3DPlayerState => ({ x, z, heading, speed: 0 })

describe('escapeWorld3D — 3D 장면 설정', () => {
  it('maps jesus-1 (갈릴리 해변), jesus-4 (겟세마네의 밤) and jesus-5 (새벽의 빈 무덤) to 3D scenes', () => {
    expect(ESCAPE_3D_SCENES.map((scene) => scene.id)).toEqual(['jesus-1', 'jesus-4', 'jesus-5'])
    expect(galilee.kind).toBe('galilee')
    expect(gethsemane.kind).toBe('gethsemane')
    expect(tomb.kind).toBe('tomb')
    expect(isEscape3DRoom('jesus-1')).toBe(true)
    expect(isEscape3DRoom('jesus-4')).toBe(true)
    expect(isEscape3DRoom('jesus-5')).toBe(true)
    for (const id of ['jesus-2', 'jesus-3', 'newyear-1', 'newyear-5', 'ot-1', 'ot-5', 'acts-1', 'acts-5', 'bogus']) {
      expect(isEscape3DRoom(id), id).toBe(false)
      expect(getEscape3DScene(id), id).toBeNull()
    }
  })

  it('keeps the interact radius at 2.3m, matching jerusalem.ts closestJerusalemSite', () => {
    expect(ESCAPE_3D_INTERACT_RADIUS).toBe(2.3)
    expect(read('../src/lib/jerusalem.ts')).toContain('2.3 ** 2')
  })

  it('covers every real EscapeHotspot.id of jesus-1 one-to-one with a 3D anchor', () => {
    const room = getRoom('jesus', 0)!
    expect(room.id).toBe('jesus-1')
    expect(room.title).toBe('갈릴리 해변')
    const hotspotIds = room.hotspots.map((spot) => spot.id)
    const anchorIds = galilee.anchors.map((anchor) => anchor.hotspotId)
    expect(new Set(anchorIds).size).toBe(anchorIds.length)
    expect([...anchorIds].sort()).toEqual([...hotspotIds].sort())
    expect(anchorIds).toEqual(['net', 'boat', 'oars', 'lantern', 'sun'])
    // 단서 핫스팟은 모두 앵커를 가지며, 1:1로 단서와 연결된다.
    for (const spot of getClueHotspots(room)) {
      expect(getEscape3DAnchor(galilee, spot.id), spot.id).toBeDefined()
      expect(getClue(room, spot.clueId!)).toBeDefined()
    }
    // 떠오르는 해는 장식(flavor) 앵커다.
    const sunSpot = room.hotspots.find((spot) => spot.id === 'sun')!
    expect(sunSpot.clueId).toBeUndefined()
    expect(sunSpot.flavor).toContain('갈릴리 호수')
    expect(getEscape3DAnchor(galilee, 'sun')!.sky).toBe(true)
  })

  it('covers every real EscapeHotspot.id of jesus-4 one-to-one with a 3D anchor', () => {
    const room = getRoom('jesus', 3)!
    expect(room.id).toBe('jesus-4')
    const hotspotIds = room.hotspots.map((spot) => spot.id)
    const anchorIds = gethsemane.anchors.map((anchor) => anchor.hotspotId)
    expect(new Set(anchorIds).size).toBe(anchorIds.length)
    expect([...anchorIds].sort()).toEqual([...hotspotIds].sort())
    expect(anchorIds).toEqual(['olive', 'lantern', 'rock', 'disciples', 'moon'])
    // 단서 핫스팟은 모두 앵커를 가진다.
    for (const spot of getClueHotspots(room)) {
      expect(getEscape3DAnchor(gethsemane, spot.id), spot.id).toBeDefined()
      expect(getClue(room, spot.clueId!)).toBeDefined()
    }
  })

  it('covers every real EscapeHotspot.id of jesus-5 one-to-one with a 3D anchor', () => {
    const room = getRoom('jesus', 4)!
    expect(room.id).toBe('jesus-5')
    const hotspotIds = room.hotspots.map((spot) => spot.id)
    const anchorIds = tomb.anchors.map((anchor) => anchor.hotspotId)
    expect(new Set(anchorIds).size).toBe(anchorIds.length)
    expect([...anchorIds].sort()).toEqual([...hotspotIds].sort())
    expect(anchorIds).toEqual(['entrance', 'stone', 'linen', 'napkin', 'sunrise'])
    for (const spot of getClueHotspots(room)) {
      expect(getEscape3DAnchor(tomb, spot.id), spot.id).toBeDefined()
      expect(getClue(room, spot.clueId!)).toBeDefined()
    }
  })

  it('spawns inside bounds and lets the player walk to within the 2.3m radius of every anchor', () => {
    for (const scene of ESCAPE_3D_SCENES) {
      const { spawn, bounds } = scene
      expect(spawn.x).toBeGreaterThan(bounds.minX)
      expect(spawn.x).toBeLessThan(bounds.maxX)
      expect(spawn.z).toBeGreaterThan(bounds.minZ)
      expect(spawn.z).toBeLessThan(bounds.maxZ)
      for (const anchor of scene.anchors) {
        const reachable = clampEscape3DWalk(scene, anchor.interactX, anchor.interactZ)
        const distance = Math.hypot(reachable.x - anchor.interactX, reachable.z - anchor.interactZ)
        expect(distance, `${scene.id}:${anchor.hotspotId} reachable`).toBeLessThanOrEqual(ESCAPE_3D_INTERACT_RADIUS)
        // 상호작용 지점은 방 경계에서 2.3m 안쪽이어야 실제로 다가갈 수 있다.
        expect(anchor.interactZ, `${scene.id}:${anchor.hotspotId} z`).toBeGreaterThanOrEqual(scene.bounds.minZ - 0.05)
        expect(anchor.interactZ, `${scene.id}:${anchor.hotspotId} z`).toBeLessThanOrEqual(scene.bounds.maxZ + 0.05)
        expect(anchor.interactX, `${scene.id}:${anchor.hotspotId} x`).toBeGreaterThanOrEqual(scene.bounds.minX - 0.05)
        expect(anchor.interactX, `${scene.id}:${anchor.hotspotId} x`).toBeLessThanOrEqual(scene.bounds.maxX + 0.05)
      }
    }
  })
})

describe('escapeWorld3D — 이동 · 충돌 · 근접', () => {
  it('clamps walk coordinates to the scene bounds inset by the player radius', () => {
    const minX = gethsemane.bounds.minX + ESCAPE_3D_PLAYER_RADIUS
    const maxZ = gethsemane.bounds.maxZ - ESCAPE_3D_PLAYER_RADIUS
    expect(clampEscape3DWalk(gethsemane, -99, 99)).toEqual({ x: minX, z: maxZ })
    expect(clampEscape3DWalk(gethsemane, Number.NaN, Number.POSITIVE_INFINITY)).toEqual({
      x: gethsemane.spawn.x,
      z: gethsemane.spawn.z,
    })
  })

  it('pushes the player out of circular colliders such as the prayer rock and gate pillars', () => {
    const rock = gethsemane.colliders[0]!
    const clamped = clampEscape3DWalk(gethsemane, rock.x + 0.1, rock.z)
    const distance = Math.hypot(clamped.x - rock.x, clamped.z - rock.z)
    expect(distance).toBeGreaterThanOrEqual(rock.radius + ESCAPE_3D_PLAYER_RADIUS - 1e-6)
    const pillar = gethsemane.colliders.find((solid) => solid.x < -1.6)!
    const nearPillar = clampEscape3DWalk(gethsemane, pillar.x, pillar.z)
    expect(Math.hypot(nearPillar.x - pillar.x, nearPillar.z - pillar.z)).toBeGreaterThanOrEqual(
      pillar.radius + ESCAPE_3D_PLAYER_RADIUS - 1e-6,
    )
    // 정확히 충돌체 중심이어도 NaN 없이 밀려난다.
    const center = clampEscape3DWalk(gethsemane, pillar.x, pillar.z)
    expect(Number.isFinite(center.x)).toBe(true)
    expect(Number.isFinite(center.z)).toBe(true)
  })

  it('walks forward toward -Z (north), strafes on X, and normalizes diagonal speed', () => {
    const forward = stepEscape3DPlayer(gethsemane, player(0.15, 5.35), { x: 0, z: 1 }, 0.1)
    expect(forward.z).toBeCloseTo(5.35 - ESCAPE_3D_WALK_SPEED * 0.1, 5)
    expect(forward.x).toBeCloseTo(0.15, 5)
    expect(forward.heading).toBeCloseTo(Math.PI, 5)

    const right = stepEscape3DPlayer(gethsemane, player(0, 5.3), { x: 1, z: 0 }, 0.1)
    expect(right.x).toBeCloseTo(ESCAPE_3D_WALK_SPEED * 0.1, 5)
    expect(right.heading).toBeCloseTo(Math.PI / 2, 5)

    const diagonal = stepEscape3DPlayer(gethsemane, player(0, 5.3), { x: 1, z: 1 }, 0.1)
    const moved = Math.hypot(diagonal.x - 0, diagonal.z - 5.3)
    expect(moved).toBeCloseTo(ESCAPE_3D_WALK_SPEED * 0.1, 5)
  })

  it('ignores deadzone input and clamps oversized frame times', () => {
    const idle = player(0.15, 5.35)
    expect(stepEscape3DPlayer(gethsemane, idle, { x: 0.03, z: 0.02 }, 0.1)).toBe(idle)
    const huge = stepEscape3DPlayer(gethsemane, idle, { x: 0, z: 1 }, 5)
    expect(idle.z - huge.z).toBeCloseTo(ESCAPE_3D_WALK_SPEED * 0.1, 5)
  })

  it('finds the closest anchor inside 2.3m and returns null outside it', () => {
    expect(closestEscape3DAnchor(gethsemane, player(0.15, 5.35))).toBeNull()
    const nearLamp = closestEscape3DAnchor(gethsemane, player(-0.25, 1.6))
    expect(nearLamp?.anchor.hotspotId).toBe('lantern')
    expect(nearLamp?.distance).toBeCloseTo(0.4, 5)

    // 반경 경계(2.3m 포함)만 따로 확인하기 위해 등잔 앵커 하나만 둔 장면을 쓴다.
    const singleLamp: Escape3DSceneConfig = {
      ...gethsemane,
      anchors: [getEscape3DAnchor(gethsemane, 'lantern')!],
    }
    const exactly = closestEscape3DAnchor(singleLamp, player(-0.25, 1.2 + 2.3))
    expect(exactly?.anchor.hotspotId).toBe('lantern')
    expect(exactly?.distance).toBeCloseTo(2.3, 5)
    expect(closestEscape3DAnchor(singleLamp, player(-0.25, 1.2 + 2.31))).toBeNull()
  })

  it('sorts nearby anchors by distance and picks the nearest first', () => {
    const nearby = nearbyEscape3DAnchors(gethsemane, player(-0.25, 1.8))
    expect(nearby.length).toBeGreaterThanOrEqual(2)
    expect(nearby[0]!.anchor.hotspotId).toBe('lantern')
    for (let i = 1; i < nearby.length; i++) {
      expect(nearby[i]!.distance).toBeGreaterThanOrEqual(nearby[i - 1]!.distance)
    }
  })

  it('shows the linen (active) and separate head cloth tags together at the tomb entrance', () => {
    // 무덤 입구 정면에 서면 세마포가 가장 가깝고, 머리 수건은 featured로 함께 붙는다.
    const standing = player(0.05, -3.75)
    const tags = visibleEscape3DTagAnchors(tomb, standing)
    expect(tags.map((entry) => entry.anchor.hotspotId)).toEqual(['linen', 'napkin'])
    expect(closestEscape3DAnchor(tomb, standing)?.anchor.hotspotId).toBe('linen')
    // 다른 곳에서는 featured가 붙지 않고 가장 가까운 하나만 보인다.
    expect(visibleEscape3DTagAnchors(tomb, player(4.2, 5.8))).toEqual([])
  })

  it('marks the moon, sunrise and galilee sun as sky anchors reachable from their ground spot', () => {
    const moon = getEscape3DAnchor(gethsemane, 'moon')!
    const sunrise = getEscape3DAnchor(tomb, 'sunrise')!
    const galileeSun = getEscape3DAnchor(galilee, 'sun')!
    expect(moon.sky).toBe(true)
    expect(sunrise.sky).toBe(true)
    expect(galileeSun.sky).toBe(true)
    expect(closestEscape3DAnchor(gethsemane, player(moon.interactX, moon.interactZ))?.anchor.hotspotId).toBe('moon')
    expect(closestEscape3DAnchor(tomb, player(sunrise.interactX, sunrise.interactZ))?.anchor.hotspotId).toBe('sunrise')
    expect(closestEscape3DAnchor(galilee, player(galileeSun.interactX, galileeSun.interactZ))?.anchor.hotspotId).toBe('sun')
  })

  it('keeps the galilee shore inside its bounds and blocks the boat, net and lamp rock', () => {
    expect(galilee.bounds).toEqual({ minX: -4.5, maxX: 4.5, minZ: -2.55, maxZ: 6.9 })
    // 물가(최북단)로 걸어가면 경계 안에서 멈춘다 — 물속으로 걸어 들어갈 수 없다.
    const shore = clampEscape3DWalk(galilee, 1.3, -99)
    expect(shore.z).toBeCloseTo(galilee.bounds.minZ + ESCAPE_3D_PLAYER_RADIUS, 5)
    expect(Math.hypot(shore.x - 1.3, shore.z + 2.35)).toBeLessThanOrEqual(ESCAPE_3D_INTERACT_RADIUS)
    // 나무배 · 그물 더미 · 등불 바위 충돌체 밖으로 밀려난다.
    for (const solid of galilee.colliders.slice(0, 3)) {
      const pushed = clampEscape3DWalk(galilee, solid.x, solid.z)
      expect(Math.hypot(pushed.x - solid.x, pushed.z - solid.z)).toBeGreaterThanOrEqual(
        solid.radius + ESCAPE_3D_PLAYER_RADIUS - 1e-6,
      )
    }
    // 해변 왼쪽 그물 더미 앞에 서면 그물이 가장 가깝고,
    // 물가(해) 앞에 서면 해가 근접 앵커가 된다.
    expect(closestEscape3DAnchor(galilee, player(-2.1, 1.5))?.anchor.hotspotId).toBe('net')
    expect(closestEscape3DAnchor(galilee, player(0.25, -2.25))?.anchor.hotspotId).toBe('sun')
    expect(closestEscape3DAnchor(galilee, player(2.9, 1.7))?.anchor.hotspotId).toBe('lantern')
    expect(closestEscape3DAnchor(galilee, player(0.78, -0.45))?.anchor.hotspotId).toBe('oars')
    expect(closestEscape3DAnchor(galilee, player(2.2, -0.3))?.anchor.hotspotId).toBe('boat')
  })
})

describe('escapeWorld3D — 문 · 새벽 빛 전환', () => {
  it('stays closed and dark until the room is solved', () => {
    expect(escape3DDoorProgress(false, 5000)).toBe(0)
    expect(escape3DTransition(false, 5000)).toEqual({ progress: 0, doorAngle: 0, dawn: 0 })
  })

  it('eases smoothly from 0 to 1 across the fixed duration and then stays open', () => {
    expect(escape3DDoorProgress(true, 0)).toBe(0)
    expect(escape3DDoorProgress(true, -500)).toBe(0)
    const mid = escape3DDoorProgress(true, ESCAPE_3D_DOOR_DURATION_MS / 2)
    expect(mid).toBeCloseTo(0.5, 5)
    expect(escape3DDoorProgress(true, ESCAPE_3D_DOOR_DURATION_MS)).toBe(1)
    expect(escape3DDoorProgress(true, ESCAPE_3D_DOOR_DURATION_MS * 4)).toBe(1)
    expect(escape3DDoorProgress(true, Number.NaN)).toBe(0)

    const quarter = escape3DTransition(true, ESCAPE_3D_DOOR_DURATION_MS / 4)
    const half = escape3DTransition(true, ESCAPE_3D_DOOR_DURATION_MS / 2)
    const full = escape3DTransition(true, ESCAPE_3D_DOOR_DURATION_MS)
    expect(quarter.progress).toBeLessThan(half.progress)
    expect(half.progress).toBeLessThan(full.progress)
    expect(quarter.doorAngle).toBeCloseTo(quarter.progress * 1.18, 5)
    expect(full.dawn).toBe(1)
    expect(full.doorAngle).toBeCloseTo(1.18, 5)
  })
})

describe('escapeWorld3D — 3D | 2D 보기 모드 저장', () => {
  it('defaults to 3d and parses only 2d as 2d', () => {
    expect(ESCAPE_3D_DEFAULT_VIEW_MODE).toBe('3d')
    expect(parseEscape3DViewMode(null)).toBe('3d')
    expect(parseEscape3DViewMode(undefined)).toBe('3d')
    expect(parseEscape3DViewMode('')).toBe('3d')
    expect(parseEscape3DViewMode('2d')).toBe('2d')
    expect(parseEscape3DViewMode('3d')).toBe('3d')
    expect(parseEscape3DViewMode('weird')).toBe('3d')
  })

  it('persists the view preference under its own key without touching escape progress', () => {
    const storage = memoryStorage()
    expect(ESCAPE_3D_VIEW_MODE_STORAGE_KEY).not.toBe(ESCAPE_STORAGE_KEY)
    expect(loadEscape3DViewMode(storage)).toBe('3d')
    expect(saveEscape3DViewMode(storage, '2d')).toBe(true)
    expect(storage.data.get(ESCAPE_3D_VIEW_MODE_STORAGE_KEY)).toBe('2d')
    expect(loadEscape3DViewMode(storage)).toBe('2d')
    expect(storage.data.has(ESCAPE_STORAGE_KEY)).toBe(false)
    expect(saveEscape3DViewMode(storage, '3d')).toBe(true)
    expect(loadEscape3DViewMode(storage)).toBe('3d')
  })

  it('falls back to 3d when storage throws and returns false when saving fails', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('quota')
      },
    }
    expect(loadEscape3DViewMode(broken)).toBe('3d')
    expect(saveEscape3DViewMode(broken, '2d')).toBe(false)
    expect(loadEscape3DViewMode(null)).toBe('3d')
    expect(saveEscape3DViewMode(undefined, '2d')).toBe(false)
  })

  it('resolves 3d only for supported rooms, with graceful 2d fallback', () => {
    const cases: [string, Escape3DViewMode, { fallback?: boolean }, Escape3DViewMode][] = [
      ['jesus-1', '3d', {}, '3d'],
      ['jesus-1', '2d', {}, '2d'],
      ['jesus-1', '3d', { fallback: true }, '2d'],
      ['jesus-4', '3d', {}, '3d'],
      ['jesus-5', '3d', {}, '3d'],
      ['jesus-4', '2d', {}, '2d'],
      ['jesus-5', '2d', {}, '2d'],
      ['jesus-4', '3d', { fallback: true }, '2d'],
      ['jesus-5', '3d', { fallback: true }, '2d'],
      ['jesus-2', '3d', {}, '2d'],
      ['jesus-3', '3d', {}, '2d'],
      ['newyear-1', '3d', {}, '2d'],
      ['acts-5', '3d', {}, '2d'],
    ]
    for (const [roomId, preference, options, expected] of cases) {
      expect(resolveEscape3DViewMode(roomId, preference, options), `${roomId}/${preference}`).toBe(expected)
    }
  })
})

describe('escapeWorld3D — 3D 캐릭터 선택 (바울 · 마리아)', () => {
  it('reuses BIBLE_WORLD_CHARACTERS for the supported paul/mary list', () => {
    expect(ESCAPE_3D_CHARACTERS).toEqual(BIBLE_WORLD_CHARACTERS.map(({ id, name }) => ({ id, name })))
    expect(ESCAPE_3D_CHARACTERS.map((character) => character.id)).toEqual(['paul', 'mary'])
    expect(ESCAPE_3D_CHARACTERS.map((character) => character.name)).toEqual(['바울', '마리아'])
    expect(ESCAPE_3D_DEFAULT_CHARACTER).toBe('paul')
  })

  it('resolves the initial character with URL query > localStorage > default paul', () => {
    expect(ESCAPE_3D_CHARACTER_STORAGE_KEY).toBe('unblind-escape-3d-character')
    expect(ESCAPE_3D_CHARACTER_STORAGE_KEY).not.toBe(ESCAPE_STORAGE_KEY)
    expect(ESCAPE_3D_CHARACTER_STORAGE_KEY).not.toBe(ESCAPE_3D_VIEW_MODE_STORAGE_KEY)
    expect(resolveEscape3DCharacter()).toBe('paul')
    expect(resolveEscape3DCharacter({ query: '', storage: null })).toBe('paul')
    // URL 쿼리 — character · avatar · preset 모두 paul|mary를 지원한다.
    expect(resolveEscape3DCharacter({ query: '?character=mary' })).toBe('mary')
    expect(resolveEscape3DCharacter({ query: 'character=paul' })).toBe('paul')
    expect(resolveEscape3DCharacter({ query: '?avatar=mary' })).toBe('mary')
    expect(resolveEscape3DCharacter({ query: '?preset=mary' })).toBe('mary')
    expect(resolveEscape3DCharacter({ query: new URLSearchParams('character=mary') })).toBe('mary')
    // 우선순위: character > avatar > preset.
    expect(resolveEscape3DCharacter({ query: '?avatar=mary&character=paul' })).toBe('paul')
    expect(resolveEscape3DCharacter({ query: '?preset=paul&avatar=mary' })).toBe('mary')
    // localStorage 저장값.
    expect(loadEscape3DCharacter(memoryStorage({ [ESCAPE_3D_CHARACTER_STORAGE_KEY]: 'mary' }))).toBe('mary')
    expect(
      resolveEscape3DCharacter({ storage: memoryStorage({ [ESCAPE_3D_CHARACTER_STORAGE_KEY]: 'mary' }) }),
    ).toBe('mary')
    // URL 쿼리가 저장값보다 우선한다.
    expect(
      resolveEscape3DCharacter({
        query: '?character=paul',
        storage: memoryStorage({ [ESCAPE_3D_CHARACTER_STORAGE_KEY]: 'mary' }),
      }),
    ).toBe('paul')
  })

  it('falls back cleanly for unknown or broken values', () => {
    expect(escape3DCharacterFromQuery('?character=moses')).toBeNull()
    expect(escape3DCharacterFromQuery('?avatar=bogus&character=mary')).toBe('mary')
    expect(escape3DCharacterFromQuery(null)).toBeNull()
    expect(resolveEscape3DCharacter({ query: '?character=moses' })).toBe('paul')
    expect(
      resolveEscape3DCharacter({
        query: '?character=moses',
        storage: memoryStorage({ [ESCAPE_3D_CHARACTER_STORAGE_KEY]: 'mary' }),
      }),
    ).toBe('mary')
    expect(loadEscape3DCharacter(memoryStorage({ [ESCAPE_3D_CHARACTER_STORAGE_KEY]: 'bogus' }))).toBe('paul')
    expect(loadEscape3DCharacter(null)).toBe('paul')
    const broken = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('quota')
      },
    }
    expect(loadEscape3DCharacter(broken)).toBe('paul')
    expect(saveEscape3DCharacter(broken, 'mary')).toBe(false)
    expect(saveEscape3DCharacter(null, 'mary')).toBe(false)
  })

  it('persists the chosen character under its own key without touching progress or view mode', () => {
    const storage = memoryStorage()
    expect(saveEscape3DCharacter(storage, 'mary')).toBe(true)
    expect(storage.data.get(ESCAPE_3D_CHARACTER_STORAGE_KEY)).toBe('mary')
    expect(loadEscape3DCharacter(storage)).toBe('mary')
    expect(saveEscape3DCharacter(storage, 'paul')).toBe(true)
    expect(loadEscape3DCharacter(storage)).toBe('paul')
    expect(storage.data.has(ESCAPE_STORAGE_KEY)).toBe(false)
    expect(storage.data.has(ESCAPE_3D_VIEW_MODE_STORAGE_KEY)).toBe(false)
  })
})

describe('escapeWorld3D — 로비 3D 배지 판정', () => {
  it('detects 3D-capable themes without hardcoding and lists their room numbers', () => {
    const jesus = getTheme('jesus')
    expect(hasEscape3DRooms(jesus)).toBe(true)
    expect(escape3DRoomNumbers(jesus)).toEqual([1, 4, 5])
    expect(hasEscape3DRooms(getTheme('new-year'))).toBe(false)
    expect(escape3DRoomNumbers(getTheme('new-year'))).toEqual([])
    expect(hasEscape3DRooms(getTheme('old-testament'))).toBe(false)
    expect(hasEscape3DRooms(getTheme('acts'))).toBe(false)
    expect(hasEscape3DRooms(null)).toBe(false)
    expect(escape3DRoomNumbers(undefined)).toEqual([])
    // 특정 테마 id가 아니라 방 목록에서 판정한다.
    expect(hasEscape3DRooms({ rooms: [{ id: 'jesus-2' }, { id: 'jesus-5' }] })).toBe(true)
    expect(escape3DRoomNumbers({ rooms: [{ id: 'jesus-2' }, { id: 'jesus-5' }] })).toEqual([2])
  })
})

describe('escapeWorld3D — 화면 태그 클램프', () => {
  const viewport = { width: 390, height: 844 }

  it('leaves an in-range tag untouched', () => {
    expect(clampEscape3DTagPosition(195, 420, viewport, { tagWidth: 150, tagHeight: 36 })).toEqual({
      left: 195,
      top: 420,
      clamped: false,
    })
  })

  it('keeps tags below the top HUD and above the bottom controls', () => {
    const top = clampEscape3DTagPosition(195, 10, viewport, { tagWidth: 150, tagHeight: 36 })
    expect(top.clamped).toBe(true)
    expect(top.top).toBeGreaterThanOrEqual(132 + 18)
    const bottom = clampEscape3DTagPosition(195, 840, viewport, { tagWidth: 150, tagHeight: 36 })
    expect(bottom.clamped).toBe(true)
    expect(bottom.top).toBeLessThanOrEqual(844 - 178 - 18)
  })

  it('clamps horizontally inside the padding and survives NaN', () => {
    const left = clampEscape3DTagPosition(-50, 400, viewport, { tagWidth: 150, tagHeight: 36 })
    expect(left.left).toBe(8 + 75)
    const right = clampEscape3DTagPosition(999, 400, viewport, { tagWidth: 150, tagHeight: 36 })
    expect(right.left).toBe(390 - 8 - 75)
    const nan = clampEscape3DTagPosition(Number.NaN, Number.NaN, viewport)
    expect(Number.isFinite(nan.left)).toBe(true)
    expect(Number.isFinite(nan.top)).toBe(true)
  })
})

describe('escapeWorld3D — 통합 · 안전 경계 (소스 검증)', () => {
  it('reuses bibleEscape.ts answer logic and progress format untouched', () => {
    const source = read('../src/lib/bibleEscape.ts')
    expect(source).toContain("export const ESCAPE_STORAGE_KEY = 'unblind-bible-escape-v1'")
    expect(source).toContain('export function isPuzzleSolved')
    // 갈릴리 해변(jesus-1)의 키워드 퍼즐 — 정답은 '안드레'.
    const galileeRoom = getRoom('jesus', 0)!
    expect(galileeRoom.puzzle.kind).toBe('keyword')
    expect(isPuzzleSolved(galileeRoom, '안드레')).toBe(true)
    expect(isPuzzleSolved(galileeRoom, ' 안드레 ')).toBe(true)
    expect(isPuzzleSolved(galileeRoom, '베드로')).toBe(false)
    expect(galileeRoom.clues.map((clue) => clue.id)).toEqual(['net', 'boat', 'oars', 'lantern'])
    expect(galileeRoom.clues.find((clue) => clue.id === 'lantern')?.label).toBe('새벽 등불')
    expect(galileeRoom.hints).toHaveLength(3)
    // 두 방의 정답·단서·힌트는 그대로다.
    const geth = getRoom('jesus', 3)!
    const tombRoom = getRoom('jesus', 4)!
    expect(isPuzzleSolved(geth, ['enter', 'pray1', 'sleep', 'rise'])).toBe(true)
    expect(isPuzzleSolved(geth, ['sleep', 'enter', 'rise', 'pray1'])).toBe(false)
    expect(isPuzzleSolved(tombRoom, '세마포')).toBe(true)
    expect(isPuzzleSolved(tombRoom, '수건')).toBe(false)
    expect(geth.hints).toHaveLength(3)
    expect(tombRoom.clues).toHaveLength(4)
    // 3D 모듈은 진행 상태 저장 키를 건드리지 않는다.
    const world3d = read('../src/app/escape/EscapeWorld3D.tsx')
    const sceneSource = read('../src/app/escape/escape3dScenes.ts')
    expect(world3d).not.toContain(ESCAPE_STORAGE_KEY)
    expect(sceneSource).not.toContain(ESCAPE_STORAGE_KEY)
  })

  it('loads the 3D viewport only on the client via next/dynamic with ssr:false', () => {
    const room = read('../src/app/escape/EscapeRoom.tsx')
    expect(room).toContain("import dynamic from 'next/dynamic'")
    expect(room).toMatch(/dynamic\(\(\) => import\('\.\/EscapeWorld3D'\),\s*\{\s*ssr:\s*false\s*\}\)/)
    expect(room).toContain('resolveEscape3DViewMode')
    expect(room).toContain('loadEscape3DViewMode')
    expect(room).toContain('saveEscape3DViewMode')
    expect(room).toContain('onFallbackTo2D={handleFallbackTo2D}')
    expect(room).toContain('onToggleView={handleToggleView}')
    expect(room).toContain('data-view-mode="2d"')
    // 기존 2D 플레이·시트·모달·공유·관리자 게이팅은 그대로 남아 있다.
    expect(room).toContain('data-hotspot={spot.id}')
    expect(room).toMatch(/<Portal>\s*<ClueSheet/)
    expect(room).toMatch(/<Portal>\s*<RoomClearModal/)
    expect(room).toContain('isAdmin &&')
    expect(room).toContain('buildShareText')
    expect(room).toContain('showHints: isAdmin')
  })

  it('implements the 3D viewport with joystick, keyboard, avatar, tags, sheets and leak-free disposal', () => {
    const world = read('../src/app/escape/EscapeWorld3D.tsx')
    const scene = read('../src/app/escape/escape3dScenes.ts')
    // 입력: 터치 조이스틱 + WASD/방향키.
    expect(world).toContain("import { WorldJoystick } from '@/app/pray/WorldJoystick'")
    expect(world).toContain("'KeyW'")
    expect(world).toContain("'ArrowUp'")
    expect(world).toContain('stepEscape3DPlayer')
    // HUD — 승인 목업의 구성 요소.
    expect(world).toContain('단서')
    expect(world).toContain('살펴보기')
    expect(world).toContain('퍼즐 풀기')
    expect(world).toContain('단서 챙기고 계속 이동')
    expect(world).toContain('문 열림 ·')
    expect(world).toContain('BIBLE ESCAPE · 3D')
    expect(world).toContain('data-view-mode="3d"')
    expect(world).toContain('data-world-tag={anchorId}')
    expect(world).toContain('data-3d-look')
    expect(world).toContain('data-3d-puzzle-open')
    // 1세기 토기 등잔 인라인 SVG — 붉은 등롱 이모지 대신 겟세마네·갈릴리 해변 등잔 단서에 쓴다.
    expect(world).toContain('ClayOilLampIcon')
    expect(world).toContain("room.id === 'jesus-1' || room.id === 'jesus-4'")
    expect(world).toContain("clue.id === 'lantern'")
    expect(world).not.toContain('🏮')
    // 관리자 전용 힌트 게이팅 유지.
    expect(world).toContain('{isAdmin && (')
    expect(world).toContain('onRevealHint')
    // 접근성: 대화상자 · 포커스 · Esc 닫기.
    expect(world).toContain('role="dialog"')
    expect(world).toContain('aria-modal="true"')
    expect(world).toContain("event.key !== 'Escape'")
    // WebGL 손실·초기화 실패 → 2D 자동 폴백.
    expect(world).toContain('webglcontextlost')
    expect(world).toContain('onFallbackTo2D')
    // 정리: rAF 취소 · 렌더러/지오메트리/재질/텍스처/아바타 dispose.
    expect(world).toContain('cancelAnimationFrame')
    expect(scene).toContain('geometries.forEach((geometry) => {')
    expect(scene).toContain('builder.materials.forEach((material) => material.dispose())')
    expect(scene).toContain('builder.textures.forEach((texture) => texture.dispose())')
    expect(scene).toContain('releaseAuthored()')
    expect(scene).toContain('releaseFallback()')
    expect(scene).toContain('avatars.dispose()')
    expect(scene).toContain('avatar.dispose()')
    expect(scene).toContain('forceContextLoss')
    expect(scene).toContain('webgl.dispose()')
    // Bible World 패턴 재사용: 아바타(sit 자세로 잠든 제자) · PCFShadowMap 정적 베이크 · 발밑 그림자.
    expect(scene).toContain("from '../pray/unblindWorldAvatar'")
    expect(scene).toContain("pose: 'sit'")
    expect(scene).toContain('PCFShadowMap')
    expect(scene).toMatch(/shadowMap\.autoUpdate\s*=\s*false/)
    expect(scene).toContain('shadowMap.needsUpdate = true')
    expect(scene).toContain('createPlayerShadow')
    // Raycaster 탭 판정.
    expect(scene).toContain('pickAnchor')
    expect(scene).toContain('Raycaster')
    expect(scene).toContain('intersectSphere')
  })

  it('builds the galilee (jesus-1) morning lake scene with water, boat, net, oars and clay lamp', () => {
    const scene = read('../src/app/escape/escape3dScenes.ts')
    expect(scene).toContain('function buildGalilee')
    expect(scene).toContain("config.kind === 'galilee'")
    expect(scene).toContain('makeBoatHullGeometry')
    expect(scene).toContain('makeBoatRimCurve')
    expect(scene).toContain('addReeds')
    expect(scene).toContain('createProximityRing')
    expect(scene).toContain('pathLightTexture')
    // 해변 · 호수 · 해 · 등잔.
    expect(scene).toContain('갈릴리 호수')
    expect(scene).toContain('sunColumnTexture')
    expect(scene).toContain('waterTile')
    expect(scene).toContain('createClayOilLamp')
    // 클리어 전환: 빛의 길과 햇살 광선.
    expect(scene).toContain('lightPath')
    expect(scene).toContain('waterPath')
    expect(scene).toContain('sunRays')
    expect(scene).toContain('pathMaterial.opacity = dawn')
    expect(scene).toContain('waterPathMat.opacity = dawn')
    // 기존 겟세마네 · 빈 무덤 빌더는 그대로 유지된다.
    expect(scene).toContain('function buildGethsemane')
    expect(scene).toContain('function buildTomb')
  })

  it('shows the lobby 3D badge through the pure helper instead of hardcoding', () => {
    const lobby = read('../src/app/escape/EscapeLobby.tsx')
    expect(lobby).toContain('hasEscape3DRooms')
    expect(lobby).toContain('escape3DRoomNumbers')
    expect(lobby).toContain('data-lobby-3d-badge')
    expect(lobby).toContain('3D')
    const css = read('../src/app/escape/escape.module.css')
    expect(css).toContain('.cover3dChip')
    expect(css).toContain('.cover3dMark')
  })

  it('ships the Liquid Glass HUD styles for both color schemes and reduced motion', () => {
    const css = read('../src/app/escape/escape3d.module.css')
    expect(css).toContain('blur(22px)')
    expect(css).toContain('#e8c67c')
    expect(css).toContain('#070a14')
    expect(css).toContain('@media (prefers-color-scheme: light)')
    expect(css).toContain('@media (prefers-reduced-motion: reduce)')
    expect(css).toContain('prefers-reduced-transparency')
    expect(css).toContain('env(safe-area-inset-top')
    expect(css).toContain('env(safe-area-inset-bottom')
    // 2D 토글 스위치도 기존 방탈출 시트와 같은 토큰을 쓴다.
    const escapeCss = read('../src/app/escape/escape.module.css')
    expect(escapeCss).toContain('.viewToggleRow')
  })

  it('keeps the pure scene config module free of React and Three.js', () => {
    const lib = read('../src/lib/escapeWorld3D.ts')
    expect(lib).not.toMatch(/from ['"]three['"]/)
    expect(lib).not.toMatch(/from ['"]react['"]/)
    expect(lib).not.toMatch(/from ['"]\.\.\/app/)
  })

  it('swaps the player avatar to the Bible World paul/mary GLB with fallback, guard and leak-free disposal', () => {
    const scene = read('../src/app/escape/escape3dScenes.ts')
    const world = read('../src/app/escape/EscapeWorld3D.tsx')
    const css = read('../src/app/escape/escape3d.module.css')
    // 바이블 월드 GLB 아바타 풀 재사용 — paul-v1.glb / mary-pixel-v2.glb.
    expect(scene).toContain("from '../pray/bibleWorldAvatarPool'")
    expect(scene).toContain('createBibleWorldAvatarPool(')
    expect(scene).toContain('avatars.ensure(')
    expect(scene).toContain('avatars.create(wanted, playerMotion)')
    expect(scene).toContain('avatars.dispose()')
    expect(scene).not.toContain('loadBibleWorldAvatarSource(')
    // 초기 렌더 · 로딩 중 · 실패 시 기존 createWorldAvatar 폴백 유지, 준비되면 교체.
    expect(scene).toContain('createWorldAvatar(presetFor(character))')
    expect(scene).toContain('releaseFallback()')
    expect(scene).toContain('releaseAuthored()')
    expect(scene.match(/part\.castShadow = false/g)?.length ?? 0).toBeGreaterThanOrEqual(2)
    expect(scene.match(/part\.receiveShadow = true/g)?.length ?? 0).toBeGreaterThanOrEqual(2)
    expect(scene).toContain('createPlayerShadow')
    // 방탈출 이동 속도 상수에 맞춘 Idle/Walk/Run 모션.
    expect(scene).toContain('walkSpeed: ESCAPE_3D_WALK_SPEED')
    expect(scene).toContain('runThreshold: ESCAPE_3D_WALK_SPEED + 0.35')
    expect(scene).toContain('runSpeed: ESCAPE_3D_WALK_SPEED * (5 / 3)')
    // 런타임 바울 ↔ 마리아 전환 + 세대/선택 가드(늦게 끝난 요청이 현재 선택을 덮지 않음).
    expect(scene).toContain('setCharacter(character)')
    expect(scene).toContain('activeCharacter')
    expect(scene).toContain('generation !== playerAvatarScope.generation')
    expect(scene).toContain('avatars.ensure(next)')
    expect(scene).toContain('avatarState()')
    // UI — 바이블 월드 상수 재사용, 미니멀 전환 버튼, 저장 + world.setCharacter.
    expect(world).toContain('ESCAPE_3D_CHARACTERS')
    expect(world).toContain('resolveEscape3DCharacter')
    expect(world).toContain('saveEscape3DCharacter')
    expect(world).toContain('data-character-option')
    expect(world).toContain('worldRef.current?.setCharacter(next)')
    expect(world).not.toContain('ESCAPE_3D_DEFAULT_AVATAR_PRESET')
    expect(css).toContain('.characterToggle')
    expect(css).toContain('.characterOptionActive')
    // 겟세마네 잠든 세 제자 NPC는 기존 절차적 아바타 그대로 — 플레이어만 교체한다.
    expect(scene).toContain('sleepingSpecs')
    expect(scene).toContain('sleepers.forEach(({ avatar }) => avatar.dispose())')
  })

  it('keeps the escape 3D modules decoupled from bibleEscape state and supabase migrations', () => {
    const bibleEscape = read('../src/lib/bibleEscape.ts')
    const scene = read('../src/app/escape/escape3dScenes.ts')
    const world = read('../src/app/escape/EscapeWorld3D.tsx')
    const lib = read('../src/lib/escapeWorld3D.ts')
    expect(bibleEscape).not.toContain('bibleWorldAvatarPool')
    expect(bibleEscape).not.toContain('Escape3DWorld')
    expect(scene).not.toContain('supabase/migrations')
    expect(world).not.toContain('supabase/migrations')
    expect(lib).not.toContain('supabase/migrations')
  })
})
