import type { Metadata } from 'next'
import { requireBetaUser } from '@/lib/betaAuth'
import { BIBLE_WORLD_NAME, parseBibleWorldCharacter } from '@/lib/bibleWorld'
import { BIBLE_WORLD_PRAY_PATH } from '@/lib/missionRoomReturn'
import { generateBiblicalNickname } from '@/lib/profile'
import { worldViewer } from '@/lib/worldViewer'
import { BibleWorldCharacterPicker } from './BibleWorldCharacterPicker'
import { UnblindWorld } from './UnblindWorld'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: `${BIBLE_WORLD_NAME} | 언블라인드`,
  description: '바이블 월드에서 3D 마을을 걷고, 교회와 골고다를 만나보세요.',
}

export default async function UnblindWorldPage({ searchParams }: { searchParams: Promise<{ from?: string | string[]; character?: string | string[] }> }) {
  // Guests who came from /bible-world return straight here after signing in.
  const { user, profile } = await requireBetaUser(BIBLE_WORLD_PRAY_PATH)
  const { from, character } = await searchParams
  const selected = parseBibleWorldCharacter(character)
  if (!selected) return <BibleWorldCharacterPicker />
  const arrival = from === 'chapel' ? 'chapel' : from === 'tomb' ? 'tomb' : 'village'
  const viewer = worldViewer(user.id)
  return <UnblindWorld key={`${viewer}:${selected}:${arrival}`} viewer={viewer} arrival={arrival} character={selected} characterName={profile.nickname || generateBiblicalNickname(user.id)} />
}
