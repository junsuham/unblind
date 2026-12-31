import Link from 'next/link'
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { bibleWorldCharacterHref, type BibleWorldCharacter } from '@/lib/bibleWorld'
import { JERUSALEM_SITES, type JerusalemSite } from '@/lib/jerusalem'
import { planWorldWalk, worldDistance, WORLD_RUN_SPEED, WORLD_WALK_SPEED, type WorldPlayer, type WorldPoint } from '@/lib/unblindWorld'
import { JerusalemTerrain } from './JerusalemTerrain'
import styles from './JerusalemMap.module.css'

// Labels sit beside the architecture, while route ends are always walkable approach points.
const labels: Record<JerusalemSite['id'], [string, number, number, number]> = {
  temple: ['성전 남쪽 계단', 3, -16, -27],
  bethesda: ['베데스다 못', 6, -50.2, -42],
  tomb: ['빈 무덤', -23, -38.4, -32],
  golgotha: ['골고다', -24, -15.2, -21],
  house: ['마리아의 집', -11.2, -6.3, -13],
  garden: ['겟세마네', 31.5, -8, -15],
  olives: ['감람산', 39.3, -29.5, -22],
  upper: ['다락방', -11.7, 22.1, 15],
  siloam: ['실로암 못', 0, 31.8, 24],
}
type Action = 'close'|'plus'|'minus'|'locate'|'list'|'walk'|'back'|'cross'|'arrow'
const icons: Record<Action,string> = {
  close:'M6 6l12 12M18 6 6 18',
  plus:'M5 12h14M12 5v14',
  minus:'M5 12h14',
  locate:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v4M12 19v4M1 12h4M19 12h4M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  list:'M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1',
  walk:'M15 4a1.75 1.75 0 1 1-3.5 0 1.75 1.75 0 1 1 3.5 0M5 12l1-3 6-2 4 5 4 1M12 7l-1 7 4 3 1 5M10 16l-4 6',
  back:'M14 5l-7 7 7 7',
  cross:'M12 3v18M6 9h12',
  arrow:'M5 12h14m-6-6 6 6-6 6',
}
function Icon({name}:{name:Action}) {
  return <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]}/></svg>
}
function Compass() {
  return <svg aria-hidden="true" viewBox="-25 -41 50 67" width="44" height="58" fill="none" stroke="#755438">
    <text y="-27" textAnchor="middle" stroke="none" fill="#583c24" style={{ fontFamily: 'var(--ub-font-system)' }} fontWeight="bold" fontSize="14">N</text>
    <circle r="15.5"/><circle r="13" strokeDasharray=".85 2.55"/>
    {[45,135,225,315,0,90,180,270].map(a=><g key={a} transform={`rotate(${a}) scale(${a%90?.69:1})`}>
      <path d="M0 -22L-4 0H4Z" fill="#fff2cd"/>
      <path d="M0 -22L-4 0H0Z" fill={a===0?'#af4122':'#644228'}/>
    </g>)}
    <circle r="2.4" fill="#f7deb3"/>
  </svg>
}

function Landmarks({ selected, player, onPick }: { selected?: JerusalemSite; player?: WorldPoint; onPick?: (site:JerusalemSite)=>void }) {
  return JERUSALEM_SITES.map(site=>{
    const [name,x,baseY,artY] = labels[site.id]
    const active = site===selected
    const width = name.replaceAll(' ','').length * 3.06 + 3.7
    // A party can stop underneath a label. Keep its position visible, even
    // when the approach lies directly between the building and its name.
    let y = baseY
    for (const point of [player,selected]) {
      if (!point || Math.abs(point.x-x)>width/2+1.2 || Math.abs(point.z-y)>=4.45) continue
      y = point.z + (point.z>y ? -4.45 : 4.45)
    }
    return <g key={site.id} data-place={onPick?site.id:undefined} role={onPick?'button':undefined} aria-label={onPick?site.name:undefined}
      aria-pressed={onPick?active:undefined} tabIndex={onPick?0:undefined} className={styles.landmark}
      onClick={onPick?()=>onPick(site):undefined} onKeyDown={onPick?e=>{
        if (e.key==='Enter'||e.key===' ') {e.preventDefault(); onPick(site)}
      }:undefined}>
      <rect fill="transparent" x={x-5.65} y={artY-5.1} width="11.3" height="10.3" pointerEvents="all"/>
      <rect className={styles.marker} x={x-width/2} y={y-3} rx="1.23" width={width} height="5.05" fill={active?(site.id==='golgotha'?'#0E1F3E':'#16483e'):'transparent'}/>
      {site.id==='golgotha' && <g transform={`translate(${x-width/2-2.9} ${y})`} stroke={active?'#f2dfaa':'#8a3d22'} strokeWidth=".66" strokeLinecap="round" pointerEvents="none"><path d="M0 -2.05V2.05M-1.3 -.72H1.3"/></g>}
      <text textAnchor="middle" x={x} y={y+.55} fill={active?(site.id==='golgotha'?'#f2dfaa':'#fff5d7'):'#362419'} fontSize="3.04" fontWeight="800" letterSpacing="-.08"
        stroke={active?'none':'#fff2d1'} strokeWidth=".96" strokeLinejoin="round" paintOrder="stroke">{name}</text>
      <rect data-label-hit="" x={x-width/2} y={y-3.6} width={width} height="6.8" fill="transparent" pointerEvents="all"/>
    </g>
  })
}

