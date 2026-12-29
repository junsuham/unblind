import type { Metadata } from 'next'
import Link from 'next/link'
import {
  BIBLE_WORLD_HERO_IMAGE_PATH,
  BIBLE_WORLD_OG_IMAGE_ALT,
  BIBLE_WORLD_OG_IMAGE_HEIGHT,
  BIBLE_WORLD_OG_IMAGE_URL,
  BIBLE_WORLD_OG_IMAGE_WIDTH,
  BIBLE_WORLD_OG_TITLE,
  BIBLE_WORLD_SHARE_DESCRIPTION,
  BIBLE_WORLD_SHARE_URL,
} from '@/lib/bibleWorldShare'
import { BIBLE_WORLD_PRAY_PATH } from '@/lib/missionRoomReturn'
import { BibleWorldShareActions } from './BibleWorldShareActions'
import styles from './bible-world.module.css'

const shareUrl = BIBLE_WORLD_SHARE_URL

export const metadata: Metadata = {
  title: '바이블 월드 — 눈으로 직접 경험하는 성경 | UNBLIND',
  description: BIBLE_WORLD_SHARE_DESCRIPTION,
  alternates: { canonical: shareUrl },
  openGraph: {
    type: 'website',
    locale: 'ko_KR',
    siteName: 'UNBLIND',
    url: shareUrl,
    title: BIBLE_WORLD_OG_TITLE,
    description: BIBLE_WORLD_SHARE_DESCRIPTION,
    images: [
      {
        url: BIBLE_WORLD_OG_IMAGE_URL,
        width: BIBLE_WORLD_OG_IMAGE_WIDTH,
        height: BIBLE_WORLD_OG_IMAGE_HEIGHT,
        alt: BIBLE_WORLD_OG_IMAGE_ALT,
        type: 'image/jpeg',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: BIBLE_WORLD_OG_TITLE,
    description: BIBLE_WORLD_SHARE_DESCRIPTION,
    images: [BIBLE_WORLD_OG_IMAGE_URL],
  },
}

function ArrowRightIcon() {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12h14m-7 7 7-7-7-7" />
    </svg>
  )
}

export default function BibleWorldSharePage() {
  return (
    <main className={styles.page} data-bible-world-share>
      <div className={styles.backdrop} aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={BIBLE_WORLD_HERO_IMAGE_PATH}
          width={1200}
          height={675}
          alt=""
          fetchPriority="high"
          decoding="async"
          data-bible-world-hero
        />
      </div>
      <div className={styles.scrim} aria-hidden="true" />

      <header className={styles.topBar}>
        <p className={styles.brand}>UNBLIND</p>
      </header>

      <BibleWorldShareActions />

      <section className={styles.hero} aria-labelledby="bible-world-share-title">
        <p className={styles.eyebrow}>바이블 월드</p>
        <h1 id="bible-world-share-title" className={styles.headline}>
          눈으로 직접 경험하는 성경
        </h1>
        <Link href={BIBLE_WORLD_PRAY_PATH} className={styles.cta} prefetch={false}>
          바이블 월드 들어가기
          <ArrowRightIcon />
        </Link>
        <p className={styles.hint}>로그인 없이 바로 입장</p>
      </section>
    </main>
  )
}
