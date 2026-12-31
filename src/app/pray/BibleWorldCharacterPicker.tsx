import Link from 'next/link'
import { BIBLE_WORLD_CHARACTERS, BIBLE_WORLD_NAME, bibleWorldCharacterHref } from '@/lib/bibleWorld'
import { bibleWorldExitLabel, resolveBibleWorldExitHref } from '@/lib/bibleWorldReturn'
import { BIBLE_WORLD_PICKER_BACKGROUND_PATH } from '@/lib/bibleWorldShare'
import { BibleWorldPresencePill } from './BibleWorldPresencePill'
import styles from './BibleWorldCharacterPicker.module.css'

function Arrow({ back = false }: { back?: boolean }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={back ? 'M19 12H5m7 7-7-7 7-7' : 'M5 12h14m-7 7 7-7-7-7'} /></svg>
}

export function BibleWorldCharacterPicker({ isGuest = false, returnTo }: { isGuest?: boolean; returnTo?: string | null }) {
  const exitHref = resolveBibleWorldExitHref({ isGuest, returnTo })
  return <main className={styles.picker} data-world-character-picker data-world-guest={isGuest ? '' : undefined} aria-labelledby="world-character-title">
    <div className={styles.backdrop} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={BIBLE_WORLD_PICKER_BACKGROUND_PATH} width="1440" height="588" alt="" draggable={false} fetchPriority="high" decoding="async" data-picker-background />
    </div>
    <div className={styles.scrim} aria-hidden="true" />
    <div className={styles.page}>
      <Link href={exitHref} className={styles.back} aria-label={bibleWorldExitLabel(isGuest)}><Arrow back /></Link>
      <section className={styles.selection}>
        <header className={styles.header}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/bible-world-emblem-v2.svg" width="80" height="80" alt="" draggable={false} fetchPriority="high" data-picker-emblem />
          <p className={styles.brand}>{BIBLE_WORLD_NAME}</p>
          <h1 id="world-character-title">캐릭터 선택</h1>
          <BibleWorldPresencePill />
        </header>
        <nav className={styles.cards} aria-label="바이블 월드 캐릭터">
          {BIBLE_WORLD_CHARACTERS.map(({ id, name, portrait }) => <Link key={id} className={styles.card}
            data-character={id} href={bibleWorldCharacterHref(id)} aria-label={`${name}로 시작하기`} prefetch={false}>
            <div className={styles.portrait}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={portrait} width="768" height="960" alt="" draggable={false} decoding="async" data-character-portrait={id} />
            </div>
            <span className={styles.cardFooter}><strong>{name}</strong><span className={styles.arrow}><Arrow /></span></span>
          </Link>)}
        </nav>
        {isGuest && <p className={styles.login}><Link href="/login?next=/pray">로그인</Link></p>}
      </section>
    </div>
  </main>
}
