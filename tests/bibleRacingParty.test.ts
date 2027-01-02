import { describe, expect, it } from 'vitest'
import { getCourse } from '@/lib/bibleRacing/course.mjs'
import { ITEMS, makeRacer, PHYSICS, pickItem, rankRacers, stepRacer, STEP_MS } from '@/lib/bibleRacing/physics.mjs'
import { CAMERA_TIMING, findPack, selectCameraDirector, type CameraEvent, type CameraState } from '@/lib/bibleRacing/cameraDirector'
import { RACER_COLORS, RACE_PARTY, type Racer } from '@/lib/bibleRacing/protocol'

const drive = (now: number) => ({ active: true, receivedAt: now, steer: 0, boost: false, brake: false })

type Player = { slot: number; racer: ReturnType<typeof makeRacer> }

function tickParty(players: Player[], course: ReturnType<typeof getCourse>, elapsed: number, inputs?: (p: Player, now: number) => Parameters<typeof stepRacer>[1]) {
  const now = elapsed * STEP_MS
  const active = players.map((p) => p.racer).filter((r) => r.status === 'racing')
  let leadS = 0
  for (const r of active) leadS = Math.max(leadS, r.s)
  for (const p of players) {
    const r = p.racer
    if (r.status !== 'racing') continue
    let ahead = 0
    for (const other of active) {
      if (other === r) continue
      if (other.checkpoint > r.checkpoint || (other.checkpoint === r.checkpoint && other.s > r.s)) ahead++
    }
    const context = active.length > 1 ? { racers: active, rankRatio: ahead / Math.max(1, active.length - 1), leadS, count: active.length } : null
    stepRacer(r, inputs ? inputs(p, now) : drive(now), now, elapsed * STEP_MS, course, context)
  }
  rankRacers(players)
}

