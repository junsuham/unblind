import type { Metadata } from 'next'
import { normalizeRoomCode } from '@/lib/bibleRacing/protocol'
import RaceController from '../RaceController'

export const metadata: Metadata = {title:'바이블레이싱 핸들 | 언블라인드'}

export default async function RaceJoinPage({searchParams}: {searchParams: Promise<{code?: string | string[]}>}) {
  const {code} = await searchParams
  return <RaceController initialCode={typeof code === 'string' ? normalizeRoomCode(code) : ''} />
}
