import type { Metadata } from 'next'
import Link from 'next/link'
import {
  BIBLE_WORLD_HERO_IMAGE_PATH,
  BIBLE_WORLD_LAMPS_IMAGE_PATH,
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
  title: '바이블 월드 — 말 없이 쉬어 가는 1세기 회당 | UNBLIND',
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

const PREVIEW_ITEMS = [
  {
    id: '01',
    title: '예루살렘 광장 · 기도하는 예배당',
    text: '바울과 마리아 캐릭터로 3D 성경 공간을 천천히 걸어 보세요.',
  },
  {
    id: '02',
    title: '조용한 동석',
    text: '말하지 않고 같은 공간에 나란히 머무는 편한 시간을 준비했어요.',
  },
  {
    id: '03',
    title: '1세기 회당 리뉴얼 예정',
    text: '돌벤치, 모자이크 바닥, 올리브유 등잔과 말씀 두루마리로 더 깊어질 예정이에요.',
  },
] as const

function ArrowRightIcon() {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12h14m-7 7 7-7-7-7" />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="5" y="10.5" width="14" height="10" rx="2.6" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </svg>
  )
}

export default function BibleWorldSharePage() {
  return (
    <main className={styles.page} data-bible-world-share>
      <div className={styles.wrap}>
        <header className={styles.heroHeader}>
          <p className={styles.eyebrow}>
            <span className={styles.eyebrowDot} aria-hidden="true" />
            UNBLIND · 바이블 월드
          </p>
        </header>

        <figure className={styles.heroPhoto}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={BIBLE_WORLD_HERO_IMAGE_PATH}
            width={1200}
            height={675}
            alt="따뜻한 햇살이 드는 1세기 회당. 돌기둥과 모자이크 바닥 너머로 말씀 두루마리와 등잔, 조용히 앉아 쉬는 사람들이 보여요."
            fetchPriority="high"
            decoding="async"
          />
        </figure>

        <section className={styles.intro} aria-labelledby="bible-world-share-title">
          <h1 id="bible-world-share-title" className={styles.headline}>
            <span className={styles.headlineLead}>말 없이 앉아 쉬어 가는</span>
            <span className={styles.headlineMain}>1세기 회당</span>
          </h1>
          <p className={styles.subtitle}>
            채팅을 켜지 않아도, 설명하지 않아도 괜찮아요. 따뜻한 햇살 아래 잠시 머물다 가는 조용한 동석 공간이에요.
          </p>
          <Link href={BIBLE_WORLD_PRAY_PATH} className={styles.cta} prefetch={false}>
            바이블 월드 들어가기
            <ArrowRightIcon />
          </Link>
        </section>

        <section className={styles.preview} aria-labelledby="bible-world-preview-title">
          <h2 id="bible-world-preview-title" className={styles.sectionLabel}>
            바이블 월드에서 만날 것들
          </h2>
          <ul className={styles.cards}>
            {PREVIEW_ITEMS.map((item) => (
              <li key={item.id} className={styles.card}>
                <span className={styles.cardIndex} aria-hidden="true">{item.id}</span>
                <div className={styles.cardBody}>
                  <h3 className={styles.cardTitle}>{item.title}</h3>
                  <p className={styles.cardText}>{item.text}</p>
                  {item.id === '03' && (
                    <figure className={styles.previewFigure}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={BIBLE_WORLD_LAMPS_IMAGE_PATH}
                        width={960}
                        height={540}
                        alt="돌 위에 놓인 올리브유 등잔과 말씀 두루마리 바구니 등 1세기 회당 리뉴얼 시안"
                        loading="lazy"
                        decoding="async"
                      />
                      <figcaption className={styles.previewBadge}>시안 미리보기</figcaption>
                    </figure>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className={styles.shareSection} aria-label="바이블 월드 공유하기">
          <BibleWorldShareActions />
        </section>

        <footer className={styles.footer}>
          <p className={styles.reassurance}>
            <LockIcon />
            Google 로그인 후 바로 입장 · 승인된 공동체 멤버 전용
          </p>
          <p className={styles.footNote}>
            아직 승인 전이라면 운영자가 확인한 뒤 입장할 수 있어요. 바이블 월드는 언블라인드 청년 공동체가 함께하는 공간이에요.
          </p>
        </footer>
      </div>
    </main>
  )
}
