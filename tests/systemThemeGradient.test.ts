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

describe('system light/dark gradient theme', () => {
  it('paints the light app surface with the soft multi-radial coral gradient', () => {
    const gradient = token(lightBlock, '--ub-app-background')
    for (const stop of ['#FFAB87', '#F2643D', '#FFE0CE', '#E85E3A', '#F99672', '#E45330', '#F4B699']) {
      expect(gradient).toContain(stop)
    }
    expect(gradient.match(/radial-gradient\(/g)).toHaveLength(4)
    expect(gradient).toContain('linear-gradient(155deg')
    expect(gradient).not.toContain('url(')
  })

  it('paints the dark app surface with the warm obsidian and ember gradient', () => {
    const gradient = token(darkBlock, '--ub-app-background')
    for (const stop of ['rgba(228, 83, 48, 0.48)', 'rgba(168, 48, 22, 0.36)', 'rgba(92, 34, 24, 0.55)', 'rgba(44, 20, 18, 0.72)', '#1E0E0B', '#120908', '#1C0D0B']) {
      expect(gradient).toContain(stop)
    }
    expect(gradient.match(/radial-gradient\(/g)).toHaveLength(4)
    expect(gradient).toContain('linear-gradient(160deg')
    expect(gradient).not.toContain('url(')
  })

  it('follows the device color scheme for the app frame, login hero and browser chrome', () => {
    expect(rootLayout).toContain('colorScheme: "light dark"')
    expect(rootLayout).toContain(
      '{ media: "(prefers-color-scheme: light)", color: "#f3815b" }',
    )
    expect(rootLayout).toContain(
      '{ media: "(prefers-color-scheme: dark)", color: "#34140e" }',
    )
    expect(globalStyles).toContain('color-scheme: light dark;')
    expect(globalStyles).toMatch(/\.ub-app-frame\s*\{[^}]*background: var\(--ub-app-background\);/)
    expect(globalStyles).toMatch(/\.ub-app-surface\s*\{[^}]*background: var\(--ub-app-background\);/)
    expect(globalStyles).toMatch(
      /\.ub-login-hero\s*\{[^}]*background-color: var\(--ub-login-background\);[^}]*background-image: var\(--ub-app-background\);/,
    )
    expect(globalStyles).toContain('background: var(--ub-app-background) no-repeat !important;')
    expect(globalStyles).toContain('background-color: var(--ub-login-background) !important;')
    expect(token(lightBlock, '--ub-login-background')).toBe('#e45330')
    expect(token(darkBlock, '--ub-login-background')).toBe('#120908')
  })

  it('uses solid deep inks on the light gradient so text keeps WCAG AA contrast', () => {
    const worstLightStop = '#e45330'
    for (const name of ['--ub-text-on-brand-primary', '--ub-text-on-brand-secondary', '--ub-text-on-brand-tertiary', '--ub-text-on-brand-accent']) {
      const value = token(lightBlock, name)
      expect(value).toMatch(/^#[0-9a-f]{6}$/i)
      expect(contrast(value, worstLightStop)).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('keeps dark-scheme text readable over the brightest ember glow', () => {
    const brightestGlow = '#7c2f1c'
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
  })

  it('keeps the login hero on theme tokens instead of hard-coded light-only colors', () => {
    expect(loginPage).not.toContain('#2a0d07')
    expect(loginPage).not.toContain('bg-[#e45330]')
    expect(loginPage).not.toContain("color: '#080100'")
    expect(loginPage).toContain('text-[var(--ub-text-on-brand-secondary)]')
    expect(loginPage).toContain('text-[var(--ub-text-on-brand-primary)]')
  })
})
