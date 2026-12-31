import { faithMoodOptions, type FaithMood } from './dailyFaith'

// This order is shared with the build-time atlas generator. All six frames load
// together, so tapping a private mood does not request a mood-specific URL.
export const faithExpressionFrames = ['neutral', 'peaceful', 'grateful', 'tired', 'anxious', 'lonely'] as const
export const faithExpressionFrameWidth = 192
export const faithExpressionFrameHeight = 224

// The atlas has five expression frames. The two new home moods reuse the
// closest existing expression until new frames are drawn.
const expressionFrameByMood: Record<FaithMood, (typeof faithExpressionFrames)[number]> = {
  joy: 'grateful',
  peaceful: 'peaceful',
  grateful: 'grateful',
  tired: 'tired',
  lethargic: 'tired',
  anxious: 'anxious',
  lonely: 'lonely',
}

export function getFaithExpression(mood: FaithMood | null) {
  const moodKey = mood ? expressionFrameByMood[mood] : 'neutral'
  const frame = faithExpressionFrames.indexOf(moodKey)
  return {
    frame,
    mood: faithExpressionFrames[frame],
    label: mood ? faithMoodOptions.find((option) => option.value === mood)?.shortLabel : undefined,
  }
}

export function faithExpressionAtlasSrc(avatarId: string) {
  return `/avatars/bible-expressions-v2/${avatarId}.webp`
}