export function FlatCity({viewBox}:{viewBox:string}) {
  return <svg viewBox={viewBox} aria-hidden="true" preserveAspectRatio="none"><JerusalemTerrain/><Landmarks/></svg>
}

const home = {x:6.5,z:-9.5,scale:1}
const bound = (x:number,a:number,b:number)=>Math.min(b, Math.max(a,x))
function frame(center:WorldPoint, amount:number) {
  const scale = bound(amount,1,3)
  const w = 41.5*(1-1/scale), h = 46*(1-1/scale)
  return {scale,x:bound(center.x,home.x-w,home.x+w),z:bound(center.z,home.z-h,home.z+h)}
}
type Props = { player:WorldPlayer; running:boolean; destination?:JerusalemSite; character:BibleWorldCharacter; onClose:()=>void; onNavigate:(place:JerusalemSite)=>void }
export function JerusalemMap({player,running,destination,character,onClose,onNavigate}:Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [selected,select] = useState(destination)
  const [indexOpen,setIndexOpen] = useState(false)
  const [view,setView] = useState(home)
  const hands = useRef(new Map<number,WorldPoint>())
  const moved = useRef(false)
  const route = useMemo(()=>selected?planWorldWalk(player,selected):[],[player,selected])
  const length = route.reduce((sum,p,i)=>sum+worldDistance(i?route[i-1]:player,p),0)
  const here = !!selected && !route.length && worldDistance(player,selected)<.4
  const seconds = Math.max(1, Math.ceil(length/(running?WORLD_RUN_SPEED:WORLD_WALK_SPEED)))
  const w = 83/view.scale, h = 92/view.scale
  useEffect(()=>{
    const node = dialog.current!
    node.showModal()
    return ()=>node.close()
  },[])
  function pick(site:JerusalemSite) {
    select(site)
    setIndexOpen(false)
    if (view.scale>1) setView(home)
  }
  function press(e:PointerEvent<SVGSVGElement>) {
    if (e.button!==0 || hands.current.size>=2) return
    if (!hands.current.size) moved.current=false
    hands.current.set(e.pointerId,{x:e.clientX,z:e.clientY})
    if (e.target instanceof Element) e.target.setPointerCapture(e.pointerId)
  }
  function move(e:PointerEvent<SVGSVGElement>) {
    const old=hands.current.get(e.pointerId)
    if (!old) return
    const next = {x:e.clientX,z:e.clientY}
    const other = Array.from(hands.current.values()).find(p=>p!==old)
    if (!other && !moved.current && worldDistance(old,next)<6) return
    moved.current=true
    hands.current.set(e.pointerId,next)
    const unit = e.currentTarget.getScreenCTM()?.a
    if (!unit) return
    const ratio = other?worldDistance(next,other)/Math.max(1,worldDistance(old,other)):1
    const factor = (other ? .5 : 1) / unit
    setView(v=>frame({x:v.x+(old.x-next.x)*factor,z:v.z+(old.z-next.z)*factor},v.scale*ratio))
  }
  function lift(e:PointerEvent<SVGSVGElement>) { hands.current.delete(e.pointerId) }

  return <dialog className={styles.atlas} aria-label="예루살렘 지도" ref={dialog} id="village-map" onCancel={onClose}>
    <header className={styles.header}>
      <Compass/>
      <div><h2>예루살렘</h2><span>JERUSALEM</span></div>
      <button type="button" aria-label="지도 닫기" onClick={onClose}><Icon name="close"/></button>
    </header>
    <div className={styles.field} inert={indexOpen}>
      <svg className={styles.chart} viewBox={`${view.x-w/2} ${view.z-h/2} ${w} ${h}`} aria-label="예루살렘 성벽과 순례길" data-zoom={view.scale}
        onPointerDown={press} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift} onLostPointerCapture={lift}
        onClickCapture={e=>{ if(moved.current && e.detail!==0) { e.stopPropagation(); e.preventDefault() } }}>
        <JerusalemTerrain/>
        {route.length>0 && selected && !here && <g pointerEvents="none" strokeLinecap="round" fill="none" strokeLinejoin="round">
          {['#fff8e3','#b34322'].map((stroke,i)=><polyline key={stroke} data-walk-route={i||undefined} stroke={stroke} strokeWidth={i ? .78 : 1.44}
            strokeDasharray={i?'1.25 1.15':undefined} points={[player,...route].map(p=>p.x+','+p.z).join(' ')}/>)}
          <circle cx={selected.x} cy={selected.z} r="1.2" fill="#b34322" stroke="#fff3d5" strokeWidth=".46"/>
        </g>}
        <Landmarks player={player} selected={selected} onPick={pick}/>
        <g transform={`translate(${player.x} ${player.z}) rotate(${180-player.heading*180/Math.PI}) scale(${1/Math.sqrt(view.scale)})`} pointerEvents="none">
          <circle r="2.88" fill="#c95627" opacity=".2"/>
          <path d="M0 -3.2L1.08 -1.22H-1.08Z" fill="#b94119" stroke="#fff6de" strokeWidth=".33"/>
          <circle r="1.5" fill="#d75424" stroke="#fff9ec" strokeWidth=".57"/>
        </g>
      </svg>
    </div>
    <div className={styles.tools} inert={indexOpen}>
      <button type="button" aria-label="내 위치" onClick={()=>setView(frame(player,2.1))}><Icon name="locate"/></button>
      <div>
        <button type="button" aria-label="지도 축소" disabled={view.scale<=1} onClick={()=>setView(frame(view,view.scale/1.5))}><Icon name="minus"/></button>
        <button type="button" aria-label="지도 확대" disabled={view.scale>=3} onClick={()=>setView(frame(view,view.scale*1.5))}><Icon name="plus"/></button>
      </div>
      <button type="button" aria-label="장소 목록" aria-expanded={indexOpen} onClick={()=>setIndexOpen(true)}><Icon name="list"/></button>
    </div>
    <footer className={styles.sheet} aria-live="polite" inert={indexOpen}>
      {selected ? <>
        <div className={styles.selection}>
          <button type="button" aria-label="경로 미리보기 닫기" onClick={()=>select(undefined)}><Icon name="back"/></button>
          <div><strong>{selected.name}</strong><small>{selected.ref}{'conjecture' in selected?' · 추정 위치':''}</small></div>
        </div>
        {selected.id==='golgotha' && <Link className={styles.golgotha} data-golgotha-experience href={bibleWorldCharacterHref(character,'golgotha')} prefetch={false} scroll={false}>
          <span className={styles.golgothaIcon}><Icon name="cross"/></span>
          <span className={styles.golgothaCopy}><strong>골고다 체험 시작</strong><small>십자가를 지고 언덕까지 걷는 묵상 길</small></span>
          <span className={styles.golgothaGo}><Icon name="arrow"/></span>
        </Link>}
        <button type="button" className={styles.start} data-start-walk={selected.id} disabled={!here&&!route.length} onClick={()=>onNavigate(selected)}>
          <Icon name="walk"/>{here?(selected.id==='golgotha'?'주변 둘러보기':'주변 보기'):!route.length?'길을 찾을 수 없어요':(running?'달려가기':'걸어가기')+' · 약 '+seconds+'초'}
        </button>
      </> : <div className={styles.legend}>
        <strong>어디로 갈까요?</strong>
        <div><span>내 위치</span><span>성벽</span><span>길</span><span>감람나무</span></div>
        <small>1세기 예루살렘 · 거리와 지형을 압축한 체험 지도</small>
      </div>}
    </footer>
    {indexOpen && <section className={styles.index} aria-label="장소 목록">
      <div><strong>장소 목록</strong><button type="button" aria-label="장소 목록 닫기" onClick={()=>setIndexOpen(false)}><Icon name="close"/></button></div>
      {JERUSALEM_SITES.map(site=><button key={site.id} type="button" onClick={()=>pick(site)}>
        {site.name}<small>{site.ref}</small>
      </button>)}
    </section>}
  </dialog>
}
