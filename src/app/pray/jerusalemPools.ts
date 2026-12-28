import {
  BoxGeometry, Color, CylinderGeometry, Group, InstancedMesh, LatheGeometry,
  Matrix4, MeshStandardMaterial, Object3D, PlaneGeometry, ShaderMaterial,
  UniformsLib, UniformsUtils, Vector2, type BufferGeometry,
} from 'three'

// John 5:2; John 9:7. Compressed, interpretive exteriors. The divided north
// and south basins of Bethesda and the flights/landings of Siloam are distinct;
// the scale, roof finish, planting, step count and furnishings are illustrative.
// See Reich & Shukron, The Pool of Siloam in Jerusalem of the Late Second
// Temple Period and Its Surroundings, doi:10.1515/9781575066592-015.
type Part = { transform: Matrix4; color: number }

// Opaque water: no framebuffer copies, extra camera, refraction target, or
// transparent sorting. Shallow margins and shade under the stone edges are
// modelled in local coordinates. Motion stops with the game render loop.
function poolSurface() {
  const material = new ShaderMaterial({
    fog: true,
    uniforms: UniformsUtils.merge([UniformsLib.fog, { waterTime: { value: 0 } }]),
    vertexShader: `
      #include <fog_pars_vertex>
      varying vec2 basin;
      varying vec3 world;
      void main() {
        basin = uv;
        vec4 vertex = instanceMatrix * vec4(position, 1.0);
        world = (modelMatrix * vertex).xyz;
        vec4 mvPosition = modelViewMatrix * vertex;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <fog_pars_fragment>
      uniform float waterTime;
      varying vec2 basin;
      varying vec3 world;
      void main() {
        vec2 p = world.xz;
        vec2 bank = min(basin, 1.0-basin) * vec2(3.0, 1.0);
        float edge = min(bank.x, bank.y);
        vec3 eye = normalize(cameraPosition-world);
        float t = waterTime;
        vec2 w = vec2(
          sin(p.x*4.7+p.y*7.0+t) + sin(p.x*9.1-p.y*2.8+t*1.6),
          sin(p.y*8.1-p.x*5.1-t*1.2) + cos(p.y*14.1+p.x*1.9-t*.72)
        );
        vec3 normal = normalize(vec3(w.x*.062, 1.0, w.y*.069));
        float fresnel = pow(1.0-clamp(dot(eye,normal),0.0,1.0), 3.0);
        float shallow = 1.0-smoothstep(.0,.25,edge);
        vec3 color = mix(vec3(.055,.237,.258),vec3(.24,.515,.445),shallow);
        color += .017*(w.x+w.y)*vec3(.52,.93,.89);
        color = mix(color,vec3(.58,.79,.91),fresnel*.84);
        float glint = smoothstep(1.85, 2.19, w.y + .17*w.x);
        color += vec3(.26,.28,.21)*glint*(.33+fresnel);
        color *= .58+.42*smoothstep(.0,.095,edge);
        gl_FragColor = vec4(color,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  })
  const reduce = typeof window === 'undefined' ? undefined : window.matchMedia('(prefers-reduced-motion: reduce)')
  material.onBeforeRender = () => {
    material.uniforms.waterTime.value = reduce?.matches ? 0 : (performance.now() * .00066) % (Math.PI * 50)
  }
  return material
}

export function buildJerusalemPools(parent: Group): void {
  const stone = new MeshStandardMaterial({ roughness: .9 })
  const water = poolSurface()
  const cube = new BoxGeometry(), surface = new PlaneGeometry()
  const shaft = new CylinderGeometry(.087, .114, 1, 10, 1, true)
  const jar = new LatheGeometry([
    [.10, 0], [.174, .085], [.208, .31], [.18, .402], [.096, .481],
    [.093, .526], [.119, .534], [.118, .565], [.089, .565], [.079, .467], [0, .405],
  ].map(([x,y]) => new Vector2(x,y)), 12)
  const t = new Object3D()
  const limestone = [0xe0c49d, 0xe8ceae, 0xddc6a5, 0xd5b68f, 0xe6c69e, 0xdabf98]
  const light = 0xf2ddb9, wet = 0xa89977, timber = 0x70452e, eaves = 0x956045

  // Keep instances local to each site. A camera facing north need not submit
  // the southern pool, even though their materials and geometry are shared.
  function site(name: string, x: number, y: number, z: number) {
    const group = new Group()
    group.position.set(x,y,z)
    group.name = name
    parent.add(group)
    const pieces = new Map<BufferGeometry, Part[]>()
    function part(shape: BufferGeometry, color: number, x: number, y: number, z: number,
      w: number, h: number, d: number, rx = 0, ry = 0, rz = 0) {
      t.position.set(x,y,z)
      t.scale.set(w,h,d)
      t.rotation.set(rx,ry,rz)
      t.updateMatrix()
      let items = pieces.get(shape)
      if (!items) pieces.set(shape, items = [])
      items.push({ color, transform: t.matrix.clone() })
    }
    function box(color: number, x: number, y: number, z: number,
      w: number, h: number, d: number, rx = 0, ry = 0, rz = 0) {
      part(cube, color, x,y,z,w,h,d,rx,ry,rz)
    }
    function basin(center: number, width: number, length: number) {
      part(surface, 0xffffff, 0, .127, center, width, length, 1, -Math.PI/2)
    }
    // Deliberately uneven paving joints. All exposed stone begins below
    // grade, so a slightly sloping ground plane can't show gaps underneath.
    function step(x: number, z: number, width: number, depth: number, top: number, course: number) {
      const across = width > depth
      const length = Math.max(width, depth)
      let u = 0
      for (let i = 0; u < length - .001; i++) {
        const span = i === 0 && course % 2 ? .49 : .88 + ((i + course * 3) % 5) * .093
        const l = length - u - span < .36 ? length - u : span
        const middle = u + l * .5 - length * .5
        box(top < .18 ? wet : limestone[(i * 7 + course * 5) % 6],
          x + (across ? middle : 0), (top - .07) / 2, z + (across ? 0 : middle),
          across ? l - .009 : width, top + .07, across ? depth : l - .009)
        u += l
      }
    }
    function pitcher(x: number, y: number, z: number, scale: number) {
      part(jar, 0xbb774d, x,y,z,scale,scale,scale)
    }
    function finish() {
      for (const [geometry, list] of pieces) {
        const liquid = geometry === surface
        const mesh = new InstancedMesh(geometry, liquid ? water : stone, list.length)
        const hue = new Color()
        mesh.name = name + (liquid ? ' · water' : ' · ' + geometry.type)
        list.forEach(({ transform, color }, index) => {
          mesh.setMatrixAt(index, transform)
          if (!liquid) mesh.setColorAt(index, hue.setHex(color))
        })
        mesh.castShadow = mesh.receiveShadow = !liquid
        mesh.computeBoundingSphere()
        group.add(mesh)
      }
    }
    return { box, part, step, basin, pitcher, finish }
  }

  {
    // North approach, looking south. Two flights of five shallow steps
    // separated by a conspicuously wider landing on the far side.
    const { box, step, basin, pitcher, finish } = site('Siloam', 0, -1.25, 24)
    basin(-.88, 5.85, 3.40)
    step(0, -2.78, 8, .44, .16, 0)
    for (const sign of [-1,1]) {
      for (let i = 0; i < 5; i++) {
        step(sign*(3.01+i*.22), -.89, .22, 3.34, .172 + i * .115, i)
      }
    }
    let edge = .78
    for (let i = 0; i < 10; i++) {
      const depth = i === 4 ? .47 : .194
      step(0,edge + depth / 2,8,depth,.174 + i * .108,i)
      edge += depth
    }
    // The middle landing runs alongside the last pair of steps. Faint
    // wet marks and bundles of rushes pick out the waterline in silhouette.
    for (const side of [-1,1]) {
      box(0x8b8962,side * 2.906,.157,-.868,.024,.047,3.36)
      for (let k = 0; k < 12; k++) {
        const a = k * 2.39
        const height = .15 + (k % 5) * .075
        box(k % 2 ? 0x82935b : 0x9e9c5e,side*(2.786+.076*Math.sin(a)),.118+height/2,
          .53+.184*Math.cos(a),.028,height,.033,.19*Math.sin(a),0,.245*Math.cos(a))
      }
    }
    pitcher(-2.25,.606,1.79,.91)
    pitcher(-1.91,.606,1.80,.63)
    finish()
  }

  {
    const { box, part, step, basin, pitcher, finish } = site('Bethesda', 6, 0, -42)
    for (const sign of [-1,1]) {
      basin(sign * 1.447,8.02,2.116)
      step(0, sign*2.987, 10.93, 1.014, .214, 2)
      step(sign * 4.965,0,1.002,4.96,.214,3)
      for (let i = 0; i < 3; i++) {
        step(sign*(4.063+i*.159),0,.16,4.96,.168+i*.056,i)
      }
    }
    step(0,0,7.976,.833,.228,1)
    // Each portico has its own beam, clay tiles and open colonnade. The
    // central row follows the dividing dam. Leave sightlines at the approach.
    function stoa(x: number,z: number,length: number,top: number,side: boolean) {
      const bar = (tint: number,u: number,y: number,v: number,w: number,h: number,d: number,tilt=0) =>
        box(tint,x + (side ? v : u),y,z + (side ? u : v),side ? d : w,h,side ? w : d,
          side ? 0 : tilt, 0, side ? -tilt : 0)
      const posts = side ? [-1.76,-.88,.88,1.76] : [-4.93,-3.405,-1.925,-.935,.935,1.925,3.405,4.93]
      for (const u of posts) {
        const px = x+(side ? 0 : u), pz = z+(side ? u : 0)
        const base = z === 0 && !side && Math.abs(u) < 4 ? .228 : .214
        const height = top - .345 - base
        bar(0xd5b88e,u,base+.067,0,.342,.135,.342)
        part(shaft,light,px,base+.13+height*.5,pz,1,height,1)
        bar(0xe5c69c,u,top-.211,0,.247,.115,.247)
        bar(light,u,top-.135,0,.359,.084,.347)
        bar(timber,u,top+.01,0,.152,.107,.934)
      }
      bar(timber,0,top-.051,0,length,.108,.227)
      bar(eaves,0,top+.026,0,length,.072,.84)
      for (const sign of [-1,1]) {
        bar(0xb16d4a,0,top+.105,sign*.231,length,.068,.485,sign*.226)
        bar(0x8d523d,0,top+.061,sign*.456,length,.092,.039)
        const tileCount = Math.ceil(length/.35)
        for (let i = 0; i < tileCount; i++) {
          const u = length * ((i+.5)/tileCount-.5)
          bar(i % 2 ? 0xc48358 : 0xc68c64,u,top+.146,sign*.231,.044,.032,.477,sign*.226)
        }
      }
      bar(0xd09566,0,top+.195,0,length,.082,.104)
    }
    stoa(0,-3.005,10.98,2.59,false)
    stoa(0,3.005,10.98,2.59,false)
    stoa(0,0,10.98,2.46,false)
    for (const sign of [-1,1]) stoa(4.93*sign,0,5.125,2.59,true)
    // Two reed mats and a folded textile at the margin, not on the water.
    for (const [x,z,fabric] of [[-2.665,2.987,0x466d72],[2.608,-3.015,0x945047]]) {
      box(0xcd9a59,x,.233,z,1.128,.037,.628)
      for (const dir of [-1,1]) box(fabric,x+dir*.445,.255,z,.049,.014,.625)
      box(fabric,x+.225,.277,z,.313,.06,.475)
    }
    pitcher(3.86,.214,3.039,.78)
    finish()
  }
}
