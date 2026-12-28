import {
  BoxGeometry, Color, DataTexture, Float32BufferAttribute, Group, LinearFilter, LinearMipmapLinearFilter, Mesh,
  MeshStandardMaterial, SRGBColorSpace, type BufferGeometry,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const GOLGOTHA_CROSS_HEIGHT = 2.35
export const GOLGOTHA_CROSS_BOTTOM = -1.31
export const GOLGOTHA_CARRIED_CROSS_HEIGHT = 3.50
export const GOLGOTHA_CARRIED_CROSS_BOTTOM = -1.84
export const GOLGOTHA_CARRIED_CROSS_WIDTH = 1.54
// Measure the shaft and its trailing end from the same shoulder socket
// used by the animation, ground contact solver and projected shadow.
export const CARRY_SOCKET_OFFSET = .32
export const CARRY_SHAFT_BASE = GOLGOTHA_CARRIED_CROSS_BOTTOM - CARRY_SOCKET_OFFSET
export const CARRY_SHAFT_HALF_WIDTH = .145 * (GOLGOTHA_CARRIED_CROSS_WIDTH / 1.06) / 2
export const CARRY_SHAFT_HALF_DEPTH = .156 * 1.28 / 2
const crossbarY = .57

function makeTimberTexture() {
  const width = 128, height = 512
  const pixels = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = x / (width - 1), v = y / (height - 1)
    const knot = Math.exp(-((u - .61) ** 2 * 26 + (v - .39) ** 2 * 130))
    const grain = u * 42 + 2.3 * Math.sin(v * 5.4 + u * 6.1) + 10 * knot
    const slow = 8.6 * Math.sin(u * 15 + v * 2.3) + 6.3 * Math.sin(grain) + 3.7 * Math.sin(grain * 2.7 + v)
    const growth = Math.pow(Math.max(0, Math.sin(grain * 3.8 + .56 * Math.cos(v * 11))), 6)
    const fibre = Math.sin(x * 71.08 + Math.sin(y * .064 + x * 4.1) + Math.cos(x * .31)) * 7
    const value = Math.max(152, Math.min(255, Math.round(236 + slow - 24 * knot - 26 * growth + fibre)))
    pixels.set([value, Math.round(value * .965), Math.round(value * .90), 255], (y * width + x) * 4)
  }
  const texture = new DataTexture(pixels, width, height)
  texture.colorSpace = SRGBColorSpace
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

/** Original wooden devotional prop. Local origin is its shoulder contact/handgrip. */
export function createGolgothaCrossAsset(variant: 'upright' | 'carried' = 'upright') {
  const root = new Group()
  root.name = variant === 'carried' ? 'golgotha-carry-cross' : 'golgotha-upright-cross'
  const wood = makeTimberTexture()
  const material = new MeshStandardMaterial({ vertexColors: true, map: wood, roughness: .88, metalness: 0 })
  const parts: BufferGeometry[] = []

  function add(geometry: BufferGeometry, color: string, x: number, y: number, z: number, roll = 0) {
    // Each board has its own UVs; the crosspiece is a vertical board rotated after authoring grain.
    if (roll) geometry.rotateZ(roll)
    geometry.translate(x, y, z)
    const normal = geometry.getAttribute('normal')
    const colors = new Float32Array(normal.count * 3)
    const tint = new Color(color)
    for (let i = 0; i < normal.count; i++) {
      const light = .91 + normal.getY(i) * .09 + normal.getZ(i) * .035
      colors.set([tint.r * light, tint.g * light, tint.b * light], i * 3)
    }
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
    if (geometry.index) {
      parts.push(geometry.toNonIndexed())
      geometry.dispose()
    } else parts.push(geometry)
  }

  add(new RoundedBoxGeometry(variant === 'carried' ? .145 : .174, GOLGOTHA_CROSS_HEIGHT, .156, 1, .020), '#b58d67', 0, GOLGOTHA_CROSS_BOTTOM + GOLGOTHA_CROSS_HEIGHT / 2, 0)
  add(new RoundedBoxGeometry(.164, 1.06, .143, 1, .019), '#b18860', 0, crossbarY, .018, Math.PI / 2)
  // Half-lap join with shallow, polished wooden endgrain pegs, not high-contrast voxel scoring.
  add(new RoundedBoxGeometry(.126, .152, .022, 1, .008), '#ac805a', .006, crossbarY, .100)
  add(new BoxGeometry(.020, .020, .006), '#7c583f', -.033, crossbarY + .033, .113, -.12)
  add(new BoxGeometry(.016, .017, .006), '#806148', .042, crossbarY - .029, .113, .18)

  const geometry = mergeGeometries(parts)!
  parts.forEach(part => part.dispose())
  if (variant === 'carried') {
    const heightScale = GOLGOTHA_CARRIED_CROSS_HEIGHT / GOLGOTHA_CROSS_HEIGHT
    geometry.scale(GOLGOTHA_CARRIED_CROSS_WIDTH / 1.06, heightScale, 1.28)
    geometry.translate(0, GOLGOTHA_CARRIED_CROSS_BOTTOM - GOLGOTHA_CROSS_BOTTOM * heightScale, 0)
  }
  const timber = new Mesh(geometry, material)
  timber.name = 'golgotha-wooden-beams'
  root.add(timber)
  let disposed = false
  return {
    root,
    dispose() {
      if (disposed) return
      disposed = true
      root.removeFromParent()
      root.clear()
      geometry.dispose()
      material.dispose()
      wood.dispose()
    },
  }
}
