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
    ['icon-192-v8.png', 192, '2c07f3cbfb76356890dd3fd9dfe33266b035c9bd9753f2f0d16656c470b128d5'],
    ['icon-512-v8.png', 512, '25c3d6e4a568232fb97b00086f229bdfabfc1234084d96df08ab65012152d4e5'],
    ['apple-touch-icon-v8.png', 180, 'd733540f9fca44bc59ef6bd74657c641465f8123440fbff929e3e7d67720865d'],
    ['favicon-32-v8.png', 32, '2db418b409fceeb79be58bc109c63712ab0319ba05027d9c7a4b52d8ae221442'],
    ['favicon-16-v8.png', 16, '2383751bf88e98b719a8cc927a2b4bc681ea173a92e68553720cb171300dc112'],
  ] as const)('preserves the 2027 N2 open-book dawn-light artwork %s', async (name, size, checksum) => {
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
