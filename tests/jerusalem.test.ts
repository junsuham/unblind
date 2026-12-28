import { describe, expect, it } from 'vitest'
import { Box3, Group, InstancedMesh, Mesh } from 'three'
import { buildJerusalemTemple } from '../src/app/pray/jerusalemTemple'
import { buildJerusalemPools } from '../src/app/pray/jerusalemPools'
import { JERUSALEM_SITES, JERUSALEM_SOLIDS, TOMB_VIEW, closestJerusalemSite, jerusalemHeight } from '../src/lib/jerusalem'
import { WORLD_TEMPLE, WORLD_SPAWN, canCrossWorldSegment, createWorldPlayer, isWorldWalkable, planWorldWalk, stepWorldWalk } from '../src/lib/unblindWorld'
import { bibleWorldCharacterHref } from '../src/lib/bibleWorld'

describe('Jerusalem · compressed geography', () => {
  it('keeps the two basins, eastern valley and western hill in the right order', () => {
    const [siloam, temple, bethesda, upper, garden, hill, tomb, overlook] = JERUSALEM_SITES
    expect(siloam.z).toBeGreaterThan(temple.z)
    expect(bethesda.z).toBeLessThan(WORLD_TEMPLE.z)
    expect(upper.x).toBeLessThan(temple.x)
    expect(tomb.x).toBeLessThan(-17)
    expect(Math.hypot(tomb.x-hill.x,tomb.z-hill.z)).toBeLessThan(12)
    expect(jerusalemHeight(0,siloam.z)).toBeLessThan(jerusalemHeight(0,temple.z))
    expect(jerusalemHeight(22,garden.z)).toBeLessThan(jerusalemHeight(garden.x,garden.z))
    expect(jerusalemHeight(overlook.x,overlook.z)).toBeGreaterThan(jerusalemHeight(garden.x,garden.z))
  })

  it('routes between all 9 sites without crossing water, walls or a building', () => {
    expect(new Set(JERUSALEM_SITES.map(s=>s.id)).size).toBe(9)
    for (const obstacle of JERUSALEM_SOLIDS) expect(isWorldWalkable(obstacle)).toBe(false)
    for (const start of [WORLD_SPAWN,...JERUSALEM_SITES]) {
      for (const dest of JERUSALEM_SITES) {
        if (start === dest) continue
        const path = planWorldWalk(start, dest)
        expect(path.at(-1), JSON.stringify({start,dest})).toEqual(dest)
        for(const [i,p] of path.entries()) expect(canCrossWorldSegment(i ? path[i-1] : start,p)).toBe(true)
      }
    }
  })
  it('completes the guided walk and returns from Golgotha facing the tomb with either character', () => {
    let player = createWorldPlayer()
    for (const site of JERUSALEM_SITES) {
      let route = planWorldWalk(player,site)
      for(let i=0;route.length && i<1800;i++) {
        const next = stepWorldWalk(player,route,1/60,true)
        player = next.player
        route = next.route
        expect(isWorldWalkable(player)).toBe(true)
      }
      expect(closestJerusalemSite(player)).toBe(site)
      expect(player.speed).toBe(0)
    }
    expect(closestJerusalemSite(createWorldPlayer('tomb'))).toBe(TOMB_VIEW)
    for (const character of ['paul','mary'] as const) {
      expect(bibleWorldCharacterHref(character,'tomb')).toBe('/pray?character='+character+'&from=tomb')
    }
  })
  it('fits the actual temple mesh to its collision footprint and batches all three landmarks', () => {
    const temple = new Group()
    buildJerusalemTemple(temple)
    const bounds=new Box3().setFromObject(temple)
    expect(bounds.max.y).toBeGreaterThan(10)
    expect(bounds.max.z).toBeCloseTo(WORLD_TEMPLE.depth/2,1)
    expect(bounds.min.x).toBeCloseTo(-WORLD_TEMPLE.width/2,1)
    expect(bounds.max.x).toBeCloseTo(WORLD_TEMPLE.width/2,1)
    buildJerusalemPools(temple)
    let calls=0
    temple.traverse(node=>{
      if (!(node instanceof Mesh)) return
      calls++
      if(node instanceof InstancedMesh) node.dispose()
      node.geometry.dispose()
      node.material.dispose()
    })
    expect(calls).toBeLessThanOrEqual(10)
  })
})
