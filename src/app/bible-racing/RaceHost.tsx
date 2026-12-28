'use client'

import Link from 'next/link'
import dynamic from 'next/dynamic'
import { useMemo, useState } from 'react'
import qrcode from 'qrcode-generator'
import { COURSE, RACE_MAPS } from '@/lib/bibleRacing/course.mjs'
import type { CameraMode } from '@/lib/bibleRacing/cameraDirector'
import { RACER_COLORS, type RaceMapId, type RaceMultiplier } from '@/lib/bibleRacing/protocol'
import { RaceFrame, RaceNotice, RankList } from './RaceUI'
import { useRaceSocket } from './useRaceSocket'
import styles from './racing.module.css'

const Scene = dynamic(() => import('./RaceScene'), {ssr:false, loading:() => <div className={styles.sceneLoading}>3D 코스 불러오는 중</div>})

const LENGTH_OPTIONS = [
  {id: 1, title: '기본'},
  {id: 2, title: '2배'},
  {id: 3, title: '3배'},
] as const
const distanceText = (distance: number) => `${distance.toLocaleString('ko-KR')} m`

function joinUrl(code: string) {
  const origin = process.env.NEXT_PUBLIC_RACING_JOIN_ORIGIN
  let base = window.location.origin
  if (origin) {
    try { const url = new URL(origin); if (url.protocol === 'https:') base = url.origin } catch { /* use current origin */ }
  }
  const url = new URL('/bible-racing/join', base)
  url.searchParams.set('code', code)
  return url.toString()
}

function QRCode({url}: {url:string}) {
  const {path,size} = useMemo(() => {
    const qr = qrcode(0,'M')
    qr.addData(url)
    qr.make()
    const count = qr.getModuleCount()
    let shape = ''
    for (let r=0;r<count;r++) for (let c=0;c<count;c++) if (qr.isDark(r,c)) shape += `M${c+4},${r+4}h1v1h-1z`
    return {path:shape,size:count+8}
  }, [url])
  return <svg className={styles.qr} role="img" aria-label="참가 QR 코드" viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges">
    <rect width={size} height={size} fill="white" /><path fill="#14171b" d={path} />
  </svg>
}

