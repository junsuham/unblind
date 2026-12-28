// Detects software WebGL (SwiftShader in headless CI, llvmpipe, very low-end
// devices). Software compositing is slow and fragile with backdrop blur or
// masked overlays over a live canvas, so those sessions get a lighter profile:
// no MSAA, 1x pixel ratio, fewer particles and no CSS blur over the canvas.
let cached: boolean | null = null

export function isSoftwareWebGL(): boolean {
  if (cached !== null) return cached
  if (typeof document === 'undefined') return false
  try {
    const probe = document.createElement('canvas')
    const gl = probe.getContext('webgl2') ?? probe.getContext('webgl')
    if (!gl) { cached = true; return true }
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    const cores = typeof navigator === 'undefined' ? 8 : (navigator.hardwareConcurrency ?? 8)
    cached = /swiftshader|llvmpipe|software|basic render/i.test(name) || cores <= 2
    return cached
  } catch {
    cached = false
    return false
  }
}
