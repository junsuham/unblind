'use client'

import Image from 'next/image'
import { useEffect, useState } from 'react'
import { LAUNCH_SPLASH_EXIT_MS, LAUNCH_SPLASH_HOLD_MS, LAUNCH_SPLASH_SESSION_KEY, markLaunchSplashDone } from '@/lib/launchSplash'

export function AppLaunchSplash() {
  const [visible, setVisible] = useState(true)
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    let splashSeen = false
    try {
      splashSeen = window.sessionStorage.getItem(LAUNCH_SPLASH_SESSION_KEY) === '1'
    } catch {
      // Safari privacy settings can block storage. The splash must still finish.
    }

    if (splashSeen) {
      const hideTimer = window.setTimeout(() => {
        setVisible(false)
        markLaunchSplashDone()
      }, 0)
      return () => window.clearTimeout(hideTimer)
    }

    try {
      window.sessionStorage.setItem(LAUNCH_SPLASH_SESSION_KEY, '1')
    } catch {
      // Continue with the timed splash when storage is unavailable.
    }
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    const holdMs = reduceMotion ? 100 : LAUNCH_SPLASH_HOLD_MS
    const exitMs = reduceMotion ? 100 : LAUNCH_SPLASH_EXIT_MS

    const fadeTimer = window.setTimeout(() => setLeaving(true), holdMs)
    const removeTimer = window.setTimeout(() => {
      setVisible(false)
      // Let screens with their own opening (BibleWorldEntry) start their timer only now,
      // so the first visit shows the opening card in full after the splash is gone.
      markLaunchSplashDone()
    }, holdMs + exitMs)

    return () => {
      window.clearTimeout(fadeTimer)
      window.clearTimeout(removeTimer)
    }
  }, [])

  if (!visible) return null

  return (
    <div className={`ub-launch-splash fixed inset-0 z-[300] flex items-center justify-center bg-[#e45330] px-8 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] ${leaving ? 'ub-launch-splash-leaving' : ''}`} aria-label="언블라인드 시작 화면">
      <Image src="/brand/unblind-slogan-relief-v5.png" alt="Was Blind, Now See" width={172} height={172} preload unoptimized className="ub-brand-logo ub-launch-splash-logo h-[172px] w-[172px] object-contain" />
    </div>
  )
}
