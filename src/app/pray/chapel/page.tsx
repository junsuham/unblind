import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { requireBetaUser } from '@/lib/betaAuth'
import { parseBibleWorldCharacter } from '@/lib/bibleWorld'
import { generateBiblicalNickname } from '@/lib/profile'
import { worldViewer } from '@/lib/worldViewer'
import { PrayerRoomScene } from '../PrayerRoomScene'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: '회당 | 바이블 월드',
  description: '1세기 회당 내부를 걸으며 돌벤치에 앉아 기도하고, 올리브유 등잔과 에벤에셀 기념돌을 남길 수 있는 3D 공간입니다.',
}

export default async function PrayerChapelPage({ searchParams }: { searchParams: Promise<{ art?: string | string[]; character?: string | string[] }> }) {
  const { user, profile } = await requireBetaUser()
  const params = await searchParams
  const selected = parseBibleWorldCharacter(params.character)
  if (!selected) redirect('/pray')
  const choice = process.env.NODE_ENV === 'development' ? params.art : undefined
  const art = choice === 'review' || choice === 'baseline' ? choice : 'live'
  const viewer = worldViewer(user.id)
  return <PrayerRoomScene key={`${viewer}:${selected}:${art}`} viewer={viewer} art={art} character={selected} characterName={profile.nickname || generateBiblicalNickname(user.id)} />
}
