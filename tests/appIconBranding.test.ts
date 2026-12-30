import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import manifest from '../src/app/manifest'

const asset = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url))
const layoutSource = readFileSync(new URL('../src/app/layout.tsx', import.meta.url), 'utf8')
const serviceWorkerSource = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8')

describe('Unblind launcher branding stays separate from the in-app drawer', () => {
  it.each([
    ['icon-192-v8.png', 192, '947e7d89d72971ef1afc485d8814aaeb8a76c6340aee2fb25bbeae431770c97f'],
    ['icon-512-v8.png', 512, '2e2e983c7fdd25d1808886c8a2c582927ea9824e0f829afb82cdf43ba4b33643'],
    ['apple-touch-icon-v8.png', 180, 'f05b48a78934602d103294a42a9d4361e6747e6919235591d081bd63d879c714'],
    ['favicon-32-v8.png', 32, 'a2506e894cc2acbc1c0e8d85048e135bfe7e3ff40ac68b1a55f33208d3155554'],
    ['favicon-16-v8.png', 16, '404fd71bc86cf7d98fc6c3ffbd45261e531cbc7aa9833bd10cf5be5dba5fa3d3'],
  ] as const)('preserves the 2027 frosted-glass cross artwork %s', async (name, size, checksum) => {
    const image = asset(`public/icons/${name}`)
    expect(createHash('sha256').update(image).digest('hex')).toBe(checksum)
    await expect(sharp(image).metadata()).resolves.toMatchObject({ width: size, height: size, format: 'png' })
  })

  it('matches the installation manifest, Next.js metadata icons and offline precache', () => {
    expect(manifest().icons).toEqual(expect.arrayContaining([
      expect.objectContaining({ src: '/icons/icon-192-v8.png', sizes: '192x192', purpose: 'any' }),
      expect.objectContaining({ src: '/icons/icon-512-v8.png', sizes: '512x512', purpose: 'any' }),
      expect.objectContaining({ src: '/icons/icon-512-v8.png', sizes: '512x512', purpose: 'maskable' }),
    ]))
    expect(manifest().shortcuts?.every(({ icons }) => icons?.[0]?.src === '/icons/icon-192-v8.png')).toBe(true)
    expect(asset('src/app/apple-icon.png')).toEqual(asset('public/icons/apple-touch-icon-v8.png'))
    expect(asset('src/app/icon.png')).toEqual(asset('public/icons/icon-512-v8.png'))
    expect(asset('src/app/favicon.ico').length).toBeGreaterThan(0)
    expect(layoutSource).toContain('/icons/favicon-16-v8.png')
    expect(layoutSource).toContain('/icons/favicon-32-v8.png')
    expect(layoutSource).toContain('/icons/icon-192-v8.png')
    expect(layoutSource).toContain('/icons/icon-512-v8.png')
    expect(layoutSource).toContain('/icons/apple-touch-icon-v8.png')
    expect(serviceWorkerSource).toContain("'/icons/icon-192-v8.png'")
    expect(serviceWorkerSource).toContain("'/icons/icon-512-v8.png'")
    expect(serviceWorkerSource).toContain("'/icons/apple-touch-icon-v8.png'")
    expect(serviceWorkerSource).not.toContain('icon-192-v6.png')
    expect(serviceWorkerSource).not.toContain('icon-512-v6.png')
    expect(serviceWorkerSource).not.toContain('apple-touch-icon-v6.png')
  })

  it('keeps the existing brand theme colour while swapping only the 2027 icon set', () => {
    expect(manifest().theme_color).toBe('#e45330')
    expect(manifest().background_color).toBe('#e45330')
  })
})
