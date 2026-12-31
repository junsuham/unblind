import type { Metadata } from 'next'
import Link from 'next/link'
import {
  BIBLE_WORLD_BRAND_WORDMARK_HEIGHT,
  BIBLE_WORLD_BRAND_WORDMARK_PATH,
  BIBLE_WORLD_BRAND_WORDMARK_WIDTH,
  BIBLE_WORLD_HERO_IMAGE_PATH,
  BIBLE_WORLD_HERO_PORTRAIT_IMAGE_PATH,
  BIBLE_WORLD_OG_IMAGE_ALT,
  BIBLE_WORLD_OG_IMAGE_HEIGHT,
  BIBLE_WORLD_OG_IMAGE_URL,
  BIBLE_WORLD_OG_IMAGE_WIDTH,
  BIBLE_WORLD_OG_TITLE,
  BIBLE_WORLD_SHARE_DESCRIPTION,
  BIBLE_WORLD_SHARE_URL,
} from '@/lib/bibleWorldShare'
import { BIBLE_WORLD_PRAY_PATH } from '@/lib/missionRoomReturn'
import { VERSE_2027_PAGE_PATH } from '@/lib/verse2027'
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
        <picture>
          <source
            media="(orientation: portrait), (max-width: 767px)"
            srcSet={BIBLE_WORLD_HERO_PORTRAIT_IMAGE_PATH}
            type="image/webp"
            width={756}
            height={1344}
          />
          <img
            src={BIBLE_WORLD_HERO_IMAGE_PATH}
            width={1200}
            height={675}
            alt=""
            draggable={false}
            fetchPriority="high"
            decoding="async"
            data-bible-world-hero
          />
        </picture>
      </div>
      <div className={styles.scrim} aria-hidden="true" />

      <header className={styles.topBar}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={BIBLE_WORLD_BRAND_WORDMARK_PATH}
          width={BIBLE_WORLD_BRAND_WORDMARK_WIDTH}
          height={BIBLE_WORLD_BRAND_WORDMARK_HEIGHT}
          alt="UNBLIND"
          draggable={false}
          decoding="async"
          className={styles.brandLogo}
          data-bible-world-brand
        />
      </header>

      <BibleWorldShareActions />

      <section className={styles.hero} aria-labelledby="bible-world-share-title">
        <p className={styles.eyebrow}>바이블 월드</p>
        <h1 id="bible-world-share-title" className={styles.headline}>
          눈으로 직접 경험하는 성경
        </h1>
        <Link href={BIBLE_WORLD_PRAY_PATH} className={styles.cta} prefetch={false}>
          입장하기
          <ArrowRightIcon />
        </Link>
        <p className={styles.hint}>로그인 없이 바로 입장</p>
        <Link href={VERSE_2027_PAGE_PATH} className={styles.verseLink} prefetch={false} data-bible-world-verse2027>
          <span className={styles.verseLinkMark} aria-hidden="true">
            <svg viewBox="0 0 64 48" width="22" height="17" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M32 11.5c-5-3.8-11.6-4.8-22-4.2v30.4c10.4-.6 17 .4 22 4.2 5-3.8 11.6-4.8 22-4.2V7.3c-10.4-.6-17 .4-22 4.2Z" />
              <path d="M32 11.5v30.4M32 2.4v5.6" />
            </svg>
          </span>
          <span className={styles.verseLinkCopy}>
            <small>2027</small>
            <strong>말씀카드 뽑기</strong>
          </span>
          <svg className={styles.verseLinkArrow} aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 6 6 6-6 6" /></svg>
        </Link>
      </section>
    </main>
  )
}
