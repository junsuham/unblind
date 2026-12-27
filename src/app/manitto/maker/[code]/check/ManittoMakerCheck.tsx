'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { SystemIcon } from '@/app/components/ui/SystemIcon'
import {
  MANITTO_MAKER_STORY_MAX_LENGTH,
  MANITTO_MAKER_STORY_MIN_LENGTH,
  type ManittoMakerSubmissionStats,
  type ManittoMakerTwoTruths,
} from '@/lib/manittoMakerShared'
import styles from './manittoMakerCheck.module.css'

type RoomSummary = {
  room: { code: string; title: string; note: string; status: 'open' | 'drawn'; drawnAt: string | null; expiresAt: string }
  participantCount: number
}

type AnonymousStoryCard = { statements: [string, string, string] }

type CheckResult = {
  room: RoomSummary['room']
  participant: { id: string; name: string }
  recipientName: string | null
  myStory: ManittoMakerTwoTruths | null
  myManittoStory: AnonymousStoryCard | null
  submissionStats: ManittoMakerSubmissionStats
  storiesAvailable: boolean
}

type StoryDraft = { truth1: string; truth2: string; lie: string }

type SaveStoryResponse = {
  myStory?: ManittoMakerTwoTruths
  submissionStats?: ManittoMakerSubmissionStats
  storiesAvailable?: boolean
  error?: string
}

const emptyDraft: StoryDraft = { truth1: '', truth2: '', lie: '' }
const storyFields: { key: keyof StoryDraft; id: string; label: string; tag: string; tagKind: 'truth' | 'lie'; placeholder: string }[] = [
  { key: 'truth1', id: 'manitto-story-truth1', label: '진짜 이야기 1', tag: '진짜', tagKind: 'truth', placeholder: '나에 대한 진짜 이야기 1' },
  { key: 'truth2', id: 'manitto-story-truth2', label: '진짜 이야기 2', tag: '진짜', tagKind: 'truth', placeholder: '나에 대한 진짜 이야기 2' },
  { key: 'lie', id: 'manitto-story-lie', label: '가짜 이야기 1', tag: '가짜', tagKind: 'lie', placeholder: '나에 대한 가짜 이야기 1' },
]

