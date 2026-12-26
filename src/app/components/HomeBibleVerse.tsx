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
      <div className="ub-reading-surface relative min-h-[76px] overflow-hidden rounded-[24px] px-5 py-4 text-[var(--ub-text-primary)]">
        {verse ? (
          <figure className="relative">
            <span aria-hidden="true" className="pointer-events-none absolute left-0 -top-4 font-serif text-[52px] leading-none text-[var(--ub-color-brand)] opacity-20">“</span>
            <blockquote className="relative pt-2 text-[1.0625rem] font-semibold leading-[1.62] wrap-anywhere">{verse.text}</blockquote>
            <figcaption className="mt-2.5 flex items-center justify-end gap-1.5 text-[0.8125rem] font-semibold leading-[1.4] text-[var(--ub-text-secondary)]">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[var(--ub-color-brand)]" />
              {verse.reference}
            </figcaption>
          </figure>
        ) : (
          <div className="h-[44px] animate-pulse rounded-[10px] bg-[var(--ub-surface-muted)]" aria-hidden />
        )}
      </div>
    </section>
  )
}
