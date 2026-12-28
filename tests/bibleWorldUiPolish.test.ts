import { readFileSync } from 'node:fs'
import { Color, Fog, Scene } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { buildUnblindWorldScenery } from '../src/app/pray/unblindWorldScenery'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const globalStyles = read('../src/app/globals.css')

describe('Bible World UI polish', () => {
  it('floats the chapel nickname tag above the projected head in standing and praying poses', () => {
    const styles = read('../src/app/pray/PrayerRoomScene.module.css')
    const anchor = styles.match(/\.actorAnchor\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(anchor).toContain('--chapel-name-gap: 8px;')
    expect(anchor).toContain('--chapel-name-height: 20px;')

    const nameTag = styles.match(/\.nameTag\s*\{([\s\S]*?)\}/)?.[1] ?? ''
    // The anchor sits at the feet; the tag must use the projected feet-to-head
    // height (the same clearance Jerusalem uses) instead of hanging under the feet.
    expect(nameTag).toContain('inset: auto auto calc(var(--chapel-avatar-size, 62px) + var(--chapel-name-gap)) 0;')
    expect(nameTag).not.toContain('inset: 2px auto auto 0;')
    // The local nickname stays readable while praying now that it clears the head.
    expect(styles).not.toContain(".chapelStage[data-chapel-pose='pray'] .actorAnchor[data-local-avatar] .nameTag")

    const bubble = styles.match(/\.speechBubble\s*\{([\s\S]*?)\}/)?.[1] ?? ''
    expect(bubble).toContain('bottom: calc(var(--chapel-avatar-size, 62px) + var(--chapel-name-gap) + var(--chapel-name-height) + 6px);')

    const stage = read('../src/app/pray/PrayerChapelStage.tsx')
    expect(stage).toContain("element.style.setProperty('--chapel-avatar-size', `${projected.size.toFixed(1)}px`)")
    const renderer = read('../src/app/pray/prayerChapelRenderer.ts')
    expect(renderer).toContain('projectedTop.set(x, actorHeight, z).project(camera)')
    expect(renderer).toContain('(projectedTop.y - projectedGround.y) * height / 2')
    expect(renderer).toContain('seatId !== null ? .14 : praying ? .35 : 0')
  })

  it('blends the far ridge and skyline trees into sky-toned haze instead of white outlines', () => {
    const context = new Proxy({
      createImageData: (width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) }),
      getImageData: (_x: number, _y: number, width: number, height: number) =>
        ({ data: new Uint8ClampedArray(width * height * 4).fill(128) }),
      createLinearGradient: () => ({ addColorStop() {} }),
    }, { get(target, property) { return Reflect.get(target, property) ?? (() => {}) } })
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) })
    vi.stubGlobal('Image', vi.fn())
    const scene = new Scene()
    try {
      const world = buildUnblindWorldScenery(scene)
      try {
        const fog = scene.fog as Fog
        expect(fog).toBeInstanceOf(Fog)
        expect(fog.near).toBe(23)
        // The old far=96 peaked right at the skyline (< dome radius ~99) and
        // its near-white #d6d6d3 fog left chalk-white tree cut-outs on the sky.
        expect(fog.far).toBe(140)
        expect(fog.far).toBeGreaterThan(96)
        expect(fog.color.equals(new Color('#c5d6ea'))).toBe(true)
        expect(fog.color.equals(new Color('#d6d6d3'))).toBe(false)
        // Skyline geometry around 96 units now stays under 70% fog density.
        expect((96 - fog.near) / (fog.far - fog.near)).toBeLessThan(.7)
      } finally {
        world.dispose()
      }
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('keeps the home install banner and update notice above the floating tab capsule', () => {
    const capsule = globalStyles.match(/\.ub-app-tabbar-content\s*\{([\s\S]*?)\}/)?.[1] ?? ''
    const link = globalStyles.match(/\.ub-app-tabbar-link\s*\{([\s\S]*?)\}/)?.[1] ?? ''
    const padding = Number(capsule.match(/padding:\s*(\d+)px/)?.[1])
    const border = Number(capsule.match(/border:\s*(\d+)px/)?.[1])
    const linkHeight = Number(link.match(/min-height:\s*(\d+)px/)?.[1])
    const declaredHeight = Number(globalStyles.match(/--ub-tabbar-height:\s*(\d+)px/)?.[1])
    expect(declaredHeight).toBe(padding * 2 + linkHeight + border * 2)

    expect(globalStyles).toContain('--ub-tabbar-bottom: calc(10px + env(safe-area-inset-bottom, 0px));')
    expect(globalStyles).toContain('--ub-tabbar-clearance: calc(var(--ub-tabbar-bottom) + var(--ub-tabbar-height) + 10px);')
    expect(globalStyles).toMatch(/@media \(display-mode: standalone\) \{\s*:root \{\s*--ub-tabbar-bottom: clamp\(10px, calc\(env\(safe-area-inset-bottom, 0px\) - 14px\), 20px\);/)
    expect(globalStyles).toMatch(/\.pwa-install-offer,\s*\.pwa-update-notice\s*\{[^}]*bottom:\s*var\(--ub-tabbar-clearance\);/)

    const pwa = read('../src/app/components/PwaLifecycle.tsx')
    expect(pwa).toContain('className="pwa-install-offer fixed inset-x-3 z-[100]')
    expect(pwa).toContain('className="pwa-update-notice pointer-events-auto fixed inset-x-3 z-[1000]')
    expect(pwa).not.toContain('bottom-[calc(12px+env(safe-area-inset-bottom))]')
    expect(pwa).not.toContain('bottom-[calc(62px+env(safe-area-inset-bottom))]')
    expect(pwa).toContain("{pathname === '/' && offerVisible && !flowOpen && (")
    expect(pwa).toContain("if (pathname === '/login' || pathname === '/pray' || pathname.startsWith('/pray/')) return null")
  })
})
