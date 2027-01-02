'use client'

import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent } from 'react'
import { PING_RULES, RACER_COLORS, normalizeRoomCode, raceDuration, racerColorName } from '@/lib/bibleRacing/protocol'
import { normalizeSteer, screenRoll, smoothRoll, STEERING_HZ } from '@/lib/bibleRacing/steering'
import { RaceFrame, RaceNotice } from './RaceUI'
import { useRaceSocket } from './useRaceSocket'
import styles from './racing.module.css'

type Mode = 'pending' | 'touch' | 'tilt'
type SensorStatus = 'idle' | 'waiting' | 'live' | 'unavailable'
type Action = 'left' | 'right' | 'boost' | 'brake'
const neutral = (): Record<Action, boolean> => ({left:false,right:false,boost:false,brake:false})
// Same 8 rear-view rider sprites the 3D sleds use (slot % 8).
const riderNames = ['david', 'esther', 'joseph', 'ruth', 'moses', 'deborah', 'john', 'mary'] as const
const PING_RING_RADIUS = 43
const PING_RING_CIRCUMFERENCE = 2 * Math.PI * PING_RING_RADIUS
const eventLabels: Record<string,string> = {collision:'장애물에 부딪혔어요',fall:'코스 이탈 — 복귀 중',respawn:'체크포인트로 복귀',jump:'점프!',land:'착지',checkpoint:'체크포인트 통과',boost:'부스트!',finish:'결승 통과!',lead:'1위로 올라섰어요! 🔥',item:'축복 오브 획득!',wind:'순풍 가속!',golden:'황금 대시!',shield:'보호막 발동!',block:'보호막이 장애물을 막았어요!'}
const itemLabels: Record<string,string> = {shield:'보호막 오브',wind:'순풍 오브',golden:'황금 대시 오브'}
const hapticPatterns: Record<string, number | number[]> = {
  collision: 70, fall: 90, respawn: [30, 40, 30], jump: 25, land: 30,
  boost: [40, 30, 60], wind: [35, 25, 55], golden: [50, 30, 80], item: 25, shield: 35, block: [30, 25, 30],
  checkpoint: 20, finish: [90, 50, 120], lead: [120, 60, 120],
}
const controlPreference = 'bible-racing:touch-preference'

function initialMode(): Mode {
  try { return sessionStorage.getItem(controlPreference) === '1' ? 'touch' : 'pending' }
  catch { return 'pending' }
}

function orientationAngle() {
  return window.screen.orientation?.angle ?? Number((window as Window & {orientation?:number}).orientation ?? 0)
}

const slotColorOf = (slot: number | undefined) => RACER_COLORS[(slot ?? 0) % RACER_COLORS.length]

// −3m for the racer ahead, +2m for the racer behind, 0m when level.
function gapText(gap: number) {
  const meters = Math.round(gap)
  if (meters < 0) return `−${Math.abs(meters)}m`
  if (meters > 0) return `+${meters}m`
  return '0m'
}

