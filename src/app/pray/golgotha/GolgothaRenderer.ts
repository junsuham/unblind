import {
  AdditiveBlending, CanvasTexture, LinearFilter, Mesh, MeshBasicMaterial, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, PlaneGeometry,
  Scene, SRGBColorSpace, Sprite, SpriteMaterial, Vector3, WebGLRenderer,
} from 'three'
import { GOLGOTHA_WALK_SPEED, sampleGolgothaPath } from '@/lib/golgothaTrail'
import type { BibleWorldCharacter } from '@/lib/bibleWorld'
import { bibleWorldRenderSize, createWorldFrameBudget } from '@/lib/bibleWorldRender'
import { createBibleWorldAvatarPool } from '../bibleWorldAvatarPool'
import type { AuthoredBibleWorldAvatar } from '../chapelArtAssets'
import {
  createGolgothaCrossAsset, CARRY_SHAFT_BASE as tail, CARRY_SOCKET_OFFSET as shoulderOffset, GOLGOTHA_CARRIED_CROSS_HEIGHT, GOLGOTHA_CROSS_BOTTOM,
} from '../golgothaCrossAsset'
import { buildGolgothaScenery } from './golgothaScenery'

const summitThreshold = .997
const finite = (value:number,otherwise=0) => Number.isFinite(value) ? value : otherwise
const clamp = (value:number,min:number,max:number) => Math.min(max,Math.max(min,value))
const smooth = (value:number) => {
  const t=clamp(value,0,1)
  return t*t*(3-2*t)
}
const degrees = Math.PI / 180

function shadowMap() {
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=64
  const c=canvas.getContext('2d')!
  const shade=c.createRadialGradient(32,32,0,32,32,31)
  shade.addColorStop(0,'#03050dbd')
  shade.addColorStop(.38,'#05071070')
  shade.addColorStop(.8,'#05071016')
  shade.addColorStop(1,'#05071000')
  c.fillStyle=shade
  c.fillRect(0,0,64,64)
  const map=new CanvasTexture(canvas)
  map.colorSpace=SRGBColorSpace
  map.magFilter=LinearFilter
  return map
}

