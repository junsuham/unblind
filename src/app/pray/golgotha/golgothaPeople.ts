import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, DataTexture, Float32BufferAttribute, Group,
  LatheGeometry, LinearFilter, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, SphereGeometry, SRGBColorSpace, Vector2, Vector3,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

type Finish = 'cloth' | 'skin' | 'leather' | 'bronze' | 'hair'
export type GolgothaGesture = 'direct' | 'watch' | 'call' | 'listen' | 'comfort' | 'ready'
type Headwear = 'helmet' | 'bare' | 'veil' | 'wrap'
export type GolgothaPerson = {
  pose: GolgothaGesture
  cloth: string
  trim: string
  skin: string
  hair: string
  headwear: Headwear
  height: number
  build?: number
  age?: 'young' | 'adult' | 'older'
  beard?: boolean
  shield?: boolean
}
export type GolgothaCrowdMember = {
  x: number
  y: number
  z: number
  yaw: number
  scale: number
  build: number
  look: number
}

const finishes: readonly Finish[]=['cloth','skin','leather','bronze','hair']
const tile=48
const tau=2*Math.PI
const tone=(color:string,to:string,amount:number)=>`#${new Color(color).lerp(new Color(to),amount).getHexString()}`
// Dusk palette: muted earth, indigo and undyed linen so the crowd belongs to
// the gathering dark instead of glowing against it.
const crowdLooks = [
  {cloth:'#5b4a44',trim:'#8a7a66',skin:'#a87c62',hair:'#2a2220',hood:1,pose:0},
  {cloth:'#33454f',trim:'#7e8790',skin:'#b58a6c',hair:'#3a2e28',hood:1,pose:1},
  {cloth:'#5a3b39',trim:'#8a7561',skin:'#a87d63',hair:'#241c19',hood:0,pose:1},
  {cloth:'#3c4638',trim:'#867662',skin:'#9a7058',hair:'#261f1b',hood:2,pose:2},
  {cloth:'#5d453b',trim:'#837662',skin:'#b08469',hair:'#6e6258',hood:0,pose:2},
  {cloth:'#4a4c47',trim:'#8f8268',skin:'#9e7a63',hair:'#3a2f28',hood:2,pose:0},
  {cloth:'#463948',trim:'#847070',skin:'#ab8368',hair:'#3b2f2b',hood:1,pose:2},
  {cloth:'#6a5643',trim:'#938670',skin:'#ab8469',hair:'#8b8071',hood:2,pose:1},
  {cloth:'#3c3835',trim:'#6c6252',skin:'#96735c',hair:'#2a211d',hood:0,pose:0},
  {cloth:'#61443b',trim:'#7c6a60',skin:'#b2886c',hair:'#45362c',hood:1,pose:0},
] as const

function texture() {
  const size=tile*finishes.length
  const texels=new Uint8Array(size*tile*4)
  finishes.forEach((finish,cell)=>{
    for(let y=0;y<tile;y++) for(let x=0;x<tile;x++) {
      const u=x/(tile-1),v=y/(tile-1)
      let value=255
      switch(finish) {
        case 'cloth': value=241+7*Math.cos(tau*(u*3+Math.sin(v*3)*.16))+3*Math.sin(tau*v); break
        case 'skin': value=246+7*Math.sin(Math.PI*v); break
        case 'leather': value=239+9*Math.sin(Math.PI*v)+2*Math.cos(u*tau*5); break
        case 'bronze': value=234+17*Math.sin(Math.PI*u)*Math.sin(Math.PI*v); break
        case 'hair': value=237+11*Math.cos(tau*(u*3+v*.32)); break
      }
      const offset=(y*size+cell*tile+x)*4
      texels.set([value,value,value,255],offset)
    }
  })
  const map=new DataTexture(texels,size,tile)
  map.colorSpace=SRGBColorSpace
  map.magFilter=map.minFilter=LinearFilter
  map.needsUpdate=true
  return map
}

function centerLathe(profile:readonly (readonly [number,number])[], sides=9) {
  return new LatheGeometry(profile.map(([r,y])=>new Vector2(r,y-.5)),sides)
}

function drapedLathe(profile:readonly (readonly [number,number])[],sides:number,hem:number) {
  const form=centerLathe(profile,sides),points=form.getAttribute('position')
  for(let i=0;i<points.count;i++){
    const y=points.getY(i),x=points.getX(i),z=points.getZ(i)
    const theta=Math.atan2(x,z),low=.5-y
    const wave=1+(Math.sin(theta*5+.65+y*.8)*.08+Math.sin(theta*3-2.6*y)*.055)*low
    points.setXYZ(i,x*wave,y+hem*low*low*Math.sin(theta*2+.52),z*wave)
  }
  form.computeVertexNormals()
  return form
}