export default function RaceHost() {
  const { connection, room, session, error, setError, rtt, send, retry } = useRaceSocket('host')
  const [copied, setCopied] = useState(false)
  const [confirmClose, setConfirmClose] = useState(false)
  const [multiplier, setMultiplier] = useState<RaceMultiplier>(1)
  const [mapId, setMapId] = useState<RaceMapId>('ararat')
  const [cameraChoice, setCameraChoice] = useState<{round: number; mode: CameraMode}>({round: 0, mode: 'auto'})
  const active = room?.players.filter(p => p.status !== 'left') ?? []
  const notReady = active.filter(p => !p.ready || !p.connected)
  const readyCount = active.length - notReady.length
  const canStart = room?.phase === 'lobby' && active.length >= room.minimum && notReady.length === 0 && connection === 'online'
  const url = room && typeof window !== 'undefined' ? joinUrl(room.code) : ''
  const countdown = room?.startsAt ? Math.max(0,Math.ceil((room.startsAt-room.serverMs)/1000)) : 0
  const courseLength = room?.courseLength ?? COURSE.length
  const courseTitle = RACE_MAPS.find(map => map.id === room?.mapId)?.title ?? RACE_MAPS[0].title
  const lengthTitle = LENGTH_OPTIONS.find(mode => mode.id === room?.multiplier)?.title ?? LENGTH_OPTIONS[0].title
  const courseLabel = `${courseTitle} · ${lengthTitle} · ${distanceText(courseLength)}`
  const round = room?.round ?? 0
  // Every new round opens on the automatic broadcast camera, and a pinned racer
  // who leaves releases the camera back to auto — both derived, not effects.
  const chosen = cameraChoice.round === round ? cameraChoice.mode : 'auto'
  const pinned = chosen !== 'auto' && chosen !== 'leader' && chosen !== 'pack'
    ? active.find(p => p.id === chosen)
    : undefined
  const cameraMode: CameraMode = chosen !== 'auto' && chosen !== 'leader' && chosen !== 'pack' && !pinned ? 'auto' : chosen
  const setCameraMode = (mode: CameraMode) => setCameraChoice({round, mode})

  function run(action: 'create'|'start'|'rematch'|'close') {
    setError('')
    if (!send(action === 'create' ? {type:'create',multiplier,mapId} : {type:action})) {
      setError('경기 서버에 연결된 뒤 다시 눌러 주세요.')
    }
  }

  return <RaceFrame connection={connection} rtt={rtt}>
    <section className={styles.hero}>
      <p className={styles.kicker}>UNBLIND · GAME 08</p>
      <h1>바이블레이싱</h1>
      <p>큰 화면에 모여, 휴대폰을 핸들 삼아 달리는 3D 썰매 레이스.</p>
    </section>
    <RaceNotice connection={connection} error={error} retry={retry} />
    {!room && <section className={`${styles.card} ${styles.setup}`}>
      <h2>{session ? '내 방 다시 연결하는 중' : '레이스 설정'}</h2>
      <p>PC나 프로젝터에서 방을 만들고, 각자 휴대폰으로 참가해요. 한 방에 최대 24명까지 함께 달릴 수 있어요.</p>
      {!session && <div className={styles.setupOptions}>
        <fieldset className={styles.picker}>
          <legend>코스 길이</legend>
          <div className={styles.lengthChoices}>
            {LENGTH_OPTIONS.map(option => <label className={styles.choice} key={option.id}>
              <input className={styles.optionInput} type="radio" name="race-length" value={option.id}
                checked={multiplier === option.id} onChange={() => setMultiplier(option.id)} />
              <span className={styles.optionBody}>
                <strong>{option.title}</strong>
                <small>{distanceText(COURSE.length * option.id)}</small>
              </span>
            </label>)}
          </div>
        </fieldset>
        <fieldset className={styles.picker}>
          <legend>성경 맵</legend>
          <div className={styles.mapChoices}>
            {RACE_MAPS.map(map => <label className={styles.choice} key={map.id}>
              <input className={styles.optionInput} type="radio" name="race-map" value={map.id}
                checked={mapId === map.id} onChange={() => setMapId(map.id)} />
              <span className={`${styles.optionBody} ${styles.mapOption}`}>
                <span className={styles.mapArt} aria-hidden="true" style={{backgroundImage:`url('/racing/v1/maps/${map.id}.webp')`}} />
                <strong>{map.title}</strong>
                <small>{map.description}</small>
              </span>
            </label>)}
          </div>
        </fieldset>
      </div>}
      <div className={styles.actions}>
        <button type="button" className={styles.primary} disabled={connection !== 'online' || Boolean(session)} onClick={() => run('create')}>큰 화면에서 방 만들기</button>
        <Link href="/bible-racing/join" className={styles.button}>휴대폰으로 참가</Link>
      </div>
    </section>}
    {room?.phase === 'lobby' && <div className={styles.lobby}>
      <section className={styles.card}>
        <h2>QR을 스캔해 참가</h2>
        <p className={styles.courseTag} data-testid="race-course">{courseLabel}</p>
        {url && <QRCode url={url} />}
        <span className={styles.subtle}>수동 참가 코드</span>
        <strong className={styles.code} aria-label={`방 코드 ${room.code}`} data-testid="race-code">{room.code}</strong>
        <div className={styles.actions}>
          <a href={url} target="_blank" rel="noreferrer" className={styles.button}>참가 페이지</a>
          <button className={styles.button} type="button" onClick={async () => {
            try { await navigator.clipboard.writeText(url); setCopied(true) }
            catch { setError('링크를 복사할 수 없어요. 참가 페이지 링크를 길게 눌러 복사해 주세요.') }
          }}>{copied ? '복사됨' : '링크 복사'}</button>
        </div>
      </section>
      <section className={styles.card}>
        <h2>참가자 <small>{active.length}/{room.capacity}</small></h2>
        {active.length === 0 && <p>휴대폰 참가자를 기다리는 중이에요.</p>}
        <ul className={`${styles.roster} ${styles.lobbyRoster}`}>
          {active.map(p => <li key={p.id}>
            <i className={styles.dot} style={{background:RACER_COLORS[p.slot % RACER_COLORS.length]}} aria-hidden="true" />
            <strong>{p.name}</strong><span className={styles.playerStatus}>{!p.connected ? '다시 연결 중' : p.ready ? '준비 완료' : '준비 중'}</span>
          </li>)}
        </ul>
        <p className={styles.readyMeter} data-testid="race-ready-meter">
          <strong>준비 완료 {readyCount} / {active.length}명</strong>
          {active.length < room.minimum
            ? ` · 최소 ${room.minimum}명이 필요해요.`
            : notReady.length
              ? ` · 아직 준비 중: ${notReady.map(p => `${p.name}(${!p.connected ? '연결 중' : '준비 중'})`).join(', ')}`
              : ' · 모두 준비됐어요. 진행자가 출발을 눌러 주세요.'}
        </p>
        <button type="button" className={styles.primary} disabled={!canStart} onClick={() => run('start')}>레이스 시작</button>
      </section>
    </div>}
    {(room?.phase === 'countdown' || room?.phase === 'racing') && <div className={styles.raceLayout}>
      <div className={styles.sceneColumn}>
        <div className={styles.cameraBar} role="group" aria-label="카메라 시점">
          <button type="button" className={styles.cameraChip} aria-pressed={cameraMode === 'auto'} onClick={() => setCameraMode('auto')}>🎬 자동 중계</button>
          <button type="button" className={styles.cameraChip} aria-pressed={cameraMode === 'leader'} onClick={() => setCameraMode('leader')}>👑 선두</button>
          <button type="button" className={styles.cameraChip} aria-pressed={cameraMode === 'pack'} onClick={() => setCameraMode('pack')}>🔥 접전</button>
          {pinned && <button type="button" className={styles.cameraChip} aria-pressed onClick={() => setCameraMode('auto')}>🎯 {pinned.name} 추적 ×</button>}
          <span className={styles.cameraHint}>순위표에서 이름을 누르면 그 선수를 따라가요</span>
        </div>
        <section className={styles.scene} aria-label="바이블레이싱 3D 경기 화면">
          <Scene room={room} cameraMode={cameraMode} />
          {room.phase === 'countdown' && <div className={styles.countdown} aria-label="출발 카운트다운">{countdown || '출발'}</div>}
        </section>
      </div>
      <section className={styles.card}>
        <h2>현재 순위</h2>
        <p className={styles.courseTag}>{courseLabel}</p>
        <RankList players={room.players} length={courseLength} dense selectedId={pinned?.id ?? null} onSelectPlayer={id => setCameraMode(id)} />
        {room.phase === 'racing' && room.endsAt !== null && <p className={styles.subtle}>종료까지 {Math.max(0,Math.ceil((room.endsAt-room.serverMs)/1000))}초</p>}
      </section>
    </div>}
    {room?.phase === 'results' && <section className={`${styles.card} ${styles.entry}`}>
      <p className={styles.kicker}>ROUND {room.round}</p>
      <h2>레이스 결과</h2>
      <p className={styles.courseTag}>{courseLabel}</p>
      <RankList players={room.players} length={courseLength} final />
      <button type="button" className={styles.primary} disabled={connection !== 'online'} onClick={() => run('rematch')}>같은 방에서 재경기</button>
    </section>}
    {room && <footer className={styles.footer}>
      {confirmClose ? <><span>모든 참가자의 연결이 종료돼요.</span><button type="button" className={styles.button} onClick={() => setConfirmClose(false)}>취소</button><button type="button" className={styles.button} disabled={connection !== 'online'} onClick={() => { setConfirmClose(false); run('close') }}>종료 확인</button></>
      : <button type="button" className={styles.textButton} onClick={() => setConfirmClose(true)}>방 종료</button>}
    </footer>}
  </RaceFrame>
}
