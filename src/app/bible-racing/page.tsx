import type { Metadata } from 'next'
import RaceHost from './RaceHost'

export const metadata: Metadata = {title:'바이블레이싱 | 언블라인드', description:'큰 화면과 휴대폰으로 함께 달리는 실시간 썰매 레이스'}

export default function BibleRacingPage() {
  return <RaceHost />
}
