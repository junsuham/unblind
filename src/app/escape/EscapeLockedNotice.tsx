import Link from 'next/link'
import type { EscapeTheme } from '@/lib/bibleEscape'
import styles from './escape.module.css'

/** 자물쇠 픽토그램 — 로비 잠금 카드와 직접 진입 차단 화면이 함께 쓴다. */
export function LockGlyph({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="4.5" y="10.5" width="15" height="10" rx="3" />
      <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
      <circle cx="12" cy="15.5" r="1.25" fill="currentColor" stroke="none" />
    </svg>
  )
}

/**
 * 오픈 전(잠긴) 테마에 직접 접근했을 때 보여 주는 안내 화면.
 * `/escape/[theme]` 라우트 가드와 EscapeRoom의 클라이언트 가드가 함께 쓴다.
 * 방·단서·퍼즐은 전혀 렌더하지 않고 테마 목록으로 돌려보낸다.
 */
export default function EscapeLockedNotice({ theme }: { theme: EscapeTheme }) {
  return (
    <div className={styles.stack} data-escape-locked={theme.id}>
      <section className={`${styles.card} ${styles.lockedNotice}`} aria-labelledby="escape-locked-title">
        <span className={styles.lockedNoticeIcon} aria-hidden="true">
          <LockGlyph className={styles.lockedNoticeGlyph} />
        </span>
        <p className={styles.eyebrow}>COMING SOON</p>
        <h2 id="escape-locked-title" className={styles.lockedNoticeTitle}>
          {theme.title}
        </h2>
        <p className={styles.lockedNoticeSubtitle}>{theme.subtitle}</p>
        <p className={styles.lockedNoticeCopy}>
          이 테마는 지금 준비 중이에요.
          <br />
          문이 열리면 로비에서 바로 시작할 수 있어요.
        </p>
        <p className={styles.lockedNoticeMeta}>
          🚪 {theme.rooms.length}개 방 · ⏱ {theme.estimatedMinutes} · 난이도 {theme.difficulty}
        </p>
        <Link href="/escape" className={styles.primaryButton}>
          테마 목록으로 돌아가기
        </Link>
      </section>
    </div>
  )
}