// A veil is a single sheet around the back with an open face. Contract the
// opening above the eyebrows and let the lower edge flare onto the shoulders.
function linenVeil() {
  const profile=[
    [.212,-.232,.59],[.18,-.165,.74],[.164,-.044,.87],[.167,.047,.74],
    [.157,.101,.43],[.12,.158,.04],[.069,.193,0],[0,.204,0],
  ]
  const form=new LatheGeometry(profile.map(([r,y])=>new Vector2(r,y)),16)
  const vertices=form.getAttribute('position')
  for(let i=0;i<vertices.count;i++) {
    const [r,y,gap]=profile[i%profile.length]
    const t=Math.floor(i/profile.length)/16
    const angle=gap+t*(tau-2*gap)
    const drape=r*(1+.039*Math.cos(angle*7+2*y))
    const edge=Math.abs(t-.5)*2
    vertices.setXYZ(i,drape*Math.sin(angle),y+.033*Math.max(-y,0)*Math.sin(angle*3),
      drape*Math.cos(angle)-.013+Math.max(0,-y)*(.24*edge-.32))
  }
  form.computeVertexNormals()
  return form
}

export function createGolgothaPeople() {
  const map=texture()
  // One shared standard material carries a cheap warm fresnel rim so every
  // robe and head picks up the low afterglow from behind the hill.
  const actorMat=new MeshStandardMaterial({vertexColors:true,map,roughness:.82})
  actorMat.onBeforeCompile=(shader)=>{
    shader.uniforms.uRimColor={value:new Color('#ffad6b')}
    shader.uniforms.uRimDir={value:new Vector3(-.34,.16,-.93).normalize()}
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>','#include <common>\nuniform vec3 uRimColor;\nuniform vec3 uRimDir;')
      .replace('#include <dithering_fragment>',`{
        vec3 rimN=normalize(vNormal);
        vec3 rimV=normalize(vViewPosition);
        float rimEdge=pow(1.-saturate(dot(rimN,rimV)),2.4);
        vec3 rimViewDir=normalize((viewMatrix*vec4(uRimDir,0.)).xyz);
        float rimLit=saturate(dot(rimN,rimViewDir)*.6+.42);
        gl_FragColor.rgb+=uRimColor*rimEdge*rimLit*.58;
      }
      #include <dithering_fragment>`)
  }
  actorMat.customProgramCacheKey=()=>'golgotha-people-dusk-rim-v1'
  const box=new BoxGeometry(1,1,1)
  const shape=new SphereGeometry(.5,13,8)
  const round=new SphereGeometry(.5,9,6)
  const upperHemisphere=new SphereGeometry(.5,13,7,0,tau,0,Math.PI*.57)
  const armTube=new CylinderGeometry(.43,.52,1,10,1)
  const stiffCloth=drapedLathe([[.515,0],[.514,.075],[.503,.17],[.471,.42],[.405,.88],[.37,1]],18,.067)
  const vest=drapedLathe([[.43,0],[.443,.16],[.449,.32],[.48,.62],[.489,.86],[.371,1]],16,.014)
  const sources:BufferGeometry[]=[box,shape,round,upperHemisphere,armTube,stiffCloth,vest]
  const geometry=new Set<BufferGeometry>()
  const lowFacets=new SphereGeometry(.5,8,4)
  const lowCap=new SphereGeometry(.5,8,2,0,tau,0,Math.PI*.59)
  const lowHand=new SphereGeometry(.5,5,2)
  const lowEye=new PlaneGeometry(1,1)
  const lowBody=new CylinderGeometry(.51,.55,1,7,1,true)
  const lowHem=drapedLathe([[.57,0],[.415,.92],[.39,1]],8,.057)
  const lowLimb=new CylinderGeometry(.44,.51,1,5,1,true)
  // One continuous silhouette, gathered at the waist and rounded into
  // the shoulders. The large folds line up with the distant hem.
  const robe=drapedLathe([
    [.49,0],[.51,.022],[.50,.09],[.463,.27],[.397,.53],[.358,.59],
    [.392,.638],[.416,.74],[.457,.87],[.434,.934],[.294,.98],[.153,1],
  ],20,.029)
  const sash=centerLathe([[.40,0],[.465,.18],[.469,.73],[.418,1]],13)
  const cheekbones=centerLathe([
    [.155,0],[.31,.059],[.454,.226],[.498,.414],[.5,.59],[.45,.78],[.328,.925],[0,1],
  ],12)
  const fold=new SphereGeometry(.5,8,5)
  const detail=new SphereGeometry(.5,6,3)
  const sleeve=new CylinderGeometry(.51,.412,1,8,1)
  const headcloth=new SphereGeometry(.5,10,4,0,tau,0,Math.PI*.565)
  const veil=linenVeil()
  const mantle=drapedLathe([[.499,0],[.489,.21],[.429,.87],[.202,1]],11,.09)
  sources.push(robe,sash,cheekbones,fold,detail,sleeve,headcloth,veil,mantle)
  const crowdPrototypes=new Map<number,BufferGeometry>()
  const levels:{mesh:Mesh;near:BufferGeometry;far:BufferGeometry;distance:number}[]=[]
  sources.push(lowFacets,lowCap,lowHand,lowEye,lowBody,lowHem,lowLimb)
  let disposed=false

  function add(spec:GolgothaPerson,position:{x:number;y:number;z:number},yaw:number,index:number) {
    const {skin,hair,headwear,pose,cloth,trim}=spec
    const guard=headwear==='helmet'
    const older=spec.age==='older'
    const root=new Group()
    root.position.set(position.x,position.y,position.z)
    root.rotation.y=yaw
    root.scale.set(spec.height*(spec.build??1),spec.height,spec.height)
    const torso=new Group()
    root.add(torso)
    const head=new Group()
    head.position.set(0,1.562,.011)
    torso.add(head)
    const dark=tone(cloth,'#272323',.58)
    const lower=tone(cloth,guard?'#3e3028':'#54473a',.31)
    const textile=tone(cloth,'#e7c9a4',.18)
    const edge=tone(trim,'#41392e',.28)
    const shadowSkin=tone(skin,'#895a47',.24)
    const cheek=tone(skin,'#a36453',.23)
    const catchlight=tone(skin,'#f3d6af',.20)
    const brow=tone(hair,'#3b2e27',.35)
    const bronze=index%2===0?'#a5814e':'#b29461'
    const darkBronze=tone(bronze,'#41302b',.48)
    const polish=tone(bronze,'#edd8ab',.35)
    const sole='#40322b'
    const leather=guard?'#604739':'#75604d'

    type Part=BufferGeometry[]
    const body:Part=[],neckAndFace:Part=[]
    const distant:Part=[]
    const distantAt=new Map<Part,{pivot:Group;parts:Part}>()
    function piece(target:Part,opts:{
      mesh?:BufferGeometry;w:number;h:number;d:number;x:number;y:number;z:number;color:string;finish?:Finish;
      rx?:number;ry?:number;rz?:number
    }) {
      const {mesh=box,w,h,d,x,y,z,color,finish='cloth',rx=0,ry=0,rz=0}=opts
      const tint=new Color(color)
      const cell=finishes.indexOf(finish)
      function colored(form:BufferGeometry) {
        const buffer=form.clone()
        buffer.scale(w,h,d)
        if(rx)buffer.rotateX(rx)
        if(ry)buffer.rotateY(ry)
        if(rz)buffer.rotateZ(rz)
        buffer.translate(x,y,z)
        const uv=buffer.getAttribute('uv')
        const colors=new Float32Array(uv.count*3)
        for(let i=0;i<uv.count;i++) {
          colors[i*3]=tint.r
          colors[i*3+1]=tint.g
          colors[i*3+2]=tint.b
          uv.setX(i,(cell*tile+.53+uv.getX(i)*(tile-1.06))/(tile*finishes.length))
        }
        buffer.setAttribute('color',new Float32BufferAttribute(colors,3))
        return buffer
      }
      target.push(colored(mesh))
      if (Math.max(w,h,d)<.115) return
      const coarse=mesh===round||mesh===shape?lowFacets:mesh===upperHemisphere?lowCap:
        mesh===armTube?lowLimb:mesh===stiffCloth?lowHem:mesh===vest?lowBody:mesh
      if(!distantAt.has(target))distantAt.set(target,{pivot:root,parts:[]})
      distantAt.get(target)!.parts.push(colored(coarse))
    }
    function mount(parts:Part,pivot:Group) {
      const combined=mergeGeometries(parts)
      parts.forEach(item=>item.dispose())
      if(!combined)return
      geometry.add(combined)
      pivot.add(new Mesh(combined,actorMat))
      const coarse=distantAt.get(parts)
      if(coarse)coarse.pivot=pivot
    }
    function cuboid(target:Part,w:number,h:number,d:number,x:number,y:number,z:number,color:string,finish?:Finish,rz=0) {
      piece(target,{w,h,d,x,y,z,color,finish,rz})
    }
    function oval(target:Part,w:number,h:number,d:number,x:number,y:number,z:number,color:string,finish?:Finish,mesh:BufferGeometry=round,rx=0,ry=0,rz=0) {
      piece(target,{mesh,w,h,d,x,y,z,color,finish,rx,ry,rz})
    }

    // Shins, ankles and open sandals sit under a proportioned, asymmetric hem.
    for(const side of [-1,1]) {
      const x=side*(guard?.123:.105)+(index%3-1)*.014
      const z=side*(pose==='direct'||pose==='ready'?.084:.039)
      piece(body,{mesh:armTube,w:.126,h:.352,d:.129,x,y:.263,z,color:guard?skin:shadowSkin,finish:'skin',rz:-side*.063})
      oval(body,.184,.073,.258,x,.074,z+.062,skin,'skin')
      oval(body,.190,.046,.270,x,.035,z+.061,sole,'leather')
      for(const band of [0,.066])cuboid(body,.173,.024,.047,x,.101,z+.063+band,leather,'leather')
      cuboid(body,.136,.027,.136,x,.172,z,leather,'leather')
      if(guard) {
        oval(body,.117,.214,.052,x,.277,z+.066,leather,'leather')
        cuboid(body,.109,.024,.136,x,.347,z,edge,'leather')
      }
    }
    oval(body,guard?.55:.57,guard?.434:.672,guard?.35:.41,0,guard?.596:.557,0,lower,'cloth',stiffCloth,0,0,older?.032:-.031)
    oval(body,.53,.124,.373,0,.803,.006,edge,'cloth',vest)
    oval(body,guard?.537:.528,.535,guard?.354:.368,0,1.042,.006,guard?leather:cloth,guard?'leather':'cloth',vest,older?.14:0)
    piece(body,{mesh:armTube,w:.148,h:.228,d:.154,x:0,y:1.360,z:.005,color:shadowSkin,finish:'skin',rx:older?.11:.022})

    if(guard) {
      // Worn, bronze-toned cheek guards, raised shoulder bands, and leather
      // skirt strips create the silhouette in the supplied visual reference.
      for(const side of [-1,1]) {
        oval(body,.194,.166,.240,side*.231,1.21,-.014,darkBronze,'bronze')
        oval(body,.166,.086,.207,side*.254,1.223,.029,bronze,'bronze')
        for(let plate=0;plate<3;plate++){
          cuboid(body,.102,.066,.058,side*.226,1.23-plate*.055,.095,plate===0?polish:bronze,'bronze',side*.19)
        }
      }
      oval(body,.434,.42,.125,0,1.06,.142,darkBronze,'bronze',shape)
      for(let row=0;row<4;row++){
        const y=1.18-row*.074
        oval(body,.402+row*.011,.046,.108,0,y,.183, row%2?bronze:polish,'bronze',round)
      }
      cuboid(body,.52,.076,.386,0,.805,.006,sole,'leather')
      oval(body,.092,.075,.044,.027,.808,.21,polish,'bronze')
      for(let strip=-3;strip<=3;strip++){
        const flare=(Math.abs(strip)*.018)
        cuboid(body,.066,.254-flare,.036,strip*.072,.632+flare*.65,.171-Math.abs(strip)*.014,strip%2?leather:dark,'leather',strip*.045)
        cuboid(body,.058,.029,.044,strip*.072,.512+flare,.192-Math.abs(strip)*.014,darkBronze,'bronze',strip*.045)
      }
      if(pose==='watch') {
        oval(body,.402,.65,.16,.084,.875,-.239,cloth,'cloth',stiffCloth,0,0,.09)
      }
    } else {
      const scarf=headwear==='veil'||headwear==='wrap'
      oval(body,.49,.14,.26,0,1.244,.078,tone(trim,'#ebcead',.16),'cloth',round,0,0,older?.07:.14)
      oval(body,.164,.631,.074,scarf?-.130:.151,.94,.169,textile,'cloth',shape,.036,scarf?-.09:.14,scarf?-.27:.29)
      cuboid(body,.355,.038,.405,0,.801,.005,edge,'cloth',older?.030:0)
      if(older||headwear==='veil') {
        oval(body,.50,.69,.17,-.033,.925,-.187,trim,'cloth',stiffCloth,.17,0,-.066)
      }
    }
    mount(body,torso)

    // Shared geometry with varied jaw, hairline and brow—not one cuboid face.
    const faceW=(older?.304:spec.age==='young'?.286:.318)
    oval(neckAndFace,faceW,.359,.312,0,.006,0,skin,'skin',cheekbones)
    for(const side of [-1,1]) {
      oval(neckAndFace,.064,.103,.066,side*faceW*.485,-.010,0,skin,'skin')
      oval(neckAndFace,.023,.052,.034,side*(faceW*.526),-.014,.020,shadowSkin,'skin')
      const relief=side*(older?.054:.061)
      oval(neckAndFace,.073,.062,.040,relief*1.56,-.031,.130,cheek,'skin',round,0,side*.19)
      oval(neckAndFace,.064,.029,.012,relief,.014,.146,brow,'hair',round,0,side*.08)
      oval(neckAndFace,.058,.023,.016,relief,.010,.152,pose==='listen'?'#aa8b73':'#d3bba1','skin',round,0,side*.10)
      oval(neckAndFace,.024,.028,.018,relief-(side*.006),.010,.162,'#392e28','hair')
      oval(neckAndFace,.009,.009,.007,relief-(side*.006)-.004,.015,.170,'#f7e7c9','skin',detail)
      oval(neckAndFace,.063,.015,.019,relief,.045,.148,brow,'hair',detail,0,side*.25,side*(pose==='call'?.24:older?.04:-.08))
      if(older)cuboid(neckAndFace,.029,.008,.013,side*.122,.000,.119,shadowSkin,'skin',-side*.28)
    }
    oval(neckAndFace,.039,.096,.052,0,-.014,.148,skin,'skin',round,.20)
    oval(neckAndFace,.058,.049,.066,0,-.049,.161,catchlight,'skin')
    oval(neckAndFace,pose==='call'?.061:.049,pose==='call'?.026:.015,.014,0,-.084,.144,tone(skin,'#503429',.58),'skin')
    if(older||spec.beard){
      oval(neckAndFace,faceW*.79,.133,.135,0,-.115,.073,hair,'hair',shape)
      for(const side of [-1,1]){
        oval(neckAndFace,.056,.108,.061,side*.105,-.074,.086,hair,'hair',round,0,0,side*.24)
        oval(neckAndFace,.053,.021,.023,side*.026,-.074,.142,hair,'hair')
      }
    }
    if(guard){
      oval(neckAndFace,faceW*1.16,.326,.337,0,.084,-.018,bronze,'bronze',upperHemisphere)
      oval(neckAndFace,faceW*1.16,.056,.352,0,.081,.004,edge,'bronze',shape)
      oval(neckAndFace,faceW*1.20,.036,.329,0,.101,.051,polish,'bronze',shape)
      oval(neckAndFace,.343,.113,.203,0,.057,-.102,darkBronze,'bronze',round,-.19)
      for(const side of [-1,1]){
        oval(neckAndFace,.066,.172,.124,side*.139,-.019,.058,bronze,'bronze',round,-.17,side*.11,-side*.18)
        oval(neckAndFace,.028,.034,.014,side*.132,.011,.121,polish,'bronze')
      }
      oval(neckAndFace,.027,.073,.022,0,.137,.143,polish,'bronze')
    } else if(headwear==='veil'||headwear==='wrap') {
      const scarf=tone(trim,'#a99880',.21)
      oval(neckAndFace,faceW*1.25,.332,.356,0,.044,-.031,scarf,'cloth',upperHemisphere)
      oval(neckAndFace,faceW*1.15,.212,.306,0,-.089,-.096,trim,'cloth',shape)
      for(const side of [-1,1]) {
        const w=headwear==='veil'?.115:.072
        oval(neckAndFace,w,headwear==='veil'?.376:.234,.154,side*.128,-.078,.010,side===-1?scarf:edge,'cloth',shape,-.17,0,side*.10)
      }
      oval(neckAndFace,faceW*.98,.056,.264,.004,.116,.064,edge,'cloth',round,0,0,.08)
      if(headwear==='wrap')oval(neckAndFace,faceW*1.03,.04,.271,0,.148,.047,trim,'cloth',round,0,0,-.10)
    } else if(older){
      oval(neckAndFace,faceW,.203,.268,0,-.023,-.070,hair,'hair',shape)
      for(const side of [-1,1])oval(neckAndFace,.079,.162,.154,side*.124,.007,-.03,hair,'hair',round,0,0,side*.07)
    } else {
      oval(neckAndFace,faceW*1.07,.316,.324,0,.086,-.033,hair,'hair',upperHemisphere)
      oval(neckAndFace,.119,.119,.067,-.070,.104,.130,hair,'hair',round,0,0,-.24)
      oval(neckAndFace,.103,.137,.108,.100,.044,.087,brow,'hair',round,0,0,.13)
    }
    mount(neckAndFace,head)

    const arms=[-1,1].map(side=>{
      const shoulder=new Group()
      const elbow=new Group()
      shoulder.position.set(side*.258,1.228,-.004)
      elbow.position.set(0,-.257,.004)
      torso.add(shoulder)
      shoulder.add(elbow)
      const upper:Part=[], lowerArm:Part=[]
      piece(upper,{mesh:armTube,w:.142,h:.253,d:.151,x:0,y:-.135,z:0,color:cloth,finish:'cloth'})
      oval(upper,.173,.181,.193,-side*.029,-.046,0,guard?leather:cloth,guard?'leather':'cloth')
      oval(upper,.146,.140,.152,0,-.234,0,cloth,'cloth',fold)
      if(guard){
        piece(lowerArm,{mesh:armTube,w:.109,h:.236,d:.112,x:0,y:-.123,z:.003,color:skin,finish:'skin'})
      } else {
        piece(lowerArm,{mesh:armTube,w:.137,h:.180,d:.133,x:0,y:-.088,z:.004,color:cloth,finish:'cloth'})
        piece(lowerArm,{mesh:armTube,w:.107,h:.103,d:.106,x:0,y:-.198,z:.011,color:skin,finish:'skin'})
        oval(lowerArm,.140,.034,.133,0,-.161,.006,edge,'cloth')
      }
      if(guard)oval(lowerArm,.132,.124,.130,0,-.106,.002,leather,'leather')
      oval(lowerArm,.094,.114,.075,0,-.256,.014,skin,'skin')
      const open=pose==='direct'&&side===1||pose==='comfort'||pose==='ready'
      if(open) {
        for(let finger=0;finger<4;finger++) {
          const length=[.065,.076,.069,.055][finger]
          oval(lowerArm,.024,length,.033,side*(finger-1.5)*.021,-.285-length*.29,.023,skin,'skin',detail,-.16,0,side*(finger-1.5)*.06)
        }
      }
      oval(lowerArm,.038,.064,.040,-side*.039,-.258,.039,catchlight,'skin',fold,0,0,-side*.37)
      // A lowered, static shield is dress detail for one watchman, not an action.
      if(spec.shield&&side===-1) {
        oval(lowerArm,.369,.583,.085,-.074,-.087,.109,dark,'leather',shape,0,.16,.11)
        oval(lowerArm,.330,.530,.069,-.075,-.087,.13,'#725949','leather',shape,0,.16,.11)
        oval(lowerArm,.084,.095,.062,-.082,-.090,.189,darkBronze,'bronze')
      }
      mount(upper,shoulder)
      mount(lowerArm,elbow)
      return {side,shoulder,elbow}
    })

    function poseFigure(time:number,reducedMotion:boolean) {
      const ease=reducedMotion?0:Math.sin(time*.91+index*.80)*.025
      const sway=reducedMotion?0:Math.cos(time*.74+index)*.012
      // Slower layers: a resting breath, a weight shift and a wandering gaze.
      const breath=reducedMotion?0:Math.sin(time*.86+index*1.27)
      const shift=reducedMotion?0:Math.sin(time*.37+index*1.93)*.035
      const look=reducedMotion?0:Math.sin(time*.29+index*2.17)
      const base=older?.09:0
      torso.position.y=breath*.006
      torso.rotation.set(base+(pose==='comfort'?.074:pose==='ready'?.075:pose==='call'?-.032:0)+ease*.32+breath*.01,0,sway*.39+shift*.07+breath*.006)
      head.rotation.set(pose==='comfort'?.16:pose==='listen'?.065:pose==='call'?-.055:0,
        Math.sin(index*2.4)*.16+sway*3.2+look*(pose==='watch'?.13:.08),older?.039:pose==='call'?-.06:sway+shift*.05)
      for(const {side,shoulder,elbow} of arms) {
        let lean: number=side * .075, reach=.047, bend=-.17
        if(pose==='direct'&&side===1){ lean=1.24; reach=-.15; bend=-.39 }
        if(pose==='watch'){ lean=side*(side===-1&&spec.shield?.22:.105); reach=side===-1?-.10:-.15; bend=side===-1&&spec.shield?-.23:-.52 }
        if(pose==='call'&&side===1){ lean=.55+ease; reach=-.80; bend=-1.0 }
        if(pose==='comfort'){ lean=-side*.42; reach=-.23; bend=-1.45 }
        if(pose==='listen'&&side===-1){ lean=.36; reach=-.32; bend=-1.16 }
        if(pose==='ready'){ lean=-side*.24; reach=-.49; bend=-.91 }
        shoulder.rotation.set(reach+(pose==='direct'?0:ease)+breath*.014*(side===1?1:.55),0,lean+sway+shift*.09*side+breath*.01*side)
        elbow.rotation.x=bend+breath*.03
      }
    }
    // Bake the same pose, palette and accessories into one reduced mesh for
    // distant figures. Keep moving limbs and faces for the immediate street.
    poseFigure(0,true)
    root.updateMatrixWorld(true)
    const inverse=root.matrixWorld.clone().invert(),local=new Matrix4()
    for(const {pivot,parts} of distantAt.values()){
      local.multiplyMatrices(inverse,pivot.matrixWorld)
      for(const part of parts)distant.push(part.applyMatrix4(local))
    }
    const silhouette=mergeGeometries(distant)!
    distant.forEach(part=>part.dispose())
    distantAt.clear()
    distant.length=0
    geometry.add(silhouette)
    const far=new Mesh(silhouette,actorMat)
    far.receiveShadow=true
    far.visible=false
    root.add(far)
    torso.traverse(node=>{ if(node instanceof Mesh)node.receiveShadow=true })
    function animate(time:number,reducedMotion:boolean,distanceSquared=0) {
      // A one-metre hysteresis avoids flickering on the LOD boundary.
      if(distanceSquared>(far.visible?11*11:12*12)) {
        far.visible=true
        torso.visible=false
        return
      }
      far.visible=false
      torso.visible=true
      poseFigure(time,reducedMotion)
    }
    return {root,animate}
  }

  function crowdPrototype(look:number,near:boolean) {
    const variant=((look%crowdLooks.length)+crowdLooks.length)%crowdLooks.length
    const key=variant+(near?crowdLooks.length:0)
    const cached=crowdPrototypes.get(key)
    if(cached)return cached
    const {cloth,trim,skin,hair,hood,pose}=crowdLooks[variant]
    const muted=tone(cloth,'#4d3e36',.24), leather='#59473a'
    const pieces:BufferGeometry[]=[]
    function part(src:BufferGeometry,color:string,finish:Finish,transform:Matrix4) {
      const piece=src.clone().applyMatrix4(transform)
      const c=new Color(color), uv=piece.getAttribute('uv'), cell=finishes.indexOf(finish)
      const vertices=piece.getAttribute('position')
      const tints=new Float32Array(uv.count*3)
      for(let i=0;i<uv.count;i++) {
        // Staged ambient occlusion at the hem; keep the face readable in
        // strong backlight without a second material or per-person light.
        const y=vertices.getY(i)
        let light=.69+.31*Math.min(1,Math.max(0,y))
        if(src===robe) {
          const angle=Math.atan2(vertices.getX(i),vertices.getZ(i))
          const gather=Math.cos(angle*7-y*.8)
          light*=.944+.075*gather-.13*Math.exp(-((y-.746)**2)/.005)
        }
        tints[i*3]=c.r*light
        tints[i*3+1]=c.g*light
        tints[i*3+2]=c.b*light
        uv.setX(i,(cell*tile+.56+uv.getX(i)*(tile-1.12))/(tile*finishes.length))
      }
      piece.setAttribute('color',new Float32BufferAttribute(tints,3))
      pieces.push(piece)
    }
    const transform=new Matrix4(),place=new Vector3(),scale=new Vector3(),rotation=new Quaternion()
    const forward=new Vector3(0,0,1),up=new Vector3(0,1,0)
    function item(src:BufferGeometry,x:number,y:number,z:number,w:number,h:number,d:number,color:string,kind:Finish,bank=0) {
      place.set(x,y,z);scale.set(w,h,d);rotation.setFromAxisAngle(forward,bank)
      part(src,color,kind,transform.compose(place,rotation,scale))
    }
    function limb(a:Vector3,b:Vector3,width:number,depth:number,color:string,kind:Finish) {
      const axis=b.clone().sub(a)
      rotation.setFromUnitVectors(up,axis.clone().normalize())
      place.copy(a).lerp(b,.5);scale.set(width,axis.length(),depth)
      part(near?sleeve:lowLimb,color,kind,transform.compose(place,rotation,scale))
    }
    // The two levels share the same stance and hand positions. Swapping the
    // geometry refines the face and the fabric without changing the gesture.
    const lean=variant%2?.038:-.031
    const hem=variant===8||variant===2?.179:.104
    const feature=tone(hair,'#322923',.54)
    const shadowSkin=tone(skin,'#713926',.29)
    const edge=tone(trim,'#624231',.35)
    const beard=variant===2||variant===3||variant===4||variant===7
    for(const side of [-1,1]) {
      const x=side*(variant%3===0?.086:.113),z=side*(variant%2?.056:-.029)
      item(lowLimb,x,.197,z,.106,.332,.105,skin,'skin')
      item(near?fold:box,x,.044,.062+z,.146,.079,.233,leather,'leather')
      if(near) {
        item(detail,x,.079,.07+z,.134,.066,.187,skin,'skin')
        item(detail,x,.096,.096+z,.149,.04,.049,edge,'leather',side*.055)
      }
    }
    if(near) {
      item(robe,0,(1.237+hem)/2,0,.558,1.237-hem,.412,cloth,'cloth',lean)
      // Soft wrapping belt, overlapping mantle, and a shawl around the collar.
      item(sash,0,.775,.002,.469,.074,.351,edge,'cloth',lean*2.7)
      item(fold,hood?-.105:.107,.989,.156,.109,.452,.057,trim,'cloth',hood?-.35:.39)
      item(fold,0,1.186,.047,.402,.106,.281,edge,'cloth',lean*2)
      item(fold,0,1.216,.041,.422,.104,.276,trim,'cloth',-lean*3)
      if(hood===1||variant===7) {
        item(mantle,-.021,.916,-.133,.484,.651,.201,trim,'cloth',lean*2)
      }
    } else {
      item(lowHem,0,(.826+hem)/2,-.010,.493,.826-hem,.395,muted,'cloth',lean)
      item(lowBody,0,.967,.001,.438,.468,.331,cloth,'cloth',lean)
      item(lowBody,0,.774,.002,.432,.059,.321,edge,'cloth')
      item(box,hood?-.111:.104,.986,.153,.076,.372,.038,trim,'cloth',hood?-.37:.36)
    }
    item(lowLimb,0,1.225,.023,.129,.178,.121,skin,'skin')
    const headStart=pieces.length
    item(near?cheekbones:lowFacets,0,1.411,.016,.278,.326,.279,skin,'skin')
    const bare=!hood||near&&hood===1
    item(near?headcloth:lowCap,0,1.489,-.009,bare?.294:.337,.261,bare?.313:.345,bare?hair:trim,bare?'hair':'cloth',lean*2)
    if(near) {
      if(hood===1) {
        item(veil,0,1.415,0,1,1,1.1,trim,'cloth')
        for(const side of [-1,1]){
          item(fold,side*.127,1.365,.108,.044,.308,.061,trim,'cloth',side*.054)
          item(detail,side*.085,1.497,.098,.128,.058,.081,hair,'hair',-side*.23)
        }
      } else if(hood===2) {
        item(fold,0,1.514,-.008,.362,.143,.375,edge,'cloth',lean*5)
        item(fold,0,1.546,-.01,.356,.123,.356,trim,'cloth',-lean*5)
        item(fold,.103,1.331,-.087,.128,.375,.128,edge,'cloth',.128)
      } else {
        item(fold,0,1.414,-.076,.286,.26,.183,hair,'hair')
        item(fold,-.043,1.553,-.001,.21,.139,.255,hair,'hair',-.32)
        for(const side of [-1,1]){
          item(fold,side*.121,1.459,.04,.064,.145,.132,hair,'hair',side*.18)
          item(fold,side*.065,1.519,.107,.158,.078,.095,hair,'hair',side<0?-.25:.18)
        }
      }
      if(beard) {
        item(fold,0,1.302,.072,.213,variant===7?.177:.137,.148,hair,'hair')
        for(const side of [-1,1]) {
          item(detail,side*.097,1.338,.086,.047,.125,.076,hair,'hair',side*.36)
          item(detail,side*.024,1.359,.151,.059,.018,.024,hair,'hair',-side*.2)
        }
      }
    } else if(hood===1) {
      item(lowBody,0,1.322,-.128,.273,.329,.143,trim,'cloth')
      item(lowBody,-.108,1.318,.005,.086,.30,.116,trim,'cloth',-.13)
    } else if(hood===2) {
      item(box,0,1.493,.063,.277,.039,.183,trim,'cloth',.056)
      item(box,.106,1.351,-.008,.084,.226,.113,trim,'cloth',.14)
    } else if(beard) {
      item(lowHand,0,1.327,.074,.235,.103,.150,hair,'hair')
    }
    item(near?detail:lowHand,0,1.394,.154,.047,.072,.061,skin,'skin')
    item(lowEye,0,1.346,.149,.047,variant===2?.018:.009,1,tone(skin,'#582a21',.8),'skin')
    for (const side of [-1,1]) {
      const eyeX=side*.052
      if(near) {
        item(detail,side*.137,1.399,.008,.043,.086,.054,skin,'skin')
        item(detail,side*.079,1.389,.12,.076,.054,.038,tone(skin,'#b05d4a',.16),'skin')
        item(detail,eyeX,1.415,.142,.057,.028,.019,'#dfc4a9','skin')
        item(detail,eyeX-side*.006,1.416,.153,.024,.026,.019,'#372920','hair')
        item(detail,eyeX,1.445,.143,.063,.014,.014,feature,'hair',side*(pose===2?.19:-.12))
      } else {
        item(lowEye,eyeX,1.416,.144,.031,.016,1,feature,'hair')
        item(lowEye,eyeX,1.438,.141,.049,.010,1,feature,'hair',side*(pose===2?.16:-.123))
      }
    }
    // Rotate the head independently of the body at both detail levels.
    const nod=new Matrix4().makeTranslation(0,1.279,.019)
      .multiply(new Matrix4().makeRotationY(Math.sin(variant*2.4)*.24))
      .multiply(new Matrix4().makeRotationX(pose===1?.15:variant===8?-.08:.046))
      .multiply(new Matrix4().makeTranslation(0,-1.279,-.019))
    for(let i=headStart;i<pieces.length;i++) pieces[i].applyMatrix4(nod)
    for (const side of [-1,1]) {
      const shoulder=new Vector3(side*.216-lean*.45,1.152+side*lean,-.010)
      const elbow=new Vector3(side*(pose===1?.257:.271),.932+side*lean,pose===0?.017:.057)
      const hand=new Vector3(side*.264,.711+side*lean,.066)
      if(pose===1)hand.set(side*.037,.958+side*.022,.231)
      if(pose===2&&side===-1)hand.set(-.061,1.079,.19)
      if(variant===2&&side===1)hand.set(.244,1.12,.263)
      if(variant===5&&side===1)hand.set(.204,.824,.248)
      if(variant===6&&side===1)hand.set(.07,.894,.229)
      if(variant===4&&side===-1)hand.set(-.10,.85,.217)
      if(variant===7&&side===1)hand.set(.056,1.105,.208)
      if(variant===9&&side===-1)hand.set(-.063,.912,.209)
      limb(shoulder,elbow,.148,.154,cloth,'cloth')
      if(near){
        item(fold,shoulder.x,shoulder.y,shoulder.z,.15,.137,.174,cloth,'cloth')
        item(fold,elbow.x,elbow.y,elbow.z,.129,.139,.135,cloth,'cloth')
        const wrist=elbow.clone().lerp(hand,.78)
        limb(elbow,wrist,.122,.127,cloth,'cloth')
        limb(wrist,hand,.076,.077,shadowSkin,'skin')
        item(detail,wrist.x,wrist.y,wrist.z,.11,.076,.108,edge,'cloth')
        item(fold,hand.x,hand.y,hand.z,.084,.106,.079,skin,'skin',side*(pose===1?.98:.14))
        item(detail,hand.x-side*.033,hand.y+.011,hand.z+.019,.039,.055,.042,skin,'skin',side*.28)
      } else {
        limb(elbow,hand,.105,.106,cloth,'cloth')
        item(lowHand,hand.x,hand.y-.009,hand.z,.096,.105,.084,skin,'skin')
      }
    }
    const result=mergeGeometries(pieces)!
    pieces.forEach(piece=>piece.dispose())
    geometry.add(result)
    crowdPrototypes.set(key,result)
    return result
  }

  // A whole street section shares one draw call. Source drapes and surface
  // maps are reused, but every neighbor varies in build and pose.
  function batch(members:readonly GolgothaCrowdMember[],near:boolean) {
    const parts:BufferGeometry[]=[]
    const position=new Vector3(),scale=new Vector3(),spin=new Quaternion(),up=new Vector3(0,1,0),matrix=new Matrix4()
    for(const member of members) {
      position.set(member.x,member.y,member.z)
      spin.setFromAxisAngle(up,member.yaw)
      scale.set(member.scale*member.build,member.scale,member.scale)
      parts.push(crowdPrototype(member.look,near).clone().applyMatrix4(matrix.compose(position,spin,scale)))
    }
    const meshGeometry=mergeGeometries(parts)!
    parts.forEach(piece=>piece.dispose())
    meshGeometry.computeBoundingSphere()
    geometry.add(meshGeometry)
    return meshGeometry
  }
  function crowdChunk(name:string,members:readonly GolgothaCrowdMember[]) {
    if(!members.length)return null
    const far=batch(members,false),near=batch(members,true)
    const sceneMesh=new Mesh(far,actorMat)
    levels.push({mesh:sceneMesh,near,far,distance:Infinity})
    sceneMesh.name=`golgotha-crowd:${name}:${members.length}`
    return sceneMesh
  }
  function updateCrowds(eye:Vector3) {
    // Near the bend, the bounding spheres of five districts can overlap.
    // Keep at most three detailed batches including the shadow pass, with
    // 1.5 m of hysteresis so small camera motions do not churn the choice.
    for(const level of levels) {
      const bounds=level.far.boundingSphere!
      level.distance=level.mesh.visible
        ? bounds.center.distanceTo(eye)-bounds.radius-(level.mesh.geometry===level.near?1.5:0)
        : Infinity
    }
    levels.sort((a,b)=>a.distance-b.distance)
    for(let i=0;i<levels.length;i++) {
      const {mesh,near,far,distance}=levels[i]
      mesh.geometry=i<3&&distance<10.5?near:far
    }
  }

  return {
    add,
    crowdChunk,
    updateCrowds,
    dispose() {
      if(disposed)return
      disposed=true
      levels.length=0
      geometry.forEach(item=>item.dispose())
      sources.forEach(item=>item.dispose())
      actorMat.dispose()
      map.dispose()
    },
  }
}
