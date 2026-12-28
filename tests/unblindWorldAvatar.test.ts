import { Box3, Color, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { createWorldAvatar } from '../src/app/pray/unblindWorldAvatar'
import {
  createGolgothaCrossAsset, GOLGOTHA_CARRIED_CROSS_BOTTOM, GOLGOTHA_CARRIED_CROSS_HEIGHT,
  GOLGOTHA_CARRIED_CROSS_WIDTH, GOLGOTHA_CROSS_BOTTOM, GOLGOTHA_CROSS_HEIGHT,
} from '../src/app/pray/golgothaCrossAsset'
import { bibleAvatarPresets } from '../src/lib/pixelAvatar'

describe('Unblind World avatar', () => {
  it('uses a compact, fully dimensional rig with an individual palette for all twenty choices', () => {
    const appearances = new Set<string>()
    expect(bibleAvatarPresets).toHaveLength(20)
    for (const preset of bibleAvatarPresets) {
      const avatar = createWorldAvatar(preset)
      const dimensions = new Box3().setFromObject(avatar.root).getSize(new Vector3())
      expect(dimensions.y, preset.id).toBeGreaterThan(1.63)
      expect(dimensions.y).toBeLessThan(2.13)
      expect(dimensions.z).toBeGreaterThan(.55)
      let meshes = 0
      let triangles = 0
      avatar.root.traverse(child => {
        if (!(child instanceof Mesh)) return
        meshes++
        triangles += (child.geometry.index?.count ?? child.geometry.getAttribute('position').count) / 3
      })
      expect(meshes).toBeLessThan(15)
      expect(triangles, preset.id).toBeLessThan(6500)
      expect(avatar.markerHeight).toBeCloseTo(dimensions.y + .16, 2)
      const torso = avatar.root.getObjectByName('avatar-torso') as Mesh
      expect((torso.material as MeshStandardMaterial).map?.minFilter).toBe(LinearMipmapLinearFilter)
      appearances.add(torso.geometry.getAttribute('color').array.join(','))
      avatar.dispose()
      expect(avatar.root.children).toHaveLength(0)
    }
    expect(appearances.size).toBe(20)
  })

  it('sculpts a face and eyes on the same smooth matte material as the sleeve and torso', () => {
    const preset = bibleAvatarPresets.find(item => item.id === 'mary')!
    let ready = false
    const avatar = createWorldAvatar({ ...preset, src: '/not-needed.webp' }, () => { ready = true })
    expect(ready).toBe(true)
    const head = avatar.root.getObjectByName('avatar-head')!
    const mesh = head.children[0] as Mesh
    const sleeve = avatar.root.getObjectByName('avatar-sleeve') as Mesh
    const torso = avatar.root.getObjectByName('avatar-torso') as Mesh
    expect(head.children).toHaveLength(1)
    expect(mesh.name).toBe('avatar-head-sculpt')
    expect(mesh.material).toBe(torso.material)
    expect(mesh.material).toBe(sleeve.material)
    const bounds = new Box3().setFromObject(head)
    expect(bounds.max.z - bounds.min.z).toBeGreaterThan(.49)
    const points = mesh.geometry.getAttribute('position')
    const color = mesh.geometry.getAttribute('color')
    const glint = new Color('#f8eadb')
    const frontSkinDepths = new Set<number>()
    const glintSides = new Set<number>()
    for (let i = 0; i < points.count; i++) {
      if (points.getZ(i) <= .201) continue
      frontSkinDepths.add(points.getZ(i))
      if (Math.abs(color.getX(i) - glint.r) < .0001 && Math.abs(color.getY(i) - glint.g) < .0001 && Math.abs(color.getZ(i) - glint.b) < .0001) {
        glintSides.add(Math.sign(points.getX(i)))
      }
    }
    expect(frontSkinDepths.size).toBeGreaterThan(18)
    expect(glintSides).toEqual(new Set([-1, 1]))
    avatar.dispose()
  })

  it('animates separate limbs, rotates practically across the 180-degree seam and settles on the ground', () => {
    const avatar = createWorldAvatar(bibleAvatarPresets[0])
    const left = avatar.root.getObjectByName('avatar-arm-left')!
    const right = avatar.root.getObjectByName('avatar-arm-right')!
    const leg = avatar.root.getObjectByName('avatar-leg-left')!
    const foot = avatar.root.getObjectByName('avatar-foot-left')!
    const capeHem = avatar.root.getObjectByName('avatar-cape-hem')!
    avatar.update({ heading: Math.PI - .01, speed: 0, time: 0, delta: 1 / 60, reducedMotion: false })
    avatar.update({ heading: -Math.PI + .01, speed: 0, time: 0, delta: 1 / 60, reducedMotion: false })
    expect(avatar.root.rotation.y).toBeGreaterThan(3.1)
    let maxSwing = 0
    let maxHemSwing = 0
    let ankleLow = 1
    let ankleHigh = 0
    for (let i = 0; i < 100; i++) {
      avatar.update({ heading: 0, speed: 2.5, time: i / 60, delta: 1 / 60, reducedMotion: false })
      maxSwing = Math.max(maxSwing, Math.abs(left.rotation.x - right.rotation.x))
      maxHemSwing = Math.max(maxHemSwing, Math.abs(capeHem.rotation.x))
      const y = foot.getWorldPosition(new Vector3()).y
      ankleLow = Math.min(ankleLow, y)
      ankleHigh = Math.max(ankleHigh, y)
    }
    expect(maxSwing).toBeGreaterThan(.7)
    expect(maxHemSwing).toBeGreaterThan(.1)
    expect(ankleLow).toBeCloseTo(.074, 2)
    expect(ankleHigh).toBeGreaterThan(.17)
    avatar.update({ heading: .42, speed: 5, time: 5, delta: 1 / 60, reducedMotion: true })
    const stillLeg = leg.rotation.x
    avatar.update({ heading: .42, speed: 5, time: 6, delta: 1 / 60, reducedMotion: true })
    expect(avatar.root.rotation.y).toBe(.42)
    expect(leg.rotation.x).toBe(stillLeg)
    expect(left.rotation.x).toBe(0)
    expect(capeHem.rotation.x).toBe(0)
    avatar.dispose()
  })

  it('uses rounded cloth geometry, a curved face, and smooth authored material microdetail', () => {
    const avatar = createWorldAvatar(bibleAvatarPresets.find(item => item.id === 'john')!)
    const sleeve = avatar.root.getObjectByName('avatar-sleeve') as Mesh
    const sandal = avatar.root.getObjectByName('avatar-sandal') as Mesh
    const head = avatar.root.getObjectByName('avatar-head-sculpt') as Mesh
    // A 12-triangle block has only two different depth planes; rounded outer shapes have contour planes as well.
    const countDepthPlanes = (mesh: Mesh) => {
      const vertices = mesh.geometry.getAttribute('position')
      return new Set(Array.from({ length: vertices.count }, (_, i) => Math.round(vertices.getZ(i) * 10000))).size
    }
    expect(countDepthPlanes(sleeve)).toBeGreaterThan(22)
    expect(countDepthPlanes(sandal)).toBeGreaterThan(9)
    const headNormals = head.geometry.getAttribute('normal')
    const hasRoundedCheek = Array.from({ length: headNormals.count }, (_, i) => i)
      .some(i => Math.abs(headNormals.getX(i)) > .1 && headNormals.getZ(i) > .5)
    expect(hasRoundedCheek).toBe(true)
    expect(head.material).toBe(sleeve.material)
    const litMaterial = head.material as MeshStandardMaterial
    expect(litMaterial.isMeshStandardMaterial).toBe(true)
    expect(litMaterial.flatShading).toBe(false)
    expect(litMaterial.map?.magFilter).toBe(LinearFilter)
    expect(litMaterial.bumpMap?.minFilter).toBe(LinearMipmapLinearFilter)
    expect(litMaterial.bumpScale).toBeGreaterThan(0)
    expect(litMaterial.roughness).toBeGreaterThan(.85)
    avatar.dispose()
  })

  it('shares GPU material detail across avatars and releases it only after the last avatar', () => {
    const a = createWorldAvatar(bibleAvatarPresets[0])
    const b = createWorldAvatar(bibleAvatarPresets[1])
    const material = (a.root.getObjectByName('avatar-torso') as Mesh).material as MeshStandardMaterial
    const other = (b.root.getObjectByName('avatar-head-sculpt') as Mesh).material
    const disposed: string[] = []
    material.addEventListener('dispose', () => disposed.push('material'))
    material.map!.addEventListener('dispose', () => disposed.push('color'))
    material.bumpMap!.addEventListener('dispose', () => disposed.push('bump'))
    expect(material).toBe(other)
    a.dispose()
    a.dispose()
    expect(disposed).toHaveLength(0)
    b.dispose()
    expect(disposed.sort()).toEqual(['bump', 'color', 'material'])
  })

  it('renders a braided silhouette with the actual gathered sleeves and two hands in the prayer pose', () => {
    const avatar = createWorldAvatar(bibleAvatarPresets.find(item => item.id === 'mary')!)
    const head = avatar.root.getObjectByName('avatar-head-sculpt') as Mesh
    const bounds = new Box3().setFromBufferAttribute(head.geometry.getAttribute('position'))
    expect(bounds.min.y).toBeLessThan(-.25)
    const frame = { heading: .21, speed: 0, time: 1, delta: 1 / 60, reducedMotion: true }
    avatar.update({ ...frame, pose: 'pray' })
    const hands = avatar.root.getObjectByName('avatar-clasped-hands')!
    expect(hands.visible).toBe(true)
    expect(avatar.root.getObjectByName('avatar-arm-right')!.visible).toBe(false)
    expect(avatar.root.getObjectByName('avatar-loaded-forearm-right')!.visible).toBe(true)
    const ankles = ['avatar-foot-left', 'avatar-foot-right'].map(name => avatar.root.getObjectByName(name)!)
    ankles.forEach(ankle => expect(ankle.getWorldPosition(new Vector3()).y).toBeLessThan(.12))
    avatar.update(frame)
    expect(hands.visible).toBe(false)
    expect(avatar.root.getObjectByName('avatar-arm-right')!.visible).toBe(true)
    avatar.dispose()
  })

  it('rests on a bench with feet forward on the floor and stands again without changing its root', () => {
    const avatar = createWorldAvatar(bibleAvatarPresets[0])
    const rig = avatar.root.getObjectByName('avatar-rig')!
    const foot = avatar.root.getObjectByName('avatar-foot-left')!
    const arm = avatar.root.getObjectByName('avatar-arm-left')!
    const frame = { heading: 0, speed: 3, time: 1, delta: 1 / 60, reducedMotion: true }
    avatar.update({ ...frame, pose: 'sit', seatY: .48 })
    expect(rig.position.y).toBeCloseTo(-.135)
    expect(arm.rotation.x).toBeLessThan(-.5)
    expect(foot.getWorldPosition(new Vector3()).y).toBeCloseTo(.074)
    expect(foot.getWorldPosition(new Vector3()).z).toBeGreaterThan(.19)
    avatar.update({ ...frame, pose: 'pray' })
    expect(rig.position.y).toBeLessThan(-.27)
    expect(foot.getWorldPosition(new Vector3()).y).toBeGreaterThan(.065)
    avatar.update({ ...frame, speed: 0 })
    expect(rig.position.y).toBeCloseTo(0)
    expect(arm.rotation.x).toBeCloseTo(0)
    expect(avatar.root.position.length()).toBe(0)
    avatar.dispose()
  })

  it('keeps the cross flat on the anatomical left shoulder with a horizontal crossbar and a trailing shaft', () => {
    const avatar = createWorldAvatar(bibleAvatarPresets[3])
    const cross = createGolgothaCrossAsset('carried')
    const upright = createGolgothaCrossAsset()
    const bounds = new Box3().setFromObject(cross.root), summitBounds = new Box3().setFromObject(upright.root)
    expect(bounds.min.y).toBeCloseTo(GOLGOTHA_CARRIED_CROSS_BOTTOM)
    expect(bounds.max.y - bounds.min.y).toBeCloseTo(GOLGOTHA_CARRIED_CROSS_HEIGHT)
    expect(bounds.max.x - bounds.min.x).toBeCloseTo(GOLGOTHA_CARRIED_CROSS_WIDTH)
    expect(summitBounds.min.y).toBeCloseTo(GOLGOTHA_CROSS_BOTTOM)
    expect(summitBounds.max.y - summitBounds.min.y).toBeCloseTo(GOLGOTHA_CROSS_HEIGHT)
    upright.dispose()
    expect(cross.root.children).toHaveLength(1)
    const timber = (cross.root.children[0] as Mesh).material as MeshStandardMaterial
    expect(timber.roughness).toBeGreaterThan(.8)
    expect(timber.map?.magFilter).toBe(LinearFilter)
    expect(timber.map?.minFilter).toBe(LinearMipmapLinearFilter)
    avatar.crossAnchor.add(cross.root)
    const standingArm = avatar.root.getObjectByName('avatar-arm-right')!
    const foot = avatar.root.getObjectByName('avatar-foot-left')!
    const footHeights: number[] = []
    const anchorAngles: number[] = []
    for (let i = 0; i < 60; i++) {
      avatar.update({ heading: 0, speed: 2.1, time: i / 60, delta: 1 / 60, reducedMotion: false, pose: 'carry' })
      expect(avatar.crossAnchor.visible).toBe(true)
      expect(standingArm.visible).toBe(false)
      const left = avatar.root.getObjectByName('avatar-loaded-shoulder-left')!
      const shoulder = left.getWorldPosition(new Vector3())
      const anchor = avatar.crossAnchor.getWorldPosition(new Vector3())
      expect(avatar.root.worldToLocal(anchor.clone()).x).toBeGreaterThan(.25)
      expect(anchor.distanceTo(shoulder)).toBeLessThan(.16)
      const grip = avatar.root.getObjectByName('avatar-wood-grip-left')!
      const position = avatar.crossAnchor.worldToLocal(grip.getWorldPosition(new Vector3()))
      expect(Math.hypot(position.x, position.z)).toBeCloseTo(.106, 2)
      expect(position.y).toBeCloseTo(.258, 2)
      const balance = avatar.root.getObjectByName('avatar-balance-hand-right')!
      expect(avatar.root.worldToLocal(balance.getWorldPosition(new Vector3())).x).toBeLessThan(0)
      const tail = avatar.root.worldToLocal(avatar.crossAnchor.localToWorld(new Vector3(0, GOLGOTHA_CARRIED_CROSS_BOTTOM, 0)))
      const farEnd = avatar.root.worldToLocal(avatar.crossAnchor.localToWorld(new Vector3(0, GOLGOTHA_CARRIED_CROSS_BOTTOM + GOLGOTHA_CARRIED_CROSS_HEIGHT, 0)))
      expect(tail.z).toBeLessThan(-1.38)
      expect(tail.y).toBeGreaterThan(.025)
      expect(farEnd.z - tail.z).toBeGreaterThan(3.05)
      expect(Math.abs(farEnd.x - tail.x)).toBeLessThan(.28)
      expect((farEnd.y - tail.y) / GOLGOTHA_CARRIED_CROSS_HEIGHT).toBeGreaterThan(.16)
      expect((farEnd.y - tail.y) / GOLGOTHA_CARRIED_CROSS_HEIGHT).toBeLessThan(.29)
      const width = GOLGOTHA_CARRIED_CROSS_WIDTH / 2
      const edgeA = avatar.root.worldToLocal(avatar.crossAnchor.localToWorld(new Vector3(-width, 0, 0)))
      const edgeB = avatar.root.worldToLocal(avatar.crossAnchor.localToWorld(new Vector3(width, 0, 0)))
      expect(Math.abs(edgeB.y - edgeA.y)).toBeLessThan(.001)
      expect(edgeB.x - edgeA.x).toBeGreaterThan(GOLGOTHA_CARRIED_CROSS_WIDTH * .99)
      const faceNormal = avatar.root.worldToLocal(avatar.crossAnchor.localToWorld(new Vector3(0, 0, 1)))
        .sub(avatar.root.worldToLocal(anchor.clone()))
      expect(Math.abs(faceNormal.y)).toBeGreaterThan(.95)
      footHeights.push(foot.getWorldPosition(new Vector3()).y)
      anchorAngles.push(avatar.crossAnchor.rotation.x)
    }
    expect(Math.max(...footHeights)).toBeGreaterThan(.15)
    expect(Math.max(...anchorAngles) - Math.min(...anchorAngles)).toBeGreaterThan(.04)
    const rear = new PerspectiveCamera(55, 1, .1, 50)
    rear.position.set(0, 1.12, -5)
    rear.lookAt(0, 1.12, 0)
    rear.updateMatrixWorld(true)
    expect(avatar.crossAnchor.getWorldPosition(new Vector3()).project(rear).x).toBeLessThan(-.07)
    avatar.update({ heading: 0, speed: 0, time: 2, delta: 1 / 60, reducedMotion: true })
    expect(avatar.crossAnchor.visible).toBe(false)
    expect(standingArm.visible).toBe(true)
    expect(cross.root.parent).toBe(avatar.crossAnchor)
    cross.dispose()
    expect(avatar.crossAnchor.children).toHaveLength(0)
    avatar.dispose()
  })
})
