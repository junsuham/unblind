'use client'

import Image from 'next/image'
import { useEffect, useState } from 'react'
import { SystemIcon } from '@/app/components/ui/SystemIcon'
import { missionCategories, missionDecks, type MissionCard, type MissionCategory } from '@/app/recreation/mission/missionCards'
import { parseRecreationParticipantNames, splitParticipantsIntoTeams } from '@/lib/recreationGames'
import styles from './public-kit.module.css'

type Team = ReturnType<typeof splitParticipantsIntoTeams>[number]
type DeckProgress = { card: MissionCard; remaining: MissionCard[] }

const categories = Object.keys(missionCategories) as MissionCategory[]
const presets = [{ label: '30초', seconds: 30 }, { label: '1분', seconds: 60 }, { label: '3분', seconds: 180 }, { label: '5분', seconds: 300 }]

function MissionPhoto({ card }: { card: MissionCard }) {
  const [failed, setFailed] = useState(false)

  if (!card.image) return null
  return (
    <figure className={styles.photo}>
      {failed
        ? <p>사진을 불러오지 못했어요. 아래 링크에서 원본을 볼 수 있어요.</p>
        : <Image src={card.image} alt="메뉴를 맞히는 미션 사진" width={900} height={680} onError={() => setFailed(true)} />}
      {card.source && card.photoCredit && (
        <figcaption>
          <a href={card.source} target="_blank" rel="noreferrer">사진: {card.photoCredit.author}</a>
          {' · '}
          <a href={card.photoCredit.licenseUrl} target="_blank" rel="noreferrer">{card.photoCredit.license}</a>
          {' · '}{card.photoCredit.modification}
        </figcaption>
      )}
    </figure>
  )
}

function DrawnMission({ card }: { card: MissionCard }) {
  const [revealed, setRevealed] = useState(false)
  return (
    <article data-testid="kit-mission-result" className={styles.missionResult}>
      <MissionPhoto card={card} />
      <h3>{card.image && !revealed ? '이 메뉴는 무엇일까요?' : card.title}</h3>
      <p>{card.instruction}</p>
      {card.image && !revealed && (
        <button type="button" className={styles.answerButton} onClick={() => setRevealed(true)}>정답 보기</button>
      )}
    </article>
  )
}

function MissionDraw() {
  const [category, setCategory] = useState<MissionCategory>('church')
  const [progress, setProgress] = useState<Partial<Record<MissionCategory, DeckProgress>>>({})
  const current = progress[category]

  function draw() {
    const deck = missionDecks[category]
    const round = current?.remaining.length
      ? current.remaining
      : deck
    const pool = round.filter((card) => card.id !== current?.card.id)
    if (!pool.length) return
    const index = Math.floor(Math.random() * pool.length)
    const card = pool[index]
    setProgress({ ...progress, [category]: { card, remaining: round.filter((item) => item.id !== card.id) } })
  }

  return (
    <section id="mission" className={styles.panel} aria-labelledby="kit-mission-title">
      <div className={styles.heading}>
        <span className={styles.iconChip}><SystemIcon name="dice" size={22} /></span>
        <div>
          <h2 id="kit-mission-title">랜덤 미션 뽑기</h2>
          <p>종류를 고르고 카드를 한 장 뽑아요.</p>
        </div>
      </div>
      <div className={styles.chips} role="group" aria-label="미션 종류">
        {categories.map((item) => (
          <button key={item} type="button" aria-pressed={category === item} onClick={() => setCategory(item)}>
            {missionCategories[item].label}
          </button>
        ))}
      </div>
      <div className={styles.missionOutput} aria-live="polite">
        {current && <DrawnMission key={current.card.id} card={current.card} />}
      </div>
      <button type="button" className={styles.primary} onClick={draw}>
        <SystemIcon name="shuffle" size={19} />
        {current ? '다른 미션 뽑기' : '미션 뽑기'}
      </button>
    </section>
  )
}

