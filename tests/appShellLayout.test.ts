import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const globalStyles = readFileSync(
  new URL('../src/app/globals.css', import.meta.url),
  'utf8',
)
const appShell = readFileSync(
  new URL('../src/app/components/ui/AppShell.tsx', import.meta.url),
  'utf8',
)
const routeLoading = readFileSync(
  new URL('../src/app/components/AppRouteLoading.tsx', import.meta.url),
  'utf8',
)
const rootLayout = readFileSync(
  new URL('../src/app/layout.tsx', import.meta.url),
  'utf8',
)
const launchSplash = readFileSync(
  new URL('../src/app/components/AppLaunchSplash.tsx', import.meta.url),
  'utf8',
)
const manifest = readFileSync(
  new URL('../src/app/manifest.ts', import.meta.url),
  'utf8',
)
const tokenStyles = readFileSync(
  new URL('../src/app/styles/unblind-tokens.css', import.meta.url),
  'utf8',
)

describe('app shell bottom tab bar', () => {
  it('floats the liquid glass tab capsule above the iOS bottom safe area', () => {
    const rule = globalStyles.match(/\.ub-app-tabbar\s*\{([\s\S]*?)\}/)?.[1]

    expect(rule).toBeDefined()
    expect(rule).toContain('position: absolute;')
    expect(rule).toContain('bottom: calc(10px + env(safe-area-inset-bottom, 0px));')
    expect(rule).not.toContain('height: 55px')

    const capsule = globalStyles.match(/\.ub-app-tabbar-content\s*\{([\s\S]*?)\}/)?.[1]
    expect(capsule).toBeDefined()
    expect(capsule).toContain('border-radius: 999px;')
    expect(capsule).toContain('backdrop-filter: blur(24px) saturate(195%);')
    expect(capsule).toContain('box-shadow: var(--ub-glass-spec), var(--ub-glass-shadow);')
    expect(globalStyles).toContain('padding-bottom: calc(108px + env(safe-area-inset-bottom, 0px));')
    expect(appShell).toContain('ub-app-tabbar-content grid')
  })

  it('paints the active tab as a roomy coral glass pill instead of squeezing the icon', () => {
    const activeRule = globalStyles.match(/\.ub-app-tabbar-link\[aria-current='page'\]\s*\{([\s\S]*?)\}/)?.[1]
    expect(activeRule).toBeDefined()
    expect(activeRule).toContain('border-color: var(--ub-tabbar-active-border);')
    expect(activeRule).toContain('background: var(--ub-tabbar-active);')
    expect(globalStyles).not.toContain(".ub-app-tabbar-link[aria-current='page'] .ub-app-tabbar-icon::before")
    expect(appShell).toContain('ub-app-tabbar-link relative')
    expect(appShell).toContain('ub-app-tabbar-label max-w-full')
    expect(appShell).toContain('filled={isActive && !isWrite}')
  })

  it('anchors the fixed app frame to the visible viewport without guessed extension', () => {
    const frameRule = globalStyles.match(/\.ub-app-frame\s*\{([\s\S]*?)\}/)?.[1]

    expect(frameRule).toBeDefined()
    expect(frameRule).toContain('inset: 0;')
    expect(frameRule).toContain('z-index: 0;')
    expect(frameRule).toContain('background: var(--ub-app-background);')
    expect(frameRule).not.toContain('standalone-bottom-compensation')
  })

  it('keeps the iOS bottom safe area and tab bar on one continuous surface', () => {
    expect(rootLayout).toContain('statusBarStyle: "black-translucent"')
    expect(rootLayout).toContain(
      '{ media: "(prefers-color-scheme: light)", color: "#e45330" }',
    )
    expect(rootLayout).toContain(
      '{ media: "(prefers-color-scheme: dark)", color: "#100d0c" }',
    )
    expect(manifest).toContain("theme_color: '#e45330'")
    expect(globalStyles).toContain('--ub-system-background: #e45330;')
    expect(globalStyles).toContain('--ub-system-background: #120908;')
    expect(globalStyles).toContain('--ub-bottom-surface: #f5ae93;')
    expect(globalStyles).toContain('--ub-bottom-surface: #2b120f;')
    expect(globalStyles).toContain(
      '--ub-tabbar-background: rgba(255, 252, 250, 0.66);',
    )
    expect(globalStyles).toContain(
      '--ub-tabbar-background: rgba(36, 24, 21, 0.62);',
    )
    expect(globalStyles).toMatch(
      /html:has\(\.ub-app-frame\),[\s\S]*?body:has\(\.ub-app-frame\)[\s\S]*?background: var\(--ub-bottom-surface\);/,
    )
    expect(globalStyles).toMatch(
      /@media \(display-mode: standalone\) \{[\s\S]*?\.ub-app-frame\s*\{[\s\S]*?background: var\(--ub-bottom-surface\);/,
    )
  })

  it('keeps the floating glass navigation capsule in installed PWA mode', () => {
    expect(globalStyles).toMatch(
      /@media \(display-mode: standalone\) \{[\s\S]*?\.ub-app-frame\s*\{[\s\S]*?inset: 0;[\s\S]*?grid-template-rows: minmax\(0, 1fr\);/,
    )
    const standaloneFrameRule = globalStyles.match(
      /@media \(display-mode: standalone\) \{[\s\S]*?\.ub-app-frame\s*\{([\s\S]*?)\}/,
    )?.[1]
    expect(standaloneFrameRule).not.toContain('height: 100dvh;')
    expect(standaloneFrameRule).not.toContain('inset: 0 0 auto;')
    expect(globalStyles).toMatch(
      /@media \(display-mode: standalone\) \{[\s\S]*?\.ub-app-scroll\s*\{[\s\S]*?padding-bottom: 0 !important;[\s\S]*?scroll-padding-bottom: 104px;/,
    )
    expect(globalStyles).toMatch(
      /@media \(display-mode: standalone\) \{[\s\S]*?\.ub-app-main--with-tabbar > section\s*\{[\s\S]*?padding-bottom: calc\(104px \+ env\(safe-area-inset-bottom, 0px\)\);/,
    )
    expect(globalStyles).toMatch(
      /@media \(display-mode: standalone\) \{[\s\S]*?\.ub-app-tabbar\s*\{[\s\S]*?bottom: calc\(8px \+ env\(safe-area-inset-bottom, 0px\)\);/,
    )
    expect(globalStyles).toContain('backdrop-filter: blur(24px) saturate(195%);')
    expect(globalStyles).not.toContain('--ub-pwa-bottom-inset')
    expect(routeLoading).not.toContain('ub-app-tabbar')
  })

  it('gives home the same tab spacing and standalone inset as the other tabs', () => {
    const home = readFileSync(new URL('../src/app/page.tsx', import.meta.url), 'utf8')
    expect(home).toContain('<AppShell bottomBar={<BottomTabBar active="home" />}>')
    expect(appShell).not.toContain('homeChrome')
    expect(globalStyles).not.toContain('.ub-app-frame--home')
    expect(globalStyles).not.toContain('--ub-home-tab-row')
  })

  it('keeps translucent glass surfaces and uses opaque fallbacks only for reduced transparency', () => {
    expect(tokenStyles).toContain('--ub-surface-card: rgba(255, 250, 247, 0.56);')
    expect(tokenStyles).toContain('--ub-surface-card-strong: rgba(255, 252, 250, 0.68);')
    expect(tokenStyles).toContain('--ub-surface-glass: rgba(255, 255, 255, 0.46);')
    expect(tokenStyles).toContain('--ub-surface-card: rgba(30, 20, 18, 0.48);')
    expect(tokenStyles).toContain('--ub-surface-card-strong: rgba(36, 24, 21, 0.6);')
    expect(tokenStyles).toContain('--ub-surface-glass: rgba(58, 38, 33, 0.46);')
    expect(tokenStyles).toContain('@media (prefers-reduced-transparency: reduce)')
    expect(tokenStyles).toContain('--ub-glass-blur: blur(24px) saturate(195%);')
    expect(globalStyles).toMatch(/\.ub-reading-surface::before,[\s\S]*?mask-composite: exclude;[\s\S]*?pointer-events: none;/)
  })

  it('covers the complete standalone viewport above the app frame during launch', () => {
    const splashRule = globalStyles.match(
      /\.ub-launch-splash\s*\{([\s\S]*?)\}/,
    )?.[1]
    expect(splashRule).toContain('z-index: 1000 !important;')
    expect(splashRule).not.toContain('height: 100dvh;')
    expect(rootLayout).toContain('viewportFit: "cover"')
    expect(launchSplash).toContain('fixed inset-0')
    expect(appShell).toContain('ub-app-frame')
    expect(globalStyles).toMatch(
      /html:has\(\.ub-launch-splash:not\(\.ub-launch-splash-leaving\)\),[\s\S]*?body:has\(\.ub-launch-splash:not\(\.ub-launch-splash-leaving\)\)[\s\S]*?background: var\(--ub-color-brand\);/,
    )
    expect(globalStyles).not.toContain('html:has(.ub-launch-splash),')
    expect(globalStyles).toMatch(
      /html:has\(\.ub-app-frame\),[\s\S]*?body:has\(\.ub-app-frame\)[\s\S]*?background: var\(--ub-bottom-surface\);/,
    )
  })
})
