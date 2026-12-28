'use client'

import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react'
import css from './WorldPreferences.module.css'

export type WorldPreferencesValue = { low: boolean; reduce: boolean; volume: number }
export const INITIAL_WORLD_PREFERENCES: WorldPreferencesValue = { low: false, reduce: false, volume: 0 }

const storageKey = 'unblind:bible-world:preferences:v1'
const changed = 'bible-world-preferences-changed'
const motionQuery = '(prefers-reduced-motion: reduce)'
// A private browser may reject writes even when reads succeed.
let memoryOnly: string | undefined

function readSettings(): string {
  if (memoryOnly !== undefined) return memoryOnly
  try { return localStorage.getItem(storageKey) ?? '' } catch { return '' }
}

function parseSettings(raw?: string): WorldPreferencesValue {
  if (!raw) return INITIAL_WORLD_PREFERENCES
  try {
    const value = JSON.parse(raw)
    return {
      low: value?.low === true,
      reduce: value?.reduce === true,
      volume: Number.isInteger(value?.volume) && value.volume >= 0 && value.volume <= 100 ? value.volume : 0,
    }
  } catch { return INITIAL_WORLD_PREFERENCES }
}

function subscribeSettings(notify: () => void) {
  const sync = (event: StorageEvent) => {
    if (event.key === null || event.key === storageKey) notify()
  }
  window.addEventListener('storage', sync)
  window.addEventListener(changed, notify)
  return () => {
    window.removeEventListener('storage', sync)
    window.removeEventListener(changed, notify)
  }
}

function subscribeMotion(notify: () => void) {
  const media = window.matchMedia?.(motionQuery)
  media?.addEventListener('change', notify)
  return () => media?.removeEventListener('change', notify)
}

const reducedBySystem = () => window.matchMedia?.(motionQuery).matches ?? false

export function WorldPreferences({ onChange }: { onChange: (settings: WorldPreferencesValue) => void }) {
  const raw = useSyncExternalStore(subscribeSettings, readSettings, () => undefined)
  const system = useSyncExternalStore(subscribeMotion, reducedBySystem, () => false)
  const settings = parseSettings(raw)
  const { low, volume } = settings
  const reduce = system || settings.reduce
  const previousSound = useRef(35)
  const [temporary, setTemporary] = useState(false)
  const apply = useEffectEvent(onChange)
  useEffect(() => {
    if (raw !== undefined) apply({ low, reduce, volume })
    if (volume > 0) previousSound.current = volume
  }, [raw, low, reduce, volume])

  function update(patch: Partial<WorldPreferencesValue>) {
    // Only store explicit device preferences. Never persist today's OS override.
    const next = JSON.stringify({ ...settings, ...patch })
    try {
      localStorage.setItem(storageKey, next)
      memoryOnly = undefined
      setTemporary(false)
    } catch {
      memoryOnly = next
      setTemporary(true)
    }
    window.dispatchEvent(new Event(changed))
  }

  return (
    <details className={css.options}>
      <summary>화면과 소리</summary>
      <label className={css.row}>
        <input type="checkbox" checked={low} onChange={event => update({ low: event.target.checked })} />
        낮은 해상도
        <span aria-hidden="true">{low ? '저사양' : '자동'}</span>
      </label>
      <label className={css.row}>
        <input type="checkbox" checked={reduce} disabled={system} onChange={event => update({ reduce: event.target.checked })} />
        동작 줄이기
        {system && <span>기기 설정 적용 중</span>}
      </label>
      <div className={css.sound}>
        <label>발견 효과음 <span aria-hidden="true">{volume}%</span>
          <input type="range" min="0" max="100" step="1" value={volume}
            aria-valuetext={volume ? volume + '%' : '음소거'}
            onChange={event => update({ volume: event.target.valueAsNumber })} />
        </label>
        <button type="button" onClick={() => update({ volume: volume ? 0 : previousSound.current })}>
          {volume ? '음소거' : '소리 켜기'}
        </button>
      </div>
      {temporary && <small role="status">기기에 저장할 수 없어 이번 화면에만 적용됩니다.</small>}
    </details>
  )
}
