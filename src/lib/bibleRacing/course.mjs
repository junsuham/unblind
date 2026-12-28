// Transport coordinates: s advances down the course, x is the center-relative
// lateral offset, y is survey elevation; Three.js plots z = -s.
const length = 540
const clampCourse = (/** @type {number} */ s) => Math.min(length, Math.max(0, s))

export const RACE_MULTIPLIERS = Object.freeze(/** @type {const} */ ([1, 2, 3]))
export const RACE_MAPS = Object.freeze([
  Object.freeze({ id: 'ararat', title: '아라랏 산', description: '노아의 방주가 머문 높은 산과 눈 덮인 봉우리' }),
  Object.freeze({ id: 'sinai', title: '시내산', description: '모세가 올랐던 황금빛 바위산과 사막 능선' }),
  Object.freeze({ id: 'red-sea', title: '홍해 길', description: '갈라진 바다 사이로 드러난 모래 길' }),
  Object.freeze({ id: 'galilee', title: '갈릴리 호숫가', description: '푸른 언덕과 잔잔한 갈릴리 호수' }),
])

export const COURSE = Object.freeze({
  id: 'ridge-01',
  length,
  checkpoints: Object.freeze([118, 246, 382, 486]),
  obstacles: Object.freeze([
    { s: 52, x: -4.5, radius: 1.1 }, { s: 75, x: 6.6, radius: 1.2 },
    { s: 99, x: -7.8, radius: 1.2 }, { s: 140, x: 4.4, radius: 1.1 },
    { s: 170, x: -5.1, radius: 1.15 }, { s: 193, x: 0, radius: 1.1 },
    { s: 222, x: 8.0, radius: 1.25 }, { s: 270, x: 4.9, radius: 1.15 },
    { s: 292, x: -6.5, radius: 1.25 }, { s: 327, x: 1.1, radius: 1.05 },
    { s: 358, x: 8.3, radius: 1.1 }, { s: 406, x: -3.5, radius: 1.15 },
    { s: 422, x: 6.0, radius: 1.2 }, { s: 463, x: 0, radius: 1.1 },
    { s: 509, x: -7.6, radius: 1.2 },
  ].map((entry) => Object.freeze(entry))),
  boosts: Object.freeze([
    { s: 93, x: 5.5, width: 3.8, length: 8 },
    { s: 218, x: -6.1, width: 4.4, length: 8 },
    { s: 357, x: -5.6, width: 4.1, length: 8 },
    { s: 452, x: 5.6, width: 4.2, length: 8 },
  ].map((entry) => Object.freeze(entry))),
  jumps: Object.freeze([
    { s: 154, x: -5.5, width: 4.2, length: 6 },
    { s: 311, x: 5.8, width: 4, length: 7 },
  ].map((entry) => Object.freeze(entry))),
  // Blessing orbs: three rows of four floating orbs per 540 m section. They are
  // placed between obstacles and gates so every lane can reach at least one.
  items: Object.freeze([
    { s: 112, x: -4.8 }, { s: 112, x: -1.6 }, { s: 112, x: 1.6 }, { s: 112, x: 4.8 },
    { s: 236, x: -4.8 }, { s: 236, x: -1.6 }, { s: 236, x: 1.6 }, { s: 236, x: 4.8 },
    { s: 342, x: -4.8 }, { s: 342, x: -1.6 }, { s: 342, x: 1.6 }, { s: 342, x: 4.8 },
  ].map((entry) => Object.freeze(entry))),
})

function center(s) {
  return 8.8 * Math.sin(s / 46) + 5.2 * Math.sin(s / 70)
}

// Positive means the centerline bends to the right. This is the signed
// horizontal curvature of the shared centerline, in inverse game meters.
function curve(s) {
  const slope = 8.8 / 46 * Math.cos(s / 46) + 5.2 / 70 * Math.cos(s / 70)
  const bend = -8.8 / (46 * 46) * Math.sin(s / 46) - 5.2 / (70 * 70) * Math.sin(s / 70)
  return bend / Math.pow(1 + slope * slope, 1.5)
}

function halfWidth(s) {
  return 12 + 1.7 * Math.sin(s / 33) + .4 * Math.sin(s / 14)
}

function ground(s) {
  return 62 - .1093 * s + 1.6 * Math.sin(s / 34) + .7 * Math.sin(s / 16)
}

// Keep the original exports and default behavior for the 540 m route.
export const centerAt = (/** @type {number} */ distance) => center(clampCourse(distance))
export const curveAt = (/** @type {number} */ distance) => curve(clampCourse(distance))
export const halfWidthAt = (/** @type {number} */ distance) => halfWidth(clampCourse(distance))
export const groundAt = (/** @type {number} */ distance) => ground(clampCourse(distance))

// Continue the same smooth grade and turns at full scale, at the current speed.
// Obstacles/items retain their dimensions; the second section mirrors their
// offsets for variety without affecting the original first section.
/** @template {{s:number,x:number}} T @param {readonly T[]} features @param {number} sections */
function extendFeatures(features, sections) {
  return Object.freeze(Array.from({ length: sections }, (_, section) => features.map((feature) => Object.freeze({
    ...feature,
    s: feature.s + section * length,
    x: section % 2 === 0 ? feature.x : -feature.x,
  }))).flat())
}

/** @param {1|2|3} multiplier */
function buildCourse(multiplier) {
  if (multiplier === 1) return Object.freeze({ ...COURSE, centerAt, curveAt, halfWidthAt, groundAt })
  const courseLength = length * multiplier
  const clamp = (/** @type {number} */ distance) => Math.min(courseLength, Math.max(0, distance))
  return Object.freeze({
    id: `ridge-${multiplier}x`,
    length: courseLength,
    checkpoints: Object.freeze(Array.from({ length: multiplier }, (_, segment) => COURSE.checkpoints.map((s) => s + length * segment)).flat()),
    obstacles: extendFeatures(COURSE.obstacles, multiplier),
    boosts: extendFeatures(COURSE.boosts, multiplier),
    jumps: extendFeatures(COURSE.jumps, multiplier),
    items: extendFeatures(COURSE.items, multiplier),
    centerAt: (/** @type {number} */ distance) => center(clamp(distance)),
    curveAt: (/** @type {number} */ distance) => curve(clamp(distance)),
    halfWidthAt: (/** @type {number} */ distance) => halfWidth(clamp(distance)),
    groundAt: (/** @type {number} */ distance) => ground(clamp(distance)),
  })
}

const courseByMultiplier = RACE_MULTIPLIERS.map(buildCourse)

/** @param {1|2|3} [multiplier] */
export function getCourse(multiplier = 1) {
  return courseByMultiplier[multiplier - 1] ?? courseByMultiplier[0]
}
