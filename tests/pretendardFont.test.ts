import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (path: string) => readFileSync(join(root, path), 'utf8')

function walk(dir: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) files.push(...walk(full))
    else if (full.endsWith('.ts') || full.endsWith('.tsx') || full.endsWith('.css')) files.push(full)
  }
  return files
}

const PRETENDARD_STYLESHEET =
  'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css'

describe('Pretendard 전역 폰트 통일', () => {
  it('preconnects to jsDelivr and loads the Pretendard Variable dynamic subset stylesheet', () => {
    const layout = read('src/app/layout.tsx')
    expect(layout).toContain('<link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="anonymous" />')
    expect(layout).toContain(`href="${PRETENDARD_STYLESHEET}"`)
  })

  it('puts Pretendard first in the shared font stack and keeps system fallbacks', () => {
    const tokens = read('src/app/styles/unblind-tokens.css')
    const stack = tokens.match(/--ub-font-system:([\s\S]*?);/)?.[1] ?? ''
    expect(stack).toMatch(/"Pretendard Variable",\s*Pretendard,\s*-apple-system,/)
    expect(stack).toContain('"Apple SD Gothic Neo"')
    expect(stack).toContain('sans-serif')
  })

  it('keeps the 2027 Regular serif UNBLIND wordmark as the only serif type in src', () => {
    const serif = /Georgia|Times New Roman|ui-serif|font-serif|New York/
    // globals.css `.ub-wordmark` is the one sanctioned serif: strip its comment and its
    // bar/compact/hero blocks before scanning the rest of src for stray serif stacks.
    const stripWordmark = (name: string, text: string) =>
      name.endsWith('src/app/globals.css')
        ? text.replace(
            /\/\*[\s\S]*?\*\/\s*\.ub-wordmark\s*\{[^}]*\}[\s\S]*?\.ub-wordmark--hero\s*\{[^}]*\}/,
            '',
          )
        : text
    const offenders = walk(join(root, 'src'))
      .filter((file) => serif.test(stripWordmark(file.slice(root.length), readFileSync(file, 'utf8'))))
      .map((file) => file.slice(root.length))
    expect(offenders).toEqual([])

    const wordmark = read('src/app/globals.css').match(/\.ub-wordmark\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(wordmark).toContain('font-family: "Times New Roman", "Liberation Serif", Times, Georgia, serif;')
    expect(wordmark).toContain('font-weight: 400;')
    expect(wordmark).toContain('letter-spacing: 0.05em;')
  })

  it('draws the canvas share cards with Pretendard after waiting for the web font', () => {
    for (const path of ['src/lib/bibleWorldStoryCard.ts', 'src/lib/bibleMbtiShareCard.ts']) {
      const source = read(path)
      expect(source).toContain('"Pretendard Variable", Pretendard')
      expect(source).toContain('await document.fonts?.ready')
      expect(source).toContain('fonts.load(')
    }
  })
})
