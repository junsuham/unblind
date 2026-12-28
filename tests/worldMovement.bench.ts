// Run separately from deterministic tests:
// node_modules/.bin/vitest bench --run tests/worldMovement.bench.ts
import { bench, describe } from 'vitest'
import { createWorldPlayer, planWorldWalk, stepWorldPlayer, stepWorldWalk } from '../src/lib/unblindWorld'
import { startChapel, stepChapelMovement } from '../src/lib/prayerChapel'

const spawn = createWorldPlayer()
const taps = [
  { x: -16.1, z: 16.125 }, { x: 22, z: -8.5 }, { x: -14, z: 5 }, { x: 25, z: -29 },
  { x: -26, z: -29 }, { x: 21, z: -12.5 }, { x: -3.9, z: -1.2 }, { x: -26, z: 12.2 },
]
const input = { x: -.55, z: .82, sprint: true }
const path = planWorldWalk(spawn, taps[4])
const options = { warmupTime: 80, time: 250 }

describe('Bible World play loop · one operation', () => {
  let player = spawn, chapel = startChapel()
  let elapsed = 0, tap = 0, aisle = 0

  bench('manual village step', () => {
    player = stepWorldPlayer(elapsed % 200 ? player : spawn, input, elapsed++ / 60, 1 / 60)
  }, options)
  bench('manual chapel step', () => {
    chapel = stepChapelMovement(aisle % 90 ? chapel : startChapel(), input, aisle++ / 60, 1 / 60, true)
  }, options)
  bench('advance a tap route', () => { stepWorldWalk(spawn, path, 1 / 60) }, options)
  bench('plan one tap around obstacles', () => { planWorldWalk(spawn, taps[tap++ % taps.length]) }, options)
})
