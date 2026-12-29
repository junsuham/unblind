'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { bibleEpisodeSites, parseBibleEpisodeProgress, type BibleEpisodeAction, type BibleEpisodeProgress, type BibleEpisodeSite } from '@/lib/bibleEpisodeState'
import { records, finalOrder, story } from '@/lib/bibleEpisodeContent'
import { JERUSALEM_SITES, type JerusalemSite } from '@/lib/jerusalem'
import { JournalArt, JournalPlate } from './JournalArt'
import { fieldNotes, type FieldView } from '@/lib/bibleFieldNotes'
import { WorldPreferences, type WorldPreferencesValue } from './WorldPreferences'
import css from './EpisodeJournal.module.css'

type Stop = BibleEpisodeSite | 'olives'
const place = (id: Stop) => JERUSALEM_SITES.find(p => p.id === id)!
const api = '/api/bible-world/episode'

function discoveryChime(volume: number) {
  if (!volume || !window.AudioContext) return
  try {
    const ctx = new AudioContext()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    const now = ctx.currentTime
    osc.frequency.setValueAtTime(523.25, now)
    osc.frequency.setValueAtTime(783.99, now + .09)
    gain.gain.setValueAtTime(0, now)
    gain.gain.linearRampToValueAtTime(volume * .001, now + .014)
    gain.gain.exponentialRampToValueAtTime(.0001, now + .38)
    osc.connect(gain).connect(ctx.destination)
    osc.start()
    osc.stop(now + .4)
    window.setTimeout(() => { void ctx.close().catch(() => {}) }, 600)
  } catch { /* Feedback also has a visible and aria-live equivalent. */ }
}

type Props = {
  viewer: string | null
  here?: JerusalemSite
  onPause: (locked: boolean) => void
  go: (next: JerusalemSite) => void
  returnHome: () => void
  active: boolean
  inspect: (detail?: FieldView) => void
  flat: boolean
  onPreferences: (next: WorldPreferencesValue) => void
}

