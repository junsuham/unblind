import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const tokenStyles = readFileSync(
  new URL('../src/app/styles/unblind-tokens.css', import.meta.url),
  'utf8',
)
const globalStyles = readFileSync(
  new URL('../src/app/globals.css', import.meta.url),
  'utf8',
)
const rootLayout = readFileSync(
  new URL('../src/app/layout.tsx', import.meta.url),
  'utf8',
)
const loginPage = readFileSync(
  new URL('../src/app/login/page.tsx', import.meta.url),
  'utf8',
)

const lightBlock = tokenStyles.match(/:root \{([\s\S]*?)\n\}/)?.[1] ?? ''
const darkBlock = tokenStyles.match(/@media \(prefers-color-scheme: dark\) \{([\s\S]*?)\n  \}\n\}/)?.[1] ?? ''

function token(block: string, name: string) {
  return block.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1]?.trim() ?? ''
}

function hexToRgb(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ]
}

function luminance([r, g, b]: [number, number, number]) {
  const linear = (channel: number) => {
    const value = channel / 255
    return value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

function contrast(foreground: string, background: string) {
  const a = luminance(hexToRgb(foreground))
  const b = luminance(hexToRgb(background))
  const [high, low] = a > b ? [a, b] : [b, a]
  return (high + 0.05) / (low + 0.05)
}

describe('2027 midnight navy / champagne gold light & dark theme', () => {
  it('paints the light app surface as warm editorial paper with champagne dawn light and navy orbs', () => {
    const gradient = token(lightBlock, '--ub-app-background')
    for (const stop of ['rgba(239, 230, 206, 0.92)', 'rgba(16, 27, 54, 0.08)', 'rgba(158, 125, 63, 0.1)', 'rgba(255, 255, 255, 0.72)', '#FAF9F6', '#F6F5F1', '#EFECE4']) {
      expect(gradient).toContain(stop)
    }
    expect(gradient.match(/radial-gradient\(/g)).toHaveLength(4)
    expect(gradient).toContain('linear-gradient(160deg')
    expect(gradient).not.toContain('url(')
    expect(token(lightBlock, '--ub-surface-app')).toBe('#F6F5F1')
  })

  it('paints the dark app surface as midnight navy with faint champagne dawn glows', () => {
    const gradient = token(darkBlock, '--ub-app-background')
    for (const stop of ['rgba(238, 224, 188, 0.14)', 'rgba(158, 125, 63, 0.16)', 'rgba(11, 23, 47, 0.72)', 'rgba(6, 15, 32, 0.72)', '#0B172F', '#040813', '#030712']) {
      expect(gradient).toContain(stop)
    }
    expect(gradient.match(/radial-gradient\(/g)).toHaveLength(4)
    expect(gradient).toContain('linear-gradient(160deg')
    expect(gradient).not.toContain('url(')
    expect(token(darkBlock, '--ub-surface-app')).toBe('#040813')
  })

  it('follows the device color scheme for the app frame, login hero and browser chrome', () => {
    expect(rootLayout).toContain('colorScheme: "light dark"')
    expect(rootLayout).toContain(
      '{ media: "(prefers-color-scheme: light)", color: "#F6F5F1" }',
    )
    expect(rootLayout).toContain(
      '{ media: "(prefers-color-scheme: dark)", color: "#0B172F" }',
    )
    expect(globalStyles).toContain('color-scheme: light dark;')
    expect(globalStyles).toMatch(/\.ub-app-frame\s*\{[^}]*background: var\(--ub-app-background\);/)
    expect(globalStyles).toMatch(/\.ub-app-surface\s*\{[^}]*background: var\(--ub-app-background\);/)
    expect(globalStyles).toMatch(
      /\.ub-login-hero\s*\{[^}]*background-color: var\(--ub-login-background\);[^}]*background-image: var\(--ub-login-background-image\);/,
    )
    expect(globalStyles).toContain('background: var(--ub-login-background-image) no-repeat !important;')
    expect(globalStyles).toContain('background-color: var(--ub-login-background) !important;')
    expect(token(lightBlock, '--ub-login-background')).toBe('#F3EFE4')
    expect(token(darkBlock, '--ub-login-background')).toBe('#050A17')
    const lightLogin = token(lightBlock, '--ub-login-background-image')
    expect(lightLogin).toContain('#EFE6CE')
    expect(lightLogin).toContain('rgba(16, 27, 54, 0.14)')
    const darkLogin = token(darkBlock, '--ub-login-background-image')
    expect(darkLogin).toContain('rgba(238, 224, 188, 0.18)')
    expect(darkLogin).toContain('#0B172F')
    expect(darkLogin).toContain('#040813')
  })

  it('uses deep midnight-navy inks on the light canvas so text keeps WCAG AA contrast', () => {
    // Worst-case canvas stop: the champagne dawn light behind the top-left of the login hero.
    const worstLightStop = '#EFE6CE'
    for (const name of ['--ub-text-on-brand-primary', '--ub-text-on-brand-secondary', '--ub-text-on-brand-tertiary', '--ub-text-on-brand-accent']) {
      const value = token(lightBlock, name)
      expect(value).toMatch(/^#[0-9a-f]{6}$/i)
      expect(contrast(value, worstLightStop)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(value, '#F6F5F1')).toBeGreaterThanOrEqual(4.5)
    }
    expect(token(lightBlock, '--ub-text-on-brand-primary')).toBe('#0D1528')
    expect(token(lightBlock, '--ub-text-on-brand-secondary')).toBe('#4E586B')
    expect(token(lightBlock, '--ub-color-brand')).toBe('#101B36')
    expect(token(lightBlock, '--ub-color-brand-ink')).toBe('#F6F5F1')
    expect(contrast(token(lightBlock, '--ub-color-brand-ink'), token(lightBlock, '--ub-color-brand'))).toBeGreaterThanOrEqual(4.5)
  })

  it('keeps dark-scheme text readable over the brightest champagne glow', () => {
    // Composite of rgba(238,224,188,0.14) over the #0B172F icon-navy base: the brightest spot of the dark canvas.
    const brightestGlow = '#2b3343'
    expect(contrast(token(darkBlock, '--ub-text-on-brand-primary'), brightestGlow)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(token(darkBlock, '--ub-text-on-brand-accent'), brightestGlow)).toBeGreaterThanOrEqual(4.5)

    const [r, g, b, a] = token(darkBlock, '--ub-text-on-brand-tertiary').match(/[\d.]+/g)!.map(Number)
    const glow = hexToRgb(brightestGlow)
    const blended: [number, number, number] = [
      r * a + glow[0] * (1 - a),
      g * a + glow[1] * (1 - a),
      b * a + glow[2] * (1 - a),
    ]
    const [high, low] = luminance(blended) > luminance(glow)
      ? [luminance(blended), luminance(glow)]
      : [luminance(glow), luminance(blended)]
    expect((high + 0.05) / (low + 0.05)).toBeGreaterThanOrEqual(4.5)

    expect(token(darkBlock, '--ub-color-brand')).toBe('#EEE0BC')
    expect(token(darkBlock, '--ub-color-brand-ink')).toBe('#040813')
    expect(contrast(token(darkBlock, '--ub-color-brand-ink'), token(darkBlock, '--ub-color-brand'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(token(darkBlock, '--ub-text-primary'), '#0B172F')).toBeGreaterThanOrEqual(4.5)
    expect(contrast(token(darkBlock, '--ub-text-secondary'), '#0B172F')).toBeGreaterThanOrEqual(4.5)
    expect(contrast(token(darkBlock, '--ub-text-tertiary'), '#0B172F')).toBeGreaterThanOrEqual(4.5)
  })

  it('keeps light card text readable on the white glass and dark card text on navy glass', () => {
    const lightCard = '#FFFFFF'
    for (const name of ['--ub-text-primary', '--ub-text-secondary', '--ub-text-tertiary']) {
      expect(contrast(token(lightBlock, name), lightCard)).toBeGreaterThanOrEqual(4.5)
    }
    expect(token(lightBlock, '--ub-text-primary')).toBe('#0D1528')
    expect(token(lightBlock, '--ub-color-brand-label')).toMatch(/^#[0-9a-f]{6}$/i)
    expect(contrast(token(lightBlock, '--ub-color-brand-label'), '#F6F5F1')).toBeGreaterThanOrEqual(4.5)
    expect(token(darkBlock, '--ub-text-primary')).toBe('#F5F5F7')
    expect(token(darkBlock, '--ub-text-secondary')).toBe('#9CA6BA')
    expect(token(darkBlock, '--ub-color-brand-label')).toBe('#E7D3A4')
  })

  it('keeps the login hero on theme tokens instead of hard-coded light-only colors', () => {
    expect(loginPage).not.toContain('#2a0d07')
    expect(loginPage).not.toContain('bg-[#e45330]')
    expect(loginPage).not.toContain("color: '#080100'")
    expect(loginPage).toContain('text-[var(--ub-text-on-brand-secondary)]')
    expect(loginPage).toContain('text-[var(--ub-text-on-brand-primary)]')
    expect(loginPage).not.toContain('text-white')
  })
})
