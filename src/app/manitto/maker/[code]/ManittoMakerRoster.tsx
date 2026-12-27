import { useState, type FormEvent, type ReactNode } from 'react'
import type { ManittoMakerSubmissionStats } from '@/lib/manittoMakerShared'
import styles from './manittoMakerRoom.module.css'

export type RosterPerson = {
  id: string
  name: string
  invitePending: boolean
  hasSubmittedStory: boolean
}

type Props = {
  people: RosterPerson[]
  completed: boolean
  pending: boolean
  hasSpace: boolean
  storiesAvailable: boolean
  submissionStats?: ManittoMakerSubmissionStats
  revealPanel?: ReactNode
  add: (name: string) => Promise<boolean>
  addLate: (name: string) => Promise<boolean>
  rename: (participantId: string, name: string) => Promise<boolean>
  remove: (person: RosterPerson) => Promise<void>
  prepareInvite: (person: RosterPerson) => Promise<void>
  prepareReinvite: (person: RosterPerson) => Promise<void>
}

export function ManittoMakerRoster({ people, completed, pending, hasSpace, storiesAvailable, submissionStats, revealPanel, add, addLate, rename, remove, prepareInvite, prepareReinvite }: Props) {
  const [newName, setNewName] = useState('')
  const [lateName, setLateName] = useState('')
  const [editing, setEditing] = useState<RosterPerson | null>(null)

  async function addParticipant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (newName.trim() && await add(newName)) setNewName('')
  }

  async function addLateParticipant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (lateName.trim() && await addLate(lateName)) setLateName('')
  }

  async function saveParticipant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (editing?.name.trim() && await rename(editing.id, editing.name)) setEditing(null)
  }

  return (
    <>
      {completed && submissionStats && (
        <div className={styles.storySummary} aria-label="진짜 진짜 가짜 제출 현황">
          <div className={styles.storySummaryHead}>
            <h3>진짜 진짜 가짜 제출 현황</h3>
            <strong className={styles.storyPercent}>{storiesAvailable ? `${submissionStats.percent}%` : '—'}</strong>
          </div>
          {storiesAvailable ? (
            <>
              <div
                className={styles.storyTrack}
                role="progressbar"
                aria-label="진짜 진짜 가짜 제출 현황"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={submissionStats.percent}
                aria-valuetext={`${submissionStats.participantCount}명 중 ${submissionStats.submittedCount}명 제출`}
              >
                <span className={styles.storyFill} style={{ width: `${submissionStats.percent}%` }} />
              </div>
              <p className={styles.storyMeta}>{submissionStats.submittedCount} / {submissionStats.participantCount}명 제출</p>
            </>
          ) : (
            <p className={styles.hint}>이야기 저장 설정이 아직 준비 중이에요. 조금 뒤 다시 확인해주세요.</p>
          )}
        </div>
      )}
      {revealPanel}
      <h3>{completed ? '개인 초대 보내기' : '참가자 명단'}</h3>
      <p className={styles.copy}>{completed
        ? '개인 초대를 등록한 사람만 자기 결과를 볼 수 있어요. 기본 화면에선 결과가 가려져 있어요. 모임 진행 시 위 \'매칭 · 정답 공개\' 버튼으로 확인할 수 있어요. 기기를 바꿨거나 링크를 잃어버렸을 때만 \'링크 재발급\'을 눌러 주세요.'
        : '방장이 직접 이름을 넣거나 공통 입장 링크를 나눌 수 있어요. 기기를 바꿨거나 링크를 잃어버린 참가자만 \'링크 재발급\'을 눌러 주세요.'}</p>
      {!completed && (
        <form className={styles.addForm} onSubmit={(event) => void addParticipant(event)}>
          <label className="sr-only" htmlFor="manitto-participant-name">참가자 이름</label>
          <input id="manitto-participant-name" required maxLength={24} value={newName} placeholder="참가자 이름"
            onChange={(event) => setNewName(event.target.value)} disabled={!hasSpace} />
          <button type="submit" className={styles.primary} disabled={pending || !hasSpace || !newName.trim()}>추가</button>
        </form>
      )}
      {people.length > 0 ? (
        <ul className={styles.roster} role="list">
          {people.map((person) => (
            <li key={person.id}>
              {editing?.id === person.id && !completed ? (
                <form className={styles.editForm} onSubmit={(event) => void saveParticipant(event)}>
                  <input aria-label="변경할 참가자 이름" required maxLength={24} value={editing.name}
                    onChange={(event) => setEditing({ ...editing, name: event.target.value })} />
                  <button type="submit" className={styles.rowAction} disabled={pending || !editing.name.trim()}>저장</button>
                  <button type="button" className={styles.rowAction} onClick={() => setEditing(null)}>취소</button>
                </form>
              ) : (
                <>
                  <div className={styles.rosterName}>
                    <strong>{person.name}</strong>
                    <span>{person.invitePending ? '개인 초대 대기' : '참가 등록 완료'}</span>
                  </div>
                  {completed && (
                    <span className={styles.storyChip} data-complete={person.hasSubmittedStory ? 'true' : undefined}>
                      {person.hasSubmittedStory ? '제출 완료' : '미제출'}
                    </span>
                  )}
                  <div className={styles.rowActions}>
                    {person.invitePending ? (
                      <button type="button" className={styles.rowAction} aria-label={`${person.name}님 개인 초대`}
                        disabled={pending} onClick={() => void prepareInvite(person)}>개인 초대</button>
                    ) : (
                      <button type="button" className={styles.rowAction} aria-label={`${person.name}님 링크 재발급`}
                        disabled={pending} onClick={() => void prepareReinvite(person)}>링크 재발급</button>
                    )}
                    {!completed && <>
                      <button type="button" className={styles.rowAction} aria-label={`${person.name}님 이름 수정`}
                        disabled={pending} onClick={() => setEditing(person)}>수정</button>
                      <button type="button" className={styles.removeAction} aria-label={`${person.name}님 제외`}
                        disabled={pending} onClick={() => void remove(person)}>제외</button>
                    </>}
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : <p className={styles.empty}>아직 참가자가 없어요.</p>}
      {completed && (
        <div className={styles.lateBlock}>
          <h4 className={styles.lateTitle}>지각 참가자 추가</h4>
          <p className={styles.hint}>{hasSpace
            ? '추첨 후 합류한 사람을 명단에 넣어요. 기존 참가자 중 1명(비공개)의 마니또가 이 사람으로 바뀌고, 나머지는 그대로 유지돼요.'
            : '모집 인원이 가득 차 지각 참가자를 더 추가할 수 없어요.'}</p>
          <form className={styles.addForm} onSubmit={(event) => void addLateParticipant(event)}>
            <label className="sr-only" htmlFor="manitto-late-name">지각 참가자 이름</label>
            <input id="manitto-late-name" required maxLength={24} value={lateName} placeholder="지각 참가자 이름"
              onChange={(event) => setLateName(event.target.value)} disabled={!hasSpace || pending} />
            <button type="submit" className={styles.primary} disabled={pending || !hasSpace || !lateName.trim()}>지각 추가</button>
          </form>
        </div>
      )}
    </>
  )
}
