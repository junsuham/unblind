import Image from 'next/image'
import { useRef, useState } from 'react'
import type { BibleEpisodeSite } from '@/lib/bibleEpisodeState'
import css from './EpisodeJournal.module.css'

type Scene = BibleEpisodeSite | 'olives'
const descriptions = {
  house: '돌벽의 등불과 청록빛 대문, 둥근 창',
  bethesda: '두 물가를 가르는 기와지붕 주랑',
  temple: '넓은 돌계단 위로 나란히 선 두 입구와 기둥',
  olives: '감람산에서 골짜기 너머로 바라본 예루살렘',
}

// Server proofs refer to the shuffled button numbers, never to pixel offsets.
const slices = { house: [2, 0, 1], bethesda: [1, 2, 0], temple: [0, 2, 1] }
type Picture = { id: BibleEpisodeSite; piece?: number } | { id: Scene; piece?: never }

export function JournalArt({ id, piece }: Picture) {
  const [loaded, setLoaded] = useState<Scene>()
  const column = piece ? slices[id][piece - 1] : undefined
  return <span className={css.art} data-art={id} data-cut={column} aria-hidden="true">
    {loaded !== id && <Sketch id={id} column={column}/>}
    <span className={css.panorama} style={{ opacity: loaded === id ? 1 : 0, left: -(column ?? 0) * 100 + '%' }}>
      <Image src={'/bible-world/journey-v2/' + id + '.webp'} alt="" fill
        unoptimized draggable={false} onLoad={() => setLoaded(id)} onError={() => setLoaded(undefined)}/>
    </span>
  </span>
}

export function JournalPlate({ id }: { id: Scene }) {
  const zoom = useRef<HTMLDialogElement>(null)
  return <>
    <button className={css.plate} type="button" aria-label={descriptions[id] + ' 크게 보기'}
      onClick={() => {
        const modal = zoom.current!
        modal.showModal()
        modal.scrollLeft = (modal.scrollWidth - modal.clientWidth) / 2
      }}>
      <JournalArt id={id}/>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="10" cy="10" r="6"/><path d="M10 7v6M7 10h6m-1 1 7 7"/>
      </svg>
    </button>
    <dialog className={css.enlarged} ref={zoom} aria-label={descriptions[id]}>
      <button type="button" aria-label="큰 그림 닫기" onClick={() => zoom.current?.close()}>×</button>
      <JournalArt id={id}/>
    </dialog>
  </>
}

// Keep the field journal usable on a weak connection or a failed image request.
function Sketch({ id, column }: { id: Scene; column?: number }) {
  return <svg aria-hidden="true" viewBox={column == null ? '0 0 273 98' : column * 91 + ' 0 91 98'} preserveAspectRatio="none" fill="none">
    <path fill="#eac78b" d="M0 0H273V98H0Z"/>
    <circle fill="#fff1bd" cx="208" cy="25" r="16"/>
    <path fill="#b68f67" d="M0 45L40 17L85 46L128 25L177 54L241 33L273 26V98H0Z"/>
    <path fill="#9c6845" d="M0 63L45 49L125 69L223 46L273 62V98H0Z"/>
    {id === 'house' && <g stroke="#694531" strokeWidth="2">
      <path fill="#d8a768" d="M0 37H74V12H198V37H273V98H0Z"/>
      <path stroke="#aa794c" d="M0 54H273M0 73H273M32 54V73M213 73V98M42 73V98"/>
      <path fill="#285754" stroke="#754326" strokeWidth="6" d="M103 94V55A33 33 0 0 1 169 55V94Z"/>
      <path stroke="#4e3128" d="M136 22V96M112 48H160M112 80H160M116 42V92M156 42V92"/>
      <circle cx="129" cy="66" r="3" fill="#ffd783"/><circle cx="143" cy="66" r="3" fill="#ffd783"/>
      <path fill="#573d32" d="M194 81V59A15 15 0 0 1 224 59V81Z"/>
      <path stroke="#edc28d" d="M209 46V80M195 62H223"/>
      <path fill="#b65c39" d="M43 52L55 37L67 52Z"/>
      <path fill="#ffe69d" d="M47 52H63L60 70H50Z"/>
    </g>}
    {id === 'bethesda' && <g>
      <path fill="#356f70" d="M0 54H273V98H0Z"/>
      <path fill="#77a7a0" d="M0 65L273 56V98H0Z"/>
      <path stroke="#f1dfaf" strokeWidth="2" d="M10 76H113M73 86H121M37 63H101M155 67H187M176 81H262M215 72H239M228 89H271"/>
      <path fill="#885c42" d="M122 50H150L174 98H98Z"/>
      <path fill="#b75631" d="M122 50H150L168 90H104Z"/>
      <path stroke="#92603b" d="M119 58H153M115 68H158M111 79H163"/>
      <path stroke="#465937" strokeWidth="4" d="M31 98L20 52M39 98L47 40M44 98L61 64M35 98L35 61"/>
      <path stroke="#7c4d30" strokeWidth="7" strokeLinecap="round" d="M20 52L17 42M47 40L49 27"/>
    </g>}
    {id === 'temple' && <g fill="#f1d09c" stroke="#946042" strokeWidth="2">
      <path d="M0 86H54V74H96V62H136V50H176V38H273V98H0Z"/>
      <path stroke="#c9965d" d="M55 86H273M97 74H273M137 62H273M177 50H273"/>
      <path d="M194 38V31H200V11H194V4H227V11H221V31H227V38ZM241 38V31H246V11H241V4H273V11H267V31H273V38Z"/>
      <path fill="#603e32" d="M112 62V40a10 10 0 0 1 20 0v22ZM139 62V40a10 10 0 0 1 20 0v22Z"/>
    </g>}
    {id === 'olives' && <g>
      <path fill="#f2cca0" d="M60 67V49H120V24H151V49H186V74Z"/>
      <path fill="#9c492e" d="M129 49V31H142V49ZM116 20H155V26H116Z"/>
      <path fill="#667344" d="M0 68Q60 67 119 83T273 69V98H0Z"/>
      <path stroke="#623923" strokeWidth="6" d="M25 84L32 32 55 9M32 37L11 26"/>
      <path fill="#586139" d="M0 28V0H75Q92 17 54 21L23 34Z"/>
    </g>}
  </svg>
}
