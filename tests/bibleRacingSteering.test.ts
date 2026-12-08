import { describe, expect, it } from 'vitest'
import { normalizeSteer, screenRoll, smoothRoll } from '@/lib/bibleRacing/steering'

describe('바이블레이싱 기울기 입력', () => {
  it('세로/가로 및 180도 회전의 화면 가로축으로 변환한다', () => {
    expect(screenRoll(0,20,0)).toBeCloseTo(20)
    expect(screenRoll(0,20,180)).toBeCloseTo(-20)
    expect(screenRoll(20,0,90)).toBeCloseTo(20)
    expect(screenRoll(-20,0,270)).toBeCloseTo(20)
    expect(screenRoll(0,0,-90)).toBeCloseTo(0)
  })
  it('중앙값과 데드존을 빼고 감도·반전·최대 입력을 적용한다', () => {
    expect(normalizeSteer(28,25,1)).toBe(0)
    expect(normalizeSteer(40,25,1)).toBeCloseTo(0.444)
    expect(normalizeSteer(40,25,1,true)).toBeCloseTo(-0.444)
    expect(normalizeSteer(-75,0,1.6)).toBe(-1)
    expect(normalizeSteer(75,0,1.6)).toBe(1)
  })
  it('저역통과 필터가 한 번의 입력 변화와 가변 샘플 간격을 완화한다', () => {
    expect(smoothRoll(null,22,0)).toBe(22)
    expect(smoothRoll(0,20,16)).toBeGreaterThan(0)
    expect(smoothRoll(0,20,16)).toBeLessThan(5)
    expect(smoothRoll(0,20,90)).toBeCloseTo(12.642,2)
  })
})