describe('바이블레이싱 대인원 그리드', () => {
  it.each([2, 4, 6, 8, 12, 16, 24, 50])('%i명이 모두 트랙 안의 서로 겹치지 않는 그리드에 선다', (count) => {
    const course = getCourse(1)
    const slots = Array.from({ length: count }, (_, i) => makeRacer(i, count, 'racing'))
    for (const racer of slots) {
      expect(racer.s).toBeGreaterThanOrEqual(0)
      expect(Math.abs(racer.x)).toBeLessThanOrEqual(course.halfWidthAt(racer.s) - 1.5)
    }
    for (let i = 0; i < slots.length; i++) {
      for (let j = i + 1; j < slots.length; j++) {
        expect(Math.hypot(slots[i].x - slots[j].x, slots[i].s - slots[j].s)).toBeGreaterThan(2.2)
      }
    }
  })

  it('16·24·50명은 6열 스태거드 그리드로 출발하며 최대 수용 인원은 50명이다', () => {
    expect(RACE_PARTY).toEqual({ defaultCapacity: 16, maxCapacity: 50 })
    const course = getCourse(1)
    const sixteen = Array.from({ length: 16 }, (_, i) => makeRacer(i, 16, 'racing'))
    const twentyFour = Array.from({ length: 24 }, (_, i) => makeRacer(i, 24, 'racing'))
    const fifty = Array.from({ length: 50 }, (_, i) => makeRacer(i, 50, 'racing'))
    const rows = (list: typeof sixteen) => new Set(list.map((r) => Math.round(r.s * 10) / 10)).size
    expect(rows(sixteen)).toBe(3)
    expect(rows(twentyFour)).toBe(4)
    expect(rows(fifty)).toBe(9)
    expect(Math.max(...twentyFour.map((r) => r.s))).toBeLessThan(8)
    // front row is ahead of the back row, all inside the 12 m half-width straight
    expect(sixteen[0].s).toBeGreaterThan(sixteen[15].s)
    expect(Math.max(...twentyFour.map((r) => Math.abs(r.x)))).toBeLessThanOrEqual(course.halfWidthAt(0) - 3)
    // 50 racers: every slot stays inside the start straight, clear of every
    // feature of the first section (obstacle at 52 m, checkpoint at 118 m).
    const backRow = Math.max(...fifty.map((r) => r.s))
    expect(backRow).toBeLessThan(20)
    expect(backRow).toBeGreaterThanOrEqual(0)
    expect(Math.max(...fifty.map((r) => Math.abs(r.x)))).toBeLessThanOrEqual(course.halfWidthAt(0) - 3)
    const firstObstacle = Math.min(...course.obstacles.map((o: { s: number; radius: number }) => o.s - o.radius))
    const firstJump = Math.min(...course.jumps.map((j: { s: number; length: number }) => j.s - j.length / 2))
    expect(backRow + PHYSICS.playerRadius).toBeLessThan(firstObstacle)
    expect(backRow + PHYSICS.playerRadius).toBeLessThan(firstJump)
    expect(backRow + PHYSICS.playerRadius).toBeLessThan(course.checkpoints[0])
    expect(new Set(fifty.map((r) => `${r.s},${r.x}`)).size).toBe(50)
  })

  it('1인 플레이(컨텍스트 없음)는 기존 물리와 동일하게 유지된다', () => {
    const course = getCourse(1)
    const solo = makeRacer(0, 1, 'racing')
    const open = makeRacer(0, 1, 'racing')
    for (let i = 1; i <= 240; i++) {
      const now = i * STEP_MS
      stepRacer(solo, drive(now), now, now, course)
      stepRacer(open, drive(now), now, now, course)
    }
    expect(solo.speed).toBeCloseTo(open.speed, 10)
    expect(solo.s).toBeCloseTo(open.s, 10)
    expect(solo.rubberband).toBe(1)
    expect(solo.drafting).toBe(false)
    expect(solo.item).toBeNull()
  })

  it('50가지 색이 서로 겹치지 않고 쉰 명 모두 고유 색을 받으며 기존 24색은 그대로다', () => {
    expect(RACER_COLORS).toHaveLength(50)
    expect(new Set(RACER_COLORS.map((c) => c.toLowerCase())).size).toBe(50)
    expect(RACER_COLORS.every((c) => /^#[0-9a-f]{6}$/i.test(c))).toBe(true)
    expect(RACER_COLORS.slice(0, 8)).toEqual(['#ff8955', '#6fe6ff', '#ffda75', '#9ef197', '#ef92ff', '#a4acff', '#ffd0df', '#81f5db'])
    expect(RACER_COLORS.slice(0, 24)).toEqual([
      '#ff8955', '#6fe6ff', '#ffda75', '#9ef197', '#ef92ff', '#a4acff', '#ffd0df', '#81f5db',
      '#ff5d73', '#ffb347', '#b8f24a', '#3ddc97', '#37c8ff', '#5b8cff', '#b07cff', '#ff7ad9',
      '#ffe066', '#7cf5c4', '#ff9e7a', '#c9d1ff', '#d4f56a', '#ff6b9e', '#4fe3e3', '#f2f7fb',
    ])
  })
})

describe('바이블레이싱 마리오카트식 역전 밸런스', () => {
  it('러버밴딩: 1등은 느려지고 꼴찌는 빨라진다', () => {
    const course = getCourse(1)
    const leader = makeRacer(0, 2, 'racing')
    const trailer = makeRacer(1, 2, 'racing')
    Object.assign(leader, { s: 100, x: 0, speed: 24, checkpoint: 0 })
    Object.assign(trailer, { s: 70, x: 0, speed: 24, checkpoint: 0 })
    const racers = [leader, trailer]
    for (let i = 0; i < 120; i++) {
      const now = i * STEP_MS
      stepRacer(leader, drive(now), now, now, course, { racers, rankRatio: 0, leadS: 100, count: 2 })
      stepRacer(trailer, drive(now), now, now, course, { racers, rankRatio: 1, leadS: 100, count: 2 })
    }
    expect(leader.rubberband).toBeCloseTo(1 - PHYSICS.rubberbandSlow, 3)
    expect(trailer.rubberband).toBeGreaterThanOrEqual(1.12)
    expect(leader.speed).toBeLessThan(23.5)
    expect(trailer.speed).toBeGreaterThan(24 * 1.1)
    // 20m 넘게 뒤처지면 거리 보너스까지 더해진다.
    const far = makeRacer(0, 2, 'racing')
    far.s = 60
    stepRacer(far, drive(0), 0, STEP_MS, course, { racers: [far], rankRatio: 0, leadS: 100, count: 2 })
    expect(far.rubberband).toBeCloseTo(1 - PHYSICS.rubberbandSlow + 20 * PHYSICS.gapBonusPerMeter, 3)
  })

  it('16명 레이스에서 선두가 여러 번 바뀌고 꼴찌 출발 선수가 우승한다', () => {
    const course = getCourse(1)
    const players: Player[] = Array.from({ length: 16 }, (_, i) => ({ slot: i, racer: makeRacer(i, 16, 'racing') }))
    let elapsed = 0
    let leadChanges = 0
    let leaderSlot: number | null = null
    while (players.some((p) => p.racer.status === 'racing') && elapsed < 65000 / STEP_MS) {
      tickParty(players, course, ++elapsed)
      const leader = players.slice().sort((a, b) => a.racer.rank - b.racer.rank)[0]
      if (leader.racer.status === 'racing' && leaderSlot !== null && leader.slot !== leaderSlot) leadChanges++
      if (leader.racer.status === 'racing') leaderSlot = leader.slot
    }
    expect(players.every((p) => p.racer.status === 'finished' && p.racer.checkpoint === course.checkpoints.length)).toBe(true)
    expect(leadChanges).toBeGreaterThanOrEqual(3)
    const winner = players.slice().sort((a, b) => a.racer.rank - b.racer.rank)[0]
    expect(winner.slot).not.toBe(0)
    const spread = Math.max(...players.map((p) => p.racer.finishMs!)) - Math.min(...players.map((p) => p.racer.finishMs!))
    expect(spread).toBeLessThan(6000)
  })

  it('50명 레이스에서 전원이 완주하고 선두가 여러 번 바뀐다', () => {
    const course = getCourse(1)
    const players: Player[] = Array.from({ length: 50 }, (_, i) => ({ slot: i, racer: makeRacer(i, 50, 'racing') }))
    let elapsed = 0
    let leadChanges = 0
    let leaderSlot: number | null = null
    while (players.some((p) => p.racer.status === 'racing') && elapsed < 65000 / STEP_MS) {
      tickParty(players, course, ++elapsed)
      const leader = players.slice().sort((a, b) => a.racer.rank - b.racer.rank)[0]
      if (leader.racer.status === 'racing' && leaderSlot !== null && leader.slot !== leaderSlot) leadChanges++
      if (leader.racer.status === 'racing') leaderSlot = leader.slot
    }
    expect(players.every((p) => p.racer.status === 'finished' && p.racer.checkpoint === course.checkpoints.length)).toBe(true)
    expect(new Set(players.map((p) => p.racer.finishMs)).size).toBeGreaterThan(20)
    expect(leadChanges).toBeGreaterThanOrEqual(3)
    const spread = Math.max(...players.map((p) => p.racer.finishMs!)) - Math.min(...players.map((p) => p.racer.finishMs!))
    expect(spread).toBeLessThan(9000)
  })

  it('서버가 미리 계산한 context.draft는 인라인 슬립스트림 스캔과 같은 결과를 만든다', () => {
    const course = getCourse(1)
    const setup = () => {
      const follower = makeRacer(0, 2, 'racing')
      const blocker = makeRacer(1, 2, 'racing')
      Object.assign(follower, { s: 60, x: 0, speed: 14, boost: 0, checkpoint: 0 })
      Object.assign(blocker, { s: 70, x: 1.2 })
      return { follower, blocker }
    }
    const inline = setup()
    const precomputed = setup()
    stepRacer(inline.follower, drive(0), 0, STEP_MS, course, { racers: [inline.follower, inline.blocker], rankRatio: 0.5, leadS: 70, count: 2 })
    stepRacer(precomputed.follower, drive(0), 0, STEP_MS, course, { racers: [precomputed.follower, precomputed.blocker], rankRatio: 0.5, leadS: 70, count: 2, draft: true })
    expect(inline.follower.drafting).toBe(true)
    expect(precomputed.follower.drafting).toBe(true)
    expect(precomputed.follower.boost).toBeCloseTo(inline.follower.boost, 12)
    expect(precomputed.follower.speed).toBeCloseTo(inline.follower.speed, 12)
    const clear = setup()
    stepRacer(clear.follower, drive(0), 0, STEP_MS, course, { racers: [clear.follower, clear.blocker], rankRatio: 0.5, leadS: 70, count: 2, draft: false })
    expect(clear.follower.drafting).toBe(false)
    expect(clear.follower.speed).toBeLessThan(inline.follower.speed)
  })

  it('슬립스트림: 바로 앞 3~16m, 옆 2.4m 안의 주자를 뒤따르면 드래프트 가속과 부스트 충전이 붙는다', () => {
    const course = getCourse(1)
    const follower = makeRacer(0, 2, 'racing')
    const blocker = makeRacer(1, 2, 'racing')
    const alone = makeRacer(0, 2, 'racing')
    for (const r of [follower, blocker, alone]) Object.assign(r, { s: 60, x: 0, speed: 14, boost: 0, checkpoint: 0 })
    Object.assign(blocker, { s: 70, x: 1.2 })
    stepRacer(follower, drive(0), 0, STEP_MS, course, { racers: [follower, blocker], rankRatio: 0.5, leadS: 70, count: 2 })
    stepRacer(alone, drive(0), 0, STEP_MS, course, { racers: [alone, makeRacer(1, 2, 'racing')], rankRatio: 0.5, leadS: 60, count: 2 })
    expect(follower.drafting).toBe(true)
    expect(follower.boost).toBeGreaterThan(alone.boost)
    expect(follower.speed).toBeGreaterThan(alone.speed + 3.2 * STEP_MS / 1000 - 1e-6)

    // Too far sideways or behind gap bounds does not draft.
    const wide = makeRacer(0, 2, 'racing')
    const other = makeRacer(1, 2, 'racing')
    Object.assign(wide, { s: 60, x: 0, speed: 14, checkpoint: 0 })
    Object.assign(other, { s: 70, x: 3.5 })
    stepRacer(wide, drive(0), 0, STEP_MS, course, { racers: [wide, other], rankRatio: 0.5, leadS: 70, count: 2 })
    expect(wide.drafting).toBe(false)
  })

  it('축복 오브: 통과하면 순위에 맞는 오브를 얻고 0.6초 뒤 자동 발동된다', () => {
    const course = getCourse(1)
    const orb = course.items[0]
    const racer = makeRacer(0, 2, 'racing')
    const partner = makeRacer(1, 2, 'racing')
    Object.assign(racer, { s: orb.s - 0.5, x: orb.x, speed: 16, checkpoint: 0 })
    Object.assign(partner, { s: orb.s - 30, x: 0, speed: 12, checkpoint: 0 })
    const ctx = { racers: [racer, partner], rankRatio: 0.7, leadS: racer.s, count: 2 }
    let elapsed = 0
    while (!racer.item && elapsed < 30) {
      elapsed++
      stepRacer(racer, drive(elapsed * STEP_MS), elapsed * STEP_MS, elapsed * STEP_MS, course, ctx)
    }
    expect(racer.item).not.toBeNull()
    expect(ITEMS).toContain(racer.item)
    expect(racer.itemCount).toBe(1)

    const picked = racer.item
    // Auto activation 0.6 s after pickup (or immediately on boost press).
    let guard = 0
    while (racer.item && guard < 200) {
      guard++
      elapsed++
      stepRacer(racer, drive(elapsed * STEP_MS), elapsed * STEP_MS, elapsed * STEP_MS, course, ctx)
    }
    expect(racer.item).toBeNull()
    if (picked === 'golden') {
      expect(racer.goldenTime).toBeGreaterThan(0)
      expect(racer.immunity).toBeGreaterThan(0)
    } else if (picked === 'wind') {
      expect(racer.windTime).toBeGreaterThan(0)
    } else {
      expect(racer.shield).toBe(true)
    }
    expect(guard * STEP_MS).toBeGreaterThanOrEqual(PHYSICS.itemAutoUseMs - STEP_MS * 2)
  })

  it('상위권은 wind/shield, 중·하위권은 golden/wind를 받는다', () => {
    const top = new Set<string>()
    const low = new Set<string>()
    for (let i = 0; i < 60; i++) {
      for (const seed of [0.05, 0.2, 0.4, 0.55, 0.7, 0.9]) {
        top.add(pickItem(0.2, seed + i * 0.01))
        low.add(pickItem(0.8, seed + i * 0.01))
      }
    }
    expect([...top].sort()).toEqual(['shield', 'wind'])
    expect([...low].sort()).toEqual(['golden', 'wind'])
  })

  it('보호막은 장애물 충돌을 한 번 막고, 황금 대시는 더 빠른 최고 속도를 낸다', () => {
    const course = getCourse(1)
    const rock = course.obstacles[0]
    const blocked = makeRacer(0, 2, 'racing')
    Object.assign(blocked, { s: rock.s - 0.05, x: rock.x, speed: 14, checkpoint: 0, shield: true, immunity: 0 })
    stepRacer(blocked, drive(0), 0, STEP_MS, course, { racers: [blocked, makeRacer(1, 2, 'racing')], rankRatio: 0.5, leadS: rock.s, count: 2 })
    expect(blocked.event).toBe('block')
    expect(blocked.shield).toBe(false)
    expect(blocked.speed).toBeGreaterThan(13)

    const dashed = makeRacer(0, 2, 'racing')
    const normal = makeRacer(1, 2, 'racing')
    for (const r of [dashed, normal]) Object.assign(r, { s: 30, x: 0, speed: 24, checkpoint: 0 })
    Object.assign(dashed, { goldenTime: 1.9, immunity: 1.9 })
    const ctx = { racers: [dashed, normal], rankRatio: 0.5, leadS: 30, count: 2 }
    for (let i = 0; i < 40; i++) {
      const now = i * STEP_MS
      stepRacer(dashed, drive(now), now, now, course, ctx)
      stepRacer(normal, drive(now), now, now, course, ctx)
    }
    expect(dashed.speed).toBeGreaterThan(31)
    expect(normal.speed).toBeLessThan(26)
    expect(dashed.speed).toBeGreaterThan(normal.speed + 6)
  })
})

describe('바이블레이싱 동적 카메라 디렉터', () => {
  const racer = (id: string, slot: number, s: number, extra: Partial<Racer> = {}): Racer => ({
    id, name: id, slot, ready: true, connected: true, x: (slot % 4 - 1.5) * 2, s, height: 0, speed: 20, steer: 0,
    checkpoint: 0, finishMs: null, status: 'racing', rank: slot + 1, event: null, eventId: 0, boost: 0, ...extra,
  })

  const director = (racers: Racer[], now: number, previous: CameraState | null = null, events: CameraEvent[] = [], mode: Parameters<typeof selectCameraDirector>[0]['mode'] = 'auto') =>
    selectCameraDirector({ racers, phase: 'racing', now, mode, events, previous })

  it('접전 팩을 찾아내고 1·2위 차가 10m 이내면 그 배틀을 최우선으로 비춘다', () => {
    const racers = [
      racer('하늘', 0, 300),
      racer('지영', 1, 295),
      racer('민수', 2, 280),
      racer('은혜', 3, 200),
    ]
    const pack = findPack(racers)
    expect(pack.map((p) => p.id)).toEqual(['하늘', '지영', '민수'])
    const state = director(racers, 1000)
    expect(state.reason).toBe('pack')
    expect(state.focusId).toBe('하늘')
    expect(state.label).toBe('🔥 접전 · 하늘 외 2명')
    expect(state.groupIds).toEqual(['하늘', '지영', '민수'])
    // The camera is not locked to 1st place when a pack forms away from the leader.
    const midfield = [
      racer('선두', 0, 400),
      racer('둘째', 1, 340),
      racer('셋째', 2, 250),
      racer('넷째', 3, 245),
      racer('다섯째', 4, 238),
      racer('막내', 5, 150),
    ]
    // The first cut is the leader; once dwelled, the camera moves to the densest pack away from 1st place.
    const first = director(midfield, 5000)
    expect(first.focusId).toBe('선두')
    expect(first.reason).toBe('leader')
    const midfieldState = director(midfield, 5000 + CAMERA_TIMING.minDwellMs + 200, first)
    expect(midfieldState.focusId).toBe('셋째')
    expect(midfieldState.focusId).not.toBe('선두')
    expect(midfieldState.reason).toBe('pack')
    expect(midfieldState.label).toBe('🔥 접전 · 셋째 외 2명')
  })

  it('역전·부스트 하이라이트를 추적하지만 최소 체류 2.6초 쿨다운을 지킨다', () => {
    const racers = [
      racer('하늘', 0, 300),
      racer('지영', 1, 290),
      racer('민수', 2, 200),
    ]
    const state = director(racers, 0)
    expect(state.focusId).toBe('하늘')
    expect(state.reason).toBe('pack')
    // 1 초 뒤 다른 주자의 부스트는 체류 시간이 짧아 무시된다.
    const late = director(racers, 1000, state, [{ id: '민수', kind: 'boost', at: 400 }])
    expect(late.focusId).toBe(state.focusId)
    // 2.6 초를 넘기면 그 주자에게 부드럽게 전환된다.
    const switched = director(racers, 2700, state, [{ id: '민수', kind: 'boost', at: 2400 }])
    expect(switched.focusId).toBe('민수')
    expect(switched.reason).toBe('overtake')
    expect(switched.label).toBe('⚡ 역전! · 민수')
    // 하이라이트는 3.2초 뒤 만료된다.
    const expired = director(racers.map((r, i) => ({ ...r, rank: i + 1 })), 2700 + 3400, switched, [{ id: '민수', kind: 'boost', at: 2400 }])
    expect(expired.reason).not.toBe('overtake')
  })

  it('독주에서도 5.5초마다 선두 → 접전 → 추격자 순으로 자동 중계 컷이 순환한다', () => {
    const racers = [
      racer('선두', 0, 400, { speed: 23 }),
      racer('둘째', 1, 300, { speed: 21 }),
      racer('셋째', 2, 292, { speed: 21 }),
      racer('추격', 3, 180, { speed: 24, boostTime: 0.8 }),
    ]
    let state = director(racers, 0)
    expect(state.focusId).toBe('선두')
    expect(state.reason).toBe('leader')
    expect(state.label).toBe('👑 선두 · 선두')
    const visited = [state.label]
    let now = 0
    for (let step = 0; step < 4; step++) {
      now += CAMERA_TIMING.spotlightMs + 100
      state = director(racers, now, state)
      visited.push(state.label)
    }
    expect(new Set(visited).size).toBeGreaterThanOrEqual(3)
    expect(visited).toContain('🎯 집중 · 추격')
    expect(visited).toContain('🔥 접전 · 둘째 외 1명')
    expect(visited.some((label) => label.startsWith('👑 선두'))).toBe(true)
    expect(visited.some((label) => label.startsWith('🎯 집중'))).toBe(true)
    expect(visited.some((label) => label.startsWith('🔥 접전'))).toBe(true)
  })

  it('진행자 수동 모드: 자동 · 선두 · 접전 · 특정 주자 고정', () => {
    const racers = [
      racer('하늘', 0, 300),
      racer('지영', 1, 280),
      racer('민수', 2, 270),
    ]
    expect(director(racers, 1000, null, [], 'leader').focusId).toBe('하늘')
    expect(director(racers, 1000, null, [], 'leader').label).toBe('👑 선두 · 하늘')
    expect(director(racers, 1000, null, [], 'pack').focusId).toBe('하늘')
    expect(director(racers, 1000, null, [], 'pack').reason).toBe('pack')
    const pinned = director(racers, 1000, null, [], '민수')
    expect(pinned.focusId).toBe('민수')
    expect(pinned.reason).toBe('manual')
    expect(pinned.label).toBe('🎯 집중 · 민수')
    // The pinned subject stays even while someone else triggers an event.
    const stayed = director(racers, 9000, pinned, [{ id: '하늘', kind: 'lead', at: 8900 }], '민수')
    expect(stayed.focusId).toBe('민수')
    // A pinned racer who is gone falls back to the automatic director.
    const fallback = director(racers, 9000, pinned, [], '없는사람')
    expect(fallback.focusId).not.toBeNull()
    expect(fallback.reason).not.toBe('manual')
  })

  it('카운트다운에는 가장 앞선 주자를 출발 준비로 비추고, 결과 화면은 순위 1위를 비춘다', () => {
    const waiting = [
      racer('뒷줄', 0, 0, { status: 'waiting', rank: 0 }),
      racer('앞줄', 1, 4.8, { status: 'waiting', rank: 0 }),
    ]
    const countdown = selectCameraDirector({ racers: waiting, phase: 'countdown', now: 100 })
    expect(countdown.focusId).toBe('앞줄')
    expect(countdown.label).toBe('🏁 출발 준비 · 앞줄')
    const done = [
      racer('둘째', 0, 540, { status: 'finished', rank: 2, finishMs: 24000 }),
      racer('우승', 1, 540, { status: 'finished', rank: 1, finishMs: 23000 }),
    ]
    const results = selectCameraDirector({ racers: done, phase: 'results', now: 500 })
    expect(results.focusId).toBe('우승')
  })
})
