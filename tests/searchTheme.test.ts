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

describe('inline search appearance', () => {
  it('keeps a visible keyboard focus ring around the search control and trigger', () => {
    expect(globalStyles).toContain('.ub-search-control:focus-within')
    expect(globalStyles).toContain('.ub-search-input:focus-visible')
    expect(globalStyles).not.toContain('.ub-search-trigger:focus-visible {\n  outline: none')
    expect(globalStyles).toContain('outline: 3px solid var(--ub-focus-ring);')
    expect(globalStyles).toContain('outline: none !important;')
  })

  it('uses theme-aware semantic colors for the search field', () => {
    expect(appShell).toContain('ub-liquid-inset')
    expect(appShell).toContain('text-[var(--ub-text-primary)]')
    expect(globalStyles).toContain('color-scheme: light dark;')
    expect(globalStyles).toContain('background: var(--ub-liquid-fill-soft);')
    // v3: the search field is a floating liquid glass pill instead of a solid field.
    expect(globalStyles).toMatch(/\.ub-search-control\s*\{[^}]*border: 1px solid var\(--ub-glass-border\);[^}]*background: var\(--ub-glass-pill\);/)
    expect(appShell).not.toContain('bg-[var(--ub-surface-reading)]')
  })

  it('keeps the page title visible and opens search on its own row', () => {
    expect(appShell).toContain('ub-top-search mx-auto max-w-[430px]')
    expect(appShell).toContain('aria-expanded={searchOpen}')
    expect(appShell).toContain('aria-controls={searchId}')
    expect(appShell).toContain('hidden={!searchOpen}')
    expect(appShell).not.toContain('max-w-0 opacity-0')
    expect(globalStyles).toContain('@keyframes ub-search-expand')
    expect(appShell).toContain("event.key === 'Escape'")
    expect(appShell).toContain('searchTriggerRef.current?.focus()')
  })
})
