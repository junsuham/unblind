import {
  BackSide, BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight,
  DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Fog, Group, HemisphereLight,
  IcosahedronGeometry, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial,
  LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, Object3D, PlaneGeometry, Raycaster,
  RepeatWrapping, ShaderMaterial, Shape, SphereGeometry, SRGBColorSpace, Vector2, Vector3,
  type Material, type Scene,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { GOLGOTHA_PATH, sampleGolgothaPath } from '@/lib/golgothaTrail'
import { createGolgothaPeople, type GolgothaCrowdMember, type GolgothaPerson } from './golgothaPeople'
import { paintTrailMaterial, type TrailSurface as Surface } from './golgothaSurfaces'

type Point = { x: number; y: number; z: number }
const surfaces: readonly Surface[] = ['paving', 'limestone', 'earth', 'cedar']
const cameraPad = .23
/** Decorative figures remain outside the avatar and carried timber corridor. */
const crowdSetback = 2.54
const hash = (x: number, z: number) => Math.imul(Math.imul(x + 261, 73939133) ^ Math.imul(z + 751, 19349663), 8388871) >>> 0

function routeDistanceSquared(x:number,z:number) {
  let nearest=Infinity
  for(let i=1;i<GOLGOTHA_PATH.length;i++) {
    const a=GOLGOTHA_PATH[i-1],b=GOLGOTHA_PATH[i]
    const dx=b.x-a.x,dz=b.z-a.z
    const u=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz)))
    nearest=Math.min(nearest,(x-a.x-u*dx)**2+(z-a.z-u*dz)**2)
  }
  return nearest
}

function canvas(w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const element = document.createElement('canvas')
  element.width = w
  element.height = h
  paint(element.getContext('2d')!)
  return element
}

function dressedGateGeometry(size: number, cap: number) {
  const stones: BufferGeometry[] = []
  for(let i=0; i<11; i++) {
    const a = (i/11)*Math.PI + .013
    const b = ((i+1)/11)*Math.PI - .013
    const ring = new Shape()
    ring.moveTo(size*Math.cos(a),size*Math.sin(a))
    ring.lineTo(size*Math.cos(b),size*Math.sin(b))
    ring.lineTo((size-cap)*Math.cos(b),(size-cap)*Math.sin(b))
    ring.lineTo((size-cap)*Math.cos(a),(size-cap)*Math.sin(a))
    ring.closePath()
    stones.push(new ExtrudeGeometry(ring,{depth:.22,bevelEnabled:true,bevelSize:.022,bevelThickness:.026,bevelSegments:2,curveSegments:4}))
  }
  const result = mergeGeometries(stones)!
  stones.forEach(item=>item.dispose())
  return result
}

function routeBasis(progress: number) {
  const p = sampleGolgothaPath(progress)
  const a = sampleGolgothaPath(Math.max(0,progress-.002))
  const b = sampleGolgothaPath(Math.min(1,progress+.002))
  const dx=b.x-a.x, dz=b.z-a.z
  const length=Math.hypot(dx,dz) || 1
  return {...p,nx:-dz/length,nz:dx/length,yaw:Math.atan2(dx,dz)}
}

function terrainY(x: number, z: number) {
  const points = GOLGOTHA_PATH
  let p: Point = points[0]
  if(z<points[points.length-1].z) {
    p=points[points.length-1]
  } else if(z<points[0].z) for(let i=1;i<points.length;i++) {
    if(z<points[i].z) continue
    const a = points[i-1], b=points[i], t=(a.z-z)/(a.z-b.z)
    p={x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z}
    break
  }
  const lateral = Math.abs(x-p.x)
  const shoulder=Math.max(0,Math.min(1,(lateral-7)/13))
  const drop=Math.max(0,lateral-12)
  const northDrop=Math.max(0,-z-75)*.31
  const ridge=Math.sin(x*.16 + z*.09)*.59+Math.cos(z*.22-x*.13)*.31
  return p.y-.075+shoulder*(ridge-drop*.16)-northDrop
}

