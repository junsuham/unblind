import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import {
  canWalkChapelSegment,
  chapelScrollCenter,
  chapelScrollDistance,
  chapelScrollExitRadius,
  chapelScrollNearRadius,
  chapelScrollTapped,
  chapelSeats,
  planChapelWalk,
  startChapel,
  stepChapel,
  stepChapelScrollPrompt,
  type ChapelPlayer,
  type ChapelScrollPromptState,
} from '../src/lib/prayerChapel'
import { ESCAPE_STORAGE_KEY, getTheme, isThemeLocked } from '../src/lib/bibleEscape'
import { escapeBackHref, escapeEntryFromChapel } from '../src/lib/escapeWorld3D'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

const { push } = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

import {
  CHAPEL_SCROLL_ESCAPE_PATH,
  CHAPEL_SCROLL_FADE_MS,
  SynagogueScrollPortal,
  chapelScrollEscapePath,
} from '../src/app/pray/SynagogueScrollPortal'

function hold(player: ChapelPlayer, direction: 'up' | 'down' | 'left' | 'right', ticks: number) {
  const input = new Set([direction])
  for (let i = 0; i < ticks; i++) player = stepChapel(player, input, false, 1 / 60)
  return player
}

describe('회당 두루마리 근접 감지 — 비마 앞에서만 묻는다', () => {
  it('anchors the greeting on the bima front (z = -4.55) with a 1.45 m near radius and +0.7 m hysteresis', () => {
    expect(chapelScrollCenter).toEqual({ x: 0, z: -4.55 })
    expect(chapelScrollNearRadius).toBe(1.45)
    expect(chapelScrollExitRadius).toBe(chapelScrollNearRadius + .7)
    // The walkable floor stops at the bima collider: -4.99 + .438 + .27 = -4.282.
    expect(chapelScrollDistance({ x: 0, z: -4.282 })).toBeLessThan(chapelScrollNearRadius)
  })

  it('never opens at the entrance, in the aisle by a bench, or from any seat', () => {
    expect(stepChapelScrollPrompt(startChapel(), 'hidden')).toBe('hidden')

    // Every approach point and every seat anchor sits well outside the near radius.
    for (const seat of chapelSeats) {
      expect(chapelScrollDistance(seat.approach), `approach ${seat.id}`).toBeGreaterThan(chapelScrollNearRadius)
      expect(chapelScrollDistance(seat), `seat ${seat.id}`).toBeGreaterThan(chapelScrollNearRadius)
      expect(stepChapelScrollPrompt(seat.approach, 'hidden')).toBe('hidden')
      expect(stepChapelScrollPrompt(seat, 'hidden')).toBe('hidden')
    }

    // Middle of the aisle beside the front pew row (z = -2.6) is still too far.
    expect(stepChapelScrollPrompt({ x: 0, z: -2.6 }, 'hidden')).toBe('hidden')
    expect(stepChapelScrollPrompt({ x: 0, z: -3.0 }, 'hidden')).toBe('hidden')
    expect(stepChapelScrollPrompt({ x: 1.9, z: -4.28 }, 'hidden')).toBe('hidden')
  })

  it('opens when a visitor actually walks up the aisle and reaches the bima front', () => {
    const atBima = hold(startChapel(), 'up', 240)
    expect(atBima.z).toBeGreaterThan(-4.36)
    expect(atBima.z).toBeLessThan(-4.26)
    expect(chapelScrollDistance(atBima)).toBeLessThan(chapelScrollNearRadius)
    expect(stepChapelScrollPrompt(atBima, 'hidden')).toBe('open')
    // The same spot is a legal walkable point (no clipping into the platform).
    expect(canWalkChapelSegment(atBima, atBima)).toBe(true)

    // Walking up the centre aisle opens it right around z ≈ -3.10 (1.45 m in front of the scroll).
    expect(stepChapelScrollPrompt({ x: 0, z: -3.1 }, 'hidden')).toBe('open')
    expect(stepChapelScrollPrompt({ x: 0, z: -3.09 }, 'hidden')).toBe('hidden')
    expect(stepChapelScrollPrompt({ x: 1.3, z: -4.282 }, 'hidden')).toBe('open')
    expect(stepChapelScrollPrompt({ x: 1.55, z: -4.282 }, 'hidden')).toBe('hidden')

    // A tapped floor route reaches the zone from the entrance.
    const route = planChapelWalk(startChapel(), { x: 0, z: -4.2 })
    expect(route.length).toBeGreaterThan(0)
    expect(chapelScrollDistance(route[route.length - 1])).toBeLessThan(chapelScrollNearRadius)
  })

  it('keeps 둘러보기 dismissed until the visitor steps out past the exit radius, then re-arms', () => {
    let state: ChapelScrollPromptState = 'open'
    // 둘러보기 → dismissed while still standing at the bima.
    state = 'dismissed'
    expect(stepChapelScrollPrompt({ x: 0, z: -4.282 }, state)).toBe('dismissed')
    expect(stepChapelScrollPrompt({ x: 0, z: -3.5 }, state)).toBe('dismissed')
    // The hysteresis band (1.45 m – 2.15 m) still does not re-arm it.
    expect(chapelScrollDistance({ x: 0, z: -2.9 })).toBeGreaterThan(chapelScrollNearRadius)
    expect(chapelScrollDistance({ x: 0, z: -2.9 })).toBeLessThan(chapelScrollExitRadius)
    expect(stepChapelScrollPrompt({ x: 0, z: -2.9 }, 'dismissed')).toBe('dismissed')
    // Leaving the exit radius returns to hidden without opening.
    expect(stepChapelScrollPrompt({ x: 0, z: -2.3 }, 'dismissed')).toBe('hidden')
    // Coming back inside the near radius asks again.
    expect(stepChapelScrollPrompt({ x: 0, z: -3.4 }, 'hidden')).toBe('open')
  })

  it('stays open while the visitor is within the exit radius and closes if the point leaves', () => {
    expect(stepChapelScrollPrompt({ x: 0, z: -3.0 }, 'open')).toBe('open')
    expect(stepChapelScrollPrompt({ x: 0, z: -2.3 }, 'open')).toBe('hidden')
  })
})

