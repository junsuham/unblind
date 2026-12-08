import { createRoot } from 'react-dom/client'
import RaceController from '@/app/bible-racing/RaceController'
import RaceHost from '@/app/bible-racing/RaceHost'
import { normalizeRoomCode } from '@/lib/bibleRacing/protocol'
import './reset.css'

const root = document.getElementById('root')
if (!root) throw new Error('Racing preview root is missing')

const joining = window.location.pathname.replace(/\/+$/, '') === '/bible-racing/join'
const code = normalizeRoomCode(new URLSearchParams(window.location.search).get('code') ?? '')
createRoot(root).render(joining ? <RaceController initialCode={code} /> : <RaceHost />)
