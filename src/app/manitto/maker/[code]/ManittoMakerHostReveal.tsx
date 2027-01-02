'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { SystemIcon } from '@/app/components/ui/SystemIcon'
import styles from './manittoMakerRoom.module.css'

export type HostRevealStory = { truth1: string; truth2: string; lie: string }

export type HostRevealPairing = {
  giverId: string
  giverName: string
  recipientId: string | null
  recipientName: string | null
  story: HostRevealStory | null
}

type Props = {
  code: string
  // Roster fingerprint: while the sheet is open, a change (a latecomer, a new
  // story) refetches it without closing the panel.
  signature: string
}

function normalizeSearch(value: string) {
  return value.toLowerCase().replace(/\s+/g, '')
}

// The gathering sheet for the organizer: who is whose manitto plus the
// submitted "진짜 진짜 가짜" with the truth/lie answer key. It is never fetched
// until the host presses the reveal button, and "다시 가리기" drops the data.
export function ManittoMakerHostReveal({ code, signature }: Props) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [pairings, setPairings] = useState<HostRevealPairing[] | null>(null)
  const [query, setQuery] = useState('')
  const requestRef = useRef<AbortController | null>(null)
  const signatureRef = useRef(signature)

  const load = useCallback(async () => {
    requestRef.current?.abort()
    const controller = new AbortController()
    requestRef.current = controller
    setLoading(true)
    setError('')
    try {
      const response = await fetch(`/api/manitto/maker/${code}?host=1&reveal=1`, { cache: 'no-store', signal: controller.signal })
      const data = await response.json().catch(() => null)
      if (!response.ok || !Array.isArray(data?.revealPairings)) {
        throw new Error(typeof data?.error === 'string' ? data.error : '매칭과 정답을 불러오지 못했어요.')
      }
      if (controller.signal.aborted) return
      setPairings(data.revealPairings as HostRevealPairing[])
      setOpen(true)
    } catch (cause) {
      if (controller.signal.aborted || (cause instanceof Error && cause.name === 'AbortError')) return
      setError(cause instanceof Error ? cause.message : '매칭과 정답을 불러오지 못했어요.')
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null
        setLoading(false)
      }
    }
  }, [code])

  useEffect(() => {
    if (signatureRef.current === signature) return
    signatureRef.current = signature
    if (!open) return
    // Deferred a tick so the refresh never sets state synchronously inside the effect.
    const timer = window.setTimeout(() => { void load() }, 0)
    return () => window.clearTimeout(timer)
  }, [load, open, signature])

  useEffect(() => () => requestRef.current?.abort(), [])

  function hide() {
    requestRef.current?.abort()
    requestRef.current = null
    setLoading(false)
    setError('')
    setOpen(false)
    setPairings(null)
    setQuery('')
  }

  const allPairings = pairings ?? []
  const needle = normalizeSearch(query)
  const visible = needle
    ? allPairings.filter((pairing) => normalizeSearch(pairing.giverName).includes(needle)
      || normalizeSearch(pairing.recipientName ?? '').includes(needle))
    : allPairings

  if (!open) {
    return (
      <section className={styles.revealPanel} aria-label="방장 진행용 · 매칭 · 정답 보기">
        <div className={styles.revealHead}>
          <div className={styles.revealTitle}>
            <span className={styles.revealBadge}><SystemIcon name="eye" size={13} /> 방장 진행용</span>
            <h3>매칭 · 정답 보기</h3>
          </div>
        </div>
        <p className={styles.copy}>모임 진행용으로 전체 마니또 매칭과 진짜 진짜 가짜 정답을 확인할 수 있어요. (스포 주의 — 본인도 참여 중이라면 공개 전에만 눌러 주세요)</p>
        {error && <p role="alert" className={styles.revealError}>{error}</p>}
        <button type="button" className={styles.primary} onClick={() => void load()} disabled={loading}>
          {loading ? '불러오는 중…' : '매칭 · 정답 공개'}
        </button>
      </section>
    )
  }

  return (
    <section className={styles.revealPanel} aria-label="방장 진행용 · 매칭 · 정답 보기">
      <div className={styles.revealHead}>
        <div className={styles.revealTitle}>
          <span className={styles.revealBadge}><SystemIcon name="eye" size={13} /> 방장 진행용</span>
          <h3>매칭 · 정답 보기</h3>
        </div>
        <button type="button" className={styles.revealHide} onClick={hide}>다시 가리기</button>
      </div>
      <p className={styles.revealWarning}>스포 주의 — 모임 참가자가 화면을 볼 수 있는 자리라면 다시 가려 주세요.</p>
      <div className={styles.revealSearch}>
        <label className="sr-only" htmlFor="manitto-reveal-search">이름 검색</label>
        <input
          id="manitto-reveal-search"
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="이름 검색"
        />
        <span className={styles.revealCount}>{needle ? `${visible.length} / ${allPairings.length}명` : `${allPairings.length}명`}</span>
      </div>
      {error && <p role="alert" className={styles.revealError}>{error}</p>}
      {loading && pairings === null ? (
        <p className={styles.hint}>매칭과 정답을 불러오는 중…</p>
      ) : visible.length === 0 ? (
        <p className={styles.revealEmpty}>{needle ? `‘${query.trim()}’과(와) 일치하는 참가자가 없어요.` : '아직 참가자가 없어요.'}</p>
      ) : (
        <ul className={styles.revealList} role="list">
          {visible.map((pairing) => {
            const recipientLabel = pairing.recipientName ?? '미배정'
            return (
              <li key={pairing.giverId} className={styles.revealCard}>
                <div className={styles.revealPair}>
                  <div className={styles.revealPerson}>
                    <strong>{pairing.giverName}</strong>
                    <span>챙겨주는 사람</span>
                  </div>
                  <span className={styles.revealArrow} aria-hidden="true">→</span>
                  <div className={`${styles.revealPerson} ${styles.revealPersonRecipient}`}>
                    <strong>{recipientLabel}</strong>
                    <span>받는 사람</span>
                  </div>
                </div>
                {pairing.story ? (
                  <ul className={styles.revealStory} role="list">
                    {([
                      ['truth', pairing.story.truth1],
                      ['truth', pairing.story.truth2],
                      ['lie', pairing.story.lie],
                    ] as const).map(([kind, text], index) => (
                      <li key={`${kind}-${index}`} className={styles.revealLine}>
                        <span className={`${styles.revealTag} ${kind === 'truth' ? styles.revealTagTruth : styles.revealTagLie}`}>
                          {kind === 'truth' ? '진짜' : '가짜'}
                        </span>
                        <p>{text}</p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={styles.revealMissing}>아직 이야기를 제출하지 않았어요.</p>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
