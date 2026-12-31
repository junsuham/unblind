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
const loginPage = readFileSync(
  new URL('../src/app/login/page.tsx', import.meta.url),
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
    expect(globalStyles).toContain('padding-bottom: calc(96px + env(safe-area-inset-bottom, 0px));')
    expect(appShell).toContain('ub-app-tabbar-content ub-app-tabbar-grid')
  })

  it('opens Bible World with six equal columns', () => {
    expect(appShell).toMatch(/key: 'prayer',\s*label: BIBLE_WORLD_NAME,\s*href: '\/pray',\s*icon: 'prayer'/)
    expect(appShell).toContain("const routes = ['/', '/board/prayer', '/board/faith', '/board/daily', '/notifications', '/post/new']")
    const grid = globalStyles.match(/\.ub-app-tabbar-grid\s*\{([\s\S]*?)\}/)?.[1]
    expect(grid).toBeDefined()
    expect(grid).toContain('grid-template-columns: repeat(6, minmax(0, 1fr));')
    expect(grid).toContain('column-gap: 4px;')
    const label = globalStyles.match(/\.ub-app-tabbar-label\s*\{([\s\S]*?)\}/)?.[1]
    expect(label).toContain('white-space: nowrap;')
  })

  it('renders the UNBLIND wordmark as flat solid type instead of a filtered relief image', () => {
    expect(appShell).toContain('<UnblindWordmark size={title ? \'compact\' : \'bar\'} />')
    expect(appShell).toContain('<UnblindWordmark')
    expect(appShell).not.toContain('unblind-monogram')
    expect(appShell).not.toContain('/brand/unblind-wordmark-relief-v5.png')
    expect(appShell).toContain("from './UnblindWordmark'")
    expect(loginPage).toContain('<UnblindWordmark size="hero" label="UNBLIND" />')
    expect(loginPage).not.toContain('/brand/unblind-wordmark-relief-v5.png')
    const wordmark = globalStyles.match(/\.ub-wordmark\s*\{([\s\S]*?)\}/)?.[1]
    expect(wordmark).toBeDefined()
    expect(wordmark).toContain('color: var(--ub-text-primary);')
    expect(wordmark).toContain('font-family: "Times New Roman", "Liberation Serif", Times, Georgia, serif;')
    expect(wordmark).toContain('font-weight: 400;')
    expect(wordmark).toContain('letter-spacing: 0.05em;')
    expect(globalStyles).not.toContain('filter: brightness(0) invert(1);')
    expect(globalStyles).not.toContain('.ub-logo-surface .ub-brand-logo')
    expect(globalStyles).toContain('.ub-wordmark--hero')
    expect(globalStyles).toContain('.ub-wordmark--compact')
  })

  it('keeps the header capsule full width inside contained flex columns', () => {
    const surface = globalStyles.match(/\.ub-logo-surface\s*\{([\s\S]*?)\}/)?.[1]
    expect(surface).toBeDefined()
    // margin-inline: auto cancels align-self: stretch in a flex column, and an inline-size
    // container has zero intrinsic width, so the capsule must size itself explicitly.
    expect(surface).toContain('width: 100%;')
    expect(surface).toContain('flex-shrink: 0;')
    const contained = globalStyles.match(/\.ub-app-scroll--contained\s*\{([\s\S]*?)\}/)?.[1]
    expect(contained).toBeDefined()
    expect(contained).toContain('flex-direction: column;')
  })

  it('keeps the UNBLIND wordmark and page title apart inside the titled capsule', () => {
    const titled = globalStyles.match(/\.ub-logo-surface--titled\s*\{([\s\S]*?)\}/)?.[1]
    expect(titled).toBeDefined()
    expect(titled).toContain('container: ub-titled-header / inline-size;')
    expect(globalStyles).not.toContain('.ub-logo-surface--monogram')
    const divider = globalStyles.match(/\.ub-header-divider\s*\{([\s\S]*?)\}/)?.[1]
    expect(divider).toBeDefined()
    expect(divider).toContain('flex: none;')
    expect(divider).toContain('width: 1px;')
    expect(divider).toContain('height: 14px;')
    const title = globalStyles.match(/\.ub-header-title\s*\{([\s\S]*?)\}/)?.[1]
    expect(title).toBeDefined()
    expect(title).toContain('min-width: 0;')
    expect(title).toContain('text-overflow: ellipsis;')
    expect(title).toContain('white-space: nowrap;')
    expect(appShell).toContain('className="ub-header-divider"')
    expect(appShell).toMatch(/\{title && !backHref && <span aria-hidden="true" className="ub-header-divider" \/>\}/)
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
      '{ media: "(prefers-color-scheme: light)", color: "#F6F5F1" }',
    )
    expect(rootLayout).toContain(
      '{ media: "(prefers-color-scheme: dark)", color: "#081022" }',
    )
    expect(manifest).toContain("theme_color: '#081022'")
    expect(globalStyles).toContain('--ub-system-background: #F6F5F1;')
    expect(globalStyles).toContain('--ub-system-background: #050914;')
    expect(globalStyles).not.toContain('--ub-system-background: #120908;')
    expect(globalStyles).toContain('--ub-bottom-surface: #EFECE6;')
    expect(globalStyles).toContain('--ub-bottom-surface: #060B18;')
    expect(globalStyles).toContain(
      '--ub-tabbar-background: rgba(255, 255, 255, 0.72);',
    )
    expect(globalStyles).toContain(
      '--ub-tabbar-background: rgba(14, 22, 42, 0.66);',
    )
    expect(globalStyles).toMatch(
      /html:has\(\.ub-app-frame\),[\s\S]*?body:has\(\.ub-app-frame\)[\s\S]*?background: var\(--ub-app-background\) no-repeat;[\s\S]*?background-color: var\(--ub-system-background\);/,
    )
    expect(globalStyles).toContain('--ub-status-veil: rgba(246, 245, 241, 0.6);')
    expect(globalStyles).toContain('--ub-status-veil: rgba(5, 9, 20, 0.55);')
    expect(globalStyles).not.toContain('--ub-status-veil: rgba(16, 13, 12, 0.92);')
    const standaloneBlock = globalStyles.match(/@media \(display-mode: standalone\) \{([\s\S]*?)\n\}/)?.[1]
    expect(standaloneBlock).toBeDefined()
    expect(standaloneBlock).toContain('background: var(--ub-app-background);')
    expect(standaloneBlock).not.toContain('var(--ub-bottom-surface)')
  })

  it('paints the app gradient across the whole screen so no black strip shows at the top or bottom', () => {
    const baseHtml = globalStyles.match(/^html \{([\s\S]*?)\n\}/m)?.[1]
    expect(baseHtml).toBeDefined()
    expect(baseHtml).toContain('background: var(--ub-app-background) no-repeat;')
    expect(baseHtml).toContain('background-color: var(--ub-system-background);')
    const baseBody = globalStyles.match(/\nbody \{([\s\S]*?)\n\}/)?.[1]
    expect(baseBody).toBeDefined()
    expect(baseBody).toContain('background: var(--ub-app-background) no-repeat;')
    expect(baseBody).toContain('background-color: var(--ub-system-background);')
    expect(globalStyles).not.toContain('@media (prefers-color-scheme: dark) {\n  body {')
    const backdrop = globalStyles.match(/\.ub-app-frame::after\s*\{([\s\S]*?)\}/)?.[1]
    expect(backdrop).toBeDefined()
    expect(backdrop).toContain('position: fixed;')
    expect(backdrop).toContain('inset: -80px -20px;')
    expect(backdrop).toContain('background: var(--ub-app-background);')
    expect(backdrop).toContain('pointer-events: none;')
  })

  it('keeps the floating glass navigation capsule in installed PWA mode', () => {
    const standaloneBlock = globalStyles.match(
      /@media \(display-mode: standalone\) \{([\s\S]*?)\n\}/,
    )?.[1]
    expect(standaloneBlock).toBeDefined()
    const standaloneFrameRule = standaloneBlock.match(
      /\n  \.ub-app-frame \{([\s\S]*?)\n  \}/,
    )?.[1]
    expect(standaloneFrameRule).toBeDefined()
    expect(standaloneFrameRule).toContain('inset: 0;')
    // The frame must never grow past the standalone viewport: iOS clips fixed content at its short edge.
    expect(standaloneFrameRule).not.toContain('height: 100dvh;')
    expect(standaloneFrameRule).not.toContain('-webkit-fill-available')
    expect(standaloneFrameRule).not.toContain('100lvh')
    expect(standaloneFrameRule).toContain('grid-template-rows: minmax(0, 1fr);')
    expect(standaloneFrameRule).toContain('background: var(--ub-app-background);')
    expect(standaloneFrameRule).toContain(
      '--ub-pwa-bottom-inset: clamp(10px, calc(env(safe-area-inset-bottom, 0px) - 14px), 20px);',
    )
    expect(standaloneBlock).toMatch(
      /\n  \.ub-app-scroll \{[\s\S]*?padding-bottom: 0 !important;[\s\S]*?scroll-padding-bottom: calc\(88px \+ var\(--ub-pwa-bottom-inset, 8px\)\);/,
    )
    expect(standaloneBlock).toMatch(
      /\n  \.ub-app-main--with-tabbar > section \{[\s\S]*?padding-bottom: calc\(88px \+ var\(--ub-pwa-bottom-inset, 8px\)\);/,
    )
    expect(standaloneBlock).toMatch(
      /\n  \.ub-app-tabbar \{[\s\S]*?bottom: var\(--ub-pwa-bottom-inset, clamp\(10px, calc\(env\(safe-area-inset-bottom, 0px\) - 14px\), 20px\)\);/,
    )
    expect(standaloneBlock).toMatch(
      /\n  \.ub-app-frame--brand-top::before \{[\s\S]*?background: linear-gradient\(180deg, var\(--ub-status-veil\) 0%, transparent 100%\);/,
    )
    expect(globalStyles).not.toContain('background: var(--ub-surface-logo);')
    expect(globalStyles).toContain('backdrop-filter: blur(24px) saturate(195%);')
    expect(routeLoading).not.toContain('ub-app-tabbar')
  })

  it('expands the standalone root element to the full screen instead of stretching the frame', () => {
    const standaloneBlock = globalStyles.match(
      /@media \(display-mode: standalone\) \{([\s\S]*?)\n\}/,
    )?.[1]
    expect(standaloneBlock).toBeDefined()
    const rootRule = standaloneBlock.match(/\n  html \{([\s\S]*?)\n  \}/)?.[1]
    expect(rootRule).toBeDefined()
    expect(rootRule).toContain(
      'min-height: min(100lvh, calc(100% + env(safe-area-inset-top, 0px)));',
    )
    const shellRootRule = standaloneBlock.match(
      /\n  html:has\(\.ub-app-frame\) \{([\s\S]*?)\n  \}/,
    )?.[1]
    expect(shellRootRule).toBeDefined()
    expect(shellRootRule).toContain('height: auto;')
    expect(shellRootRule).toContain(
      'min-height: min(100lvh, calc(100% + env(safe-area-inset-top, 0px)));',
    )
    // The top inset is added on html only; body keeps a plain 100% so it is never counted twice.
    const shellRule = globalStyles.match(
      /html:has\(\.ub-app-frame\),\nbody:has\(\.ub-app-frame\) \{([\s\S]*?)\n\}/,
    )?.[1]
    expect(shellRule).toBeDefined()
    expect(shellRule).toContain('height: 100%;')
    expect(shellRule).toContain('min-height: 100%;')
    expect(shellRule).not.toContain('safe-area-inset-top')
    // Browser tabs and desktop keep the plain 100% root height.
    const baseHtml = globalStyles.match(/^html \{([\s\S]*?)\n\}/m)?.[1]
    expect(baseHtml).toBeDefined()
    expect(baseHtml).toContain('min-height: 100%;')
    expect(baseHtml).not.toContain('100lvh')
    expect(globalStyles).not.toMatch(/^html \{[^}]*100lvh/m)
  })

  it('gives home the same tab spacing and standalone inset as the other tabs', () => {
    const home = readFileSync(new URL('../src/app/page.tsx', import.meta.url), 'utf8')
    expect(home).toContain('<AppShell bottomBar={<BottomTabBar active="home" />}>')
    expect(appShell).not.toContain('homeChrome')
    expect(globalStyles).not.toContain('.ub-app-frame--home')
    expect(globalStyles).not.toContain('--ub-home-tab-row')
  })

  it('keeps translucent glass surfaces and uses opaque fallbacks only for reduced transparency', () => {
    expect(tokenStyles).toContain('--ub-surface-card: rgba(255, 255, 255, 0.78);')
    expect(tokenStyles).toContain('--ub-surface-card-strong: rgba(255, 255, 255, 0.86);')
    expect(tokenStyles).toContain('--ub-surface-glass: rgba(255, 255, 255, 0.62);')
    expect(tokenStyles).toContain('--ub-surface-card: rgba(18, 28, 52, 0.62);')
    expect(tokenStyles).toContain('--ub-surface-card-strong: rgba(20, 32, 60, 0.72);')
    expect(tokenStyles).toContain('--ub-surface-glass: rgba(255, 255, 255, 0.06);')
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
      /html:has\(\.ub-launch-splash:not\(\.ub-launch-splash-leaving\)\),[\s\S]*?body:has\(\.ub-launch-splash:not\(\.ub-launch-splash-leaving\)\)[\s\S]*?background: var\(--ub-splash-background\);/,
    )
    expect(globalStyles).not.toContain('html:has(.ub-launch-splash),')
    expect(globalStyles).toMatch(
      /html:has\(\.ub-app-frame\),[\s\S]*?body:has\(\.ub-app-frame\)[\s\S]*?background: var\(--ub-app-background\) no-repeat;/,
    )
  })
})
