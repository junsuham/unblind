import { describe, expect, it, vi } from 'vitest'
import {
  getProfileReferenceYear,
  getReferenceAge,
  isEligibleReferenceAge,
  isOccupation,
} from '../src/lib/profile'

describe('profile reference year (Asia/Seoul)', () => {
  it('rolls over at 2027-01-01 00:00:00 KST, not at UTC midnight', () => {
    expect(getProfileReferenceYear(new Date('2026-12-31T14:59:59Z'))).toBe(2026)
    expect(getProfileReferenceYear(new Date('2026-12-31T15:00:00Z'))).toBe(2027)
  })

  it('admits adults 20 and older with no 59 upper limit until 23:59:59 KST on December 31', () => {
    const referenceYear = getProfileReferenceYear(new Date('2026-12-31T14:59:59Z'))

    expect(referenceYear).toBe(2026)
    // 2007년생은 2026년 기준 19세라 아직 가입할 수 없다.
    expect(getReferenceAge('2007-01-01', referenceYear)).toBe(19)
    expect(isEligibleReferenceAge(getReferenceAge('2007-01-01', referenceYear))).toBe(false)
    expect(getReferenceAge('2006-12-31', referenceYear)).toBe(20)
    expect(isEligibleReferenceAge(getReferenceAge('2006-12-31', referenceYear))).toBe(true)
    // 상한 59세는 해제됐다. 60세도 성인으로 가입할 수 있다.
    expect(getReferenceAge('1967-01-01', referenceYear)).toBe(59)
    expect(isEligibleReferenceAge(getReferenceAge('1967-01-01', referenceYear))).toBe(true)
    expect(getReferenceAge('1966-12-31', referenceYear)).toBe(60)
    expect(isEligibleReferenceAge(getReferenceAge('1966-12-31', referenceYear))).toBe(true)
    expect(isEligibleReferenceAge(getReferenceAge('1957-03-15', referenceYear))).toBe(true)
    expect(isEligibleReferenceAge(100)).toBe(true)
  })

  it('opens 2007년생 from 2027-01-01 00:00:00 KST and keeps 60+ eligible', () => {
    const referenceYear = getProfileReferenceYear(new Date('2026-12-31T15:00:00Z'))

    expect(referenceYear).toBe(2027)
    expect(getReferenceAge('2007-01-01', referenceYear)).toBe(20)
    expect(isEligibleReferenceAge(getReferenceAge('2007-01-01', referenceYear))).toBe(true)
    expect(getReferenceAge('2008-01-01', referenceYear)).toBe(19)
    expect(isEligibleReferenceAge(getReferenceAge('2008-01-01', referenceYear))).toBe(false)
    expect(getReferenceAge('1967-01-01', referenceYear)).toBe(60)
    expect(isEligibleReferenceAge(getReferenceAge('1967-01-01', referenceYear))).toBe(true)
  })

  it('defaults both helpers to the current KST reference year', () => {
    vi.useFakeTimers()

    try {
      vi.setSystemTime(new Date('2026-12-31T14:59:59Z'))
      expect(getProfileReferenceYear()).toBe(2026)
      expect(getReferenceAge('2007-01-01')).toBe(19)
      expect(getReferenceAge('2006-12-31')).toBe(20)

      vi.setSystemTime(new Date('2026-12-31T15:00:00Z'))
      expect(getProfileReferenceYear()).toBe(2027)
      expect(getReferenceAge('2007-01-01')).toBe(20)
      expect(getReferenceAge('2008-01-01')).toBe(19)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('adult-only signup profile validation', () => {
  it('accepts 20 or older, including ages above the removed 59 upper limit', () => {
    expect(getReferenceAge('1967-01-01', 2026)).toBe(59)
    expect(getReferenceAge('1966-12-31', 2026)).toBe(60)
    expect(getReferenceAge('2006-12-31', 2026)).toBe(20)
    expect(isEligibleReferenceAge(getReferenceAge('1967-01-01', 2026))).toBe(true)
    expect(isEligibleReferenceAge(getReferenceAge('1966-12-31', 2026))).toBe(true)
    expect(isEligibleReferenceAge(getReferenceAge('2006-12-31', 2026))).toBe(true)
  })

  it('rejects invalid dates, 19 and younger, and values past the DB sanity limit', () => {
    expect(getReferenceAge('2000-02-30', 2026)).toBeNull()
    expect(getReferenceAge('not-a-date', 2026)).toBeNull()
    expect(isEligibleReferenceAge(getReferenceAge('2007-01-01', 2026))).toBe(false)
    expect(isEligibleReferenceAge(19)).toBe(false)
    expect(isEligibleReferenceAge(0)).toBe(false)
    expect(isEligibleReferenceAge(-1)).toBe(false)
    expect(isEligibleReferenceAge(null)).toBe(false)
    expect(isEligibleReferenceAge(130)).toBe(true)
    expect(isEligibleReferenceAge(131)).toBe(false)
  })

  it('accepts only the supported current-status values', () => {
    expect(isOccupation('worker')).toBe(true)
    expect(isOccupation('student')).toBe(true)
    expect(isOccupation('other')).toBe(true)
    expect(isOccupation('unemployed')).toBe(false)
  })
})
