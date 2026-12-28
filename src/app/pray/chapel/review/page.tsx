import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { PrayerRoomArtReview } from '../../PrayerRoomScene'

export const metadata: Metadata = {
  title: '교회 디자인 검토 | 바이블 월드',
  robots: { index: false, follow: false },
}

export default async function ChapelDesignReviewPage({ searchParams }: { searchParams: Promise<{ style?: string | string[] }> }) {
  if (process.env.NODE_ENV !== 'development') notFound()
  const art = (await searchParams).style === 'baseline' ? 'baseline' : 'review'
  return <PrayerRoomArtReview key={art} art={art} />
}
