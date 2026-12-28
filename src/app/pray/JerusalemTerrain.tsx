import { memo, useId } from 'react'
import { JERUSALEM_WALLS } from '@/lib/jerusalem'
import { WORLD_BUILDINGS, WORLD_TREES } from '@/lib/unblindWorld'

// The atlas and walk planner share the same east (x) / south (z) grid.
// Buildings are drawn as small reliefs above their footprints.
const roads = [
  'M0 24V-19 M-3 -13L-9 -9L-14 -7L-18 -3.5L-24 -5Q-26 -13 -24 -17L-24 -28',
  'M-26 -16Q-31 -25 -29 -35L-24 -43L-8 -43L-3 -42L-10 -36L-10 -23L-6 -15',
  'M-18 -3.5L-9 -2L0 -5L5 -9L15 -9L21 -11L28 -11L34 -12L41 -17L49 -25',
  'M11 -42L16 -41L19 -31L18 -21L17 -10L18 2L15 12L12 20L4 26L0 29',
  'M0 9L-8 9L-14 10L-15 20L-8 22L0 19L9 19L12 20 M0 6L8 6L14 3',
]
const orchard = [
  [-31,-31],[-28,-33],[-19,-32],[-23,-43],[-15,-39],[-10,-39],[-9,-33],[-14,-27],[-16,-25],[-28,-19],
  [25,-35],[29,-38],[31,-37],[33,-41],[37,-35],[27,-28],[28,-24],[42,-15],[39,-13],
  [36,-9],[30,-4],[35,-3],[37,-5],[41,-3],[33,0],[39,1],[33,6],[31,9],[36,9],[39,6],
  [-26,0],[-29,2],[-22,3],[-23,8],[-26,12],[-31,12],[-26,16],[-23,15],[-21,18],[-8,27],[-11,29],
  [8,25],[11,26],[9,29],[19,22],[21,25],[27,23],[26,19],[29,21],[33,25],[30,27],[34,28],
]
const contours = [
  'M46 -63C40 -48 11 -39 25 -28S12 -12 25 2S16 27 34 46',
  'M-70 -63C-28 -56 -16 -44 -20 -33S-41 -9 -26 -1S-16 23 -35 48',
  'M-55 -40C-38 -59 -5 -50 1 -57S27 -68 44 -54',
]
const contourOffsets = [1,2.1,3.6,5.7,8,10.6,12,13.1,15,18,21.8,24,25,26,28,32,34,38]

function Temple() {
  return <g transform="translate(3 -27.5)" stroke="#775632" strokeWidth=".22" strokeLinejoin="round">
    <path d="M-10 -6H10L12 -3V9H-8L-10 7Z" fill="#6d492f" opacity=".22" stroke="none"/>
    <path d="M-10 -7H10V7H-10Z" fill="#c49562"/>
    <path d="M-10 -7H10L8.5 5H-8.5Z" fill="#ead5a8"/>
    <path d="M-9 -5H9M-9.4 -4.3H9.4M-8.8 -5V5M8.8 -5V5" fill="none" stroke="#f7ebd1" strokeWidth=".85"/>
    <path d="M-8.9 -5.5H8.9V4.5H-8.9Z" strokeDasharray=".32 1.15" strokeWidth=".9" fill="none"/>
    <path d="M-6 3L-4 -4H4L6 3Z" fill="#f9ecd0"/>
    <path d="M-6 1H6V3.2H-6Z" fill="#ce9450"/>
    <path d="M-4.2 -7.7H4.2V2H-4.2Z" fill="#fff2d2"/>
    <path d="M-4.2 -7.7L-3 -9H5V.5L4.2 2V-7.7Z" fill="#b17a3d"/>
    <path d="M-4.6 -8H4.6V-6.4H-4.6Z M-4.6 -5.8H4.6V-5.15H-4.6Z" fill="#dda140"/>
    <path d="M-4 -7.4H4M-4 1.4H4" stroke="#fff4b7" strokeWidth=".55"/>
    <path d="M-1.55 2V-4.4H1.55V2" fill="#b57c32"/>
    <path d="M-.95 2V-3.8H.95V2" fill="#664025"/>
    {[-3.6,-2.4,2.4,3.6].map(x=><path key={x} transform={`translate(${x})`} d="M-.4 1.8H.4L.23 -5H-.23Z" fill="#ffe6a2"/>)}
    <path d="M-10 4H10V7H-10Z" fill="#ecd0a3"/>
    <path d="M-9 5.3H9" stroke="#715335" strokeWidth="1.7" strokeDasharray=".6 .86"/>
    <path d="M-10 3.8H10V4.4H-10Z M-4 3H-1.8V7H-4Z" fill="#fff2cc"/>
    <path d="M-3.4 7V5Q-2.9 4.2 -2.4 5V7" fill="#59442f"/>
    <path d="M-4.1 7H-1.7L-.7 9.6H-5.1Z" fill="#ffe9c1"/>
    <path d="M-4.3 7.6H-1.4M-4.5 8.2H-1.2M-4.8 8.9H-.9"/>
  </g>
}

