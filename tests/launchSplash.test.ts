import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  isLaunchSplashDone,
  LAUNCH_SPLASH_EXIT_MS,
  LAUNCH_SPLASH_HOLD_MS,
  markLaunchSplashDone,
  resetLaunchSplashForTests,
  whenLaunchSplashDone,
} from '../src/lib/launchSplash'
import { BIBLE_WORLD_ENTRY_MIN_MS } from '../src/lib/bibleWorld'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const webSplash = read('../src/app/components/AppLaunchSplash.tsx')
const launchSplash = read('../src/lib/launchSplash.ts')
const worldScene = read('../src/app/pray/UnblindWorld.tsx')
const webStyles = read('../src/app/globals.css')
const mobileLayout = read('../mobile/src/app/_layout.tsx')
const nativeTransition = read('../mobile/src/components/NativeLaunchTransition.tsx')

describe('launch splash transitions', () => {
  it('holds the logo before a gradual web fade', () => {
    expect(launchSplash).toContain("export const LAUNCH_SPLASH_SESSION_KEY = 'unblind-launch-splash-seen'")
    expect(launchSplash).toContain('export const LAUNCH_SPLASH_HOLD_MS = 720')
    expect(launchSplash).toContain('export const LAUNCH_SPLASH_EXIT_MS = 520')
    expect(webSplash).toContain('LAUNCH_SPLASH_HOLD_MS')
    expect(webSplash).toContain('LAUNCH_SPLASH_EXIT_MS')
    expect(webStyles).toContain('opacity 520ms cubic-bezier(0.22, 1, 0.36, 1)')
    expect(webStyles).toContain('animation: ub-launch-logo-in 480ms')
  })

  it('honors reduced-motion preferences', () => {
    expect(webSplash).toContain("window.matchMedia?.('(prefers-reduced-motion: reduce)')")
    expect(webStyles).toContain('@media (prefers-reduced-motion: reduce)')
  })

  it('covers the complete native root while the app becomes ready', () => {
    expect(mobileLayout).not.toContain('SplashScreen.setOptions')
    expect(mobileLayout).toContain('backgroundColor: colors.brand')
    expect(mobileLayout).toContain('<NativeLaunchTransition />')
    expect(nativeTransition).toContain('...StyleSheet.absoluteFill')
    expect(nativeTransition).toContain('backgroundColor: colors.brand')
    expect(nativeTransition).toContain('zIndex: 9999')
    expect(nativeTransition).toContain('profileComplete !== null && accountReady')
  })

  it('hides the native logo before revealing the navigation surface', () => {
    expect(nativeTransition).toContain('duration: 260')
    expect(nativeTransition).toContain('duration: 420')
    expect(nativeTransition).toContain('toValue: 0')
  })
})

describe('launch splash to Bible World entry timing', () => {
  beforeEach(() => {
    resetLaunchSplashForTests()
    vi.stubGlobal('window', new EventTarget())
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    resetLaunchSplashForTests()
  })

  it('signals completion both when the splash is skipped and when it finishes fading', () => {
    // Session-skip branch and timed branch must both release waiting openings.
    expect(webSplash.match(/markLaunchSplashDone\(\)/g)).toHaveLength(2)
  })

  it('starts the BibleWorldEntry minimum timer only after the splash is gone', () => {
    expect(worldScene).toContain('whenLaunchSplashDone(')
    const entryEffect = worldScene.match(
      /useEffect\(\(\) => \{\s*if \(!showEntry\) return[\s\S]*?\}, \[showEntry\]\)/,
    )?.[0]
    expect(entryEffect).toContain('whenLaunchSplashDone(() => {')
    expect(entryEffect).toContain('window.setTimeout(')
    expect(entryEffect).toContain('}, BIBLE_WORLD_ENTRY_MIN_MS)')
    // The old behaviour started the 950ms timer on mount, underneath the splash.
    expect(worldScene).not.toMatch(/useEffect\(\(\) => \{\s*if \(!showEntry\) return\s*const timer = window\.setTimeout/)
  })

  it('runs waiting openings once the splash completes, and late mounts immediately', () => {
    const first = vi.fn()
    const second = vi.fn()
    whenLaunchSplashDone(first)
    whenLaunchSplashDone(second)
    expect(isLaunchSplashDone()).toBe(false)
    expect(first).not.toHaveBeenCalled()

    markLaunchSplashDone()
    markLaunchSplashDone()

    expect(isLaunchSplashDone()).toBe(true)
    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(1)

    const late = vi.fn()
    whenLaunchSplashDone(late)
    expect(late).toHaveBeenCalledTimes(1)
  })

  it('detaches a waiter whose effect was cleaned up before the splash finished', () => {
    const cancelled = vi.fn()
    const cancel = whenLaunchSplashDone(cancelled)
    cancel()
    markLaunchSplashDone()
    expect(cancelled).not.toHaveBeenCalled()
  })

  it('keeps the entry card on screen for its full 950ms after the first-visit splash', () => {
    vi.useFakeTimers()
    let entryClosedAt = 0
    whenLaunchSplashDone(() => {
      setTimeout(() => {
        entryClosedAt = Date.now()
      }, BIBLE_WORLD_ENTRY_MIN_MS)
    })
    setTimeout(() => markLaunchSplashDone(), LAUNCH_SPLASH_HOLD_MS + LAUNCH_SPLASH_EXIT_MS)

    const splashAndEntry = LAUNCH_SPLASH_HOLD_MS + LAUNCH_SPLASH_EXIT_MS + BIBLE_WORLD_ENTRY_MIN_MS
    vi.advanceTimersByTime(splashAndEntry - 1)
    expect(entryClosedAt).toBe(0)
    vi.advanceTimersByTime(1)
    expect(entryClosedAt).toBeGreaterThanOrEqual(splashAndEntry)
  })
})
