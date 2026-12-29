'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  EMPTY_SYNAGOGUE_OFFERINGS,
  SYNAGOGUE_OFFERING_ENDPOINT,
  applySynagoguePreview,
  parseSynagogueOfferingsResponse,
  type SynagogueOfferingKind,
  type SynagogueOfferingPreview,
  type SynagogueOfferingsPayload,
  type SynagogueIntentionTag,
} from '@/lib/synagogueOfferings'

export type SynagoguePlaceResult = 'placed' | 'already_today' | 'migration_pending' | 'failed'

/**
 * Client state for the synagogue offerings sheet and the 3D lamp/stone slots.
 *
 * GET is private/no-store. While the Step 3 SQL migration is not applied yet
 * the API answers dbReady:false and this hook exposes an honest local preview
 * so the 3D lamps and stones can still be tried without pretending to save.
 */
export function useSynagogueOfferings(viewer: string | null) {
  const [server, setServer] = useState<SynagogueOfferingsPayload>(EMPTY_SYNAGOGUE_OFFERINGS)
  const [preview, setPreview] = useState<SynagogueOfferingPreview>({ oil_lamp: false, memorial_stone: false })
  const [busy, setBusy] = useState<SynagogueOfferingKind | null>(null)
  const [error, setError] = useState('')
  const [reloadToken, setReloadToken] = useState(0)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  const requestHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (viewer) headers['X-World-Viewer'] = viewer
    return headers
  }, [viewer])

  const refresh = useCallback(() => { setReloadToken((token) => token + 1) }, [])

  useEffect(() => {
    if (!viewer) return
    const controller = new AbortController()
    const load = async () => {
      try {
        const response = await fetch(SYNAGOGUE_OFFERING_ENDPOINT, {
          headers: requestHeaders(), credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
        })
        const body: unknown = await response.json().catch(() => null)
        const payload = parseSynagogueOfferingsResponse(body)
        if (!controller.signal.aborted) setServer(payload ?? { ...EMPTY_SYNAGOGUE_OFFERINGS, dbReady: false })
      } catch {
        if (!controller.signal.aborted) {
          setServer((previous) => previous.dbReady ? { ...EMPTY_SYNAGOGUE_OFFERINGS, dbReady: false } : previous)
        }
      }
    }
    void load()
    return () => controller.abort()
  }, [requestHeaders, reloadToken, viewer])

  const place = useCallback(async (kind: SynagogueOfferingKind, intentionTag: SynagogueIntentionTag | null): Promise<SynagoguePlaceResult> => {
    // Guests only try the local preview; never send an unauthenticated POST.
    if (!viewer) return 'failed'
    setBusy(kind)
    setError('')
    try {
      const body = intentionTag ? { kind, intention_tag: intentionTag } : { kind }
      const response = await fetch(SYNAGOGUE_OFFERING_ENDPOINT, {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { ...requestHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data: unknown = await response.json().catch(() => null)
      const record = data && typeof data === 'object' ? data as Record<string, unknown> : null
      if (response.status === 503 && record?.code === 'migration_pending') {
        if (alive.current) setServer({ ...EMPTY_SYNAGOGUE_OFFERINGS, dbReady: false })
        return 'migration_pending'
      }
      const payload = parseSynagogueOfferingsResponse(data)
      if (response.ok && payload) {
        if (alive.current) setServer(payload)
        return record?.status === 'already_today' ? 'already_today' : 'placed'
      }
      if (alive.current) {
        setError(typeof record?.error === 'string' ? record.error : '등잔·돌을 남기지 못했어요. 잠시 뒤 다시 시도해 주세요.')
        if (payload && payload.dbReady === false) setServer(payload)
      }
      return 'failed'
    } catch {
      if (alive.current) setError('등잔·돌을 남기지 못했어요. 잠시 뒤 다시 시도해 주세요.')
      return 'failed'
    } finally {
      if (alive.current) setBusy(null)
    }
  }, [requestHeaders, viewer])

  const togglePreview = useCallback((kind: SynagogueOfferingKind) => {
    setPreview((current) => ({ ...current, [kind]: !current[kind] }))
  }, [])

  const payload = useMemo(() => applySynagoguePreview(server, preview), [server, preview])

  return { payload, server, preview, busy, error, place, togglePreview, refresh }
}