export default function RaceController({initialCode}: {initialCode:string}) {
  const {connection,session,room,error,setError,rtt,send,retry} = useRaceSocket('player',initialCode)
  const [code,setCode] = useState(initialCode)
  const [name,setName] = useState('')
  const [mode,setMode] = useState<Mode>(initialMode)
  const [sensor,setSensor] = useState<SensorStatus>('idle')
  const [centered,setCentered] = useState(false)
  const [sensitivity,setSensitivity] = useState(1)
  const [reverse,setReverse] = useState(false)
  const [steer,setSteer] = useState(0)
  const [heldKeys,setHeldKeys] = useState(neutral)
  const [joinPending,setJoinPending] = useState(false)
  const [info,setInfo] = useState('')
  // "📍 여기!" ping cooldown: the local 5 s window starts on tap, the server's
  // pingReadyAt extends it (authoritative across reconnects/reloads). A 10 Hz
  // tick only runs during racing to drive the ring countdown.
  const [nowTick,setNowTick] = useState(0)
  // The last tap's local cooldown target, tagged with the round it belongs to.
  const [pingPress,setPingPress] = useState<{round: string; until: number}>({round: '', until: 0})
  const seq = useRef(0)
  const modeRef = useRef<Mode>(mode)
  const actions = useRef(neutral())
  const pointers = useRef(new Map<number,Action>())
  const center = useRef<number | null>(null)
  const roll = useRef<number | null>(null)
  const latestSample = useRef(0)
  const angle = useRef<number | null>(null)
  const permissionAttempt = useRef(0)
  const fallbackTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const status = useRef<SensorStatus>('idle')
  const raceActive = room?.phase === 'racing'
  const me = room?.players.find(p => p.id === session?.playerId)
  const controlFin = me?.status === 'finished' || me?.status === 'dnf' || me?.status === 'left'
  const needsUnready = Boolean(me?.ready && (room?.phase === 'lobby' || room?.phase === 'countdown'))
  // Phone snapshots carry only this rider plus race-wide summaries; the
  // fallbacks keep the controller compatible with full-roster host snapshots.
  const totalRacers = room ? (room.totalRacers ?? room.players.filter(p => p.status !== 'left').length) : 0
  const leadS = room ? (room.leadS ?? room.players.reduce((top, p) => p.status === 'racing' ? Math.max(top, p.s) : top, 0)) : 0
  const myPct = me && room ? Math.min(100, Math.max(0, (me.s / Math.max(1, room.courseLength)) * 100)) : 0
  const previousEvent = useRef<{eventId: number; event: string | null} | null>(null)

  // Reset the local ping cooldown with every new round/room (keyed by round,
  // so no effect is needed: an old round's timestamp is simply ignored).
  const roundKey = `${room?.code ?? ''}:${room?.round ?? 0}`
  const mePingReadyAt = me?.pingReadyAt ?? 0
  const serverMs = room?.serverMs ?? 0

  useEffect(() => {
    if (!raceActive) return
    const timer = setInterval(() => setNowTick(performance.now()), 100)
    return () => clearInterval(timer)
  }, [raceActive])

  const localPingLeft = raceActive && pingPress.round === roundKey
    ? Math.max(0, pingPress.until - nowTick)
    : 0
  // Server remaining time uses the snapshot clock (5 Hz), so it stays right
  // after a reconnect even before the first tap in this tab.
  const serverPingLeft = raceActive && mePingReadyAt && serverMs ? Math.max(0, mePingReadyAt - serverMs) : 0
  const pingLeft = Math.max(localPingLeft, serverPingLeft)
  const pingCooling = pingLeft > 0

  useEffect(() => {
    if (!me) { previousEvent.current = null; return }
    const previous = previousEvent.current
    previousEvent.current = {eventId: me.eventId, event: me.event}
    if (!previous || previous.eventId === me.eventId || !me.event) return
    const pattern = hapticPatterns[me.event]
    if (pattern && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(pattern) } catch { /* haptics are optional */ }
    }
  }, [me])

  const emit = useCallback((value:number, active:boolean) => {
    send({type:'input', seq:++seq.current, steer:value, boost:active && actions.current.boost,
      brake:active && actions.current.brake, active, clientMs:performance.now()})
  }, [send])

  const switchTouch = useCallback((reason = '') => {
    permissionAttempt.current++
    clearTimeout(fallbackTimer.current)
    modeRef.current = 'touch'
    status.current = reason ? 'unavailable' : 'idle'
    center.current = null
    setMode('touch')
    try { sessionStorage.setItem(controlPreference,'1') } catch { /* optional preference */ }
    setSensor(status.current)
    setCentered(false)
    setInfo(reason)
  }, [])

  const enableTilt = async () => {
    if (!window.isSecureContext || !('DeviceOrientationEvent' in window)) {
      switchTouch('기울기를 쓰려면 센서를 지원하는 휴대폰에서 HTTPS 주소를 열어 주세요. 지금은 터치로 조향할 수 있어요.')
      return
    }
    const generation = ++permissionAttempt.current
    const Motion = window.DeviceOrientationEvent as typeof DeviceOrientationEvent & {requestPermission?:()=>Promise<string>}
    try {
      if (typeof Motion.requestPermission === 'function' && await Motion.requestPermission() !== 'granted') {
        if (generation === permissionAttempt.current) switchTouch('센서 권한이 거부되어 터치 조향으로 전환했어요.')
        return
      }
    } catch {
      if (generation === permissionAttempt.current) switchTouch('센서에 접근할 수 없어 터치 조향으로 전환했어요.')
      return
    }
    if (generation !== permissionAttempt.current) return
    if (needsUnready) send({type:'ready',ready:false})
    clearTimeout(fallbackTimer.current)
    modeRef.current = 'tilt'
    try { sessionStorage.removeItem(controlPreference) } catch { /* optional preference */ }
    status.current = 'waiting'
    center.current = null
    roll.current = null
    latestSample.current = 0
    setMode('tilt')
    setSensor('waiting')
    setCentered(false)
    setInfo('센서 값을 확인하고 있어요. 휴대폰을 살짝 기울여 보세요.')
    fallbackTimer.current = setTimeout(() => {
      if (status.current === 'waiting') switchTouch('센서 신호가 없어 터치 조향으로 전환했어요.')
    }, 2700)
  }

  const calibrate = () => {
    if (roll.current === null) {
      setInfo('기울기 신호를 받은 뒤 다시 맞춰 주세요.')
      return
    }
    center.current = roll.current
    setCentered(true)
    setInfo('중앙을 맞췄어요. 좌우로 기울여 방향 표시를 확인하세요.')
  }

  useEffect(() => {
    function resetOrientation() {
      roll.current = null
      center.current = null
      latestSample.current = 0
      setCentered(false)
      setSteer(0)
      setInfo('화면이 회전했어요. 휴대폰을 자연스럽게 잡고 중앙을 다시 맞춰 주세요.')
      if (needsUnready) send({type:'ready',ready:false})
    }
    function handleOrientation(event: DeviceOrientationEvent) {
      if (modeRef.current !== 'tilt' || document.hidden || event.beta === null || event.gamma === null || !Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) return
      const now = performance.now()
      const currentAngle = orientationAngle()
      if (angle.current !== null && angle.current !== currentAngle) resetOrientation()
      angle.current = currentAngle
      const sample = screenRoll(event.beta,event.gamma,currentAngle)
      roll.current = smoothRoll(roll.current,sample,now-latestSample.current)
      latestSample.current = now
      if (status.current !== 'live') {
        clearTimeout(fallbackTimer.current)
        status.current = 'live'
        setSensor('live')
        setInfo('휴대폰을 편하게 잡고 중앙을 맞춰 주세요.')
      }
    }
    function orientationChanged() {
      if (modeRef.current !== 'tilt') return
      const next = orientationAngle()
      if (next !== angle.current) { angle.current = next; resetOrientation() }
    }
    function stopInput() {
      pointers.current.clear()
      actions.current = neutral()
      setHeldKeys(neutral())
      setSteer(0)
      if (modeRef.current === 'tilt') { roll.current = null; latestSample.current = 0 }
      if (raceActive && !controlFin) emit(0,false)
    }
    function hide() {
      if (!document.hidden) return
      stopInput()
      if (needsUnready) send({type:'ready',ready:false})
    }
    window.addEventListener('deviceorientation',handleOrientation)
    window.addEventListener('orientationchange',orientationChanged)
    window.screen.orientation?.addEventListener('change',orientationChanged)
    document.addEventListener('visibilitychange',hide)
    window.addEventListener('pagehide',stopInput)
    window.addEventListener('blur',stopInput)
    return () => {
      window.removeEventListener('deviceorientation',handleOrientation)
      window.removeEventListener('orientationchange',orientationChanged)
      window.screen.orientation?.removeEventListener('change',orientationChanged)
      document.removeEventListener('visibilitychange',hide)
      window.removeEventListener('pagehide',stopInput)
      window.removeEventListener('blur',stopInput)
    }
  }, [controlFin,emit,needsUnready,raceActive,send])

  useEffect(() => () => { permissionAttempt.current++; clearTimeout(fallbackTimer.current) }, [])

  useEffect(() => {
    if (!session) return
    const timer = setInterval(() => {
      if (document.hidden) return
      const lag = performance.now() - latestSample.current
      const leftRight = Number(actions.current.right) - Number(actions.current.left)
      const calibrated = modeRef.current === 'tilt' && center.current !== null
      const valid = calibrated && roll.current !== null && lag <= 850
      const next = modeRef.current === 'touch' ? leftRight : valid ? normalizeSteer(roll.current!,center.current!,sensitivity,reverse) : 0
      setSteer(next)
      if (connection === 'online' && raceActive && !controlFin) emit(next,modeRef.current === 'touch' || calibrated)
    }, 1000 / STEERING_HZ)
    return () => clearInterval(timer)
  }, [connection,controlFin,emit,raceActive,reverse,sensitivity,session])

  useEffect(() => {
    if (!joinPending) return
    const t = setTimeout(() => setJoinPending(false), 750)
    return () => clearTimeout(t)
  }, [joinPending])

  function setAction(action:Action, active:boolean) {
    if (actions.current[action] === active) return
    actions.current = {...actions.current,[action]:active}
    setHeldKeys(actions.current)
  }

  function pointerDown(event:PointerEvent<HTMLButtonElement>,action:Action) {
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    pointers.current.set(event.pointerId,action)
    setAction(action,true)
  }

  function pointerUp(event:PointerEvent<HTMLButtonElement>) {
    const action = pointers.current.get(event.pointerId)
    pointers.current.delete(event.pointerId)
    if (action && !Array.from(pointers.current.values()).includes(action)) setAction(action,false)
  }

  function control(action:Action, label:string, ariaLabel=label) {
    return <button type="button" className={styles.control} data-held={heldKeys[action] || undefined} aria-label={ariaLabel} aria-pressed={heldKeys[action]}
      onPointerDown={e => pointerDown(e,action)} onPointerUp={pointerUp} onPointerCancel={pointerUp} onLostPointerCapture={pointerUp}
      onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setAction(action,true) } }}
      onKeyUp={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setAction(action,false) } }}
      onContextMenu={e => e.preventDefault()}>{label}</button>
  }

  function join(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (code.length !== 6) { setError('방 코드 6자리를 입력해 주세요.'); return }
    if (send({type:'join',code,name})) setJoinPending(true)
    else setError('서버에 연결된 뒤 다시 시도해 주세요.')
  }

  const pingReady = raceActive && !controlFin && pingLeft <= 0 && connection === 'online'
  function sendPing() {
    if (!pingReady) return
    if (!send({type:'ping'})) return
    const now = performance.now()
    setPingPress({round: roundKey, until: now + PING_RULES.cooldownMs})
    setNowTick(now)
    try { navigator.vibrate?.(35) } catch { /* haptics are optional */ }
  }

  const showLobby = room?.phase === 'lobby'
  const showResult = room?.phase === 'results' || controlFin
  const raceView = Boolean(raceActive && me && room && !controlFin)
  const canReady = connection === 'online' && (mode === 'touch' || centered)
  const turn = Math.abs(steer) < .05 ? '중앙' : steer < 0 ? '왼쪽' : '오른쪽'
  const slotColor = me ? slotColorOf(me.slot) : RACER_COLORS[0]
  const riderArt = me ? `/racing/v1/riders/${riderNames[me.slot % riderNames.length]}.webp` : ''
  const ahead = room?.ahead ?? null
  const behind = room?.behind ?? null
  const leadGap = room && me ? Math.max(0, Math.round(room.leadGapMeters ?? (leadS - me.s))) : 0
  const leaderPct = room ? Math.min(100, Math.max(0, (leadS / Math.max(1, room.courseLength)) * 100)) : 0
  const pingRingOffset = PING_RING_CIRCUMFERENCE * (1 - Math.min(1, Math.max(0, pingLeft / PING_RULES.cooldownMs)))

  const modeButtons = <div className={styles.actions}>
    <button type="button" className={mode === 'pending' ? styles.primary : styles.button} aria-pressed={mode === 'tilt'} onClick={enableTilt} disabled={sensor === 'waiting' || mode === 'tilt'}>기울기 켜기</button>
    <button type="button" className={styles.button} aria-pressed={mode === 'touch'} onClick={() => switchTouch()} disabled={mode === 'touch'}>터치 조향</button>
  </div>

  const controlExtras = (compactInfo = false) => <>
    {mode === 'tilt' && <button type="button" className={styles.button} onClick={calibrate} disabled={sensor !== 'live'}>중앙 맞추기</button>}
    {info && !(compactInfo && sensor === 'live') && <p className={styles.subtle} role="status">{info}</p>}
    <div className={styles.steer} aria-label={`조향 ${turn}`}>
      <span className={styles.needle} style={{ transform:`translateX(${steer * 112}px)` }} /><strong>{turn}</strong>
    </div>
  </>

  return <RaceFrame controller connection={connection} rtt={rtt} racing={raceView}>
    <section className={styles.hero} data-compact={raceView || undefined}>
      <p className={styles.kicker}>BIBLE RACING · CONTROLLER</p>
      <h1>{me ? '내 썰매 핸들' : '바이블레이싱 참가'}</h1>
      {me && !raceView && <p>{me.name} · 방 {room?.code}</p>}
    </section>
    <RaceNotice connection={connection} error={error} retry={retry} />
    {!session && <form className={styles.card} onSubmit={join}>
      <label className={styles.field}>방 코드
        <input value={code} onChange={e => setCode(normalizeRoomCode(e.target.value))} autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={6} placeholder="6자리" required />
      </label>
      <label className={styles.field}>참가 이름
        <input value={name} onChange={e => setName(e.target.value)} autoComplete="off" minLength={2} maxLength={16} placeholder="별명 2~16자" required />
      </label>
      <button type="submit" className={styles.primary} disabled={connection !== 'online' || joinPending}>참가하기</button>
    </form>}
    {session && !room && <p className={styles.subtle}>참가 정보를 확인 중이에요.</p>}
    {session && room && !me && <p className={styles.alert}>이 경기에서 참가 정보를 찾을 수 없어요. 다시 참가해 주세요.</p>}
    {session && me && room && <>
      {showResult ? <section className={styles.card}>
        <h2>{me.status === 'finished' ? '완주!' : '레이스 종료'}</h2>
        <p>{me.status === 'finished' && me.finishMs !== null ? `${me.rank}위 · ${raceDuration(me.finishMs)}` : '이번 라운드는 미완주로 기록됐어요.'}</p>
      </section> : raceView ? <>
        {/* ② 경기 중: 내 색 미니 아바타 + 순위/진행률, 실시간 앞·뒤 미니 레인, 📍 여기! 핑 */}
        <section className={`${styles.card} ${styles.raceTopCard}`} style={{'--slot': slotColor} as CSSProperties}>
          <div className={styles.raceWho}>
            <span className={styles.miniAvatar}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={riderArt} alt="" draggable={false} />
            </span>
            <div className={styles.raceWhoText}>
              <strong>{me.name}</strong>
              <small>방 {room.code} · 내 색 #{slotColor.slice(1)}</small>
            </div>
            <span className={styles.modePill} data-mode={mode === 'tilt' ? 'tilt' : 'touch'}>
              <i aria-hidden="true" /> {mode === 'tilt' ? '기울기 조향' : mode === 'touch' ? '터치 조향' : '조향 대기'}
            </span>
          </div>
          <div className={styles.rankRowBig} data-testid="race-my-rank">
            <p className={styles.myRank}><strong>{me.rank || '–'}</strong><span>위 / {totalRacers}명</span></p>
            <p className={styles.myPct}><strong>{Math.round(myPct)}%</strong><span>코스 진행</span></p>
          </div>
          <div className={styles.effectBadges}>
            {me.shield && <span className={styles.effectBadge} data-kind="shield">🛡️ 보호 중</span>}
            {me.effect === 'golden' && <span className={styles.effectBadge} data-kind="golden">⚡ 황금 대시!</span>}
            {me.effect === 'wind' && <span className={styles.effectBadge} data-kind="wind">🌬️ 순풍 가속!</span>}
            {me.drafting && <span className={styles.effectBadge} data-kind="draft">💨 바람 타는 중!(슬립스트림)</span>}
            {me.item && <span className={styles.effectBadge} data-kind="item">🎁 {itemLabels[me.item]}</span>}
          </div>
        </section>
        <section className={`${styles.card} ${styles.laneCard}`} data-testid="race-mini-lane">
          <div className={styles.laneHead}>
            <h2>실시간 앞·뒤 미니 레인</h2>
            <span className={styles.liveBadge}><i aria-hidden="true" /> LIVE</span>
          </div>
          <div className={styles.leadChip} data-leader={ahead ? undefined : 'true'} data-testid="race-lead-chip">
            👑 {ahead ? (leadGap > 0 ? `선두 −${leadGap}m` : '선두와 동률!') : '내가 선두!'}
          </div>
          <div className={styles.laneRows}>
            {ahead ? <div className={styles.laneRow} data-side="ahead" style={{'--row': slotColorOf(ahead.slot)} as CSSProperties}>
              <i className={styles.laneDot} aria-hidden="true" />
              <span className={styles.laneWho}>앞 {ahead.rank}위 · {ahead.name}</span>
              <strong className={styles.laneGap}>{gapText(ahead.gapMeters)}</strong>
            </div> : <div className={styles.laneRow} data-empty="true">
              <i className={styles.laneDot} aria-hidden="true" />
              <span className={styles.laneWho}>앞선 주자가 없어요 — 내가 선두!</span>
            </div>}
            <div className={styles.laneRow} data-me="true" data-testid="race-lane-me" style={{'--row': slotColor} as CSSProperties}>
              <i className={styles.laneDot} aria-hidden="true" />
              <span className={styles.laneWho}>나 {me.rank || '–'}위 · {me.name}</span>
              <em className={styles.laneMeTag}>내 위치</em>
            </div>
            {behind ? <div className={styles.laneRow} data-side="behind" style={{'--row': slotColorOf(behind.slot)} as CSSProperties}>
              <i className={styles.laneDot} aria-hidden="true" />
              <span className={styles.laneWho}>뒤 {behind.rank}위 · {behind.name}</span>
              <strong className={styles.laneGap}>{gapText(behind.gapMeters)}</strong>
            </div> : <div className={styles.laneRow} data-empty="true">
              <i className={styles.laneDot} aria-hidden="true" />
              <span className={styles.laneWho}>뒤 주자가 없어요 — 꼴찌 탈출!</span>
            </div>}
          </div>
          {/* 하나로 합친 코스 전체 진행 바: 출발 · 선두 · 내 위치 · 결승 */}
          <div className={styles.courseBar} aria-label={`코스 진행 ${Math.round(myPct)}%`}>
            <span className={styles.courseEnd}>출발</span>
            <div className={styles.courseRail}>
              <i className={styles.courseLeader} style={{ left:`${leaderPct}%` }} aria-hidden="true" />
              <i className={styles.courseMe} style={{ left:`${myPct}%`, background:slotColor }} aria-hidden="true" />
            </div>
            <span className={styles.miniFlag} aria-hidden="true">🏁</span>
          </div>
        </section>
        {!room.hostConnected && <p className={styles.alert}>큰 화면의 연결이 끊겼어요. 진행자를 기다리는 중입니다.</p>}
        <div className={styles.deck}>
          <div className={styles.deckMain}>
            {modeButtons}
            {controlExtras(true)}
            {mode === 'touch' && <div className={styles.controls}>{control('left','←','왼쪽으로 조향')}{control('right','→','오른쪽으로 조향')}</div>}
            <div className={styles.controls}>{control('brake','브레이크')}{control('boost','부스트')}</div>
            <progress className={styles.progress} max={1} value={Math.min(1,Math.max(0,me.boost ?? 0))} aria-label="부스트 잔량" />
            {me.item && <p className={styles.subtle}>🎁 {itemLabels[me.item]} — 부스트 버튼을 누르거나 0.6초 뒤 자동으로 발동해요.</p>}
            {me.event && eventLabels[me.event] && <p className={styles.subtle} role="status">{eventLabels[me.event]}</p>}
          </div>
          <div className={styles.pingDock}>
            <button type="button" className={styles.pingButton} data-testid="race-ping"
              data-cooling={pingCooling || undefined} disabled={!pingReady}
              onClick={sendPing} aria-label={pingLeft > 0 ? `여기! 핑 쿨다운 ${Math.ceil(pingLeft / 1000)}초` : '여기! 핑 보내기'}>
              <svg viewBox="0 0 100 100" aria-hidden="true">
                <circle className={styles.pingRingTrack} cx="50" cy="50" r={PING_RING_RADIUS} />
                {pingLeft > 0 && <circle className={styles.pingRingValue} cx="50" cy="50" r={PING_RING_RADIUS}
                  strokeDasharray={PING_RING_CIRCUMFERENCE} strokeDashoffset={pingRingOffset} transform="rotate(-90 50 50)" />}
              </svg>
              {pingLeft > 0
                ? <><strong>{Math.ceil(pingLeft / 1000)}초</strong><small>쿨다운</small></>
                : <><span className={styles.pingPin} aria-hidden="true">📍</span><strong>여기!</strong></>}
            </button>
            <span className={styles.pingCaption}>{pingLeft > 0 ? '쿨다운' : '핑 보내기'}</span>
          </div>
        </div>
        {mode === 'tilt' && <details className={styles.settings}>
          <summary>조향 설정</summary>
          <label>감도 {sensitivity.toFixed(1)} <input type="range" min="0.6" max="1.6" step="0.1" value={sensitivity} onChange={e => setSensitivity(Number(e.target.value))} /></label>
          <label><input type="checkbox" checked={reverse} onChange={e => setReverse(e.target.checked)} /> 좌우 반전</label>
        </details>}
      </> : <>
        {/* ③ 로비 각인: 내 슬롯 색 스와치 + 실제 라이더 도트 캐릭터 + 별명 + 찾기 안내 */}
        <section className={`${styles.card} ${styles.identityCard}`} style={{'--slot': slotColor} as CSSProperties} data-testid="race-identity">
          <div className={styles.identityTop}>
            <span className={styles.swatchBig} aria-hidden="true" />
            <div className={styles.identityColor}>
              <small>내 슬롯 색</small>
              <strong>#{slotColor.slice(1)} · {racerColorName(slotColor)}</strong>
            </div>
            <span className={styles.partyPill}>{totalRacers}명 레이스</span>
          </div>
          <div className={styles.riderStage} aria-hidden="true">
            <span className={styles.riderRingOuter} />
            <span className={styles.riderRingInner} />
            <span className={styles.riderShadow} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className={styles.riderArt} src={riderArt} alt="" draggable={false} />
          </div>
          <p className={styles.riderName}><i className={styles.slotDot} aria-hidden="true" /><strong>{me.name}</strong><span>내 캐릭터</span></p>
          <p className={styles.findHint}><i className={styles.slotDot} aria-hidden="true" />큰 화면에서 이 색 썰매를 찾아보세요!</p>
        </section>
        {room.phase === 'countdown' && <p className={styles.countdownInline} role="status">출발까지 {Math.max(1,Math.ceil(((room.startsAt ?? room.serverMs)-room.serverMs)/1000))}초</p>}
        <section className={`${styles.card} ${styles.controlCard}`}>
          <div className={styles.controlHead}><h2>조작 테스트</h2><span>기울기 또는 터치</span></div>
          {modeButtons}
          {controlExtras()}
        </section>
        {showLobby && <button type="button" className={styles.primary} disabled={connection !== 'online' || (!canReady && !me.ready)} onClick={() => send({type:'ready',ready:!me.ready})}>{me.ready ? '준비 취소' : '준비 완료'}</button>}
      </>}
      <footer className={styles.footer}><button type="button" className={styles.textButton} disabled={connection !== 'online'} onClick={() => {
        if (!raceActive || window.confirm('지금 나가면 이번 경기는 이탈로 기록됩니다. 나갈까요?')) send({type:'leave'})
      }}>방 나가기</button></footer>
    </>}
  </RaceFrame>
}
