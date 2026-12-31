import { getKoreaDate, isFaithMood, type FaithMood } from './dailyFaith'

/**
 * The production `faith_checkins.mood` column cannot tell `joy` from `grateful`
 * or `lethargic` from `tired`. The exact seven-way choice is kept on-device for
 * today so a refresh restores the label the person actually tapped.
 */
export function faithMoodPreferenceKey(storageScope: string, dateKey = getKoreaDate()) {
  return `unblind:faith-mood:v1:${storageScope}:${dateKey}`
}

export function readFaithMoodPreference(storageScope: string, dateKey = getKoreaDate()): FaithMood | null {
  if (typeof window === 'undefined') return null
  try {
    const value = window.localStorage.getItem(faithMoodPreferenceKey(storageScope, dateKey))
    return isFaithMood(value) ? value : null
  } catch {
    return null
  }
}

export function saveFaithMoodPreference(storageScope: string, mood: FaithMood, dateKey = getKoreaDate()) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(faithMoodPreferenceKey(storageScope, dateKey), mood)
  } catch {
    // Private browsing or a full quota must not block the tap or the API save.
  }
}

export function clearFaithMoodPreference(storageScope: string, dateKey = getKoreaDate()) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(faithMoodPreferenceKey(storageScope, dateKey))
  } catch {
    // Ignore storage access failures.
  }
}
