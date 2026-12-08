import { copyFile, mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { PREVIEW_ARTWORK } from './artwork.mjs'

// Make a fresh isolated directory for every build. Neither the repository's
// public directory nor any .env file is a source for this preview.
const root = dirname(fileURLToPath(import.meta.url))
const repo = resolve(root, '../../..')
const staging = await mkdtemp(join(tmpdir(), 'bible-racing-public-'))
const publicDir = join(staging, 'approved-assets')
const outDir = join(staging, 'dist')

for (const asset of PREVIEW_ARTWORK) {
  const target = join(publicDir, asset)
  await mkdir(dirname(target), { recursive: true })
  await copyFile(join(repo, 'public', asset), target)
}

const appDir = join(repo, 'src/app/bible-racing')
const sharedDir = join(repo, 'src/lib/bibleRacing')
const isInside = (path, dir) => path.startsWith(dir + sep)

await build({
  configFile: false,
  root,
  publicDir,
  envDir: false,
  base: '/',
  mode: 'production',
  cacheDir: join(staging, '.vite'),
  css: { postcss: { plugins: [] } },
  oxc: { jsx: { runtime: 'automatic' } },
  define: {
    'process.env.NEXT_PUBLIC_RACING_WS_URL': JSON.stringify('/race'),
    'process.env.NEXT_PUBLIC_RACING_HEALTH_URL': JSON.stringify(''),
    'process.env.NEXT_PUBLIC_RACING_JOIN_ORIGIN': JSON.stringify(''),
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  resolve: { alias: {
    '@': join(repo, 'src'),
    'next/link': join(root, 'link.tsx'),
    'next/dynamic': join(root, 'dynamic.tsx'),
  } },
  plugins: [{
    name: 'isolate-racing-preview',
    generateBundle(_options, bundle) {
      for (const item of Object.values(bundle)) {
        if (item.type !== 'chunk') continue
        for (const id of Object.keys(item.modules)) {
          const path = id.split('?')[0]
          if (path.startsWith('\0') || path.startsWith('virtual:')) continue
          if ([root, appDir, sharedDir, join(repo, 'node_modules')].some(dir => isInside(path, dir))) continue
          this.error(`Unexpected shared code in racing preview: ${relative(repo, path)}`)
        }
      }
    },
  }],
  build: {
    outDir,
    emptyOutDir: false,
    sourcemap: false,
    target: ['safari16', 'chrome108'],
  },
})
console.log(`RACING_PREVIEW_DIST=${outDir}`)
