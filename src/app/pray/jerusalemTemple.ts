import {
  BoxGeometry, BufferGeometry, Color, DataTexture, Float32BufferAttribute, InstancedMesh, LatheGeometry,
  LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshStandardMaterial, Object3D,
  RepeatWrapping, Vector2, type Group,
} from 'three'

// Interpretive skyline, not a survey. East = +X, south = +Z. The scale and
// number of bays are compressed for a phone; the sanctuary does NOT face the
// village camera. Sources: Ritmeyer & Ritmeyer, BAR 15:6, and Peleg-Barkat,
// "Reimagining Herod's Royal Portico", BAR 2019. No imported reconstruction art.
type Placement = { matrix: Matrix4; color: number }
type Point = [number, number, number]

// One small mipmapped mineral-grain field, shared by all masonry courses.
// The model owns it: unloading the relief material releases the sampler.
function chiselFinish() {
  const size = 128, pixels = new Uint8Array(size * size * 4)
  let seed = 87
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const u = i * Math.PI * 2 / size, v = j * Math.PI * 2 / size
    const dust = (seed >>> 24) / 255
    const stratum = Math.sin(v * 8 + Math.sin(3 * u)) + Math.cos(u * 6 + Math.cos(v * 4))
    const value = Math.min(255, 221 + 28 * dust + stratum * 7 - (dust < .043 ? 49 : 0))
    const offset = (j * size + i) * 4
    pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = value
    pixels[offset + 3] = 255
  }
  const grain = new DataTexture(pixels, size, size)
  grain.wrapS = grain.wrapT = RepeatWrapping
  grain.magFilter = LinearFilter
  grain.minFilter = LinearMipmapLinearFilter
  grain.generateMipmaps = grain.needsUpdate = true
  const finish = new MeshStandardMaterial({ vertexColors: true, roughness: .93, map: grain })
  finish.addEventListener('dispose', () => grain.dispose())
  return finish
}

