'use client'

import { useEffect, useState } from 'react'
import { getRandomBibleVerse, type BibleVerse } from '@/lib/bibleVerses'

const SESSION_VERSE_KEY = 'unblind-launch-bible-verse-v1'

function readSessionVerse() {
  try {
    const stored = window.sessionStorage.getItem(SESSION_VERSE_KEY)
    if (!stored) return null

    const verse = JSON.parse(stored) as Partial<BibleVerse>
    if (typeof verse.text !== 'string' || typeof verse.reference !== 'string') return null
    return verse as BibleVerse
  } catch {
    return null
  }
}

export function HomeBibleVerse() {
  const [verse, setVerse] = useState<BibleVerse | null>(null)

  useEffect(() => {
    const hydrationTimer = window.setTimeout(() => {
      const stored = readSessionVerse()
      if (stored) {
        setVerse(stored)
        return
      }

      const selected = getRandomBibleVerse()
      setVerse(selected)
      try {
        window.sessionStorage.setItem(SESSION_VERSE_KEY, JSON.stringify(selected))
      } catch {
        // Keep the verse in memory when Safari private storage is unavailable.
      }
    }, 0)

    return () => window.clearTimeout(hydrationTimer)
  }, [])

  return (
    <section data-home-section="verse" className="mb-4" aria-labelledby="home-verse-title">
      <h2 id="home-verse-title" className="mb-2 px-1 text-[0.9375rem] font-semibold leading-[1.35] text-[var(--ub-text-on-brand-primary)]">오늘의 말씀</h2>
      <div className="ub-reading-surface min-h-[76px] rounded-[20px] px-4 py-3.5 text-[var(--ub-text-primary)]">
        {verse ? (
          <figure className="border-s-2 border-[var(--ub-color-brand)] ps-3">
            <blockquote className="text-base leading-[1.6] wrap-anywhere">“{verse.text}”</blockquote>
            <figcaption className="mt-1.5 text-right text-[0.8125rem] font-medium leading-[1.4] text-[var(--ub-text-secondary)]">{verse.reference}</figcaption>
          </figure>
        ) : (
          <div className="h-[44px] animate-pulse rounded-[10px] bg-[var(--ub-surface-muted)]" aria-hidden />
        )}
      </div>
    </section>
  )
}
