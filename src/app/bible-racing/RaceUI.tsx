'use client'

import { memo, useEffect, type CSSProperties, type ReactNode } from 'react'
import Link from 'next/link'
import { RACER_COLORS, raceDuration, type Racer } from '@/lib/bibleRacing/protocol'
import { isSoftwareWebGL } from '@/lib/bibleRacing/quality'
import styles from './racing.module.css'

const connectionLabels: Record<string,string> = {online:'연결됨', connecting:'연결 중', offline:'다시 연결 중', unconfigured:'서버 미설정'}
const startsOnDemand = Boolean(process.env.NEXT_PUBLIC_RACING_HEALTH_URL)

// Marks software-rendered sessions so CSS can skip backdrop blur over the canvas.
function QualityProbe() {
  useEffect(() => {
    if (isSoftwareWebGL()) document.documentElement.dataset.raceQuality = 'light'
  }, [])
  return null
}

export function RaceFrame({children, controller, connection, rtt, immersive = false, racing = false}: {children: ReactNode; controller?: boolean; connection: string; rtt: number | null; immersive?: boolean; racing?: boolean}) {
  return <main className={styles.frame} data-controller={controller || undefined} data-immersive={immersive || undefined} data-racing={racing || undefined}>
    <QualityProbe />
    {!immersive && <header className={styles.header}>
      <Link href="/" className={styles.back}>언블라인드</Link>
      <span className={styles.connection} data-online={connection === 'online'}>
        <i aria-hidden="true" /> {connectionLabels[connection]} {rtt !== null && <small>{rtt} ms</small>}
      </span>
    </header>}
    {children}
  </main>
}

export function RaceNotice({connection, error, retry, immersive = false}: {connection:string;error:string;retry:()=>void; immersive?: boolean}) {
  const alert = error || connection === 'unconfigured' || connection === 'offline'
  const content = <>
    {error && <p className={styles.alert} role="alert">{error}</p>}
    {connection === 'unconfigured' && <p className={styles.alert} role="alert">이 주소에는 경기 서버가 연결되어 있지 않아요. 진행자가 안내한 테스트 주소로 접속해 주세요.</p>}
    {connection === 'connecting' && startsOnDemand && !immersive && <p className={styles.subtle} role="status">경기 서버에 연결 중이에요. 잠들어 있던 서버는 시작하는 데 약 1분 걸릴 수 있어요.</p>}
    {connection === 'offline' && <p className={styles.alert} role="status">경기 서버에 다시 연결 중이에요. <button type="button" className={styles.textButton} onClick={retry}>지금 재시도</button></p>}
  </>
  if (!immersive) return content
  // During play only problems surface, floating over the scene instead of shrinking the full-screen race layout.
  return alert ? <div className={styles.noticeOverlay}>{content}</div> : null
}

function rankIcons(player: Racer, racing: boolean) {
  return [
    racing && player.rank === 1 ? '👑' : '',
    player.shield ? '🛡️' : '',
    player.effect === 'golden' || (player.boostTime ?? 0) > 0 ? '⚡' : '',
    player.effect === 'wind' ? '🌬️' : '',
    player.drafting ? '💨' : '',
    player.item ? '🎁' : '',
  ].filter(Boolean).join('')
}
type RankRowProps = {
  player: Racer
  final: boolean
  length: number
  selected: boolean
  pinging: boolean
  onSelect?: (id: string) => void
}

function sameRankRow(a: RankRowProps, b: RankRowProps) {
  if (a.final !== b.final || a.length !== b.length || a.selected !== b.selected || a.pinging !== b.pinging || a.onSelect !== b.onSelect) return false
  const p = a.player, q = b.player
  return p === q || (p.id === q.id && p.name === q.name && p.rank === q.rank && p.slot === q.slot &&
    p.status === q.status && p.finishMs === q.finishMs && p.connected === q.connected && p.s === q.s &&
    p.shield === q.shield && p.effect === q.effect && p.boostTime === q.boostTime &&
    p.drafting === q.drafting && p.item === q.item)
}

// A 50-player room sends 15 host snapshots per second. Each row re-renders only
// when its own distance, rank, status or effect badge actually changed.
const RankRow = memo(function RankRow({ player, final, length, selected, pinging, onSelect }: RankRowProps) {
  const racing = !final
  const content = <>
    <span className={styles.place}>{player.rank || '–'}</span><i aria-hidden="true" className={styles.dot} />
    <strong>{player.name}</strong>
    <span className={styles.rankIcons} aria-hidden="true">{rankIcons(player, racing)}</span>
    <span className={styles.playerStatus}>{player.status === 'finished' && player.finishMs !== null ? raceDuration(player.finishMs)
      : player.status === 'left' ? '이탈' : player.status === 'dnf' ? '미완주' : !player.connected ? '연결 끊김' : `${Math.min(100,Math.max(0,Math.round(player.s/length*100)))}%`}</span>
  </>
  return <li data-selected={selected || undefined}
    data-ping={pinging || undefined}
    data-podium={racing && player.rank >= 1 && player.rank <= 3 ? player.rank : undefined}
    style={{'--racer': RACER_COLORS[player.slot % RACER_COLORS.length]} as CSSProperties}>
    {onSelect
      ? <button type="button" className={styles.rankRow} aria-pressed={selected} aria-label={`${player.name} 카메라 추적`}
          onClick={() => onSelect(player.id)}>{content}</button>
      : <div className={styles.rankRowStatic}>{content}</div>}
    {!final && <progress className={styles.progress} max={length} value={Math.max(0,Math.min(length,player.s))} aria-label={`${player.name} 진행`} />}
  </li>
}, sameRankRow)

export function RankList({players, final = false, length, dense = false, selectedId = null, pingIds, onSelectPlayer}: {
  players: Racer[]
  final?: boolean
  length: number
  dense?: boolean
  selectedId?: string | null
  pingIds?: string[]
  onSelectPlayer?: (id: string) => void
}) {
  const sorted = [...players].sort((a,b) => (a.rank || 99) - (b.rank || 99) || a.slot-b.slot)
  const many = players.length > 24
  const pinging = new Set(pingIds ?? [])
  return <ol className={`${styles.roster} ${dense ? styles.rosterDense : ''} ${many ? styles.rosterMany : ''}`}
    data-dense={dense || undefined} data-many={many || undefined} aria-label={final ? '최종 순위' : '현재 순위'}>
    {sorted.map(player => <RankRow key={player.id} player={player} final={final} length={length}
      selected={selectedId === player.id} pinging={pinging.has(player.id)} onSelect={onSelectPlayer} />)}
  </ol>
}