export function createGolgothaRenderer(canvas:HTMLCanvasElement,character:BibleWorldCharacter) {
  const webgl=new WebGLRenderer({canvas,antialias:true,powerPreference:'default'})
  webgl.toneMapping=NeutralToneMapping
  webgl.toneMappingExposure=1.1
  webgl.shadowMap.enabled=true
  webgl.shadowMap.type=PCFShadowMap
  const scene=new Scene()
  let dirty=true
  const scenery=buildGolgothaScenery(scene)
  const avatars=createBibleWorldAvatarPool(()=>{dirty=true})
  avatars.ensure(character)
  const motion={walkSpeed:GOLGOTHA_WALK_SPEED,runThreshold:Infinity,
    timber:{bottom:tail,floor:scenery.groundHeight}}
  let avatar: AuthoredBibleWorldAvatar | null = null
  const carried=createGolgothaCrossAsset('carried')
  carried.root.position.y=-shoulderOffset

  const destination=sampleGolgothaPath(1), endX=Math.sin(destination.heading), endZ=Math.cos(destination.heading)
  const planted=createGolgothaCrossAsset()
  const plantedScale=1.66
  const plantedX=destination.x+endX*3.83-endZ*1.19, plantedZ=destination.z+endZ*3.83+endX*1.19
  planted.root.scale.setScalar(plantedScale)
  planted.root.position.set(plantedX,destination.y-GOLGOTHA_CROSS_BOTTOM*plantedScale,plantedZ)
  planted.root.rotation.y=destination.heading+.09
  scene.add(planted.root)

  // A restrained holy rim light behind the planted cross, so the summit is
  // the visual anchor of the dark hillside.
  const haloCanvas=document.createElement('canvas')
  haloCanvas.width=haloCanvas.height=128
  const haloPaint=haloCanvas.getContext('2d')!
  const haloGrad=haloPaint.createRadialGradient(64,64,2,64,64,62)
  haloGrad.addColorStop(0,'rgba(255,240,212,.96)')
  haloGrad.addColorStop(.26,'rgba(255,208,146,.46)')
  haloGrad.addColorStop(.6,'rgba(255,162,98,.13)')
  haloGrad.addColorStop(1,'rgba(255,140,80,0)')
  haloPaint.fillStyle=haloGrad
  haloPaint.fillRect(0,0,128,128)
  const haloTexture=new CanvasTexture(haloCanvas)
  haloTexture.colorSpace=SRGBColorSpace
  const haloMaterial=new SpriteMaterial({map:haloTexture,transparent:true,depthWrite:false,blending:AdditiveBlending,fog:false,opacity:.44,color:'#ffe2b0'})
  const halo=new Sprite(haloMaterial)
  halo.name='golgotha-summit-halo'
  halo.scale.set(9.4,9.4,1)
  halo.position.set(plantedX+endX*1.5,destination.y+3.2,plantedZ+endZ*1.5)
  scene.add(halo)
  const coreHaloMaterial=haloMaterial.clone()
  coreHaloMaterial.opacity=.5
  const coreHalo=new Sprite(coreHaloMaterial)
  coreHalo.name='golgotha-cross-rim'
  coreHalo.scale.set(3.8,3.8,1)
  coreHalo.position.set(plantedX,destination.y+2.7,plantedZ)
  scene.add(coreHalo)

  const texture=shadowMap()
  const shadowMat=new MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,opacity:.86,fog:true})
  const shadeGeometry=new PlaneGeometry(1,1)
  const playerShade=new Mesh(shadeGeometry,shadowMat)
  const summitShade=new Mesh(shadeGeometry,shadowMat)
  const timberShadowMat=shadowMat.clone()
  timberShadowMat.opacity=.91
  const strips=12
  const ribbon=new PlaneGeometry(1,1,1,strips)
  const positions=ribbon.getAttribute('position')
  const timberShadow=new Mesh(ribbon,timberShadowMat)
  // Updated in world space on a moving slope; a cached bounding sphere
  // around the origin would cull the shadow further up the road.
  timberShadow.frustumCulled=false
  const heelShade=new Mesh(shadeGeometry,shadowMat)
  heelShade.rotation.x=-Math.PI/2
  heelShade.scale.set(.62,.49,1)
  timberShadow.visible=false
  playerShade.rotation.x=-Math.PI/2
  summitShade.rotation.x=-Math.PI/2
  playerShade.scale.set(1.45,.91,1)
  summitShade.scale.set(3.66,1.52,1)
  summitShade.position.set(plantedX+.86,destination.y+.034,plantedZ-.48)
  summitShade.rotation.z=.52
  scene.add(playerShade,summitShade,timberShadow,heelShade)

  const view=new PerspectiveCamera(56,1,.08,148)
  const goal=new Vector3(),aim=new Vector3(),look=new Vector3(),pivot=new Vector3()
  const shadowBase=new Vector3(),shadowTip=new Vector3(),shadowAlong=new Vector3(),shadowAcross=new Vector3()
  const up=new Vector3(0,1,0)
  let baseFov=56, width=0,height=0, initialized=false,disposed=false
  const budget=createWorldFrameBudget()
  let density=1
  function fitRaster() {
    density=budget.quality
    const raster=bibleWorldRenderSize(width,height,'world',density)
    if(canvas.width!==raster.width||canvas.height!==raster.height)webgl.setSize(raster.width,raster.height,false)
  }
  let insetY=0, insetX=0, shiftX=0, shiftY=0

  function updateTimberShadow() {
    heelShade.visible=timberShadow.visible=Boolean(avatar?.crossAnchor.visible)
    if (!avatar || !timberShadow.visible) return
    avatar.crossAnchor.updateWorldMatrix(true,false)
    const shaft=avatar.crossAnchor.matrixWorld
    shadowBase.set(0,tail,0).applyMatrix4(shaft)
    shadowTip.set(0,tail+GOLGOTHA_CARRIED_CROSS_HEIGHT,0).applyMatrix4(shaft)
    function dropToGround(end:Vector3) {
      const rise=Math.max(0,end.y-scenery.groundHeight(end.x,end.z))
      end.x+=rise*10/23
      end.z-=rise*6/23
    }
    heelShade.position.set(shadowBase.x,scenery.groundHeight(shadowBase.x,shadowBase.z)+.025,shadowBase.z)
    const x=heelShade.position.x,z=heelShade.position.z
    heelShade.rotation.x=-Math.PI/2-Math.atan((scenery.groundHeight(x,z+.14)-scenery.groundHeight(x,z-.14))/.28)
    dropToGround(shadowBase)
    dropToGround(shadowTip)
    shadowAlong.subVectors(shadowTip,shadowBase)
    if (Math.hypot(shadowAlong.x,shadowAlong.z)<.12) {
      timberShadow.visible=false
      return
    }
    shadowAcross.crossVectors(shadowAlong,up).normalize()
    for(let row=0;row<=strips;row++) {
      const along=(1-row/strips)*1.14-.08
      for(let side=0;side<2;side++){
        const spread=(side-.5)*(.48+along*.38)
        const x=shadowBase.x+shadowAlong.x*along+shadowAcross.x*spread
        const z=shadowBase.z+shadowAlong.z*along+shadowAcross.z*spread
        positions.setXYZ(row*2+side,x,scenery.groundHeight(x,z)+.026,z)
      }
    }
    positions.needsUpdate=true
  }
  return {
    avatarStatus:()=>avatars.status(character),
    avatarRevision:()=>avatar?.revision,
    resize(w:number,h:number,dockHeight=0) {
      if(disposed||!Number.isFinite(w)||!Number.isFinite(h)||w<1||h<1)return
      // Leave the lower HUD clear while walking. A meditation card uses a
      // larger part of the screen; frame the actual remaining view without
      // cropping the far end of the carried timber or changing world scale.
      const sidePanel=w>h&&h<=510
      insetY=sidePanel?0:clamp((dockHeight/h-.108)*.54,0,.245)
      // Both the small walking HUD and the expanded card occupy the right
      // half in landscape. Reserve space for the trailing end even when the
      // HUD is short; basing this only on height could hide it under the card.
      insetX=sidePanel?clamp(Math.min(.52,450/w)*.43+(dockHeight/h-.35)*.065,.16,.26):0
      dirty=true
      if(w===width&&h===height)return
      width=w
      height=h
      view.aspect=w/h
      // Keep the timber and people flanking the lane in the portrait frame,
      // rather than letting a tall viewport crop the sides of the 3D stage.
      const horizontalMinimum=2*Math.atan(Math.tan(16.8*degrees)/view.aspect)/degrees
      baseFov=clamp(horizontalMinimum,view.aspect>1.39?51:57,83)
      view.fov=baseFov
      view.setViewOffset(w,h,shiftX*w,shiftY*h,w,h)
      fitRaster()
      dirty=true
    },
    render(progress:number,lateral:number,walking:boolean,now:number,dt:number,reducedMotion:boolean,orbitYaw=0,turnBack=false) {
      if(disposed||!width||!height)return false
      if(!avatar && avatars.status(character)!=='ready')return false
      const time=finite(now),delta=clamp(finite(dt),0,.08)
      const p=sampleGolgothaPath(progress,lateral)
      // The lateral control changes northing on switchbacks. Retain contact
      // with the same sloping ribbon used by the scenery and timber shadow.
      p.y=scenery.groundHeight(p.x,p.z)-.01
      const summit=progress>=summitThreshold
      const walkingBack=turnBack&&!summit
      const pose=summit?'stand':'carry'
      const direction=p.heading+(walkingBack?Math.PI:0)
      const portrait=view.aspect<.81
      const pan=(!initialized||reducedMotion)?1:1-Math.exp(-delta*10)
      if (Math.abs(shiftX-insetX)+Math.abs(shiftY-insetY)>.00025) {
        shiftX+=(insetX-shiftX)*pan
        shiftY+=(insetY-shiftY)*pan
        view.setViewOffset(width,height,shiftX*width,shiftY*height,width,height)
        dirty=true
      }
      // Keep the gate and both rows of people on the vanishing line. A slight
      // left shoulder bias separates the timber from the character's spine.
      const streetFraming=portrait?smooth((progress-.074)/.050)*(1-smooth((progress-.243)/.077)):0
      const follow=portrait?1-smooth((progress-.94)/.057):0
      const shoulderYaw=((portrait?-.122:-.31)+.012*streetFraming)*(1-smooth((progress-.94)/.06))
      const orbit=clamp(finite(orbitYaw)+shoulderYaw,-1.98,1.98)
      const aheadX=Math.sin(direction),aheadZ=Math.cos(direction)
      const distance=(summit?(portrait?5.46:6.04):(portrait?5.14+.06*streetFraming:5.42))+shiftY*7.25
      pivot.set(p.x,p.y+1.20,p.z)
      const elevation=p.y+(summit?2.96:1.91-.22*follow)
      goal.set(p.x-Math.sin(direction+orbit)*distance,elevation,p.z-Math.cos(direction+orbit)*distance)
      // Preserve the view through the narrow gate. Clip just the camera boom,
      // never the walking path, and temporarily ease the lens out if necessary.
      const clearance=scenery.cameraClearance(pivot,goal)
      if(clearance<1)goal.lerp(pivot,1-clearance)
      const lead=summit?1.81:clearance<.50?.29:portrait?1.65:1.14
      const mix=clamp((Math.cos(orbit)+.14)/.61,.18,1)
      aim.set(p.x+aheadX*lead*mix,p.y+(summit?1.52:1.20-.18*follow-.035*streetFraming),p.z+aheadZ*lead*mix)
      const prior=!initialized
      const settle=prior||reducedMotion||clearance<.99?1:1-Math.exp(-delta*9.5)
      if(prior||goal.distanceToSquared(view.position)>.000095||aim.distanceToSquared(look)>.000095){
        view.position.lerp(goal,settle)
        look.lerp(aim,settle)
        view.lookAt(look)
        initialized=true
        dirty=true
      }
      const actual=Math.hypot(view.position.x-p.x,view.position.z-p.z)
      const expand=(distance/Math.max(actual,1))**.54
      // A longer portrait lens reduces foreshortening of the shoulder and
      // hand. Return to the wider lens at stops or on a constrained boom.
      const framed=follow*smooth((clearance-.6)/.4)*(1-smooth(shiftY/.14))
      const compositionFov=baseFov-8*framed+2*streetFraming+shiftY*32
      const targetFov=Math.min(104,compositionFov+31,2*Math.atan(Math.tan(compositionFov*degrees/2)*Math.max(1,expand))/degrees)
      if(Math.abs(targetFov-view.fov)>.04){
        view.fov+=(targetFov-view.fov)*(prior||reducedMotion||clearance<.99?1:1-Math.exp(-delta*10))
        view.updateProjectionMatrix()
      }

      if (!avatar) {
        avatar=avatars.create(character,motion)
        if (avatar) {
          avatar.crossAnchor.add(carried.root)
          avatar.root.traverse(node => { if(node instanceof Mesh)node.receiveShadow=true })
          scene.add(avatar.root)
        }
      }
      if (avatar) {
        avatar.root.position.set(p.x,p.y+.008,p.z)
        avatar.update({heading:direction,speed:walking&&!summit?GOLGOTHA_WALK_SPEED*(progress>=.55?.82:1):0,time,delta,reducedMotion,pose})
      }
      playerShade.visible=Boolean(avatar)
      playerShade.position.set(p.x+.18,p.y+.034,p.z-.08)
      playerShade.rotation.z=.54
      if(budget.draw(time*1000,walking||dirty,reducedMotion)){
        if(density!==budget.quality)fitRaster()
        scenery.centreLight(p.x,p.y,p.z)
        updateTimberShadow()
        scenery.animate(time,reducedMotion,view.position)
        const pulse=reducedMotion?0:Math.sin(time*.7)*.05
        haloMaterial.opacity=.42+pulse
        coreHaloMaterial.opacity=.5+pulse*.6
        webgl.render(scene,view)
        dirty=false
        return !webgl.getContext().isContextLost()
      }
      return false
    },
    dispose(){
      if(disposed)return
      disposed=true
      halo.removeFromParent()
      coreHalo.removeFromParent()
      haloTexture.dispose()
      haloMaterial.dispose()
      coreHaloMaterial.dispose()
      carried.dispose()
      planted.dispose()
      avatar?.dispose()
      avatars.dispose()
      scenery.dispose()
      texture.dispose()
      timberShadowMat.dispose()
      ribbon.dispose()
      shadowMat.dispose()
      shadeGeometry.dispose()
      webgl.dispose()
      if(!canvas.isConnected && !webgl.getContext().isContextLost())webgl.forceContextLoss()
    },
  }
}
