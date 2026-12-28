import type { BibleWorldCharacter } from '@/lib/bibleWorld'
import type { BibleWorldMotion, loadBibleWorldAvatarSource } from './chapelArtAssets'

export type BibleWorldAvatarStatus = 'loading' | 'ready' | 'error'
type AvatarSource = Awaited<ReturnType<typeof loadBibleWorldAvatarSource>>

type Entry = {
  status: BibleWorldAvatarStatus
  request: AbortController
  timer: number
  source?: AvatarSource
}

/** Share mesh/materials by character within a scene; actors get independent poses. */
export function createBibleWorldAvatarPool(onChange: () => void) {
  const entries = new Map<BibleWorldCharacter, Entry>()
  let disposed = false

  function ensure(character: BibleWorldCharacter) {
    if (disposed || entries.has(character)) return
    const entry: Entry = { status: 'loading', request: new AbortController(), timer: 0 }
    entries.set(character, entry)
    const fail = () => {
      if (!disposed && entry.status === 'loading') { entry.status = 'error'; onChange() }
    }
    entry.timer = window.setTimeout(() => { entry.request.abort(); fail() }, 8_900)
    void import('./chapelArtAssets').then(({ loadBibleWorldAvatarSource }) => {
      return loadBibleWorldAvatarSource(character, entry.request.signal)
    }).then((source) => {
      if (disposed || entry.request.signal.aborted) { source.dispose(); return }
      entry.source = source
      entry.status = 'ready'
      onChange()
    }).catch(fail).finally(() => window.clearTimeout(entry.timer))
  }

  return {
    ensure,
    status: (character: BibleWorldCharacter): BibleWorldAvatarStatus => entries.get(character)?.status ?? 'loading',
    create(character: BibleWorldCharacter, motion?: BibleWorldMotion) {
      ensure(character)
      return entries.get(character)?.source?.create(motion) ?? null
    },
    dispose() {
      disposed = true
      for (const { request, timer, source } of entries.values()) {
        window.clearTimeout(timer)
        request.abort()
        source?.dispose()
      }
      entries.clear()
    },
  }
}