export default function ManittoMakerCheck({ code }: { code: string }) {
  const [restoring, setRestoring] = useState(true)
  const [roomInfo, setRoomInfo] = useState<RoomSummary | null>(null)
  const [result, setResult] = useState<CheckResult | null>(null)
  const [nameInput, setNameInput] = useState('')
  const [draft, setDraft] = useState<StoryDraft>(emptyDraft)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const lookupAbort = useRef<AbortController | null>(null)
  const storageKey = `unblind-manitto-maker-check-name:${code}`
  const checkPath = `/api/manitto/maker/${code}/check`

  useEffect(() => {
    let cancelled = false
    fetch(`/api/manitto/maker/${code}`, { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json().catch(() => null)
        if (cancelled) return
        if (response.ok && data?.room) setRoomInfo({ room: data.room, participantCount: data.participantCount ?? 0 })
      })
      .catch(() => { /* the form shows the lookup error when it matters */ })
    return () => { cancelled = true }
  }, [code])

  const lookup = useCallback(async (nameToLookup: string) => {
    const target = nameToLookup.trim()
    if (!target) {
      setError('이름을 입력해 주세요.')
      return
    }
    lookupAbort.current?.abort()
    const controller = new AbortController()
    lookupAbort.current = controller
    setLoading(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch(checkPath, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'lookup', name: target }),
        signal: controller.signal,
      })
      const data = await response.json().catch(() => null)
      if (!response.ok || !data?.participant) {
        throw new Error(typeof data?.error === 'string' ? data.error : '이름으로 마니또를 확인하지 못했어요.')
      }
      if (controller.signal.aborted) return
      const next = data as CheckResult
      setResult(next)
      setDraft({
        truth1: next.myStory?.truth1 ?? '',
        truth2: next.myStory?.truth2 ?? '',
        lie: next.myStory?.lie ?? '',
      })
      try { window.localStorage.setItem(storageKey, next.participant.name) } catch { /* optional storage */ }
    } catch (cause) {
      if (controller.signal.aborted || (cause instanceof Error && cause.name === 'AbortError')) return
      setError(cause instanceof Error ? cause.message : '이름으로 마니또를 확인하지 못했어요.')
    } finally {
      if (lookupAbort.current === controller) {
        lookupAbort.current = null
        setLoading(false)
      }
    }
  }, [checkPath, storageKey])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      let saved = ''
      try { saved = window.localStorage.getItem(storageKey) ?? '' } catch { /* optional storage */ }
      if (saved.trim()) {
        setNameInput(saved)
        void lookup(saved)
      }
      setRestoring(false)
    }, 0)
    return () => {
      window.clearTimeout(timer)
      lookupAbort.current?.abort()
    }
  }, [lookup, storageKey])

  function submitLookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void lookup(nameInput)
  }

  function switchName() {
    lookupAbort.current?.abort()
    lookupAbort.current = null
    setLoading(false)
    setResult(null)
    setError('')
    setNotice('')
    setSaving(false)
    setDraft(emptyDraft)
    setNameInput('')
    try { window.localStorage.removeItem(storageKey) } catch { /* optional storage */ }
  }

  function updateDraft(key: keyof StoryDraft, value: string) {
    setDraft((current) => ({ ...current, [key]: value }))
  }

  async function saveStory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!result || saving || !result.storiesAvailable) return
    setError('')
    setNotice('')
    setSaving(true)
    try {
      const response = await fetch(checkPath, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_story',
          name: result.participant.name,
          truth1: draft.truth1,
          truth2: draft.truth2,
          lie: draft.lie,
        }),
      })
      const data: SaveStoryResponse = await response.json().catch(() => ({}))
      if (!response.ok || !data.myStory) {
        throw new Error(typeof data.error === 'string' ? data.error : '이야기를 저장하지 못했어요. 잠시 뒤 다시 시도해주세요.')
      }
      const saved = data.myStory
      setResult((current) => current && {
        ...current,
        myStory: saved,
        submissionStats: data.submissionStats ?? current.submissionStats,
        storiesAvailable: data.storiesAvailable ?? current.storiesAvailable,
      })
      setDraft({ truth1: saved.truth1, truth2: saved.truth2, lie: saved.lie })
      setNotice('진짜 진짜 가짜를 저장했어요. 마음이 바뀌면 언제든 다시 수정할 수 있어요.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '이야기를 저장하지 못했어요. 잠시 뒤 다시 시도해주세요.')
    } finally {
      setSaving(false)
    }
  }

  if (restoring) return <p role="status" className={styles.loading}>마니또 모임을 불러오는 중…</p>

  if (!result) {
    const room = roomInfo?.room
    const notDrawn = room?.status === 'open'
    return (
      <div className={styles.layout}>
        <section className={styles.card}>
          <span className={styles.badge}><SystemIcon name="gift" size={14} /> 기도 마니또</span>
          <h2>{room?.title ?? '이름으로 마니또 확인하기'}</h2>
          {room?.title && <h3 className={styles.sectionTitle}>이름으로 마니또 확인하기</h3>}
          {room?.note && <p className={styles.note}>{room.note}</p>}
          {roomInfo && (
            <div className={styles.roomMeta}>
              <span>{roomInfo.participantCount}명 참여</span>
              <span>{notDrawn ? '명단 작성 중' : '추첨 완료'}</span>
            </div>
          )}
          {notDrawn ? (
            <p className={styles.guide}>아직 추첨 전이에요. 추첨이 끝나면 이곳에서 이름으로 내 마니또와 진짜 진짜 가짜를 확인할 수 있어요.</p>
          ) : (
            <form className={styles.form} onSubmit={submitLookup}>
              <label htmlFor="manitto-check-name">이름</label>
              <input
                id="manitto-check-name"
                name="name"
                className={styles.nameInput}
                required
                maxLength={24}
                autoComplete="name"
                enterKeyHint="search"
                value={nameInput}
                onChange={(event) => setNameInput(event.target.value)}
                placeholder="모임 명단에 적힌 내 이름"
              />
              <button type="submit" className={styles.primary} disabled={loading || !nameInput.trim()}>
                {loading ? '확인 중…' : '확인하기'}
              </button>
            </form>
          )}
          {!notDrawn && (
            <p className={styles.guide}>모임 명단에 적힌 이름을 입력하면 내 마니또와 내가 쓴 진짜 진짜 가짜, 나를 맡은 마니또의 이야기를 볼 수 있어요. (이름만으로 조회되므로 다른 사람의 이름은 입력하지 말아 주세요.)</p>
          )}
        </section>

        {error && <div className={styles.feedback}><p role="alert">{error}</p></div>}
      </div>
    )
  }

  const { submissionStats, myStory, myManittoStory } = result
  const trimmed = { truth1: draft.truth1.trim(), truth2: draft.truth2.trim(), lie: draft.lie.trim() }
  const storyReady = (['truth1', 'truth2', 'lie'] as const).every((key) => trimmed[key].length >= MANITTO_MAKER_STORY_MIN_LENGTH)
  const submitDisabled = saving || !result.storiesAvailable || !storyReady

  return (
    <div className={styles.layout}>
      <section className={styles.card}>
        <div className={styles.resultTop}>
          <span className={styles.badge}><SystemIcon name="gift" size={14} /> 기도 마니또</span>
          <button type="button" className={styles.switchButton} onClick={switchName}>다른 이름으로 조회</button>
        </div>
        <h2>{result.room.title}</h2>
        <h3 className={styles.sectionTitle}>이름으로 마니또 확인하기</h3>
        <p className={styles.who}>{result.participant.name}님으로 조회했어요.</p>
        {result.room.note && <p className={styles.note}>{result.room.note}</p>}
      </section>

      {error && <div className={styles.feedback}><p role="alert">{error}</p></div>}
      {notice && <div className={styles.feedback}><p role="status">{notice}</p></div>}

      <section className={`${styles.card} ${styles.highlight}`} aria-label="나의 마니또">
        <span className={styles.eyebrow}><SystemIcon name="heart" size={14} /> 나의 마니또</span>
        <strong className={styles.recipientName}>{result.recipientName ?? '아직 배정된 마니또가 없어요'}</strong>
        <p className={styles.copy}>오늘도 이 한 사람을 위해 이름을 부르며 기도해 보세요.</p>
      </section>

      <section className={styles.card} aria-label="나의 진짜 진짜 가짜 쓰기">
        <div className={styles.cardHead}>
          <h3>나의 진짜 진짜 가짜 쓰기</h3>
          {myStory && (
            <span className={styles.doneBadge}><SystemIcon name="check" size={12} /> 제출 완료</span>
          )}
        </div>
        <p className={styles.copy}>나에 대한 진짜 이야기 2개와 가짜 이야기 1개를 써 주세요. 제출하면 나를 맡은 분이 오프라인 모임에서 읽고 누구인지 맞혀요! (순서는 자동으로 섞여요)</p>
        {!result.storiesAvailable && (
          <p className={styles.notice}>이야기 저장 설정이 아직 준비 중이에요.</p>
        )}
        <form className={styles.storyForm} onSubmit={saveStory}>
          {storyFields.map((field) => (
            <div key={field.key} className={styles.storyField}>
              <div className={styles.storyFieldHead}>
                <label htmlFor={field.id} className={styles.storyLabel}>
                  <span className={`${styles.storyTag} ${field.tagKind === 'truth' ? styles.storyTagTruth : styles.storyTagLie}`}>
                    {field.tag}
                  </span>
                  <span>{field.label}</span>
                </label>
                <span className={styles.storyCount} aria-hidden="true">{draft[field.key].length} / {MANITTO_MAKER_STORY_MAX_LENGTH}</span>
              </div>
              <textarea
                id={field.id}
                name={field.key}
                className={styles.storyTextarea}
                rows={2}
                maxLength={MANITTO_MAKER_STORY_MAX_LENGTH}
                value={draft[field.key]}
                onChange={(event) => updateDraft(field.key, event.target.value)}
                placeholder={field.placeholder}
              />
            </div>
          ))}
          <button type="submit" className={styles.primary} disabled={submitDisabled}>
            {saving ? '저장 중…' : myStory ? '수정해서 저장' : '제출하기'}
          </button>
          {saving && <span className="sr-only" role="status">진짜 진짜 가짜를 저장하는 중…</span>}
        </form>
      </section>

      <section className={styles.card} aria-label="나를 맡은 마니또의 진짜 진짜 가짜">
        <h3>나를 맡은 마니또의 진짜 진짜 가짜</h3>
        {myManittoStory ? (
          <>
            <ol className={styles.statementList}>
              {myManittoStory.statements.map((statement, index) => (
                <li key={index} className={styles.statementCard}>
                  <span className={styles.statementNumber} aria-hidden="true">{index + 1}</span>
                  <p className={styles.statementText}>{statement}</p>
                </li>
              ))}
            </ol>
            <p className={styles.copy}>이 중 가짜는 1개예요! 오프라인 모임에서 내가 누군지 맞혀 보세요.</p>
          </>
        ) : (
          <p className={styles.emptyStory}>아직 마니또가 이야기를 작성하지 않았어요. 조금만 기다려 주세요!</p>
        )}
      </section>

      <section className={styles.card} aria-label="우리 모임 제출 현황">
        <div className={styles.progressHeader}>
          <h3>우리 모임 제출 현황</h3>
          <span className={styles.statsNumbers}>
            <span className={styles.statsCount}>{submissionStats.submittedCount} / {submissionStats.participantCount}명 제출</span>
            <span className={styles.percent}>{submissionStats.percent}%</span>
          </span>
        </div>
        <div
          className={styles.progressTrack}
          role="progressbar"
          aria-label="우리 모임 제출 현황"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={submissionStats.percent}
          aria-valuetext={`${submissionStats.participantCount}명 중 ${submissionStats.submittedCount}명 제출`}
        >
          <div className={styles.progressFill} style={{ width: `${submissionStats.percent}%` }} />
        </div>
      </section>

      <Link href={`/manitto/maker/${code}`} className={styles.backLink}>마니또 방으로 돌아가기</Link>
    </div>
  )
}
