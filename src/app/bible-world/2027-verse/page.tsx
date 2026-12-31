import type { Metadata } from 'next'
import { getOptionalBetaUser } from '@/lib/betaAuth'
import { BIBLE_WORLD_SHARE_URL } from '@/lib/bibleWorldShare'
import { resolveBibleWorldExitHref } from '@/lib/bibleWorldReturn'
import { VERSE_2027_PAGE_PATH } from '@/lib/verse2027'
import { Verse2027Client } from './Verse2027Client'

const pageUrl = `${BIBLE_WORLD_SHARE_URL}${VERSE_2027_PAGE_PATH}`
const title = '2027 말씀카드 뽑기 · 바이블 월드'
const description = '평안 · 지혜 · 소망 · 동행 · 사명, 다섯 기도 키워드 중 하나를 골라 2027년 나에게 주신 개역한글 말씀을 카드로 뽑아 저장하고 공유해 보세요.'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: pageUrl },
  openGraph: {
    type: 'website',
    locale: 'ko_KR',
    siteName: 'UNBLIND',
    url: pageUrl,
    title,
    description,
  },
  twitter: {
    card: 'summary_large_image',
    title,
    description,
  },
}

export const dynamic = 'force-dynamic'

export default async function Verse2027Page({ searchParams }: { searchParams: Promise<{ returnTo?: string | string[] }> }) {
  // Members who came in through 바이블 월드 go back to the app, never to the guest landing page.
  const session = await getOptionalBetaUser()
  const isGuest = !session
  const { returnTo } = await searchParams
  const returnHref = resolveBibleWorldExitHref({ isGuest, returnTo })
  return (
    <>
      <Verse2027Client isGuest={isGuest} returnHref={returnHref} />
    </>
  )
}