export function EpisodeJournal({ viewer, here, onPause, go, returnHome, active, inspect, flat, onPreferences }: Props) {
  const guest = viewer === null
  const modal = useRef<HTMLDialogElement>(null)
  const [progress, setProgress] = useState<BibleEpisodeProgress>()
  const [task, setTask] = useState<Stop>()
  const [order, setOrder] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [guide, setGuide] = useState(false)
  useEffect(() => {
    if (!active) return
    try { if (localStorage.getItem('bw:walk-tip:v1')) return } catch { /* storage optional */ }
    const start = setTimeout(() => {
      setGuide(true)
      try { localStorage.setItem('bw:walk-tip:v1','1') } catch { /* private mode */ }
    }, 350)
    const end = setTimeout(() => setGuide(false), 10500)
    return () => { clearTimeout(start); clearTimeout(end) }
  }, [active])
  const [error, setError] = useState('')
  const pending = useRef(false)
  const volume = useRef(0)
  const [survey, setSurvey] = useState<BibleEpisodeSite>()
  const [lens, setLens] = useState(1)
  const [found, setFound] = useState<number[]>([])
  const detail = survey && fieldNotes[survey].details[lens]
  function focusDetail(id: BibleEpisodeSite, index: number) {
    setSurvey(id)
    setLens(index)
    inspect({ from: fieldNotes[id].from, to: fieldNotes[id].details[index].at })
  }
  function begin(id: Stop) {
    reset()
    if (id === 'olives') setTask(id)
    else { setFound([]); focusDetail(id, 1) }
  }
  const ready = progress?.started && !progress.complete
  const final = progress?.sites.length === 3
  const nearby = ready && here && (final ? here.id === 'olives' : bibleEpisodeSites.some(id => id === here.id && !progress.sites.includes(id)))
  function reset() { setOrder([]); setError('') }
  function list() { setTask(undefined); reset(); modal.current?.scrollTo(0, 0) }
  function close() { setSurvey(undefined); modal.current?.close(); onPause(false) }
  function travel(next: JerusalemSite) { close(); go(next) }

  async function sync(action?: BibleEpisodeAction) {
    // Guests have no saved journey; never call the members-only episode API.
    if (!viewer || pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    const abort = new AbortController()
    const timeout = setTimeout(() => abort.abort(), 12000)
    try {
      const response = await fetch(api, {
        cache: 'no-store', signal: abort.signal,
        headers: { 'X-World-Viewer': viewer, ...(action && { 'Content-Type': 'application/json' }) },
        ...(action && {
          method: 'POST',
          body: JSON.stringify({ version: progress?.version, action, proof: action === 'start' ? undefined : order.join('') }),
        }),
      })
      if (response.status === 401 || response.status === 403) {
        setProgress(undefined); list(); setError('로그인을 다시 확인해 주세요.'); return
      }
      const data = await response.json()
      const next = parseBibleEpisodeProgress(data.progress)
      if (response.status === 409 && next) {
        setProgress(next); list(); setError('다른 곳에서 저장한 최신 기록을 불러왔어요.'); return
      }
      if (response.status === 422) {
        setError(task === 'olives' ? '바나바가 나서기 전의 상황부터 찾아보세요.' : '그림의 경계가 이어지지 않아요. 단서를 보고 다시 맞춰 보세요.'); return
      }
      if (!response.ok || !next) throw new Error()
      setProgress(next)
      modal.current?.scrollTo(0,0)
    } catch {
      if (!action) setProgress(undefined)
      setError(action ? '저장을 확인할 수 없어요. 같은 순서로 다시 시도하세요.' : '기록을 불러오지 못했어요. 마을은 계속 탐험할 수 있어요.')
    } finally {
      clearTimeout(timeout)
      setBusy(false)
      pending.current = false
    }
  }

  function open() {
    if (!pending.current) setProgress(undefined)
    setGuide(false)
    onPause(true)
    list()
    modal.current?.showModal()
    if (!guest) void sync()
  }
  const solved = task && task !== 'olives' && progress?.sites.includes(task)
  const destinations: readonly Stop[] = final ? ['olives'] : bibleEpisodeSites.filter(id => !progress?.sites.includes(id))
  const caption = (n: number) => task === 'olives' ? records[finalOrder[n-1]].title : task ? records[task].clues[n-1] : ''
  const heading = progress?.complete ? '여정 완료' : task === 'olives' ? '세 기록을 시간순으로' :
    task ? solved ? records[task].title : records[task].motif : story.title
  const titleRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (modal.current?.open) titleRef.current?.focus({ preventScroll: true })
  }, [heading, progress?.version])

  return <>
    {guide && active && !here && !progress && <span className={css.tip} role="status">방향키·조이스틱으로 이동<br/>화면을 끌어 회전 · 여정(J)으로 시작</span>}
    <button type="button" data-episode-open data-here={here?.id} className={css.launch} aria-haspopup="dialog" aria-keyshortcuts="J"
      hidden={!active} onClick={open} aria-label="여정 기록">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 6Q7 2 2 5V20Q7 17 12 21Q17 17 22 20V5Q17 2 12 6V21M6 4V11L8 9L10 11V5"/>
      </svg>
      <span>{nearby ? '조사' : progress?.complete ? '완료' : ready ? (progress.sites.length + '/3') : '여정'}</span>
    </button>
    <dialog ref={modal} className={css.journal} aria-labelledby={survey ? 'field-title' : 'episode-title'} data-episode-journal data-version={progress?.version}
      data-field={survey}
      onCancel={e => {e.preventDefault(); close()}}>
      {survey && detail ? <div className={css.finder}>
        <div className={css.top}>
          <span id="field-title">{place(survey).name} · 현장 관찰 {found.length}/3</span>
          <button type="button" aria-label="관찰 중단" onClick={close}>×</button>
        </div>
        <div className={css.sight} aria-hidden="true">{flat && <JournalArt id={survey}/>}</div>
        <div className={css.tray}>
          <div className={css.options}>
            {fieldNotes[survey].details.map(({name},i) => <button key={name} type="button" data-lens={i}
              aria-pressed={lens===i} onClick={() => focusDetail(survey,i)}>{found.includes(i) ? '✓ ' : ''}{name}</button>)}
          </div>
          <p aria-live="polite">{found.includes(lens) ? detail.note : '시선을 옮겨 세 곳을 살펴보세요. 지금은 ' + detail.name + '을 보고 있어요.'}</p>
          {found.length < 3 ?
            <button type="button" className={css.gold} data-discover disabled={found.includes(lens)}
              onClick={() => {setFound([...found,lens]); discoveryChime(volume.current)}}>{found.includes(lens) ? '다른 지점을 골라 보세요' : detail.name + ' 살펴보기'}</button> :
            <button type="button" data-assemble className={css.gold} onClick={() => {
              setTask(survey); setSurvey(undefined); inspect()
            }}>그림 조각 복원하기</button>}
          <small>게임적 각색 · 관찰은 이 장소를 복원할 때 저장됩니다.</small>
        </div>
      </div> : <>
      <div className={css.top}>
        <span>예루살렘 · 여정 01</span>
        <button data-episode-close type="button" aria-label="여정 기록 닫기" onClick={close}>×</button>
      </div>
      <h2 ref={titleRef} tabIndex={-1} id="episode-title">{heading}</h2>
      <small>{story.reference} · {guest ? '자유 탐험' : progress?.started ? '발견 ' + progress.sites.length + ' / 3' : '자유 탐험'}</small>
      {guest ? <>
        <p className={css.guestLead}>로그인하면 나의 묵상 기록이 저장돼요</p>
        <Link href="/login?next=/pray" className={css.guestLogin}>로그인</Link>
      </> : progress?.complete ? <>
        <JournalPlate id="olives"/>
        <small>성경 본문 근거 · 요약</small>
        <p>{story.ending}</p>
        <p className={css.note}>{story.next}</p>
        <button type="button" className={css.gold} onClick={close}>마을 둘러보기</button>
      </> : progress && !progress.started ? <>
        <JournalPlate id="house"/>
        <p>{story.introduction}</p>
        <p className={css.note}>게임적 각색 · {story.setting}</p>
        <p>세 장소의 그림을 복원하고 감람산에서 하나의 기록으로 이으세요. 발견할 때마다 내 계정에 저장됩니다.</p>
        <button type="button" className={css.gold} data-episode-start disabled={busy} onClick={() => void sync('start')}>여정 시작</button>
      </> : progress && task && solved ? <>
        <JournalPlate id={task}/>
        <small>성경 본문 근거 · {records[task].reference} 요약</small>
        <p>{records[task].text}</p>
        <button type="button" data-episode-list className={css.gold} onClick={list}>{final ? '감람산으로 가는 길' : '다음 장소 고르기'}</button>
      </> : progress && task ? <>
        <p>{task === 'olives' ? '발견한 순서와는 다를 수 있어요. 가장 먼저 일어난 일부터 골라 보세요.' : records[task].observation}</p>
        <div className={css.pieces} data-reconstruction={task} aria-label="복원 순서" aria-live="polite">
          {[0,1,2].map(i => <span key={i} data-filled={order[i] ? '' : undefined}>{!order[i] ? i + 1 : task === 'olives'
            ? <><JournalArt id={finalOrder[order[i]-1]}/>{caption(order[i])}</>
            : <><JournalArt id={task} piece={order[i]}/><span className="sr-only">{caption(order[i])}</span></>}</span>)}
        </div>

        <div className={css.options}>
          {[1,2,3].map(n => <button key={n} type="button" data-piece={n} disabled={busy || order.includes(n)}
            onClick={() => setOrder([...order,n])}>
            {task === 'olives' ? <JournalArt id={finalOrder[n-1]}/> : <JournalArt id={task} piece={n}/>}
            {caption(n)}
          </button>)}
        </div>
        <div className={css.row}>
          <button type="button" data-episode-reset onClick={reset} disabled={busy}>다시 맞추기</button>
          <button type="button" className={css.gold} data-episode-submit disabled={busy || order.length !== 3}
            onClick={() => void sync(task === 'olives' ? 'finish' : task)}>{task === 'olives' ? '기록 완성' : '그림 잇기'}</button>
        </div>
      </> : progress ? <>
        <p>{final ? '감람산에서 예루살렘을 내려다보며 세 기록을 이어 보세요.' : '가까이 가면 이 책에서 그림을 복원할 수 있어요.'}</p>
        {destinations.map(id => here?.id === id ?
          <button className={css.gold} type="button" key={id} disabled={busy} data-investigate={id} onClick={() => begin(id)}>{place(id).name} 조사하기</button> :
          <button className={css.route} key={id} type="button" data-episode-go={id} onClick={() => travel(place(id))}>
            {place(id).name}<span>길 안내 ›</span>
          </button>)}
      </> : null}
      {!guest && error && <p role="alert" data-episode-error>{error}</p>}
      {!guest && !progress && !busy && <button type="button" className={css.route} onClick={() => void sync()}>기록 다시 불러오기</button>}
      <div className={css.foot} role="status">{!guest && (busy ? '기록 확인 중…' : progress?.started && !error ? '내 계정에 저장됨' : '')}</div>
      {!guest && progress && !task && <>
        {progress.sites.map(id => <details key={id}><summary>✓ {records[id].title}</summary><JournalPlate id={id}/><small>성경 본문 근거 · {records[id].reference} 요약</small><p>{records[id].text}</p></details>)}
        <details><summary>조작과 탐험 안내</summary>
          <p>방향키나 조이스틱으로 걷고, 화면을 끌거나 Q·R로 둘러보세요. 화면을 누르면 그곳으로 이동합니다. 길 안내 중 직접 움직이면 안내가 멈춥니다. J로 여정을 열고 Esc로 닫습니다.</p>
          <p>게임적 각색 · {story.setting}</p>
          <button type="button" className={css.route} onClick={() => {close(); returnHome()}}>출발점으로 돌아가기</button>
        </details>
      </>}
      </>}
      <div hidden={!!survey || !!task}><WorldPreferences onChange={next => { volume.current = next.volume; onPreferences(next) }}/></div>
    </dialog>
  </>
}
