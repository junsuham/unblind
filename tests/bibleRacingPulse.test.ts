import { describe, expect, it } from 'vitest'
import { makeRacer, rankRacers } from '@/lib/bibleRacing/physics.mjs'
import { addPing, livePings, neighborSummary, PING_RULES, rankedOrder } from '@/lib/bibleRacing/racePulse.mjs'
import { selectCameraDirector, findTailPack, CAMERA_TIMING, type CameraState } from '@/lib/bibleRacing/cameraDirector'
import { PING_RULES as PROTOCOL_PING_RULES, racerColorName, type Racer } from '@/lib/bibleRacing/protocol'

type Player = { id: string; name: string; slot: number; racer: ReturnType<typeof makeRacer> }

function player(id: string, name: string, slot: number, s: number, extra: { status?: string; rank?: number; finishMs?: number | null } = {}): Player {
  const racer = makeRacer(slot, 50, 'racing')
  Object.assign(racer, { s, status: extra.status ?? 'racing', rank: extra.rank ?? 0, finishMs: extra.finishMs ?? null })
  return { id, name, slot, racer }
}

function rank(players: Player[]) {
  rankRacers(players)
  return rankedOrder(players)
}

describe('바이블레이싱 📍 여기! 핑 규칙', () => {
  it('프로토콜과 서버가 같은 5초 쿨다운·2.5초 표시·최대 8개 상수를 쓴다', () => {
    expect(PING_RULES).toEqual({ cooldownMs: 5000, ttlMs: 2500, maxActive: 8 })
    expect(PROTOCOL_PING_RULES).toEqual(PING_RULES)
  })

  it('핑은 now + 2.5초에 만료되고 만료된 항목은 정리된다', () => {
    const now = 10_000
    const active = addPing([], 'a', now)
    expect(active).toEqual([{ id: 'a', expiresAt: 12_500 }])
    expect(livePings(active, 12_499)).toHaveLength(1)
    expect(livePings(active, 12_500)).toEqual([])
    // Adding again after expiry starts a fresh window for the same racer.
    expect(addPing(active, 'a', 12_500)).toEqual([{ id: 'a', expiresAt: 15_000 }])
  })

  it('같은 참가자의 이전 핑은 교체되고 동시 핑은 최대 8개(가장 최근)만 남는다', () => {
    let active: { id: string; expiresAt: number }[] = []
    for (let i = 0; i < 12; i++) active = addPing(active, `p${i}`, 1000 + i)
    expect(active).toHaveLength(8)
    expect(active.map((ping) => ping.id)).toEqual(['p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10', 'p11'])
    // Re-pinging replaces the racer's old entry instead of duplicating it.
    active = addPing(active, 'p11', 1100 + 5000)
    expect(active.filter((ping) => ping.id === 'p11')).toHaveLength(1)
    expect(active.at(-1)).toEqual({ id: 'p11', expiresAt: 1100 + 5000 + 2500 })
  })
})