describe('회당 → 방탈출 직행 — 대사창·전환·직접 탭', () => {
  it('renders the closed portal as nothing (no router hook on the server)', () => {
    expect(renderToStaticMarkup(createElement(SynagogueScrollPortal, { open: false, onDismiss: () => undefined }))).toBe('')
    expect(push).not.toHaveBeenCalled()
  })

  it('renders the parchment question exactly as the confirmed board', () => {
    const html = renderToStaticMarkup(createElement(SynagogueScrollPortal, { open: true, onDismiss: () => undefined }))
    expect(html).toContain('data-chapel-scroll-dialogue')
    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-labelledby="chapel-scroll-question"')
    expect(html).toContain('옛 양피지 두루마리')
    expect(html).toContain('성경에 대해서 알고 싶나?')
    expect(html).toContain('두루마리 안에 숨겨진 단서가 있다.')
    expect(html).toContain('직접 열어보겠나?')
    expect(html).toContain('둘러보기')
    expect(html).toContain('열어보기')
    expect(html).toContain('→')
    expect(html).toContain('data-chapel-scroll-enter')
  })

  it('goes straight to /escape/jesus?from=chapel after a ~500 ms golden fade', () => {
    expect(CHAPEL_SCROLL_ESCAPE_PATH).toBe('/escape/jesus?from=chapel')
    expect(CHAPEL_SCROLL_ESCAPE_PATH).not.toContain('/escape?')
    expect(CHAPEL_SCROLL_ESCAPE_PATH.startsWith('/escape/jesus')).toBe(true)
    expect(CHAPEL_SCROLL_FADE_MS).toBeGreaterThanOrEqual(450)
    expect(CHAPEL_SCROLL_FADE_MS).toBeLessThanOrEqual(550)

    const portal = read('../src/app/pray/SynagogueScrollPortal.tsx')
    expect(portal).toContain("import { useRouter } from 'next/navigation'")
    expect(portal).toContain('router.push(destination)')
    expect(portal).toContain('prefers-reduced-motion: reduce')
    expect(portal).toContain('data-chapel-portal-veil')
    expect(portal).toContain("event.key !== 'Escape'")
    expect(portal).toContain('onClick={onDismiss}')
  })

  it('carries the Bible World character and the golden arrival veil into the escape URL', () => {
    // 회당에서 고른 캐릭터가 방탈출 URL 쿼리로 그대로 이어진다 — HUD 캐릭터 선택창을 없앴다.
    expect(chapelScrollEscapePath()).toBe('/escape/jesus?from=chapel&character=paul')
    expect(chapelScrollEscapePath('mary')).toBe('/escape/jesus?from=chapel&character=mary')
    expect(chapelScrollEscapePath('paul')).toBe('/escape/jesus?from=chapel&character=paul')
    expect(chapelScrollEscapePath('bogus' as never)).toBe('/escape/jesus?from=chapel&character=paul')

    const portal = read('../src/app/pray/SynagogueScrollPortal.tsx')
    expect(portal).toContain('character = ESCAPE_3D_DEFAULT_CHARACTER')
    expect(portal).toContain('saveEscape3DCharacter(window.localStorage, character)')
    expect(portal).toContain('markEscapeArrivalVeil(window.sessionStorage)')
    expect(portal).toContain('router.prefetch?.(destination)')
    expect(portal).toContain('const destination = chapelScrollEscapePath(character)')

    const scene = read('../src/app/pray/PrayerRoomScene.tsx')
    expect(scene).toContain('character={avatar}')
  })

  it('wires proximity, input freeze, Escape close and direct scroll taps into the chapel scene', () => {
    const scene = read('../src/app/pray/PrayerRoomScene.tsx')
    expect(scene).toContain('stepChapelScrollPrompt')
    expect(scene).toContain('type ChapelScrollPromptState')
    expect(scene).toContain('onScrollTarget={openPortal}')
    expect(scene).toContain('<SynagogueScrollPortal open={portalOpen} onDismiss={dismissPortal} character={avatar} />')
    expect(scene).toContain("else if (portal.current === 'open') release()")
    expect(scene).toContain("if (portal.current === 'open' || activeDirection() || pendingPrayer.current) return")
    expect(scene).toContain("if (portal.current === 'open') return\n    if (player.current.seatId === id) {")
    expect(scene).toContain("rendererMode === '3d' && !portalOpen")
    // Existing chapel features stay untouched.
    expect(scene).toContain('<BibleWorldScrollSheet open={scrollOpen} space="chapel"')
    expect(scene).toContain('<SynagogueOfferingSheet')

    const stage = read('../src/app/pray/PrayerChapelStage.tsx')
    expect(stage).toContain('onScrollTarget: () => void')
    expect(stage).toContain('if (engine.scrollTarget(left, top)) { onScrollTarget(); return }')
    expect(stage.indexOf('engine.scrollTarget(left, top)')).toBeLessThan(stage.indexOf('engine.seatTarget(left, top)'))

    const renderer = read('../src/app/pray/prayerChapelRenderer.ts')
    expect(renderer).toContain('scrollTarget(left: number, top: number): boolean')
    expect(renderer).toContain('chapelScrollTapped(hit)')
    expect(renderer).toContain('ray.ray.intersectPlane(scrollPlane, hit)')
  })

  it('gives the bima scroll a procedural golden aura and dust motes without new assets', () => {
    const geometry = read('../src/app/pray/synagogueGeometry.ts')
    expect(geometry).toContain('scrollAura')
    expect(geometry).toContain('new PointLight(')
    expect(geometry).toContain('new Points(')
    expect(geometry).toContain('Float32BufferAttribute')
    expect(geometry).not.toMatch(/\.glb|GLTFLoader|fetch\(/)
    expect(geometry).toContain('return { root, occluders, pewVolumes, setOfferings, update, dispose }')
  })

  it('recognises a direct tap on the desk and scroll, and rejects taps elsewhere', () => {
    expect(chapelScrollTapped({ x: 0, y: 1.02, z: -5.0 })).toBe(true)
    expect(chapelScrollTapped({ x: .6, y: 1.02, z: -5.35 })).toBe(true)
    expect(chapelScrollTapped({ x: .8, y: 1.02, z: -5.0 })).toBe(false)
    expect(chapelScrollTapped({ x: 0, y: 0.4, z: -5.0 })).toBe(false)
    expect(chapelScrollTapped({ x: 0, y: 1.02, z: -3.2 })).toBe(false)
    expect(chapelScrollTapped({ x: 0, y: 1.02, z: -5.6 })).toBe(false)
  })

  it('ships the deep-navy liquid glass, gold button and reduced-motion veil styles', () => {
    const css = read('../src/app/pray/PrayerRoomScene.module.css')
    const dialogue = css.match(/\.scrollDialogue\s*\{([\s\S]*?)\n\}/)?.[1] ?? ''
    expect(dialogue).toContain('backdrop-filter: blur(')
    expect(dialogue).toContain('linear-gradient(165deg')
    expect(css).toContain('.scrollBadge')
    expect(css).toContain('.scrollSecondary')
    expect(css).toMatch(/\.scrollPrimary\s*\{[\s\S]*?linear-gradient\(180deg, #f5e1ac 0%, #ddb673 100%\)/)
    expect(css).toContain('.portalVeil')
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\.portalVeil\s*\{\s*display: none;/)
    expect(css).toContain('@media (prefers-reduced-transparency: reduce)')
  })
})

describe('게스트 체험 — /escape 와 /escape/jesus 는 로그인 없이, 잠긴 테마는 그대로 차단', () => {
  it('opens the lobby and theme pages to guests through getOptionalBetaUser', () => {
    const lobbyPage = read('../src/app/escape/page.tsx')
    expect(lobbyPage).toContain("import { getOptionalBetaUser } from '@/lib/betaAuth'")
    expect(lobbyPage).toContain('await getOptionalBetaUser()')
    expect(lobbyPage).not.toContain('requireBetaUser')
    expect(lobbyPage).not.toContain('requireAllowedUser')

    const roomPage = read('../src/app/escape/[theme]/page.tsx')
    expect(roomPage).toContain("import { getOptionalBetaUser } from '@/lib/betaAuth'")
    expect(roomPage).toContain('const session = await getOptionalBetaUser()')
    expect(roomPage).not.toContain('requireBetaUser')
    expect(roomPage).not.toContain('requireAllowedUser')
    // Guests never become admins: hint tools need both a member session and admin rights.
    expect(roomPage).toContain('const isAdmin = session ? await isCurrentUserAdmin() : false')
  })

  it('keeps locked themes (old-testament, acts) behind EscapeLockedNotice for guests too', () => {
    expect(isThemeLocked(getTheme('old-testament'))).toBe(true)
    expect(isThemeLocked(getTheme('acts'))).toBe(true)
    expect(isThemeLocked(getTheme('jesus'))).toBe(false)

    const roomPage = read('../src/app/escape/[theme]/page.tsx')
    const guardStart = roomPage.indexOf('if (isThemeLocked(themeData))')
    const adminStart = roomPage.indexOf('const isAdmin')
    expect(guardStart).toBeGreaterThan(-1)
    expect(adminStart).toBeGreaterThan(guardStart)
    const lockedBranch = roomPage.slice(guardStart, adminStart)
    expect(lockedBranch).toContain('<EscapeLockedNotice theme={themeData} />')
    expect(lockedBranch).not.toContain('<EscapeRoom')

    const roomClient = read('../src/app/escape/EscapeRoom.tsx')
    expect(roomClient).toContain('if (isThemeLocked(theme)) return <EscapeLockedNotice theme={theme} />')
  })

  it('keeps the existing localStorage progress key and client persistence intact', () => {
    expect(ESCAPE_STORAGE_KEY).toBe('unblind-bible-escape-v1')
    const roomClient = read('../src/app/escape/EscapeRoom.tsx')
    expect(roomClient).toContain('loadProgress(window.localStorage)')
    expect(roomClient).toContain('saveProgress(window.localStorage, progress)')
    expect(roomClient).toContain('addElapsed(current, themeId, 1000)')
  })

  it('returns to the synagogue when entered from chapel, otherwise to the lobby', () => {
    expect(escapeEntryFromChapel('chapel')).toBe(true)
    expect(escapeEntryFromChapel(['chapel'])).toBe(true)
    expect(escapeEntryFromChapel('lobby')).toBe(false)
    expect(escapeEntryFromChapel(undefined)).toBe(false)

    expect(escapeBackHref(false)).toBe('/escape')
    expect(escapeBackHref(true)).toBe('/pray/chapel?character=paul')
    expect(escapeBackHref(true, 'mary')).toBe('/pray/chapel?character=mary')

    const roomPage = read('../src/app/escape/[theme]/page.tsx')
    expect(roomPage).toContain('const fromChapel = escapeEntryFromChapel(query.from)')
    expect(roomPage).toContain('escapeBackHref(fromChapel, parseBibleWorldCharacter(rawCharacter) ?? undefined)')
    expect(roomPage).toContain('topBackHref={backHref}')
    expect(roomPage).toContain('fromChapel={fromChapel}')

    const world = read('../src/app/escape/EscapeWorld3D.tsx')
    expect(world).toContain('fromChapel = false')
    expect(world).toContain('escapeBackHref(fromChapel, character)')
    expect(world).toContain("fromChapel ? '회당으로 돌아가기' : '방탈출 로비로 이동'")
    expect(world).not.toContain('href="/escape"')

    const roomClient = read('../src/app/escape/EscapeRoom.tsx')
    expect(roomClient).toContain('const backHref = escapeBackHref(fromChapel, character ?? undefined)')
    expect(roomClient).toContain('href={backHref}')
    expect(roomClient).toContain("fromChapel ? '회당으로 돌아가기' : '테마 목록으로'")
    expect(roomClient).toContain('fromChapel={fromChapel}')
    expect(roomClient).toContain('loadEscape3DCharacter(window.localStorage)')
  })
})
