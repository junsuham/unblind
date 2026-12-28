'use client'

import { useEffect, useState } from 'react'
import {
  EMPTY_BIBLE_WORLD_PRESENCE,
  createBibleWorldPresenceController,
  fetchBibleWorldPresenceCount,
  type BibleWorldPresenceCount,
} from '@/lib/bibleWorldPresence'

/**
 * Live Bible World head-count (total / chapel / village).
 *
 * Polls every 40 s only while `document.visibilityState === 'visible'`, refreshes
 * immediately when the tab becomes visible again or is restored from bfcache,
 * and settles on zero (badges hidden) whenever the request fails.
 */
export function useBibleWorldPresence(): BibleWorldPresenceCount {
  const [count, setCount] = useState<BibleWorldPresenceCount>(EMPTY_BIBLE_WORLD_PRESENCE)

  useEffect(() => {
    const controller = createBibleWorldPresenceController({
      fetchCount: () => fetchBibleWorldPresenceCount(),
      onChange: (next) => setCount((previous) => (
        previous.total === next.total && previous.chapel === next.chapel && previous.village === next.village
          ? previous
          : next
      )),
      isVisible: () => document.visibilityState === 'visible',
    })

    const poll = () => { void controller.poll() }
    void controller.poll()
    document.addEventListener('visibilitychange', poll)
    window.addEventListener('pageshow', poll)
    return () => {
      controller.stop()
      document.removeEventListener('visibilitychange', poll)
      window.removeEventListener('pageshow', poll)
    }
  }, [])

  return count
}
