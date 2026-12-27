'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { SystemIcon } from '@/app/components/ui/SystemIcon'
import {
  computeMissionProgress,
  getManittoMakerMissionCategoryForId,
  isManittoMakerMissionCategory,
  manittoMakerMissionCategories,
  type ManittoMakerMissionCategory,
  type ManittoMakerMissionId,
  type ManittoMakerMissionProgress,
} from '@/lib/manittoMakerShared'
import styles from './manittoMakerCheck.module.css'

type RoomSummary = {
  room: { code: string; title: string; note: string; status: 'open' | 'drawn'; drawnAt: string | null; expiresAt: string }
  participantCount: number
}

type RoomStats = {
  participantCount: number
  activeCount: number
  totalChecks: number
  possibleChecks: number
  averagePercent: number
}

type CheckMission = {
  id: ManittoMakerMissionId
  category?: ManittoMakerMissionCategory
  title: string
  description: string
}

// The lookup API sends the category; older payloads fall back to the canonical
// mission list so each mission still lands in its online/offline group.
function resolveMissionCategory(mission: CheckMission): ManittoMakerMissionCategory {
  return isManittoMakerMissionCategory(mission.category)
    ? mission.category
    : getManittoMakerMissionCategoryForId(mission.id)
}

type CheckResult = {
  room: RoomSummary['room']
  participant: { id: string; name: string }
  recipientName: string | null
  missions: CheckMission[]
  completedMissions: ManittoMakerMissionId[]
  myProgress: ManittoMakerMissionProgress
  roomStats: RoomStats
  missionsAvailable: boolean
}

type ToggleResponse = {
  completedMissions?: ManittoMakerMissionId[]
  myProgress?: ManittoMakerMissionProgress
  roomStats?: RoomStats
  error?: string
}