describe('바이블레이싱 앞·뒤 미니 레인 (ahead / behind)', () => {
  it('1위는 ahead가 null이고 뒤 2위와의 거리가 양수다', () => {
    const players = [player('a', '청년01', 0, 120), player('b', '민지', 1, 117), player('c', '지훈', 2, 110)]
    const ordered = rank(players)
    expect(ordered.map((p) => p.id)).toEqual(['a', 'b', 'c'])
    expect(neighborSummary(ordered, 0)).toEqual({
      ahead: null,
      behind: { id: 'b', name: '민지', rank: 2, slot: 1, gapMeters: 3, s: 117 },
    })
  })

  it('중간 순위는 앞(음수)·뒤(양수) 한 명씩만 받는다', () => {
    const players = [player('a', '청년01', 0, 120), player('b', '청년07', 6, 117), player('c', '지훈', 2, 115)]
    const ordered = rank(players)
    const middle = neighborSummary(ordered, 1)
    expect(middle.ahead).toEqual({ id: 'a', name: '청년01', rank: 1, slot: 0, gapMeters: -3, s: 120 })
    expect(middle.behind).toEqual({ id: 'c', name: '지훈', rank: 3, slot: 2, gapMeters: 2, s: 115 })
    // Only the two neighbours are ever exposed — never the whole roster.
    expect(Object.keys(middle)).toEqual(['ahead', 'behind'])
  })

  it('꼴찌는 behind가 null이고 1명뿐이면 둘 다 null이다', () => {
    const players = [player('a', '청년01', 0, 120), player('b', '청년02', 1, 118), player('c', '청년03', 2, 100)]
    const ordered = rank(players)
    expect(neighborSummary(ordered, 2).behind).toBeNull()
    expect(neighborSummary(ordered, 2).ahead).toMatchObject({ id: 'b', gapMeters: -18 })
    const solo = rank([player('only', '청년01', 0, 50)])
    expect(neighborSummary(solo, 0)).toEqual({ ahead: null, behind: null })
    expect(neighborSummary([], 0)).toEqual({ ahead: null, behind: null })
  })

  it('이탈(left)한 참가자는 순서에서 빠지고 앞·뒤로 잡히지 않는다', () => {
    const players = [
      player('a', '청년01', 0, 120),
      player('left', '나간사람', 1, 119, { status: 'left' }),
      player('b', '청년03', 2, 118),
      player('c', '청년04', 3, 115),
    ]
    rankRacers(players)
    const ordered = rankedOrder(players)
    expect(ordered.map((p) => p.id)).toEqual(['a', 'b', 'c'])
    expect(neighborSummary(ordered, 1).ahead?.id).toBe('a')
    expect(neighborSummary(ordered, 0).behind?.id).toBe('b')
    // 미완주(dnf)는 이탈이 아니므로 순위표/레인에 남는다.
    const withDnf = [player('a', '청년01', 0, 540, { status: 'finished', finishMs: 24000 }), player('d', '청년02', 1, 300, { status: 'dnf' })]
    rankRacers(withDnf)
    expect(rankedOrder(withDnf).map((p) => p.id)).toEqual(['a', 'd'])
  })

  it('거리 차이는 소수 첫째 자리로 반올림한다', () => {
    const players = [player('a', '청년01', 0, 101.26), player('b', '청년02', 1, 100)]
    const ordered = rank(players)
    // self 100 − ahead 101.26 = −1.26 → −1.3
    expect(neighborSummary(ordered, 1).ahead?.gapMeters).toBe(-1.3)
    expect(neighborSummary(ordered, 0).behind?.gapMeters).toBe(1.3)
  })
})

describe('바이블레이싱 슬롯 색 이름', () => {
  it('대표 색을 한국어 이름으로 바꾼다', () => {
    expect(racerColorName('#ff8955')).toBe('코랄 오렌지')
    expect(racerColorName('#6fe6ff')).toBe('스카이 블루')
    expect(racerColorName('#ff5d73')).toBe('레드')
    expect(racerColorName('#b8f24a')).toBe('라임 그린')
    expect(racerColorName('#d343db')).toBe('바이올렛')
    expect(racerColorName('#f7f7fb')).toBe('아이스 화이트')
  })
})

