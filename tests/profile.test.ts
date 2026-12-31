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

  it('keeps the 2026 birth-year boundary until 23:59:59 KST on December 31', () => {
    const referenceYear = getProfileReferenceYear(new Date('2026-12-31T14:59:59Z'))

    expect(referenceYear).toBe(2026)
    // 2007년생은 2026년 기준 19세라 아직 가입할 수 없고, 1967년생은 59세로 마지막 해다.
    expect(getReferenceAge('2007-01-01', referenceYear)).toBe(19)
    expect(isEligibleReferenceAge(getReferenceAge('2007-01-01', referenceYear))).toBe(false)
    expect(getReferenceAge('2006-12-31', referenceYear)).toBe(20)
    expect(isEligibleReferenceAge(getReferenceAge('2006-12-31', referenceYear))).toBe(true)
    expect(getReferenceAge('1967-01-01', referenceYear)).toBe(59)
    expect(isEligibleReferenceAge(getReferenceAge('1967-01-01', referenceYear))).toBe(true)
    expect(getReferenceAge('1966-12-31', referenceYear)).toBe(60)
    expect(isEligibleReferenceAge(getReferenceAge('1966-12-31', referenceYear))).toBe(false)
  })

  it('opens 2007년생 and closes 1967년생 from 2027-01-01 00:00:00 KST', () => {
    const referenceYear = getProfileReferenceYear(new Date('2026-12-31T15:00:00Z'))

    expect(referenceYear).toBe(2027)
    expect(getReferenceAge('2007-01-01', referenceYear)).toBe(20)
    expect(isEligibleReferenceAge(getReferenceAge('2007-01-01', referenceYear))).toBe(true)
    expect(getReferenceAge('2008-01-01', referenceYear)).toBe(19)
    expect(isEligibleReferenceAge(getReferenceAge('2008-01-01', referenceYear))).toBe(false)
    expect(getReferenceAge('1968-01-01', referenceYear)).toBe(59)
    expect(isEligibleReferenceAge(getReferenceAge('1968-01-01', referenceYear))).toBe(true)
    expect(getReferenceAge('1967-01-01', referenceYear)).toBe(60)
    expect(isEligibleReferenceAge(getReferenceAge('1967-01-01', referenceYear))).toBe(false)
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

describe('first signup profile validation', () => {
  it('accepts the full eligible 2026 birth-year boundary', () => {
    expect(getReferenceAge('1967-01-01', 2026)).toBe(59)
    expect(getReferenceAge('2006-12-31', 2026)).toBe(20)
    expect(isEligibleReferenceAge(getReferenceAge('1967-01-01', 2026))).toBe(true)
    expect(isEligibleReferenceAge(getReferenceAge('2006-12-31', 2026))).toBe(true)
  })

  it('rejects invalid dates and ages outside the signup range', () => {
    expect(getReferenceAge('2000-02-30', 2026)).toBeNull()
    expect(getReferenceAge('not-a-date', 2026)).toBeNull()
    expect(isEligibleReferenceAge(getReferenceAge('1966-12-31', 2026))).toBe(false)
    expect(isEligibleReferenceAge(getReferenceAge('2007-01-01', 2026))).toBe(false)
  })

  it('accepts only the supported current-status values', () => {
    expect(isOccupation('worker')).toBe(true)
    expect(isOccupation('student')).toBe(true)
    expect(isOccupation('other')).toBe(true)
    expect(isOccupation('unemployed')).toBe(false)
  })
})