function meshGeometry(vertices: number[], uvs: number[], indices: number[]) {
  const geo=new BufferGeometry()
  geo.setAttribute('position',new Float32BufferAttribute(vertices,3))
  geo.setAttribute('uv',new Float32BufferAttribute(uvs,2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function countryGeometry() {
  const vertices: number[]=[], uvs: number[]=[], indices: number[]=[]
  const cols=44, rows=78
  // Sample all gradient changes exactly. Coarse triangles straddling a bend
  // otherwise poke through the path and cover one side of the uphill lane.
  const depths=[...new Set([...GOLGOTHA_PATH.map(p=>p.z),
    ...Array.from({length:rows+1},(_,i)=>-101+i*(119/rows))])].sort((a,b)=>a-b)
  for(let iz=0; iz<depths.length; iz++) for(let ix=0; ix<=cols; ix++) {
    const x=-77+ix*(154/cols),z=depths[iz]
    vertices.push(x,terrainY(x,z),z)
    uvs.push(x/5.7,z/5.7)
    if(ix&&iz) {
      const a=(iz-1)*(cols+1)+ix-1,b=a+1,c=a+cols+1,d=c+1
      indices.push(a,c,b,b,c,d)
    }
  }
  return meshGeometry(vertices,uvs,indices)
}

function saddleGeometry(begin:number,end:number,width:number,aprons=false) {
  const vertices:number[]=[],uvs:number[]=[],indices:number[]=[]
  const rows=Math.max(6,Math.ceil(82*(end-begin)))
  let distance=0, previous:Point|null=null
  for(let j=aprons&&begin===0?-7:0;j<=rows+(aprons&&end===1?12:0);j++) {
    const p=routeBasis(Math.max(begin,Math.min(end,begin+(end-begin)*j/rows)))
    const terminal=Math.max(0,j-rows)*.57+Math.min(0,j)*.52
    // Terrain elevation is a function of northing along this monotone route.
    // Use the same cross-sections for the ribbon to avoid folded inner corners.
    const x=p.x+terminal*p.nz,z=p.z-p.nx*terminal
    if(previous)distance+=Math.hypot(x-previous.x,z-previous.z)
    previous={x,y:p.y,z}
    const skirt = end===1 && j>rows-8 ? Math.min(2.45,(j-(rows-8))*.16) : 0
    for(let i=0;i<4;i++) {
      const s=(i/3*2-1)*(width+skirt+.16*Math.sin(j*.79))
      vertices.push(x+s/p.nx,p.y+.011+(i===0||i===3?-.047:0),z)
      uvs.push((s+width)/3.25,distance/(begin===0?2.65:2.42))
    }
    const row=vertices.length/12-1
    if(row)for(let col=0; col<3; col++){
      const a=(row-1)*4+col,b=a+1,c=a+4,d=c+1
      indices.push(a,b,c,b,d,c)
    }
  }
  return meshGeometry(vertices,uvs,indices)
}

function foothills() {
  const vertices:number[]=[],colors:number[]=[],indices:number[]=[]
  // The normal scene fog saturates before these ridges. Bake aerial
  // perspective into one strip per depth instead of a flat horizon.
  const hues=['#463c56','#35324c','#272944']
  const haze=new Color('#211e32')
  for(let row=0;row<3;row++){
    const rock=new Color(hues[row])
    const depth=-84-row*7
    for(let i=0;i<=310;i++) {
      const x=-78+i*.5
      const ridge=10.3+row*2.05+1.68*Math.sin(.15*x+row*1.8)+.62*Math.cos(.37*x-row)+hash(i,row+22)%24/100
      const z=depth+Math.sin(.21*x+row)*1.17
      const start=vertices.length/3
      vertices.push(x,2,z+3,x,ridge,z)
      const glow=.96+.066*Math.sin(i*.13)+hash(i,row+10)%6/100
      colors.push(haze.r,haze.g,haze.b,rock.r*glow,rock.g*glow,rock.b*glow)
      if(i)indices.push(start-2,start,start+1,start-2,start+1,start-1)
      if (row===0 && hash(i,73)%29<4) {
        // Keep little cypress copses in the same draw, with no shadow pass.
        const base=vertices.length/3, h=.58+(hash(i,97)%130)/100, w=h*.22
        vertices.push(x-w,ridge-.08,z-.1,x-w*.76,ridge+h*.73,z-.1,x,ridge+h,z-.1,
          x+w*.82,ridge+h*.66,z-.1,x+w,ridge-.08,z-.1)
        for(let j=0;j<5;j++)colors.push(.14+j*.008,.16+j*.009,.2+j*.012)
        indices.push(base,base+1,base+2,base,base+2,base+4,base+2,base+3,base+4)
        // Resume the strip with the ridge endpoints, not the tree's vertices.
        vertices.push(x,2,z+3,x,ridge,z)
        colors.push(haze.r,haze.g,haze.b,rock.r*glow,rock.g*glow,rock.b*glow)
      }
    }
  }
  const geo=new BufferGeometry()
  geo.setAttribute('position',new Float32BufferAttribute(vertices,3))
  geo.setAttribute('color',new Float32BufferAttribute(colors,3))
  geo.setIndex(indices)
  return geo
}

function reliefImage() {
  return canvas(96,128,ctx=>{
    for(let i=0;i<15;i++) {
      const base=28+hash(i,10)%47, reach=12+hash(i,12)%52
      const tip=base+(hash(i,18)%51-25)
      const shade=ctx.createLinearGradient(base,123,tip,reach)
      shade.addColorStop(0,'#1f2134')
      shade.addColorStop(1,i%3?'#383b52':'#34384f')
      ctx.beginPath()
      ctx.moveTo(base,125)
      ctx.quadraticCurveTo(base*.7+tip*.3,reach+22,tip,reach)
      ctx.quadraticCurveTo(base*.55+tip*.45+5,reach+48,base+2.5,125)
      ctx.fillStyle=shade
      ctx.fill()
    }
  })
}

// A cut-out cluster with its own tiny twigs, upper leaves and cooler
// underside. Several intersecting sprays replace dozens of opaque ellipsoids.
function oliveSpray() {
  return canvas(192,144,c=>{
    const palette=['#1c2722','#24312a','#2d3a2e','#364334','#404d3a','#4b5742']
    for(let j=0;j<15;j++) {
      const angle=-2.91+j*.184, reach=40+hash(j,8)%54
      const dx=Math.cos(angle)*reach,dy=Math.sin(angle)*reach*.81
      const sx=96+Math.cos(j*2.39)*17,sy=102+(hash(j,2)%21)
      c.beginPath()
      c.moveTo(96,127)
      c.quadraticCurveTo(sx+dx*.44,sy+dy*.2,sx+dx,sy+dy)
      c.strokeStyle='#2a2319'
      c.lineWidth=1.4
      c.stroke()
      for(let k=0;k<17;k++) {
        const u=.10+k*.055
        const x=sx+dx*u,y=sy+dy*(.41*u+.59*u*u)
        const turn=angle+(k%2?1:-1)*(.35+hash(k,j)%95/100)
        const a=Math.cos(turn),b=Math.sin(turn),length=10+hash(k,34+j)%13
        const w=3.5+hash(j,18+k)%4
        c.beginPath()
        c.moveTo(x,y)
        c.quadraticCurveTo(x+a*length*.49+b*w,y+b*length*.49-a*w,x+a*length,y+b*length)
        c.quadraticCurveTo(x+a*length*.64-b*w,y+b*length*.64+a*w,x,y)
        c.fillStyle=palette[(hash(k,j)%4)+(y<81?2:0)]
        c.fill()
      }
    }
  })
}

function insetImage() {
  return canvas(96,128,ctx=>{
    for (const inset of [1,8]) {
      ctx.beginPath()
      ctx.moveTo(inset,128-inset)
      ctx.lineTo(inset,46)
      ctx.bezierCurveTo(inset,13,30,3+inset,48,3+inset)
      ctx.bezierCurveTo(66,3+inset,96-inset,13,96-inset,46)
      ctx.lineTo(96-inset,128-inset)
      ctx.closePath()
      const shade=ctx.createLinearGradient(inset,10,96-inset,90)
      shade.addColorStop(0,inset===1?'#2b3048':'#0b0d18')
      shade.addColorStop(1,inset===1?'#1c2132':'#161826')
      ctx.fillStyle=shade
      ctx.fill()
    }
  })
}

export function buildGolgothaScenery(scene:Scene) {
  const root=new Group()
  root.name='Golgotha · chaplain trail landscape'
  const background=scene.background, fog=scene.fog
  // Dusk of Matthew 27:45 — deep indigo night closing in over a thin amber-crimson horizon.
  const air=new Fog('#191b2c',12,70)
  const sky=new Color('#070a17')
  scene.background=sky
  scene.fog=air
  scene.add(root)
  root.add(new HemisphereLight('#8093c4','#33201f',1.22))
  // Low afterglow from behind the hill: the walker walks toward the light,
  // so people and ruins read as backlit silhouettes with warm rims.
  const sun=new DirectionalLight('#ff9d5e',2.15)
  const sunAngle=new Vector3(-13,16,-30)
  sun.position.copy(sunAngle)
  sun.castShadow=true
  sun.shadow.camera.left=sun.shadow.camera.bottom=-14
  sun.shadow.camera.right=sun.shadow.camera.top=14
  sun.shadow.camera.near=4
  sun.shadow.camera.far=62
  sun.shadow.mapSize.set(1024,1024)
  sun.shadow.autoUpdate=false
  sun.shadow.bias=-.00028
  sun.shadow.normalBias=.036
  sun.shadow.intensity=.84
  root.add(sun,sun.target)
  // Cool skylight from the opposite side keeps form readable in shadow.
  const fillLight=new DirectionalLight('#7286bf',.58)
  fillLight.position.set(17,20,26)
  root.add(fillLight,fillLight.target)
  const geometries=new Set<BufferGeometry>()
  const materials=new Set<Material>()
  const textures=new Set<CanvasTexture>()
  const tileMaps={} as Record<Surface,CanvasTexture>
  const reliefMaps={} as Record<Surface,CanvasTexture>
  const batched=new Map<BufferGeometry,Map<Material,Matrix4[]>>()
  const compass=new Object3D()
  const solids:{x:number;y:number;z:number;w:number;h:number;d:number;turn:number}[]=[]
  let disposed=false

  function texture(image:HTMLCanvasElement,color=true) {
    const map=new CanvasTexture(image)
    if(color)map.colorSpace=SRGBColorSpace
    map.magFilter=LinearFilter
    map.minFilter=LinearMipmapLinearFilter
    map.anisotropy=4
    map.wrapS=map.wrapT=RepeatWrapping
    textures.add(map)
    return map
  }
  for(const key of surfaces){
    const painted=paintTrailMaterial(key)
    tileMaps[key]=texture(painted.albedo)
    reliefMaps[key]=texture(painted.relief,false)
  }
  function material(tint:string,key?:Surface) {
    const map=key?tileMaps[key]:null
    // Pull every wall, path and prop into the same blue-hour palette while
    // keeping their relative albedo differences. Pure white stays neutral
    // because vertex-coloured instancing multiplies it by its own tints.
    const colour=tint==='#ffffff'?tint:'#'+new Color(tint).lerp(new Color('#171a2c'),.52).getHexString()
    const mat=new MeshStandardMaterial({color:colour,map,bumpMap:key?reliefMaps[key]:null,bumpScale:key==='earth'?.015:key==='limestone'?.052:.034,roughness:.94})
    materials.add(mat)
    return mat
  }
  function flat(props:ConstructorParameters<typeof MeshBasicMaterial>[0]) {
    const mat=new MeshBasicMaterial(props)
    materials.add(mat)
    return mat
  }
  const cube=new BoxGeometry(1,1,1),quad=new PlaneGeometry(1,1)
  const pebble=new IcosahedronGeometry(1,1), orb=new SphereGeometry(1,14,9)
  const column=new CylinderGeometry(.47,.55,1,12,1)
  const leaf=new PlaneGeometry(1,1)
  const amphora=new LatheGeometry([[.13,0],[.18,.05],[.235,.22],[.22,.34],[.135,.41],[.119,.49],[.15,.52],[.139,.56],[.10,.56],[.09,.45],[0,.44]].map(([r,y])=>new Vector2(r,y)),16)
  geometries.add(cube).add(quad).add(pebble).add(orb).add(column).add(amphora).add(leaf)
  function model(geometry:BufferGeometry,mat:Material,x:number,y:number,z:number,w:number,h:number,d:number,turn=0,roll=0,pitch=0) {
    compass.position.set(x,y,z)
    compass.rotation.set(pitch,turn,roll)
    compass.scale.set(w,h,d)
    batch(geometry,mat)
  }
  function batch(geometry:BufferGeometry,mat:Material) {
    compass.updateMatrix()
    const family=batched.get(geometry)??new Map<Material,Matrix4[]>()
    const matrices=family.get(mat)??[]
    matrices.push(compass.matrix.clone())
    family.set(mat,matrices)
    batched.set(geometry,family)
  }
  function block(mat:Material,x:number,y:number,z:number,w:number,h:number,d:number,turn=0,solid=false) {
    model(cube,mat,x,y,z,w,h,d,turn)
    if(solid)solids.push({x,y,z,w,h,d,turn})
  }
  function mesh(geometry:BufferGeometry,mat:Material,x=0,y=0,z=0,turn=0) {
    geometries.add(geometry)
    const item=new Mesh(geometry,mat)
    item.receiveShadow=mat instanceof MeshStandardMaterial
    item.position.set(x,y,z)
    item.rotation.y=turn
    root.add(item)
    return item
  }
  function place(p:ReturnType<typeof routeBasis>,lateral:number,forward=0) {
    return {x:p.x+p.nx*lateral+p.nz*forward,z:p.z+p.nz*lateral-p.nx*forward}
  }

  const skyGradient = new ShaderMaterial({
    side:BackSide, depthWrite:false, fog:false,
    uniforms:{
      time:{value:0},
      horizon:{value:new Color('#f59a58')},
      middle:{value:new Color('#4a2a3d')},
      zenith:{value:new Color('#060916')},
    },
    vertexShader:`varying vec3 vSky;
      void main() { vSky = position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader:`varying vec3 vSky;
      uniform float time;
      uniform vec3 horizon; uniform vec3 middle; uniform vec3 zenith;
      float hash21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
      float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash21(i),hash21(i+vec2(1.,0.)),f.x),mix(hash21(i+vec2(0.,1.)),hash21(i+vec2(1.,1.)),f.x),f.y); }
      float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<4;i++){ v+=a*vnoise(p); p=p*2.07+vec2(3.1,1.7); a*=.5; } return v; }
      void main() {
        vec3 ray=normalize(vSky);
        float altitude=ray.y;
        vec3 paint=mix(horizon,middle,smoothstep(-.02,.115,altitude));
        paint=mix(paint,zenith,smoothstep(.07,.5,altitude));
        vec3 sunDir=normalize(vec3(-.34,.11,-.93));
        float glow=max(0.,dot(ray,sunDir));
        // A narrow amber-crimson afterglow just over the ridge.
        float band=exp(-pow((altitude-.03)/.06,2.));
        paint+=vec3(1.,.5,.26)*(.38*band+.55*pow(glow,14.))*(1.-smoothstep(.2,.5,altitude));
        // Slowly drifting dark cloud deck with ember-lit undersides.
        float mask=smoothstep(.015,.11,altitude)*(1.-smoothstep(.42,.72,altitude));
        if(mask>.002){
          vec2 uv=ray.xz/(altitude+.28)*.85;
          float cloud=smoothstep(.46,.78,fbm(uv*1.35+vec2(time*.0045,time*.0012)));
          float under=1.-smoothstep(.06,.34,altitude);
          vec3 cloudColor=mix(vec3(.032,.038,.072),vec3(.34,.18,.16),under*(.35+.65*glow));
          paint=mix(paint,cloudColor,cloud*mask*.82);
        }
        gl_FragColor=vec4(paint,1.);
        #include <colorspace_fragment>
      }`,
  })
  materials.add(skyGradient)
  const dome=mesh(new SphereGeometry(115,24,14),skyGradient,0,0,-37)
  dome.renderOrder=-1

  const floorMat=material('#fff9f2','paving')
  const dryPath=material('#e1c29e','paving')
  floorMat.side=dryPath.side=DoubleSide
  const dirt=material('#d2c0a4','earth')
  const ashlar=material('#fff2e8','limestone')
  const cream=material('#fffaf0','limestone')
  const aged=material('#e1cdbb','limestone')
  const subdued=material('#b3a28e','limestone')
  const timber=material('#be9d77','cedar')
  const shade=material('#8a7b69','cedar')
  const clay=material('#b3785d','limestone')
  const blueClay=material('#82968a','limestone')
  const softRock=material('#f1deca','earth')
  const softDarkRock=material('#d0c5b8','earth')
  const olive=flat({map:texture(oliveSpray()),alphaTest:.44,side:DoubleSide})
  const distant=material('#aaaead','limestone')
  const hazyEarth=material('#b5b9bb','earth')
  const dryEarth=material('#c0b7a5','earth')
  const chestnut=material('#a88b70','cedar')
  const blueCloth=material('#78878a')
  const terracotta=material('#94645a')
  const linen=material('#b3a48b')
  const recess=flat({map:texture(insetImage()),alphaTest:.5,side:DoubleSide})
  const foliage=flat({map:texture(reliefImage()),alphaTest:.5,side:DoubleSide})
  const softShade=flat({map:texture(canvas(64,64,ctx=>{
    const shade=ctx.createRadialGradient(32,32,1,32,32,31)
    shade.addColorStop(0,'#04050dc2')
    shade.addColorStop(.43,'#04050d78')
    shade.addColorStop(1,'#04050d00')
    ctx.fillStyle=shade
    ctx.fillRect(0,0,64,64)
  })),transparent:true,depthWrite:false})
  const ground=[
    mesh(countryGeometry(),dirt),
    mesh(saddleGeometry(0,.405,2.44,true),floorMat),
    mesh(saddleGeometry(.405,1,2.42,true),dryPath),
  ]
  mesh(foothills(),flat({vertexColors:true,side:DoubleSide,fog:false}))
  // A single cast per spectator, at construction only. The triangulated
  // bank can differ from the analytic centreline on the outside of a bend.
  // Align the contact patch with the actual triangle, never with torso yaw.
  const feet=new Raycaster(new Vector3(),new Vector3(0,-1,0))
  const faceNormal=new Vector3(0,0,1),up=new Vector3(0,1,0)
  function standAt(x:number,z:number,scale:number) {
    feet.ray.origin.set(x,16,z)
    const hit=feet.intersectObjects(ground,false)[0]
    const y=hit?.point.y??terrainY(x,z)
    compass.position.set(x,y+.016,z)
    compass.scale.set(.85*scale,.68*scale,1)
    compass.quaternion.setFromUnitVectors(faceNormal,hit?.face?.normal??up)
    batch(quad,softShade)
    return y-.008
  }

  // The first gate is a true open arch: no plane or wall spans the walk lane.
  const gate=routeBasis(.122)
  const gateYaw=gate.yaw-Math.PI
  const archRadius=3.12, archSpring=2.98
  const archNode=mesh(dressedGateGeometry(archRadius,.48),cream,gate.x,gate.y+archSpring,gate.z,gateYaw)
  archNode.castShadow=true
  archNode.scale.y=.71
  const web=new Shape()
  const outer=3.07
  web.moveTo(-outer,5.54)
  web.lineTo(outer,5.54)
  for(let i=0;i<=24;i++) {
    const x=outer-i*(outer*2/24)
    // Back the bevelled voussoirs with solid mortar. Leaving a second
    // full-radius hole here exposed slivers of sky through every joint.
    const inner=archRadius-.42
    web.lineTo(x,archSpring+.71*Math.sqrt(Math.max(0,inner*inner-x*x)))
  }
  web.closePath()
  mesh(new ExtrudeGeometry(web,{depth:.65,bevelEnabled:false}),ashlar,
    gate.x-Math.sin(gateYaw)*.53,gate.y,gate.z-Math.cos(gateYaw)*.53,gateYaw).castShadow=true
  for (const side of [-1,1]) {
    const j=place(gate,side*2.89)
    block(cream,j.x,gate.y+1.50,j.z,.56,3.0,1.36,gateYaw,true)
    block(ashlar,j.x,gate.y+.23,j.z,.83,.46,1.52,gateYaw)
    const wing=place(gate,side*5.46,.13)
    block(ashlar,wing.x,gate.y+2.53,wing.z,4.76,5.06,1.44,gateYaw,true)
    block(cream,wing.x,gate.y+5.13,wing.z,4.83,.27,1.61,gateYaw)
    const pier=place(gate,side*7.1,-.13)
    block(aged,pier.x,gate.y+3.06,pier.z,1.49,6.12,2.01,gateYaw,true)
    block(cream,pier.x,gate.y+6.18,pier.z,1.68,.18,2.17,gateYaw)
    for(let p=0;p<4;p++) {
      const edge=place(gate,side*(3.64+p*1.14),.14)
      block(ashlar,edge.x,gate.y+5.42,edge.z,.64,.36,1.33,gateYaw)
    }
  }
  block(ashlar,gate.x,gate.y+5.49,gate.z,5.68,.75,1.04,gateYaw,true)
  block(cream,gate.x,gate.y+5.94,gate.z,5.77,.20,1.18,gateYaw)

  // Straddling façades are individual shallow building footprints, left open
  // to the sky. Offsets keep the entire interactive lane and camera rail clear.
  const entranceArch=dressedGateGeometry(.54,.115)
  geometries.add(entranceArch)
  const blocks = [
    [.04,-1,4.8,4.8,5.25],[.055,1,5.24,5.3,4.45],[.18,-1,5.20,5.95,4.85],[.182,1,5.28,5.55,4.20],
    [.244,-1,5.03,5.24,4.72],[.263,1,5.68,6.50,5.57],[.316,-1,4.95,5.77,5.37],
    [.334,1,5.0,5.92,4.35],[.389,-1,5.34,5.47,3.55],
  ] as const
  for(let i=0;i<blocks.length;i++) {
    const [t,side,offset,depth,height]=blocks[i]
    const p=routeBasis(t),yaw=p.yaw-Math.PI
    const position=place(p,side*offset)
    const w=3.86
    block(i===8?subdued:i%3===0?aged:ashlar,position.x,p.y+height/2-.19,position.z,w,height+.38,depth,yaw,true)
    block(cream,position.x,p.y+height,position.z,w+.17,.22,depth+.21,yaw)
    const upper=place(p,side*(offset+.42),-.25)
    block(ashlar,upper.x,p.y+height+.28,upper.z,w*.62,.47,depth*.67,yaw)
    block(cream,upper.x,p.y+height+.57,upper.z,w*.66,.14,depth*.69,yaw)
    const fac=offset-w/2
    const inward=p.yaw+side*Math.PI/2
    for(const end of [-1,1]){
      const window=place(p,side*(fac-.019),end*depth*.253)
      model(quad,recess,window.x,p.y+height*.58,window.z,.67,1.03,1,inward)
      const sill=place(p,side*(fac-.10),end*depth*.253)
      block(cream,sill.x,p.y+height*.58-.52,sill.z,.88,.13,.23,inward)
    }
    const entrance=place(p,side*(fac-.038),-.15)
    model(quad,recess,entrance.x,p.y+1.10,entrance.z,.88,2.18,1,inward)
    model(entranceArch,cream,entrance.x,p.y+1.43,entrance.z,1,.91,.53,inward)
    for(const edge of [-1,1]){
      const jamb=place(p,side*(fac-.06),-.15+edge*.469)
      block(cream,jamb.x,p.y+.73,jamb.z,.13,1.46,.20,inward)
    }
    const pot=place(p,side*(fac-.12),depth*.34)
    model(amphora,i%4===1?blueClay:clay,pot.x,p.y-.006,pot.z,1.02,1.13,1.02)
    if(i%3===0) {
      const roof=place(p,side*(fac-.44),.25)
      block(i%2?timber:shade,roof.x,p.y+2.68,roof.z,.94,.11,2.14,yaw)
      for(let j=0;j<7;j++){
        const valance=place(p,side*(fac-.91),-.59+j*.29)
        block(j%3===0?linen:i%2?blueCloth:terracotta,valance.x,p.y+2.63,valance.z,.083,.23,.29,yaw)
      }
      const awning=place(p,side*(fac-.48),.39)
      model(quad,softShade,awning.x,p.y+.023,awning.z,1.85,2.44,1,0,p.yaw,-Math.PI/2)
    }
  }

  function oliveTree(x:number,y:number,z:number,size:number,seed:number) {
    model(column,chestnut,x,y+.74*size,z,.43*size,1.74*size,.40*size,.09,.13)
    for(let branch=0;branch<6;branch++){
      const a=branch*2.399+seed*.5, reach=.34+(hash(branch,23+seed)%68)/95
      const dx=Math.cos(a)*reach,dz=Math.sin(a)*reach,h=1.87+(hash(branch,58+seed)%60)/110
      model(column,chestnut,x+dx*.50*size,y+(h+1.13)*.5*size,z+dz*.5*size,.17*size,Math.hypot(dx,dz,h-1.13)*size,.16*size,-a,-Math.atan2(reach,h-1.13))
      for(let j=0;j<5;j++){
        const theta=j*2.399+branch*.5, ring=.09+Math.sqrt(j/5)*.40
        const lx=x+(dx+Math.cos(theta)*ring)*size,lz=z+(dz+Math.sin(theta)*ring)*size
        const ly=y+(h+.15+Math.sin(j*1.31+branch)*.18)*size
        const s=.98+(hash(j,31+branch+seed)%17)/48
        model(leaf,olive,lx,ly,lz,s*1.21*size,s*size,1,theta,Math.sin(theta)*.33,Math.cos(theta)*.52)
      }
    }
  }
  // Tree-lined pockets just outside the walking corridor flank the city gate.
  oliveTree(-3.58,terrainY(-3.58,-5.17),-5.17,1.55,71)
  oliveTree(3.72,terrainY(3.72,-5.74),-5.74,1.26,81)
  // Landscape's offset camera sees around the first house. Give that
  // opening a shallow courtyard instead of showing the edge of the terrain.
  // Stay outside the movement lane and reuse the masonry and foliage batches.
  for (const side of [-1, 1]) {
    const x=side*9.1
    block(aged,x,1.38,1.95,3.95,3.5,6.65,0)
    block(cream,x,3.15,1.95,4.12,.18,6.79,0)
    block(subdued,x+side*.34,3.58,1.01,3.14,.75,4.31,0)
    block(cream,x+side*.34,4,1.01,3.24,.12,4.42,0)
    for(const z of [1.66,3.81]) {
      model(quad,recess,side*7.09,1.92,z,.65,1.12,1,-side*Math.PI/2)
      block(cream,side*7.03,1.34,z,.27,.14,.84,0)
    }
    oliveTree(side*5.94,terrainY(side*5.94,2.25),2.25,1.39,side===1?193:190)
    model(amphora,clay,side*4.12,-.072,.91,1.37,1.42,1.37)
    model(amphora,blueClay,side*4.56,-.072,1.31,.87,.96,.87)
  }
  for(let i=0;i<27;i++) {
    const t=.430+i*.021
    const p=routeBasis(t)
    const side=i%2?1:-1
    const spread=3.85+(hash(i,32)%330)/100
    const position=place(p,spread*side,((hash(i,63)%70)-35)*.015)
    const y=terrainY(position.x,position.z)
    const scale=.42+(hash(i,56)%110)/100
    model(pebble,i%3===0?softDarkRock:softRock,position.x,y+scale*.24,position.z,scale*1.35,scale*.55,scale*.73,i*.68)
    if(i%3===0) {
      const trunk=place(p,side*(spread+1.7),.47)
      oliveTree(trunk.x,terrainY(trunk.x,trunk.z),trunk.z,1.05+hash(i,55)%26/100,i)
    }
    for(let j=0;j<3;j++){
      const tuft=place(p,side*(2.86+hash(i,83+j)%52/100),j*.71)
      const high=.31+(hash(i,142+j)%25)/100
      const ty=terrainY(tuft.x,tuft.z)+high/2
      model(quad,foliage,tuft.x,ty,tuft.z,high*.90,high,1,i+j*.4)
      model(quad,foliage,tuft.x,ty,tuft.z,high*.82,high,1,i+j*.4+Math.PI*.5)
    }
  }
  for(let i=0;i<11;i++) {
    const p=routeBasis(.408+i*.0021)
    const placeStone=place(p,((hash(i,94)%340)-170)/100)
    model(pebble,i%3===0?aged:cream,placeStone.x,p.y-.043,placeStone.z,.23+hash(i,64)%28/100,.072,.17+hash(i,29)%30/100,i*.84)
  }

  const vista=sampleGolgothaPath(1)
  const rimY=vista.y
  oliveTree(vista.x-7.86,rimY-.08,vista.z-1.85,1.19,103)
  oliveTree(vista.x+.69,rimY-.08,vista.z-7.80,.84,81)
  for(let i=0;i<7;i++){
    const x=vista.x-9+i*2.63,z=vista.z-5.8-Math.cos(i*.52)*.65
    model(pebble,i%3===0?softDarkRock:softRock,x,rimY-.28,z,1.3+hash(i,82)%18/40,.56+hash(i,14)%23/38,.86,i*.5)
  }
  for(let i=0;i<26;i++){
    const x=vista.x+(i%2?1:-1)*(3.2+hash(i,74)%73/25),z=vista.z-1.2-(hash(i,86)%46)/12
    const y=terrainY(x,z)
    const size=.39+hash(i,94)%22/100
    model(quad,foliage,x,y+size*.44,z,size*.88,size,1,i*.42)
    model(quad,foliage,x,y+size*.44,z,size*.87,size,1,i*.42+Math.PI*.5)
  }
  const ridge=orb.clone()
  geometries.add(ridge)
  const ridgeUv=ridge.getAttribute('uv')
  for(let i=0;i<ridgeUv.count;i++)ridgeUv.setXY(i,ridgeUv.getX(i)*3.7,ridgeUv.getY(i)*3.2)
  for(let i=0;i<19;i++){
    const left=i%2===0
    const x=(left?-1:1)*(33+hash(i,95)%42),z=-103+(i%4)*10
    model(ridge,i%3===0?hazyEarth:dryEarth,x,1.1+hash(i,51)%28/10,z,17+(i%4)*4,6+(i%5)*1.83,13+(i%3)*3,i*.37)
  }
  for(let i=0;i<8;i++){
    const x=-48+i*13.1,z=-108+hash(i,56)%9
    model(ridge,hazyEarth,x,-2.1,z,17.5,9.7+hash(i,17)%37/7,19.5,i*.73)
  }
  model(ridge,hazyEarth,-2.6,-.32,-104,24.8,9.3,17.4,.34)
  model(ridge,hazyEarth,14.4,-1.12,-114,23.3,10.5,15.0,.58)
  for(let i=0;i<16;i++){
    const x=32+i*2.45,z=-36-i*1.77
    model(pebble,distant,x,1.17,z,4.8,3.1,4.3,i*2.1)
    if(i%3===0)block(distant,x,4.4,z,2.92,4.76,2.86,.25)
  }

  const people=createGolgothaPeople()
  const actors:ReturnType<typeof people.add>[]=[]
  const crowds:Mesh[]=[]
  const lineup:readonly {
    t:number;lateral:number;turn:number;look:GolgothaPerson
  }[]=[
    {t:.105,lateral:-2.43,turn:-.28,look:{pose:'direct',headwear:'helmet',cloth:'#523931',trim:'#7d6448',skin:'#b08564',hair:'#33251f',height:1.062,build:1.09,beard:true}},
    {t:.171,lateral:2.41,turn:.36,look:{pose:'watch',headwear:'helmet',cloth:'#443731',trim:'#75614a',skin:'#a47e5e',hair:'#2c211c',height:1.02,shield:true}},
    {t:.258,lateral:-2.48,turn:-.36,look:{pose:'call',headwear:'bare',cloth:'#655347',trim:'#7d6a52',skin:'#b58a67',hair:'#3a2a22',height:1.009,build:1.03,beard:true}},
    {t:.266,lateral:2.50,turn:.39,look:{pose:'comfort',headwear:'veil',cloth:'#3d4d52',trim:'#7d7264',skin:'#b08668',hair:'#352d26',height:.963,build:.93}},
    {t:.284,lateral:-2.93,turn:-.75,look:{pose:'listen',headwear:'wrap',cloth:'#6d5b4f',trim:'#82796b',skin:'#a27962',hair:'#574b42',height:.981,age:'older',beard:true}},
    {t:.301,lateral:2.91,turn:.46,look:{pose:'listen',headwear:'bare',cloth:'#4c5443',trim:'#7e715d',skin:'#aa7f61',hair:'#44352d',height:.877,build:.88,age:'young'}},
    {t:.339,lateral:-2.92,turn:-.50,look:{pose:'comfort',headwear:'veil',cloth:'#5f5347',trim:'#857a66',skin:'#b08f75',hair:'#594f45',height:.91,age:'older'}},
    {t:.464,lateral:2.68,turn:.44,look:{pose:'ready',headwear:'wrap',cloth:'#6c6250',trim:'#7c6c4e',skin:'#9b7660',hair:'#3a2e28',height:1.022,build:1.04,beard:true}},
    {t:.491,lateral:-2.71,turn:-.51,look:{pose:'watch',headwear:'helmet',cloth:'#53443f',trim:'#725f47',skin:'#ab8464',hair:'#352a26',height:1.033,build:1.05}},
  ]
  const occupied:{x:number;z:number;space:number}[]=[]
  lineup.forEach(({t,lateral,turn,look},index)=>{
    const p=routeBasis(t),here=place(p,lateral)
    const y=standAt(here.x,here.z,look.height)
    const heading=Math.atan2(p.x-here.x,p.z-here.z)+turn
    const actor=people.add(look,{x:here.x,y,z:here.z},heading,index)
    root.add(actor.root)
    actors.push(actor)
    occupied.push({...here,space:.69})
  })

  function isCrowdSpace(x:number,z:number) {
    if(routeDistanceSquared(x,z)<(crowdSetback-.09)**2)return false
    if(occupied.some(member=>(member.x-x)**2+(member.z-z)**2 < member.space**2))return false
    const pad=.30
    return !solids.some(solid=>{
      const dx=x-solid.x,dz=z-solid.z
      const u=dx*Math.cos(solid.turn)-dz*Math.sin(solid.turn)
      const v=dx*Math.sin(solid.turn)+dz*Math.cos(solid.turn)
      return Math.abs(u)<solid.w/2+pad&&Math.abs(v)<solid.d/2+pad
    })
  }
  const crowdZones=[
    {name:'gate-approach',start:.013,end:.108,step:.013,max:13},
    {name:'inner-gate',start:.142,end:.216,step:.0119,max:12},
    {name:'street-south',start:.224,end:.296,step:.0091,max:14},
    {name:'street-north',start:.301,end:.388,step:.0091,max:17},
    {name:'olive-turn',start:.405,end:.516,step:.0178,max:12},
    {name:'lower-ascent',start:.529,end:.726,step:.028,max:14},
    {name:'upper-ascent',start:.737,end:.892,step:.031,max:10},
  ] as const
  let crowdCount=0
  crowdZones.forEach((zone,zoneIndex)=>{
    const members:GolgothaCrowdMember[]=[]
    const paved=zoneIndex<4
    const lastLook=new Map<number,number>()
    let sequence=0
    for(let t=zone.start;t<=zone.end&&members.length<zone.max;t+=zone.step,sequence++) {
      for(const side of (sequence%2?[1,-1]:[-1,1])) {
        if(members.length>=zone.max)break
        const seed=zoneIndex*71+sequence*3+(side===1?2:0)
        const offset=(hash(seed,11)%55-27)*zone.step/100
        const p=routeBasis(t+offset+(side===1?zone.step*.38:0))
        // In town, stand in the available strip between lane and masonry. Outside
        // the gate, pockets alternate farther from the path, never on the summit.
        const rails=paved?[2.69,3.15,2.59,2.88,3.46,2.61]:[3.43,2.88,3.16,3.74,4.12,2.65]
        const startRail=hash(seed,39)%rails.length
        const spread=(hash(seed,77)%17)/100
        let here:{x:number;z:number}|null=null
        for(let option=0;option<rails.length;option++) {
          const rail=rails[(startRail+option)%rails.length]
          const candidate=place(p,side*(rail+spread))
          if(!isCrowdSpace(candidate.x,candidate.z))continue
          here=candidate
          break
        }
        if(!here)continue
        // The seed and sequence both alternate parity. Taking their low
        // bits together effectively removed half the wardrobe from each row.
        let look=((hash(seed,18)>>>16)+zoneIndex+sequence)%10
        if(look===lastLook.get(side))look=(look+3)%10
        lastLook.set(side,look)
        const scale=(look===8?.813:.922)+(hash(seed,23)%23)/100
        const y=standAt(here.x,here.z,scale)
        const gaze=(hash(seed,19)%88-7)/100
        const yaw=Math.atan2(p.x-here.x,p.z-here.z)+side*gaze
        members.push({...here,y,yaw,scale,build:.90+(hash(seed,54)%23)/100,look})
        occupied.push({...here,space:paved?.635:.74})
      }
    }
    const crowd=people.crowdChunk(zone.name,members)
    if(crowd) {
      root.add(crowd)
      crowds.push(crowd)
    }
    crowdCount+=members.length
  })
  root.userData.golgothaPeople={featured:lineup.length,background:crowdCount}

  // The same dressed stone should read as hand-sized blocks on the piers,
  // lintels and broad walls. Unit-cube UVs used to stretch one sheet over
  // every face, regardless of whether it spanned 20 cm or 7 m.
  const masonry:BufferGeometry[]=[]
  const extent=new Vector3()
  // One instanced pass per shared map and mesh. Per-instance tint retains
  // all the variation in the canopies, terracotta jars, ridges and boulders.
  const coloredInstances=new Map<BufferGeometry,Map<Material,{matrix:Matrix4; tint:Color}[]>>()
  const sharedStone=material('#ffffff','limestone'), sharedDirt=material('#ffffff','earth')
  const sharedCloth=material('#ffffff'), sharedWood=material('#ffffff','cedar')
  for(const [geometry,byMaterial] of batched)for(const [mat,matrices] of byMaterial) {
    if(geometry===cube&&mat instanceof MeshStandardMaterial&&mat.map===tileMaps.limestone) {
      for(const matrix of matrices) {
        extent.setFromMatrixScale(matrix)
        const stone=cube.clone(),normal=stone.getAttribute('normal'),uv=stone.getAttribute('uv')
        const points=stone.getAttribute('position'),colors=new Float32Array(points.count*3)
        const ox=matrix.elements[12]*.137,oy=matrix.elements[13]*.233
        for(let i=0;i<points.count;i++) {
          const across=normal.getX(i)?extent.z:extent.x
          const up=normal.getY(i)?extent.z:extent.y
          uv.setXY(i,uv.getX(i)*across/2.85+ox,uv.getY(i)*up/2.65+oy)
          const ao=.91+points.getY(i)*.18
          colors[i*3]=mat.color.r*ao
          colors[i*3+1]=mat.color.g*ao
          colors[i*3+2]=mat.color.b*ao
        }
        stone.setAttribute('color',new Float32BufferAttribute(colors,3))
        masonry.push(stone.applyMatrix4(matrix))
      }
      continue
    }
    const common=mat instanceof MeshStandardMaterial?mat.map===tileMaps.limestone?sharedStone:
        mat.map===tileMaps.earth?sharedDirt:mat.map===tileMaps.cedar?sharedWood:sharedCloth:mat
    const family=coloredInstances.get(geometry)??new Map<Material,{matrix:Matrix4; tint:Color}[]>()
    const group=family.get(common)??[]
    const tint=mat instanceof MeshStandardMaterial||mat instanceof MeshBasicMaterial?mat.color:sharedStone.color
    for(const matrix of matrices)group.push({matrix,tint})
    family.set(common,group)
    coloredInstances.set(geometry,family)
  }
  for(const [geometry,byMaterial] of coloredInstances)for(const [mat,entries] of byMaterial) {
    const items=new InstancedMesh(geometry,mat,entries.length)
    items.receiveShadow=mat instanceof MeshStandardMaterial
    items.castShadow=geometry===leaf||items.receiveShadow && (geometry===cube||geometry===column||geometry===amphora)
    entries.forEach(({matrix,tint},index)=>{
      items.setMatrixAt(index,matrix)
      if(mat instanceof MeshStandardMaterial)items.setColorAt(index,tint)
    })
    items.instanceMatrix.needsUpdate=true
    items.computeBoundingSphere()
    root.add(items)
  }
  coloredInstances.clear()
  const walls=material('#ffffff','limestone')
  walls.vertexColors=true
  const town=mesh(mergeGeometries(masonry)!,walls)
  town.name='golgotha-limestone-quarter'
  town.castShadow=true
  masonry.forEach(geometry=>geometry.dispose())
  batched.clear()

  const trial=new Vector3()
  // Static crowd and props get a single shared local sun map. The moving player
  // and timber have independent contact shadows to avoid redrawing the scene twice per frame.
  root.traverse(node=>{
    if(node instanceof Mesh && node.name.startsWith('golgotha-crowd:')) {
      node.castShadow=node.receiveShadow=true
    }
  })
  const lightAxis=sunAngle.clone().normalize()
  const right=new Vector3().crossVectors(sun.up,lightAxis).normalize()
  const vertical=new Vector3().crossVectors(lightAxis,right)
  const texel=(sun.shadow.camera.right-sun.shadow.camera.left)/sun.shadow.mapSize.width
  let shadowX=Infinity, shadowZ=Infinity
  return {
    crowdCount: lineup.length+crowdCount,
    groundHeight(x:number,z:number) { return terrainY(x,z)+.085 },
    animate(time:number,reducedMotion:boolean,eye:Vector3) {
      // Sections already absorbed by the haze do not need colour or depth
      // submissions. The section radius avoids popping at either edge.
      skyGradient.uniforms.time.value = reducedMotion ? 0 : time
      for(const crowd of crowds) {
        const bounds=crowd.geometry.boundingSphere!
        crowd.visible=bounds.center.distanceToSquared(eye)<(air.far*.82+bounds.radius)**2
      }
      people.updateCrowds(eye)
      for(const actor of actors) {
        const distance=actor.root.position.distanceToSquared(eye)
        actor.root.visible=distance<43*43
        if (actor.root.visible) actor.animate(time,reducedMotion,distance)
      }
    },
    centreLight(x:number,y:number,z:number) {
      // The casters are static. Reuse the cached map for several metres,
      // snapping the light to a texel so that shadows never crawl while moving.
      if (Math.hypot(x-shadowX,z-shadowZ)<3.5) return
      shadowX=x; shadowZ=z
      const at=sun.target.position.set(x,y,z)
      const u=at.dot(right),v=at.dot(vertical)
      at.addScaledVector(right,Math.round(u/texel)*texel-u).addScaledVector(vertical,Math.round(v/texel)*texel-v)
      sun.position.copy(sun.target.position).add(sunAngle)
      sun.shadow.needsUpdate=true
    },
    cameraClearance(from:Vector3,to:Vector3) {
      const intervals=Math.max(1,Math.ceil(from.distanceTo(to)/.18))
      for(let i=1;i<=intervals;i++){
        trial.copy(from).lerp(to,i/intervals)
        if(trial.y<terrainY(trial.x,trial.z)+cameraPad)return Math.max(.12,(i-1)/intervals)
        for(const solid of solids) {
          if(Math.abs(trial.y-solid.y)>solid.h/2+cameraPad)continue
          const dx=trial.x-solid.x,dz=trial.z-solid.z
          const u=dx*Math.cos(solid.turn)-dz*Math.sin(solid.turn), v=dx*Math.sin(solid.turn)+dz*Math.cos(solid.turn)
          if(Math.abs(u)<solid.w/2+cameraPad&&Math.abs(v)<solid.d/2+cameraPad)return Math.max(.12,(i-1)/intervals)
        }
      }
      return 1
    },
    dispose(){
      if(disposed)return
      disposed=true
      root.removeFromParent()
      root.traverse(node=>{if(node instanceof InstancedMesh)node.dispose()})
      people.dispose()
      geometries.forEach(item=>item.dispose())
      materials.forEach(item=>item.dispose())
      textures.forEach(item=>item.dispose())
      sun.shadow.dispose()
      if(scene.fog===air)scene.fog=fog
      if(scene.background===sky)scene.background=background
    },
  }
}