describe('바이블레이싱 핑 추적 · 후미 접전 샷 카메라', () => {
  const racer = (id: string, slot: number, s: number, extra: Partial<Racer> = {}): Racer => ({
    id, name: id, slot, ready: true, connected: true, x: (slot % 4 - 1.5) * 2, s, height: 0, speed: 20, steer: 0,
    checkpoint: 0, finishMs: null, status: 'racing', rank: slot + 1, event: null, eventId: 0, boost: 0, ...extra,
  })

  it('핑이 오면 2.5초 동안 그 주자를 추적하고 배지에 📍 이름 핑 추적을 띄운다', () => {
    const racers = [racer('청년01', 0, 300), racer('청년07', 6, 200), racer('청년09', 8, 190)]
    const base = selectCameraDirector({ racers, phase: 'racing', now: 0 })
    const pinged = selectCameraDirector({ racers, phase: 'racing', now: 100, previous: base, ping: { id: '청년07' } })
    expect(pinged.focusId).toBe('청년07')
    expect(pinged.reason).toBe('ping')
    expect(pinged.label).toBe('📍 청년07 핑 추적')
    expect(pinged.groupIds).toEqual(['청년07'])
    // 핑이 끝나면(서버가 더 이상 보내지 않으면) 핑 배지를 붙든 채 머무르지 않는다.
    const after = selectCameraDirector({ racers, phase: 'racing', now: 2600, previous: pinged, ping: null })
    expect(after.reason).not.toBe('ping')
  })

  it('진행자가 특정 주자를 고정하면 핑보다 수동 고정이 우선한다', () => {
    const racers = [racer('청년01', 0, 300), racer('청년07', 6, 200)]
    const pinned = selectCameraDirector({ racers, phase: 'racing', now: 0, mode: '청년01', ping: { id: '청년07' } })
    expect(pinned.focusId).toBe('청년01')
    expect(pinned.reason).toBe('manual')
    const leaderMode = selectCameraDirector({ racers, phase: 'racing', now: 0, mode: 'leader', ping: { id: '청년07' } })
    expect(leaderMode.focusId).toBe('청년01')
    expect(leaderMode.reason).toBe('leader')
  })

  it('10명 이상 레이스에서 주기적으로 후미 접전 샷으로 컷하고 짧게 끝난다', () => {
    const racers = Array.from({ length: 16 }, (_, i) => racer(`청년${String(i + 1).padStart(2, '0')}`, i, 400 - i * 12))
    // Rear cluster: ranks 10–13 bunched within 6 m.
    const rear = [9, 10, 11, 12]
    rear.forEach((index, k) => { racers[index].s = 120 - k * 2 })
    const tail = findTailPack([...racers].sort((a, b) => a.rank - b.rank))
    expect(tail.length).toBe(4)
    expect(tail.every((p) => p.rank >= 8)).toBe(true)
    const state: CameraState = selectCameraDirector({ racers, phase: 'racing', now: 0 })
    // The opening shot is a normal leader/top shot, not a tail cut.
    expect(state.reason).not.toBe('tail')
    const early = selectCameraDirector({ racers, phase: 'racing', now: CAMERA_TIMING.minDwellMs + 100, previous: state })
    expect(early.reason).not.toBe('tail')
    // Roughly every 6.5 s the first rear-battle cut starts.
    const cutAt = CAMERA_TIMING.tailShotIntervalMs + 100
    const tailState = selectCameraDirector({ racers, phase: 'racing', now: cutAt, previous: early })
    expect(tailState.reason).toBe('tail')
    expect(tailState.label).toMatch(/^🔄 후미 접전 샷 · /)
    expect(tailState.groupIds.every((id) => rear.map((i) => racers[i].id).includes(id))).toBe(true)
    // It holds for the short tail shot…
    const held = selectCameraDirector({ racers, phase: 'racing', now: cutAt + CAMERA_TIMING.tailShotMs - 100, previous: tailState })
    expect(held.reason).toBe('tail')
    // …then yields back to a normal leader / pack shot.
    const back = selectCameraDirector({ racers, phase: 'racing', now: cutAt + CAMERA_TIMING.tailShotMs + 50, previous: held })
    expect(back.reason).not.toBe('tail')
    // And it does not fire again until the ~6.5 s interval has passed.
    const tooSoon = selectCameraDirector({ racers, phase: 'racing', now: cutAt + CAMERA_TIMING.tailShotMs + 600, previous: back })
    expect(tooSoon.reason).not.toBe('tail')
    const again = selectCameraDirector({ racers, phase: 'racing', now: cutAt + CAMERA_TIMING.tailShotIntervalMs + 100, previous: tooSoon })
    expect(again.reason).toBe('tail')
    // A live ping still takes priority over a tail shot.
    const withPing = selectCameraDirector({ racers, phase: 'racing', now: cutAt + CAMERA_TIMING.tailShotIntervalMs + 150, previous: again, ping: { id: racers[0].id } })
    expect(withPing.reason).toBe('ping')
    expect(withPing.focusId).toBe(racers[0].id)
  })

  it('소규모(10명 미만) 레이스에서는 후미 접전 샷을 끼워 넣지 않는다', () => {
    const racers = Array.from({ length: 4 }, (_, i) => racer(`청년${String(i + 1).padStart(2, '0')}`, i, 100 - i * 3))
    expect(findTailPack([...racers].sort((a, b) => a.rank - b.rank))).toEqual([])
    const state = selectCameraDirector({ racers, phase: 'racing', now: 0 })
    const later = selectCameraDirector({ racers, phase: 'racing', now: CAMERA_TIMING.minDwellMs + 200, previous: state })
    expect(later.reason).not.toBe('tail')
  })
})
