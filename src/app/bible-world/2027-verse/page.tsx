import type { Metadata } from 'next'
import { BIBLE_WORLD_SHARE_URL } from '@/lib/bibleWorldShare'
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

export default function Verse2027Page() {
  return (
    <>
      <Verse2027Client />
    </>
  )
}
