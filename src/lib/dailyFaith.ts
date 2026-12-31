export type FaithMood = 'peaceful' | 'grateful' | 'tired' | 'anxious' | 'lonely'
export type FaithWeather = 'sunny' | 'partly_cloudy' | 'cloudy' | 'rainy'

export const faithMoodOptions: Array<{
  value: FaithMood
  label: string
  emoji: string
}> = [
  { value: 'peaceful', label: '평안함', emoji: '😌' },
  { value: 'grateful', label: '감사함', emoji: '🥰' },
  { value: 'tired', label: '지침', emoji: '😮‍💨' },
  { value: 'anxious', label: '불안함', emoji: '😟' },
  { value: 'lonely', label: '외로움', emoji: '🥺' },
]

export const faithWeatherOptions: Array<{
  value: FaithWeather
  label: string
  emoji: string
}> = [
  { value: 'sunny', label: '맑음', emoji: '☀️' },
  { value: 'partly_cloudy', label: '구름 조금', emoji: '🌤️' },
  { value: 'cloudy', label: '흐림', emoji: '☁️' },
  { value: 'rainy', label: '비', emoji: '🌧️' },
]

export function isFaithMood(value: unknown): value is FaithMood {
  return faithMoodOptions.some((option) => option.value === value)
}

export function isFaithWeather(value: unknown): value is FaithWeather {
  return faithWeatherOptions.some((option) => option.value === value)
}

export function getKoreaDate(value = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(value)
}

const koreanWeekdays = ['일', '월', '화', '수', '목', '금', '토'] as const
const KOREA_OFFSET_MS = 9 * 60 * 60 * 1000

/**
 * Today's home check-in heading in KST — e.g. `12.31(목), 나의 마음은?`.
 * Korea has no DST, so shifting the instant by +9h and reading UTC parts is exact
 * and keeps the midnight / weekday rollover independent of the device timezone.
 */
export function formatFaithCheckinHeading(value = new Date()): string {
  const kst = new Date(value.getTime() + KOREA_OFFSET_MS)
  const month = kst.getUTCMonth() + 1
  const day = kst.getUTCDate()
  const weekday = koreanWeekdays[kst.getUTCDay()]
  return `${month}.${day}(${weekday}), 나의 마음은?`
}

export function isYearMonth(value: string) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value)
}

export function getMonthRange(yearMonth: string) {
  const [year, month] = yearMonth.split('-').map(Number)
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()

  return {
    start: `${yearMonth}-01`,
    end: `${yearMonth}-${String(lastDay).padStart(2, '0')}`,
  }
}
