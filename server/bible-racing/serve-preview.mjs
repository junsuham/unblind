import { createServer as createTestSocket } from 'node:net'
import { createReadStream, lstatSync, readdirSync, realpathSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { createRacingServer } from './server.mjs'
import { PREVIEW_ARTWORK } from './preview/artwork.mjs'

const { RACING_PREVIEW_DIR: requestedDir, RACING_PREVIEW_URL: requestedUrl, RACING_PREVIEW_PORT } = process.env
if (!requestedDir || !isAbsolute(requestedDir) || !requestedUrl) {
  throw new Error('Set RACING_PREVIEW_DIR to the absolute standalone build directory and RACING_PREVIEW_URL to its HTTPS origin.')
}

const publicUrl = new URL(requestedUrl)
const allowLocalTest = publicUrl.protocol === 'http:' && publicUrl.hostname === '127.0.0.1'
if (publicUrl.protocol !== 'https:' && !allowLocalTest) throw new Error('The preview requires HTTPS.')
if (publicUrl.username || publicUrl.password || publicUrl.pathname !== '/' || publicUrl.search || publicUrl.hash) {
  throw new Error('RACING_PREVIEW_URL must be an origin without credentials, path, query or fragment.')
}
const port = Number(RACING_PREVIEW_PORT ?? 4178)
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid RACING_PREVIEW_PORT.')

const dist = realpathSync(requestedDir)
const files = new Map()

function addStatic(requestPath, diskPath, type) {
  const info = lstatSync(diskPath)
  if (!info.isFile() || info.isSymbolicLink() || realpathSync(diskPath) !== diskPath) throw new Error(`Non-file preview asset: ${requestPath}`)
  files.set(requestPath, { diskPath, type, contentLength: info.size })
}

const entry = join(dist, 'index.html')
for (const path of ['/', '/bible-racing', '/bible-racing/', '/bible-racing/join', '/bible-racing/join/']) {
  addStatic(path, entry, 'text/html; charset=utf-8')
}
const bundle = join(dist, 'assets')
if (lstatSync(bundle).isDirectory()) {
  for (const file of readdirSync(bundle)) {
    if (!/^[a-zA-Z0-9_.-]+\.(?:js|css)$/.test(file) || file.startsWith('.')) continue
    addStatic(`/assets/${file}`, join(bundle, file), file.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/css; charset=utf-8')
  }
}

for (const asset of PREVIEW_ARTWORK) addStatic(`/${asset}`, join(dist, asset), 'image/webp')

const wsOrigin = publicUrl.origin.replace(/^http/, 'ws')
const game = createRacingServer({
  origins: [publicUrl.origin],
  devOrigins: false,
  capacity: 50,
  maxRooms: 10,
  serveHttp(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return false
    // Never construct a filesystem path from a request; look up only approved files.
    const requestPath = req.url?.split('?', 1)[0]
    const asset = files.get(requestPath)
    if (!asset) return false
    res.setHeader('Content-Type', asset.type)
    res.setHeader('Content-Length', asset.contentLength)
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive')
    res.setHeader('Permissions-Policy', 'accelerometer=(self), gyroscope=(self), camera=(), microphone=(), geolocation=()')
    res.setHeader('Content-Security-Policy', `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; connect-src 'self' ${wsOrigin}; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`)
    if (req.method === 'HEAD') { res.end(); return true }
    const stream = createReadStream(asset.diskPath)
    stream.once('error', () => res.destroy())
    res.once('close', () => stream.destroy())
    stream.pipe(res)
    return true
  },
})

// Check the target without binding it on the LAN; the tunnel talks only to loopback.
const portProbe = createTestSocket()
portProbe.once('error', async (error) => {
  await game.close()
  console.error(error.message)
  process.exitCode = 1
})
portProbe.listen(port, '127.0.0.1', () => portProbe.close(() => {
  game.server.listen(port, '127.0.0.1', () => console.log(`Racing-only preview at 127.0.0.1:${port} for ${publicUrl.origin} (${files.size} routes/assets)`))
}))
game.server.once('error', async (error) => {
  await game.close()
  console.error(error.message)
  process.exitCode = 1
})
process.once('SIGTERM', () => { void game.close() })
process.once('SIGINT', () => { void game.close() })
