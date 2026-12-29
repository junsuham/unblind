import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getOptionalBetaUser } from '@/lib/betaAuth'
import { BIBLE_WORLD_NAME, parseBibleWorldCharacter } from '@/lib/bibleWorld'
import { GolgothaJourney } from './GolgothaJourney'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: `골고다 | ${BIBLE_WORLD_NAME}`,
  description: '십자가를 지고 성문부터 골고다 언덕까지 천천히 걸으며 묵상하는 길입니다.',
}

export default async function GolgothaPage({ searchParams }: { searchParams: Promise<{ character?: string | string[] }> }) {
  // Guests may walk the trail; the whole trail is client-side.
  await getOptionalBetaUser()
  const selected = parseBibleWorldCharacter((await searchParams).character)
  if (!selected) redirect('/pray')
  return <GolgothaJourney key={selected} character={selected} />
}
