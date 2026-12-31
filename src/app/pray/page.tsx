import type { Metadata } from 'next'
import { getOptionalBetaUser } from '@/lib/betaAuth'
import { BIBLE_WORLD_GUEST_NAME, BIBLE_WORLD_NAME, parseBibleWorldCharacter } from '@/lib/bibleWorld'
import { sanitizeBibleWorldReturnTo } from '@/lib/bibleWorldReturn'
import { generateBiblicalNickname } from '@/lib/profile'
import { worldViewer } from '@/lib/worldViewer'
import { BibleWorldCharacterPicker } from './BibleWorldCharacterPicker'
import { UnblindWorld } from './UnblindWorld'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: `${BIBLE_WORLD_NAME} | 언블라인드`,
  description: '바이블 월드에서 3D 마을을 걷고, 교회와 골고다를 만나보세요.',
}

export default async function UnblindWorldPage({ searchParams }: { searchParams: Promise<{ from?: string | string[]; character?: string | string[]; returnTo?: string | string[] }> }) {
  // Guests walk straight in without signing in; members keep their own nickname and viewer tag.
  const session = await getOptionalBetaUser()
  const { from, character, returnTo: rawReturnTo } = await searchParams
  // Only an internal relative path is kept; members fall back to the app home (`/`).
  const returnTo = sanitizeBibleWorldReturnTo(rawReturnTo)
  const isGuest = !session
  const selected = parseBibleWorldCharacter(character)
  if (!selected) return <BibleWorldCharacterPicker isGuest={isGuest} returnTo={returnTo} />
  const arrival = from === 'chapel' ? 'chapel' : from === 'tomb' ? 'tomb' : 'village'
  const viewer = session ? worldViewer(session.user.id) : null
  const characterName = session ? (session.profile.nickname || generateBiblicalNickname(session.user.id)) : BIBLE_WORLD_GUEST_NAME
  return <UnblindWorld key={`${viewer ?? 'guest'}:${selected}:${arrival}`} viewer={viewer} arrival={arrival} character={selected} characterName={characterName} returnTo={returnTo} />
}