function PublicTeams() {
  const [input, setInput] = useState('')
  const [teamCount, setTeamCount] = useState(2)
  const [teams, setTeams] = useState<Team[]>([])
  const [error, setError] = useState('')

  function makeTeams(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const names = Array.from(new Set(parseRecreationParticipantNames(input)))
    if (names.length < teamCount) {
      setTeams([])
      setError(`${teamCount}팀을 나누려면 서로 다른 이름을 ${teamCount}명 이상 입력해주세요.`)
      return
    }
    setError('')
    setTeams(splitParticipantsIntoTeams(names, teamCount))
  }

  return (
    <section id="teams" className={styles.panel} aria-labelledby="kit-teams-title">
      <div className={styles.heading}>
        <span className={styles.iconChip}><SystemIcon name="people" size={22} /></span>
        <div>
          <h2 id="kit-teams-title">팀 편성</h2>
          <p>이름은 띄어쓰기, 쉼표, 줄바꿈으로 나눠 적어요.</p>
        </div>
      </div>
      <form className={styles.form} onSubmit={makeTeams}>
        <label htmlFor="kit-names">참가자 이름</label>
        <textarea id="kit-names" rows={3} maxLength={1200} value={input} placeholder="예: 은우 하람, 주원 다온" onChange={(event) => {
          setInput(event.currentTarget.value)
          setError('')
          setTeams([])
        }} />
        <div className={styles.teamActions}>
          <label className={styles.teamSelect} htmlFor="kit-team-count">
            <span>팀 개수</span>
            <select id="kit-team-count" value={teamCount} onChange={(event) => {
              setTeamCount(Number(event.currentTarget.value))
              setError('')
              setTeams([])
            }}>
              {[2, 3, 4, 5, 6, 7, 8].map((count) => <option value={count} key={count}>{count}팀</option>)}
            </select>
          </label>
          <button type="submit" className={styles.primary}>팀 나누기</button>
        </div>
        <p className={styles.privacyNote}>이름은 이 화면에서만 사용해요.</p>
      </form>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <div aria-live="polite">
        {teams.length > 0 && (
          <ul className={styles.teams} data-testid="kit-team-results">
            {teams.map((team) => (
              <li key={team.name}><strong>{team.name}</strong><span>{team.members.join(' · ')}</span></li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

function displayTime(milliseconds: number) {
  const seconds = Math.ceil(milliseconds / 1000)
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

function PublicTimer() {
  const [duration, setDuration] = useState(60)
  const [remaining, setRemaining] = useState(60_000)
  const [deadline, setDeadline] = useState<number | null>(null)
  const running = deadline !== null

  useEffect(() => {
    if (deadline === null) return
    const tick = () => {
      const rest = Math.max(0, deadline - Date.now())
      setRemaining(rest)
      if (rest === 0) setDeadline(null)
    }
    const interval = window.setInterval(tick, 200)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [deadline])

  function changeTime(next: number) {
    setDuration(next)
    setRemaining(next * 1000)
    setDeadline(null)
  }

  function toggle() {
    if (deadline !== null) {
      setRemaining(Math.max(0, deadline - Date.now()))
      setDeadline(null)
    } else {
      const rest = remaining || duration * 1000
      setRemaining(rest)
      setDeadline(Date.now() + rest)
    }
  }

  return (
    <section id="timer" className={styles.panel} aria-labelledby="kit-timer-title">
      <div className={styles.heading}>
        <span className={styles.iconChip}><SystemIcon name="timer" size={22} /></span>
        <div>
          <h2 id="kit-timer-title">타이머</h2>
          <p>진행 시간을 정해두면 한 사람씩 돌아가며 하기 편해요.</p>
        </div>
      </div>
      <div className={styles.chips} role="group" aria-label="타이머 시간 선택">
        {presets.map((preset) => (
          <button key={preset.seconds} type="button" aria-pressed={duration === preset.seconds} onClick={() => changeTime(preset.seconds)}>{preset.label}</button>
        ))}
      </div>
      <div className={styles.clock}>
        <span role="timer" aria-label="남은 시간">{displayTime(remaining)}</span>
        <p role="status">{remaining === 0 ? '시간 종료' : running ? '진행 중' : ''}</p>
      </div>
      <div className={styles.timerActions}>
        <button type="button" className={styles.primary} onClick={toggle}>
          <SystemIcon name={running ? 'pause' : 'play'} size={18} filled />
          {running ? '일시정지' : '시작'}
        </button>
        <button type="button" className={styles.secondary} onClick={() => changeTime(duration)}>초기화</button>
      </div>
    </section>
  )
}

export default function PublicKitTools() {
  return (
    <div className={styles.tools}>
      <MissionDraw />
      <PublicTeams />
      <PublicTimer />
    </div>
  )
}
