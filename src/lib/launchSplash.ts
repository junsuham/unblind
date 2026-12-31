/**
 * Shared timing and completion signal for the root AppLaunchSplash.
 *
 * Screens that show their own opening animation (for example BibleWorldEntry on /pray)
 * wait for the launch splash to finish before they start their minimum-visible timer,
 * so the first visit does not hide that opening behind the orange splash.
 */
export const LAUNCH_SPLASH_SESSION_KEY = 'unblind-launch-splash-seen'
export const LAUNCH_SPLASH_HOLD_MS = 720
export const LAUNCH_SPLASH_EXIT_MS = 520

const LAUNCH_SPLASH_DONE_EVENT = 'unblind:launch-splash-done'

let splashDone = false

/** Marks the launch splash as finished and wakes every pending `whenLaunchSplashDone` callback. */
export function markLaunchSplashDone() {
  if (splashDone) return
  splashDone = true
  window.dispatchEvent(new Event(LAUNCH_SPLASH_DONE_EVENT))
}

export function isLaunchSplashDone() {
  return splashDone
}

/**
 * Runs `callback` once the launch splash no longer covers the screen.
 * If it already finished (or was skipped earlier in this session), the callback runs immediately.
 * Returns a cleanup function that detaches a listener still waiting for the splash.
 */
export function whenLaunchSplashDone(callback: () => void): () => void {
  if (splashDone) {
    callback()
    return () => {}
  }
  const listener = () => {
    window.removeEventListener(LAUNCH_SPLASH_DONE_EVENT, listener)
    callback()
  }
  window.addEventListener(LAUNCH_SPLASH_DONE_EVENT, listener)
  return () => window.removeEventListener(LAUNCH_SPLASH_DONE_EVENT, listener)
}

/** Test helper: forget that the splash finished so a new scenario starts from a first visit. */
export function resetLaunchSplashForTests() {
  splashDone = false
}