function Pool({ twin=false }: { twin?: boolean }) {
  const w = twin ? 5.7 : 4.5
  return <g transform={twin ? 'translate(6 -42)' : 'translate(0 24)'} stroke="#806445" strokeWidth=".22" strokeLinejoin="round">
    <rect x={-w} y="-3.5" width={w*2} height="7" fill="#b69462" rx=".3"/>
    <rect x={-w} y="-4.2" width={w*2} height="7" fill="#f8e2b8" rx=".3"/>
    <rect x={-w+.6} y="-3" width={w*2-1.2} height="5" fill="#599d9c"/>
    <path d="M-3.7 0Q-3 -1 -1 -.5T3.7 -1V1.7H-3.7Z" fill="#92c9bb" stroke="none"/>
    <path d="M-2.8 .8h1.6m2 -1.5h2M-3 -1.6h.9" stroke="#ecf6dd" strokeWidth=".3"/>
    {twin ? <>
      {[-4,2.3].map(y=><g key={y} transform={`translate(0 ${y})`}>
        <path d="M-5.2 -1H5.2" stroke="#71472d" strokeWidth="1.95" strokeDasharray=".45 .82"/>
        <path d="M-5.8 -2H5.8V-1.4H-5.8Z" fill="#f6dcaa"/>
      </g>)}
      <path d="M-.4 -5.4H.4V1H-.4Z" fill="#f5dfae"/>
    </> : <path d="M-4 -3.5H4V-1H-4Z M-4 -2.9H4M-4 -2.25H4M-4 -1.6H4" fill="#f3dbac"/>}
  </g>
}

