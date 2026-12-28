import { Bone, Group, Matrix4, Quaternion, Vector3, type Object3D } from 'three'

export type TimberContact = { bottom: number; floor: (x: number, z: number) => number }

// Fit the bottom rear edge of the timber, not its centre, to the slope.
// Two short refinements account for the tail moving uphill as the pitch changes.
export function fitTimberToGround(anchor: Group, axis: Vector3, contact: TimberContact, sample: Vector3) {
  const reach = -contact.bottom
  const bearing = .143
  for (let pass = 0; pass < 2; pass++) {
    sample.copy(anchor.position).addScaledVector(axis, -reach).applyMatrix4(anchor.parent!.matrixWorld)
    const floor = contact.floor(sample.x, sample.z)
    const clearance = .015 + .10 * Math.hypot(axis.x, axis.z)
    const rise = Math.min(.87, Math.max(.15, axis.y + (sample.y - floor - clearance) / reach))
    const run = Math.sqrt(1 - rise * rise)
    axis.set(run * Math.sin(bearing), rise, run * Math.cos(bearing))
  }
}

/** Attach the timber to the real deforming left shoulder and bring the mesh's hand to it. */
export function createCarryRig(root: Group, mesh: Object3D, shoulderClearance: number) {
  const anchor = new Group()
  anchor.name = 'avatar-cross-anchor'
  anchor.visible = false
  root.add(anchor)

  function bone(label: string) {
    const result = mesh.getObjectByName(label) ?? mesh.getObjectByName(label.replace('.', ''))
    return result instanceof Bone ? result : undefined
  }

  const left = [bone('UpperArm.L'), bone('Forearm.L'), bone('Hand.L')] as const
  const right = [bone('UpperArm.R'), bone('Forearm.R'), bone('Hand.R')] as const
  const spine = bone('Spine')
  const head = bone('Head')
  const veil = bone('VeilA')
  const freeDrape = new Vector3()
  const saved = [...left, ...right, spine, head, veil].flatMap((item) => item ? [{ item, home: new Quaternion() }] : [])
  // Let the long end trail across the path. The transverse beam is always
  // horizontal, even when seen from the offset follow camera.
  const longitudinal = new Vector3(.035, .52, .86).normalize()
  const horizontal = new Vector3(longitudinal.z, 0, -longitudinal.x).normalize()
  const thickness = new Vector3().crossVectors(horizontal, longitudinal).normalize()
  const timberBasis = new Matrix4(), sample = new Vector3()
  anchor.quaternion.setFromRotationMatrix(timberBasis.makeBasis(horizontal, longitudinal, thickness))
  const shoulder = new Vector3(), elbow = new Vector3(), wrist = new Vector3()
  const target = new Vector3(), direction = new Vector3(), bendNormal = new Vector3(), plannedElbow = new Vector3()
  const ikGoal = new Vector3(), rootRotation = new Quaternion(), twist = new Quaternion()
  const before = new Vector3(), after = new Vector3(), parentRotation = new Quaternion()
  const rotation = new Quaternion(), blend = new Quaternion(), wristRotation = new Quaternion()
  const down = new Vector3(1, 0, 0), localUp = new Vector3(0, 1, 0)
  const tilt = new Vector3()

  function aim(part: Bone, start: Vector3, priorEnd: Vector3, intendedEnd: Vector3) {
    if (!part.parent) return
    before.subVectors(priorEnd, start).normalize()
    after.subVectors(intendedEnd, start).normalize()
    if (before.lengthSq() < .5 || after.lengthSq() < .5) return
    part.parent.getWorldQuaternion(parentRotation)
    rotation.setFromUnitVectors(before, after)
    blend.copy(parentRotation).invert().multiply(rotation).multiply(parentRotation)
    part.quaternion.premultiply(blend)
    part.updateWorldMatrix(true, true)
  }

  function aimArm(
    [upper, lower, palm]: readonly [Bone | undefined, Bone | undefined, Bone | undefined],
    side: 1 | -1,
  ) {
    if (!upper || !lower || !palm) return
    upper.getWorldPosition(shoulder)
    lower.getWorldPosition(elbow)
    palm.getWorldPosition(wrist)
    const a = shoulder.distanceTo(elbow), b = elbow.distanceTo(wrist)
    if (a < .03 || b < .03) return
    direction.subVectors(target, shoulder)
    const reach = Math.min(a + b - .008, Math.max(.025 + Math.abs(a - b), direction.length()))
    direction.normalize()
    if (direction.lengthSq() < .5) return
    bendNormal.set(side * .7, -.8, -.16).applyQuaternion(rootRotation)
    bendNormal.addScaledVector(direction, -bendNormal.dot(direction)).normalize()
    const mid = (a * a - b * b + reach * reach) / (2 * reach)
    plannedElbow.copy(shoulder).addScaledVector(direction, mid)
      .addScaledVector(bendNormal, Math.sqrt(Math.max(0, a * a - mid * mid)))
    ikGoal.copy(shoulder).addScaledVector(direction, reach)
    aim(upper, shoulder, elbow, plannedElbow)
    lower.getWorldPosition(elbow)
    palm.getWorldPosition(wrist)
    aim(lower, elbow, wrist, ikGoal)
    if (side > 0) {
      // The modeled fingers follow the +Y axis of Hand.L. Tip them up to cup the shaft.
      palm.getWorldQuaternion(wristRotation)
      before.copy(localUp).applyQuaternion(wristRotation)
      after.set(.17, .74, .65).applyQuaternion(rootRotation)
      rotation.setFromUnitVectors(before, after.normalize())
      lower.getWorldQuaternion(parentRotation)
      blend.copy(parentRotation).invert().multiply(rotation).multiply(parentRotation)
      palm.quaternion.premultiply(blend)
    }
  }

  return {
    anchor,
    restore() {
      for (const { item, home } of saved) item.quaternion.copy(home)
      if (veil) veil.scale.copy(freeDrape)
    },
    pose(needsBodyPose: boolean, contact?: TimberContact) {
      for (const { item, home } of saved) home.copy(item.quaternion)
      if (needsBodyPose) {
        spine?.quaternion.premultiply(twist.setFromAxisAngle(down, .27))
        head?.quaternion.premultiply(twist.setFromAxisAngle(down, .11))
      }
      root.updateWorldMatrix(true, true)
      root.getWorldQuaternion(rootRotation)
      // The sprite's cheeks and hair extend beyond the shoulders. Incline
      // the head away from the carried side in avatar space (not world space).
      if (head?.parent) {
        head.parent.getWorldQuaternion(parentRotation).invert()
        tilt.set(0, 0, 1).applyQuaternion(rootRotation).applyQuaternion(parentRotation)
        head.quaternion.premultiply(twist.setFromAxisAngle(tilt, needsBodyPose ? .37 : .27))
        head.updateWorldMatrix(false, true)
      }
      // The free end of the cloth hangs down as the character tilts.
      // Keep it beside the timber instead of rotating it through the beam.
      if (veil?.parent) {
        veil.parent.getWorldQuaternion(parentRotation).invert()
        tilt.set(0, 0, 1).applyQuaternion(rootRotation).applyQuaternion(parentRotation)
        freeDrape.copy(veil.scale)
        veil.scale.x *= .65
        veil.quaternion.premultiply(twist.setFromAxisAngle(tilt, -.34))
        veil.updateWorldMatrix(false, true)
      }
      const upper = left[0]
      if (upper) {
        upper.getWorldPosition(shoulder)
        root.worldToLocal(shoulder)
        anchor.position.set(shoulder.x + shoulderClearance, shoulder.y + .055, shoulder.z - .068)
      } else {
        anchor.position.set(.22, .98, .08)
      }
      if (contact) {
        fitTimberToGround(anchor, longitudinal, contact, sample)
        horizontal.set(longitudinal.z, 0, -longitudinal.x).normalize()
        thickness.crossVectors(horizontal, longitudinal)
        anchor.quaternion.setFromRotationMatrix(timberBasis.makeBasis(horizontal, longitudinal, thickness))
      }
      target.copy(anchor.position).addScaledVector(longitudinal, .23)
      target.x += .095
      target.y -= .037
      root.localToWorld(target)
      aimArm(left, 1)
      if (needsBodyPose) {
        target.set(-.176, .614, .23)
        root.localToWorld(target)
        aimArm(right, -1)
      }
    },
  }
}