export function buildJerusalemTemple(parent: Group): void {
  const blocks: Placement[] = [], shafts: Placement[] = []
  const transform = new Object3D()
  const stone = new MeshStandardMaterial({ roughness: .91 })
  const buff = 0xe1c7a3, cream = 0xf3dfbd, ivory = 0xffefcf, shade = 0x967359
  const bronze = 0x986035, ochre = 0xd69945, gold = 0xffcf71, wood = 0x653c29
  const courses = [0xd6b995, 0xe3c8a7, 0xddc29f, 0xd0b08b, 0xdbbc96, 0xe3c9a3]
  const block = (color: number, x: number, y: number, z: number, w: number, h: number, d: number,
    pitch = 0, roll = 0) => {
    transform.position.set(x, y, z)
    transform.scale.set(w, h, d)
    transform.rotation.set(pitch, 0, roll)
    transform.updateMatrix()
    blocks.push({ matrix: transform.matrix.clone(), color })
  }
  function batch(name: string, geometry: BufferGeometry, entries: Placement[]) {
    const mesh = new InstancedMesh(geometry, stone, entries.length)
    const color = new Color()
    mesh.name = name
    entries.forEach(({ matrix, color: tint }, index) => {
      mesh.setMatrixAt(index, matrix)
      mesh.setColorAt(index, color.setHex(tint))
    })
    mesh.castShadow = mesh.receiveShadow = true
    mesh.computeBoundingSphere()
    parent.add(mesh)
  }

  // Only model the exposed relief. The deep foundation behind these panels
  // closes the hairline joints. Tone changes over the dressed margin, bevel
  // and raised boss keep the blocks legible beyond the static shadow camera.
  const positions: number[] = [], colors: number[] = [], indices: number[] = [], uvs: number[] = []
  const tint = new Color()
  function panel(a: Point, b: Point, c: Point, d: Point, color: number, value = 1) {
    const i = positions.length / 3
    positions.push(...a, ...b, ...c, ...d)
    tint.setHex(color).multiplyScalar(value)
    for (const [x,y,z] of [a,b,c,d]) {
      colors.push(tint.r, tint.g, tint.b)
      uvs.push((x + z) * .615, y * .719)
    }
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  // The face's local right is (nz, 0, -nx). Joints are deterministic;
  // no texture fetches or coincident transparent decals.
  function masonry(x: number, z: number, nx: number, nz: number, length: number,
    bottom: number, top: number, rows: number, typicalWidth: number, polished = false) {
    const h = (top - bottom) / rows
    const point = (u: number, v: number, out: number): Point => [
      x + u * nz + nx * out, v, z - u * nx + nz * out,
    ]
    for (let row = 0; row < rows; row++) {
      const y = bottom + h * row
      let start = 0
      for (let i = 0; start < length - .001; i++) {
        const pattern = (i * 17 + row * 13) % 23
        const w = typicalWidth * (i === 0 && row % 2 ? .52 : .82 + pattern * .018)
        const end = length - start - w < typicalWidth * .42 ? length : start + w
        const tone = polished ? [0xf2dfc3, 0xf5e5cc, 0xffeed3, 0xf9e9d0][pattern % 4]
          : courses[pattern % courses.length]
        const rim = polished ? .012 : .045
        const relief = polished ? .025 : .055 + (pattern % 4) * .005
        const ring = (s: number, out: number) => [
          point(start + s, y + s, out), point(end - s, y + s, out),
          point(end - s, y + h - s, out), point(start + s, y + h - s, out),
        ]
        const outer = ring(.006, .012)
        const face = ring(rim + .019, relief)
        const margin = polished ? outer : ring(rim, .012)
        for (let k = 0; k < 4; k++) {
          const j = (k + 1) % 4
          if (!polished) panel(outer[k], outer[j], margin[j], margin[k], tone, .85)
          panel(margin[k], margin[j], face[j], face[k], tone, k === 0 ? .76 : 1)
        }
        panel(face[0], face[1], face[2], face[3], tone)
        start = end
      }
    }
  }

  const south = 4.45, north = -7.65, halfWidth = 9.7
  const wallTop = 3.45
  block(shade, 0, .725, -2, halfWidth * 2, 5.45, 11.30)
  masonry(halfWidth, south, 1, 0, south - north, -.55, wallTop, 9, 1.62)
  masonry(-halfWidth, north, -1, 0, south - north, -.55, wallTop, 9, 1.62)
  masonry(halfWidth, north, 0, -1, halfWidth * 2, -.55, wallTop, 9, 1.64)
  const landing = 1.04, lintel = 2.67
  function pier(a: number, b: number) {
    block(shade, (a + b) / 2, .725, 4.05, b - a, 5.45, .8)
    masonry(a, south, 0, 1, b - a, -.55, wallTop, 9, 1.52)
  }
  let cursor = -halfWidth
  // Two different southern approaches, with broad and narrow treads.
  // A load-relieving stone arch rests ABOVE each level lintel. Recessed
  // passages omit the decorative applied arches of the later reconstruction.
  for (const [center, count, spacing, width] of [[-2.9, 2, 1.41, 5.55], [3.2, 3, 1.20, 4.46]]) {
    let front = 7.96
    for (let i = 0; i < 10; i++) {
      const back = i === 9 ? 4.4 : front - (i % 2 ? .23 : .43)
      const height = (i + 1) * landing / 10
      block(i % 2 ? 0xddc19d : 0xebd0aa, center, height / 2 - .065, (front + back) / 2,
        width - i * .036, height + .13, front - back)
      block(cream, center, height - .028, front, width - i * .036, .055, .038)
      front = back
    }
    for (let i = 0; i < count; i++) {
      const x = center + (i - (count - 1) * .5) * spacing
      const w = spacing - .335
      pier(cursor, x - w / 2)
      cursor = x + w / 2
      block(0x38291f, x, (landing + lintel) / 2, 3.66, w, lintel - landing, .035)
      block(0xb49a7e, x, landing / 2 - 1, 4.05, w, landing + 2, .8)
      block(0xc5a682, x, (wallTop + lintel) / 2, 4.05, w, wallTop - lintel, .8)
      block(cream, x, lintel + .08, 4.125, w + .26, .16, .898)
      for (const side of [-1, 1]) {
        block(buff, x + side * (w / 2 + .052), (landing + lintel) / 2, 4.435,
          .104, lintel - landing, .205)
      }
      const r = w * .5
      const arch = (a: number, radius: number, depth: number): Point =>
        [x + Math.cos(a) * radius, lintel + .16 + Math.sin(a) * radius * .8, depth]
      for (let k = 0; k < 9; k++) {
        const a = k * Math.PI / 9 + .008, b = (k + 1) * Math.PI / 9 - .008
        const l = r + (k === 4 ? .146 : .117)
        panel(arch(a, r, 4.548), arch(a, l, 4.548), arch(b, l, 4.548), arch(b, r, 4.548),
          k === 4 ? cream : courses[k % 6])
        panel(arch(a, r, 4.45), arch(a, r, 4.548), arch(b, r, 4.548), arch(b, r, 4.45), shade)
      }
    }
  }
  pier(cursor, halfWidth)
  block(buff, 0, 3.485, -1.60, 19.59, .11, 12.29)
  block(cream, 0, 3.585, -1.60, 19.68, .107, 12.39)

  // Turned shafts include stepped bases and a flared bell below the abacus.
  function column(x: number, z: number, height: number, radius: number) {
    const inShadow = z === 2.14 || z === 3.44
    shafts.push({ matrix: new Matrix4().makeScale(radius, height, radius).setPosition(x, 3.63, z),
      color: inShadow ? 0xc5a686 : ivory })
    block(cream, x, 3.63 + height, z, radius * 3.3, .074, radius * 3.3)
  }
  // Four ranks support the Royal Stoa's taller central nave and side aisles.
  for (let n = 0; n <= 20; n++) {
    const x = (n - 10) * .947
    for (const z of [1.32, 2.14, 3.44, 4.26]) column(x, z, 1.73, .106)
  }
  block(wood, 0, 5.43, 2.79, 19.39, .092, 3.34)
  block(buff, 0, 5.55, 2.79, 19.52, .17, 3.42)
  block(cream, 0, 5.655, 2.79, 19.74, .065, 3.51)
  for (let i = -20; i <= 20; i++) {
    block(0x926042, i * .477, 5.446, 4.494, .136, .114, .15)
  }
  for (const sign of [-1, 1]) {
    block(0xb47250, 0, 5.827, 2.79 + sign * 1.20, 19.79, .11, 1.24, sign * .234)
    block(cream, 0, 6.115, 2.79 + sign * .653, 19.36, .398, .105)
    for (let i = -10; i <= 10; i++) {
      block(wood, i * .907, 6.116, 2.79 + sign * .715, .535, .225, .028)
    }
    block(0xb97652, 0, 6.48, 2.79 + sign * .404, 19.73, .098, .867, sign * .261)
  }
  block(0xcc9366, 0, 6.593, 2.79, 19.80, .111, .13)
  block(cream, 0, 6.318, 2.79, 19.59, .073, 1.57)
  for (const sign of [-1, 1]) {
    block(buff, sign * 9.595, 6.088, 2.79, .17, .45, 1.37)
    for (let i = 0; i < 10; i++) column(sign * 9.32, .63 - i * .869, 1.39, .092)
    block(0xbd996e, sign * 9.28, 5.065, -3.25, 1.04, .092, 8.96)
    block(cream, sign * 9.28, 5.145, -3.25, 1.17, .08, 8.99)
  }
  for (let i = -9; i <= 9; i++) column(i * .914, -7.19, 1.39, .092)
  block(buff, 0, 5.062, -7.24, 17.65, .09, .875)
  block(cream, 0, 5.143, -7.24, 17.65, .075, .976)

  // Inner court, rising from the terrace. A broad east-facing porch spans
  // the narrower west hall: the distinctive T-shaped sanctuary in plan.
  const axis = -2.81
  for (let i = 0; i < 4; i++) {
    block(i % 2 ? cream : buff, .1, 3.734 + i * .182, axis, 12.9 - .35 * i, .19, 7.46 - i * .225)
  }
  for (const side of [-1, 1]) {
    block(cream, 0, 4.707, axis + side * 3.12, 11.68, .742, .264)
    block(buff, 0, 5.118, axis + side * 3.12, 11.8, .097, .367)
    for (const x of [-4.75, -2.57, 3.28, 5.17]) {
      block(cream, x, 5.168, axis + side * 3.12, .67, 1.63, .55)
      block(0x644332, x, 5.164, axis + side * 3.405, .38, 1.26, .04)
      block(buff, x, 5.999, axis + side * 3.12, .873, .116, .729)
    }
  }
  block(buff, -2.025, 7.366, axis, 5.46, 6.066, 3.78)
  for (const side of [-1, 1]) {
    masonry(-2.1 - side * 2.655, axis + side * 1.89, 0, side, 5.31, 4.55, 10.35, 11, 1.23, true)
    for (let i = 0; i < 5; i++) {
      const x = -4.21 + i * 1.015
      block(ochre, x, 9.16, axis + side * 1.944, .428, 1.141, .06)
      block(wood, x, 9.16, axis + side * 1.984, .296, .982, .035)
      block(cream, x, 8.544, axis + side * 1.955, .57, .092, .202)
      block(buff, x, 9.808, axis + side * 1.955, .563, .151, .192)
    }
  }
  masonry(-4.755, axis - 1.89, -1, 0, 3.78, 4.55, 10.35, 11, 1.23, true)
  block(ochre, -2.098, 10.233, axis, 5.434, .125, 3.94)
  block(cream, -2.098, 10.432, axis, 5.60, .29, 4.144)
  block(gold, -2.098, 10.63, axis, 5.66, .108, 4.194)
  block(ivory, .987, 7.57, axis, 1.481, 6.474, 5.54)
  for (const side of [-1, 1]) {
    masonry(.987 - side * .74, axis + side * 2.77, 0, side, 1.48, 4.55, 10.82, 12, .934, true)
    block(ochre, 1.76, 7.57, axis + side * 2.218, .098, 6.4, 1.071)
    block(gold, 1.874, 7.46, axis + side * 1.742, .217, 6.143, .24)
    block(cream, 1.845, 7.46, axis + side * 2.66, .246, 6.13, .222)
    block(bronze, 1.878, 7.265, axis + side * 1.302, .153, 5.721, .14)
    block(0x7c413c, 1.791, 7.223, axis + side * .607, .087, 5.65, 1.178)
    block(ochre, 1.879, 7.174, axis + side * .624, .111, 5.542, .059)
    for (const x of [.26, 1.657]) {
      block(cream, x, 7.76, axis + side * 2.802, .313, 5.705, .166)
      block(gold, x, 7.752, axis + side * 2.903, .113, 5.72, .111)
    }
    for (let i = 0; i < 6; i++) block(cream, .131 + .319 * i, 10.93, axis + side * 3.05, .165, .17, .141)
  }
  block(gold, 1.889, 10.188, axis, .261, .241, 3.274)
  block(bronze, .99, 10.715, axis, 1.92, .115, 5.92)
  block(cream, .99, 10.9, axis, 2.082, .273, 6.074)
  block(ochre, .99, 11.132, axis, 2.211, .192, 6.235)
  block(gold, .99, 11.27, axis, 2.264, .092, 6.31)
  for (let i = -9; i <= 9; i++) {
    block(gold, 1.98, 11.428, axis + i * .331, .076, .301, .077)
    block(cream, 2.025, 10.929, axis + i * .331, .161, .173, .186)
  }

  const relief = new BufferGeometry()
  relief.setAttribute('position', new Float32BufferAttribute(positions, 3))
  relief.setAttribute('color', new Float32BufferAttribute(colors, 3))
  relief.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  relief.setIndex(indices)
  relief.computeVertexNormals()
  const facade = new Mesh(relief, chiselFinish())
  facade.name = 'Jerusalem · drafted limestone and relieving arches'
  facade.receiveShadow = true
  parent.add(facade)
  batch('Jerusalem · podium, porticoes and eastern sanctuary', new BoxGeometry(), blocks)
  const shaftProfile = [
    [1.54, 0], [1.54, .048], [1.07, .079], [.879, .854], [1.52, .958], [1.52, 1],
  ].map(([r, h]) => new Vector2(r, h))
  batch('Jerusalem · column orders', new LatheGeometry(shaftProfile, 8), shafts)
}