export default function ManittoMakerCheck({ code }: { code: string }) {
  const [restoring, setRestoring] = useState(true)
  const [roomInfo, setRoomInfo] = useState<RoomSummary | null>(null)
  const [result, setResult] = useState<CheckResult | null>(null)
  const [nameInput, setNameInput] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [pendingMission, setPendingMission] = useState<ManittoMakerMissionId | null>(null)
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
      setResult(data as CheckResult)
      try { window.localStorage.setItem(storageKey, data.participant.name) } catch { /* optional storage */ }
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
    setPendingMission(null)
    setNameInput('')
    try { window.localStorage.removeItem(storageKey) } catch { /* optional storage */ }
  }

  async function toggleMission(missionId: ManittoMakerMissionId) {
    if (!result || pendingMission || !result.missionsAvailable) return
    const wasCompleted = result.completedMissions.includes(missionId)
    const nextCompleted = wasCompleted
      ? result.completedMissions.filter((id) => id !== missionId)
      : [...result.completedMissions, missionId]
    const previous = result
    setError('')
    setPendingMission(missionId)
    setResult({ ...result, completedMissions: nextCompleted, myProgress: computeMissionProgress(nextCompleted) })
    try {
      const response = await fetch(checkPath, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle', name: result.participant.name, missionId, completed: !wasCompleted }),
      })
      const data: ToggleResponse = await response.json().catch(() => ({}))
      if (!response.ok || !Array.isArray(data.completedMissions)) {
        throw new Error(typeof data.error === 'string' ? data.error : '미션 달성 정보를 저장하지 못했어요. 잠시 뒤 다시 시도해주세요.')
      }
      setResult((current) => current && {
        ...current,
        completedMissions: data.completedMissions!,
        myProgress: data.myProgress ?? computeMissionProgress(data.completedMissions),
        roomStats: data.roomStats ?? current.roomStats,
        missionsAvailable: true,
      })
    } catch (cause) {
      setResult(previous)
      setError(cause instanceof Error ? cause.message : '미션 달성 정보를 저장하지 못했어요. 잠시 뒤 다시 시도해주세요.')
    } finally {
      setPendingMission(null)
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
          <h2>{room?.title ?? '이름으로 마니또와 미션 확인하기'}</h2>
          {room?.title && <h3 className={styles.sectionTitle}>이름으로 마니또와 미션 확인하기</h3>}
          {room?.note && <p className={styles.note}>{room.note}</p>}
          {roomInfo && (
            <div className={styles.roomMeta}>
              <span>{roomInfo.participantCount}명 참여</span>
              <span>{notDrawn ? '명단 작성 중' : '추첨 완료'}</span>
            </div>
          )}
          {notDrawn ? (
            <p className={styles.guide}>아직 추첨 전이에요. 추첨이 끝나면 이곳에서 이름으로 내 마니또와 미션을 확인할 수 있어요.</p>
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
            <p className={styles.guide}>모임 명단에 적힌 이름을 입력하면 내 마니또와 미션 달성 현황을 볼 수 있어요. (이름만으로 조회되므로 다른 사람의 이름은 입력하지 말아 주세요.)</p>
          )}
        </section>

        {error && <div className={styles.feedback}><p role="alert">{error}</p></div>}
      </div>
    )
  }

  const { myProgress, roomStats } = result
  const saving = pendingMission !== null

  return (
    <div className={styles.layout}>
      <section className={styles.card}>
        <div className={styles.resultTop}>
          <span className={styles.badge}><SystemIcon name="gift" size={14} /> 기도 마니또</span>
          <button type="button" className={styles.switchButton} onClick={switchName}>다른 이름으로 조회</button>
        </div>
        <h2>{result.room.title}</h2>
        <p className={styles.who}>{result.participant.name}님으로 조회했어요.</p>
        {result.room.note && <p className={styles.note}>{result.room.note}</p>}
      </section>

      {error && <div className={styles.feedback}><p role="alert">{error}</p></div>}

      <section className={`${styles.card} ${styles.highlight}`} aria-label="나의 마니또">
        <span className={styles.eyebrow}><SystemIcon name="heart" size={14} /> 나의 마니또</span>
        <strong className={styles.recipientName}>{result.recipientName ?? '아직 배정된 마니또가 없어요'}</strong>
        <p className={styles.copy}>오늘도 이 한 사람을 위해 이름을 부르며 기도해 보세요.</p>
      </section>

      <section className={styles.card} aria-label="내 미션 달성률">
        <div className={styles.progressHeader}>
          <h3>내 미션 달성률</h3>
          <span className={styles.percent}>{myProgress.percent}%</span>
        </div>
        <div
          className={styles.progressTrack}
          role="progressbar"
          aria-label="내 미션 달성률"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={myProgress.percent}
          aria-valuetext={`${myProgress.total}개 중 ${myProgress.completed}개 완료`}
        >
          <div className={styles.progressFill} style={{ width: `${myProgress.percent}%` }} />
        </div>
        <p className={styles.copy}>{myProgress.completed} / {myProgress.total}개 완료</p>
      </section>

      <section className={styles.card} aria-label="미션 체크리스트">
        <h3>오늘의 미션</h3>
        {!result.missionsAvailable && (
          <p className={styles.notice}>미션 저장 설정이 아직 준비 중이에요.</p>
        )}
        <div className={styles.missionGroups}>
          {manittoMakerMissionCategories.map((category) => {
            const groupMissions = result.missions.filter((mission) => resolveMissionCategory(mission) === category.id)
            if (groupMissions.length === 0) return null
            const groupDone = groupMissions.filter((mission) => result.completedMissions.includes(mission.id)).length
            return (
              <div
                key={category.id}
                className={styles.missionGroup}
                role="group"
                aria-label={category.label}
                data-category={category.id}
              >
                <div className={styles.groupHeader}>
                  <span className={`${styles.groupBadge} ${category.id === 'online' ? styles.groupBadgeOnline : styles.groupBadgeOffline}`}>
                    <SystemIcon name={category.id === 'online' ? 'sparkles' : 'people'} size={12} />
                    {category.label}
                  </span>
                  <span className={styles.groupCount} aria-label={`${category.label} ${groupMissions.length}개 중 ${groupDone}개 완료`}>
                    {groupDone} / {groupMissions.length}
                  </span>
                </div>
                <p className={styles.groupHint}>{category.hint}</p>
                <ul className={styles.missionList}>
                  {groupMissions.map((mission) => {
                    const checked = result.completedMissions.includes(mission.id)
                    const busy = pendingMission === mission.id
                    return (
                      <li key={mission.id}>
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={checked}
                          aria-busy={busy}
                          className={`${styles.missionRow} ${checked ? styles.missionRowDone : ''}`}
                          disabled={!result.missionsAvailable}
                          onClick={() => void toggleMission(mission.id)}
                        >
                          <span className={`${styles.checkBox} ${checked ? styles.checkBoxOn : ''}`} aria-hidden="true">
                            {checked && <SystemIcon name="check" size={16} />}
                          </span>
                          <span className={styles.missionText}>
                            <span className={styles.missionTitle}>
                              {mission.title}
                              {busy && <span className={styles.saving}>저장 중…</span>}
                            </span>
                            <span className={styles.missionDescription}>{mission.description}</span>
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
        </div>
        {saving && <span className="sr-only" role="status">미션 달성 정보를 저장하는 중…</span>}
      </section>

      <section className={styles.card} aria-label="우리 모임 평균 달성률">
        <div className={styles.progressHeader}>
          <h3>우리 모임 평균 달성률</h3>
          <span className={styles.percent}>{roomStats.averagePercent}%</span>
        </div>
        <div
          className={styles.progressTrack}
          role="progressbar"
          aria-label="우리 모임 평균 달성률"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={roomStats.averagePercent}
          aria-valuetext={`평균 ${roomStats.averagePercent}%`}
        >
          <div className={styles.progressFill} style={{ width: `${roomStats.averagePercent}%` }} />
        </div>
        <p className={styles.copy}>참여 {roomStats.participantCount}명 · 미션 시작 {roomStats.activeCount}명 · 총 {roomStats.totalChecks}/{roomStats.possibleChecks}개 완료</p>
      </section>

      <Link href={`/manitto/maker/${code}`} className={styles.backLink}>마니또 방으로 돌아가기</Link>
    </div>
  )
}
