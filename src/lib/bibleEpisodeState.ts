export const bibleEpisodeSites = ['house', 'bethesda', 'temple'] as const
export type BibleEpisodeSite = (typeof bibleEpisodeSites)[number]
export type BibleEpisodeAction = 'start' | BibleEpisodeSite | 'finish'
export type BibleEpisodeProgress = {
  version: number
  started: boolean
  sites: BibleEpisodeSite[]
  complete: boolean
}

const isSite = (value: unknown): value is BibleEpisodeSite =>
  bibleEpisodeSites.some(site => site === value)

/** Reject inconsistent snapshots; a missing/invalid response is not a new game. */
export function parseBibleEpisodeProgress(value: unknown): BibleEpisodeProgress | null {
  if (!value || typeof value !== 'object') return null
  const { version, started, sites, complete } = value as Partial<BibleEpisodeProgress>
  if (typeof started !== 'boolean' || typeof complete !== 'boolean' ||
      !Array.isArray(sites) || !sites.every(isSite) || new Set(sites).size !== sites.length ||
      (!started && sites.length !== 0) || (complete && sites.length !== bibleEpisodeSites.length) ||
      version !== Number(started) + sites.length + Number(complete)) return null
  return { version, started, sites, complete }
}

export function parseBibleEpisodeCommand(value: unknown): {
  version: number; action: BibleEpisodeAction; proof: string | null
} | null {
  if (!value || typeof value !== 'object' ||
      Object.keys(value).some(key => !['version', 'action', 'proof'].includes(key))) return null
  const { version, action, proof } = value as Record<string, unknown>
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 0 || version > 5) return null
  if (action === 'start') return proof === undefined ? { version, action, proof: null } : null
  if (action !== 'finish' && !isSite(action)) return null
  if (typeof proof !== 'string' || !/^[123]{3}$/.test(proof) || new Set(proof).size !== 3) return null
  return { version, action, proof }
}