export const JerusalemTerrain = memo(function JerusalemTerrain() {
  const id = useId()
  return <g aria-hidden="true" pointerEvents="none">
    <defs>
      <radialGradient id={id+'paper'} cx="48%" cy="50%" r="52%">
        <stop stopColor="#fff3d6"/><stop offset=".7" stopColor="#f2dfb3"/><stop offset="1" stopColor="#dfc194"/>
      </radialGradient>
      <pattern id={id+'grain'} width="4.2" height="4.7" patternUnits="userSpaceOnUse">
        <path d="M.2 .5l.5 -.1M2.2 3l.4 -.1M3.8 1.2h.2M.3 3.8h.22" stroke="#79552b" strokeWidth=".18" opacity=".21"/>
        <path d="M1.5 1.2l.95 -.14M1 4.2l.5 -.1" stroke="#fff8e5" strokeWidth=".24" opacity=".6"/>
      </pattern>
      <g id={id+'tree'} strokeLinecap="round" strokeLinejoin="round" strokeWidth=".19">
        <ellipse cx=".54" cy=".36" rx="1.4" ry=".45" fill="#61452e" opacity=".23"/>
        <path d="M-.24 .3L-.2 -.75L-1 -1.7L0 -1.2L.6 -1.9L.18 -.6L.32 .34Z" fill="#775033" stroke="#64422c"/>
        <path d="M-.5 -.88Q-1.77 -.46 -1.46 -1.57Q-2 -2.2 -.94 -2.58Q-.6 -3.72 .54 -2.99Q1.48 -3.1 1.35 -2.2Q2.3 -.95 .8 -1Q.13 -.36 -.5 -.88Z" fill="currentColor" stroke="#535836"/>
        <path d="M-1.25 -1.68Q-1.4 -2.35 -.61 -2.38Q-.37 -3.2 .34 -2.81L.64 -2.45L.03 -2.38L-.34 -1.88Z" fill="#d7d18b"/>
      </g>
      <g id={id+'pine'}>
        <path d="M0 .4V-2.2" stroke="#654126" strokeWidth=".36"/>
        <path d="M0 -5Q-1.89 -.32 0 -.38Q1.73 -.38 0 -5Z" stroke="#455231" strokeWidth=".2" fill="#728054"/>
        <path d="M0 -4V-.8Q-.8 -1 0 -4" fill="#b4b671"/>
      </g>
      <g id={id+'home'} stroke="#78532f" strokeWidth=".2" strokeLinejoin="round">
        <path d="M-4 2L-2 3.1H5L6 -1L2 -3Z" fill="#644120" opacity=".22" stroke="none"/>
        <path d="M-4 2V-2H2V2Z" fill="#f6d7a2"/><path d="M2 2V-2L4 -3V.6Z" fill="#c4905f"/>
        <path d="M-4 -2L-2 -3H4L2 -2Z" fill="#fff0cc"/>
        <path d="M-2 -1V-4H1.5V-1ZM1.5 -1V-4L3 -5V-2Z" fill="#f9e3b7"/>
        <path d="M-2 -4L-.5 -5H3L1.5 -4Z" fill="#deb572"/>
        <path d="M-1 2V.12Q-.33 -.8 .33 .12V2M-3 -.9h.6v1.2h-.6ZM-1.3 -3h.63v1h-.63ZM.18 -3h.6v1h-.6Z" fill="#805332"/>
        <path d="M-4.2 -2.1H2.2M-2.2 -4.1H1.8" stroke="#936241" strokeWidth=".35"/>
      </g>
    </defs>
    <rect x="-95" y="-99" width="200" height="180" fill={`url(#${id}paper)`}/>
    <path d="M-60 -37Q-19 -52 -21 -30T-29 -7Q-8 4 -25 27T-60 48Z" fill="#d3b673" opacity=".48"/>
    <path d="M58 -71C25 -35 20 -42 25 -28S14 -11 25 2S16 27 34 46L72 64V-71Z" fill="#b3bd85" opacity=".58"/>
    <path d="M66 -56C35 -42 21 -34 30 -25S25 -12 32 -2S24 14 40 33L76 62V-65Z" fill="#879b64" opacity=".25"/>
    <path d="M16 -62Q8 -48 16 -40Q19 -31 19 -20Q23 -7 15 9Q10 24 24 43" fill="none" stroke="#94945a" strokeWidth="4" opacity=".17"/>
    <g fill="none" stroke="#92783f" opacity=".48">
      {contours.map((d,i)=>contourOffsets.map((offset,n)=><path key={i+':'+n} d={d} transform={i===2?`translate(0 ${-offset})`:`translate(${i===0?offset:-offset})`} strokeWidth={n%4===0 ? .21 : .1}/>))}
    </g>
    <path d="M18 -69C8 -41 22 -38 20 -25S25 -17 20 -7S22 4 19 12S13 23 19 30S18 44 26 59" fill="none" stroke="#699a9a" opacity=".81" strokeWidth=".59" strokeDasharray="3 1 .58 1"/>
    <rect x="-95" y="-99" width="200" height="180" fill={`url(#${id}grain)`}/>
    <path d="M-16 -16L-8 -18V-37L1 -40L14 -38L14 17L3 28H-4L-17 20Z" fill="#eacf97" opacity=".67"/>
    {['#b49668','#fff6dc'].map((stroke,i)=><g key={stroke} stroke={stroke} strokeWidth={i ? .97 : 1.36} fill="none" strokeLinecap="round" strokeLinejoin="round">
      {roads.map((d,n)=><path key={n} d={d}/>)}
      <path d="M0 19V-18" strokeWidth={i?2.15:2.6}/>
    </g>)}
    {JERUSALEM_WALLS.map(({x,z,width,depth})=>{
      const len = Math.max(width,depth)
      return <g key={x+':'+z} transform={`translate(${x} ${z}) rotate(${width>depth?90:0})`}>
        <rect width="1.4" height={len} x="-.7" y={-len/2} fill="#835436"/>
        <path d={`M-.17 ${-len/2}v${len}`} stroke="#edc891" strokeWidth=".58" strokeDasharray=".81 .29"/>
        {[-1,1].map(side=><rect key={side} width="1.95" height="1.95" x="-.98" y={side*len/2-1} fill="#e6bb7e" stroke="#774d2c" strokeWidth=".32"/>)}
      </g>
    })}
    {orchard.map(([x,z],i)=><use key={i} href={'#'+id+(i%5?'tree':'pine')} transform={`translate(${x} ${z}) scale(${.53+i%4*.09})`} color={i%3?'#879453':'#a4a55e'}/>)}
    {WORLD_TREES.map(({x,z,shade,size})=><use key={x+':'+z} href={'#'+id+(shade==='pine'?'pine':'tree')} transform={`translate(${x} ${z}) scale(${size*.82})`} color={shade==='amber'?'#b49b52':'#808b4f'}/>)}
    {WORLD_BUILDINGS.filter(b=>b.kind!=='temple').map(({id:key,x,z,kind})=>
      <use key={key} href={'#'+id+'home'} transform={`translate(${x} ${z}) scale(${kind==='shop' ? .78 : 1})`}/>)}
    <Temple/><Pool twin/><Pool/>
    <g transform="translate(-23 -32)" stroke="#714929" strokeWidth=".26" strokeLinejoin="round">
      <path d="M-5 2L-4 -1L-2 -3L1 -3.65L4 -2L5 2Z" fill="#b68b56"/>
      <path d="M-5 2L-2 -3L1 -3.65L3.4 -2L0 -2.5L-2 -.7L-3.6 2Z" fill="#ffe3ab"/>
      <path d="M-1.9 2V-.65Q0 -3.3 1.6 -.65V2Z" fill="#483829"/>
      <circle cx="2.9" cy=".55" r="1.88" fill="#e4c08c"/>
      <path d="M2 1.6Q.5 -.6 3 -.96" fill="none"/>
    </g>
    <g transform="translate(-23 -21.3)">
      <path d="M-6 2.5L-4 -.4L-1 -1.5L2.7 -.8L5.8 2.5Z" fill="#bb905b" stroke="#85613d" strokeWidth=".26"/>
      <path d="M-5.7 2.4L-3.7 -.27L-1 -1.4L2.5 -.7L-.6 -.47L-1.8 1.2L-2.7 .46Z" fill="#f2cf8a"/>
      {[-1,0,1].map(n=><path key={n} transform={`translate(${n*3} ${n?0:-1.1}) scale(${n ? .67 : 1})`} d="M0 -5.3V.3M-1.8 -3.7H1.8" stroke="#503424" strokeWidth=".85"/>)}
    </g>
    <use href={'#'+id+'tree'} color="#778148" transform="translate(30 -13.3) scale(1.9)"/>
    <use href={'#'+id+'pine'} transform="translate(34 -14.6) scale(1.23)"/>
    <g transform="translate(39 -22)" stroke="#70633d" strokeWidth=".27" strokeLinejoin="round">
      <circle cx="2.9" cy="-3.7" r="1.75" fill="#e79c41"/>
      <path d="M-6 2.3L-2.5 -3L1 2L3 -1L7 2.3Z" fill="#8a935f"/>
      <path d="M-4.1 2.5L0 -5L5 2.5Z" fill="#d7c480"/>
      <path d="M0 -5L5 2.5H1.7L.1 -1.6L-.8 -.8Z" fill="#9d914f"/>
    </g>
    <circle cx="-3.34" cy="1.65" r="1.4" fill="#7fb0a9" stroke="#956433" strokeWidth=".45"/>
    <g textAnchor="middle" fontSize="2.35" fill="#755637" stroke="#f4e3b8" strokeWidth=".66" paintOrder="stroke" fontWeight="650" letterSpacing=".36">
      <text x="-10" y="11">윗도시</text>
      <text transform="translate(20.5 2) rotate(90)" fill="#355f58">기드론 골짜기</text>
      <text transform="translate(3.4 2) rotate(90)">순례길</text>
    </g>
  </g>
})
