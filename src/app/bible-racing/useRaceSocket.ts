'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { RaceCommand, RaceMessage, RaceRole, RaceRoom, RaceSession } from '@/lib/bibleRacing/protocol'

const wsEnvironment = process.env.NEXT_PUBLIC_RACING_WS_URL
const healthEnvironment = process.env.NEXT_PUBLIC_RACING_HEALTH_URL
const localBuild = process.env.NODE_ENV !== 'production'
type Connection = 'connecting' | 'online' | 'offline' | 'unconfigured'
const departures: Record<string,string> = {
  'host-closed':'진행자가 방을 종료했어요.',
  'host-timeout':'진행자가 오랫동안 연결되지 않아 방을 종료했어요.',
  expired:'방이 만료됐어요. 새 참가 코드를 받아 주세요.',
  'server-closed':'경기 서버가 종료됐어요. 진행자에게 다시 문의해 주세요.',
  left:'방에서 나왔어요.',
  replaced:'같은 세션이 다른 탭에 연결되어 이 탭은 해제됐어요.',
}

function socketURL() {
  if (wsEnvironment) {
    try {
      const endpoint = new URL(wsEnvironment, location.origin)
      if (endpoint.protocol === 'https:') endpoint.protocol = 'wss:'
      if (endpoint.protocol === 'http:') endpoint.protocol = 'ws:'
      if (endpoint.protocol === 'wss:' || (endpoint.protocol === 'ws:' && location.protocol === 'http:')) return endpoint.toString()
    } catch { /* invalid deployment configuration */ }
    return null
  }
  return localBuild && location.protocol === 'http:' ? `ws://${location.hostname}:8787/race` : null
}

function wakeEndpoint(socketEndpoint: string) {
  if (!healthEnvironment) return null
  try {
    const health = new URL(healthEnvironment)
    const ws = new URL(socketEndpoint)
    return health.protocol === 'https:' && ws.protocol === 'wss:' && health.host === ws.host ? health.href : null
  } catch { return null }
}

function storedSession(key: string) {
  try { return JSON.parse(sessionStorage.getItem(key) ?? 'null') as RaceSession | null } catch { return null }
}

function storeSession(key: string, session: RaceSession | null) {
  try {
    if (session) sessionStorage.setItem(key, JSON.stringify(session))
    else sessionStorage.removeItem(key)
  } catch { /* private browsing can deny storage */ }
}

export function useRaceSocket(role: RaceRole, code = '') {
  const key = role === 'host' ? 'bible-racing:host' : 'bible-racing:player'
  const [connection, setConnection] = useState<Connection>('connecting')
  const [session, setSession] = useState<RaceSession | null>(null)
  const [room, setRoom] = useState<RaceRoom | null>(null)
  const [error, setError] = useState('')
  const [rtt, setRtt] = useState<number | null>(null)
  const socket = useRef<WebSocket | null>(null)
  const retryNow = useRef<() => void>(() => {})
  const currentSession = useRef<RaceSession | null>(null)
  const tryingResume = useRef(false)

  const send = useCallback((message: RaceCommand) => {
    const ws = socket.current
    if (ws?.readyState !== WebSocket.OPEN || ws.bufferedAmount > 16_384) return false
    ws.send(JSON.stringify(message))
    return true
  }, [])

  const retry = useCallback(() => retryNow.current(), [])

  useEffect(() => {
    let disposed = false
    let warmup: AbortController | undefined
    let reconnect: ReturnType<typeof setTimeout> | undefined
    let attempt = 0
    let ping: ReturnType<typeof setInterval> | undefined
    let openTimer: ReturnType<typeof setTimeout> | undefined
    const candidate = storedSession(key)
    currentSession.current = candidate?.role === role && (!code || candidate.code === code) ? candidate : null
    tryingResume.current = false

    function clearSession(message: string) {
      if (currentSession.current) storeSession(key, null)
      currentSession.current = null
      setSession(null)
      setRoom(null)
      setError(message)
    }

    function releaseSocket(ws: WebSocket) {
      if (disposed || socket.current !== ws) return false
      socket.current = null
      clearTimeout(openTimer)
      clearInterval(ping)
      setConnection('offline')
      setRtt(null)
      return true
    }

    function scheduleReconnect() {
      clearTimeout(reconnect)
      // Exponential backoff with equal jitter: 50 phones that lose the same
      // Wi-Fi reconnect spread over seconds instead of in one synchronized wave.
      const ceiling = Math.min(10_000, 600 * 2 ** Math.min(attempt++, 6))
      reconnect = setTimeout(connect, Math.round(ceiling / 2 + Math.random() * ceiling / 2))
    }

    function connect() {
      if (disposed || socket.current) return
      const endpoint = socketURL()
      if (!endpoint) {
        setConnection('unconfigured')
        return
      }
      const health = wakeEndpoint(endpoint)
      if (health && !warmup) {
        warmup = new AbortController()
        // Render can be asleep. This public request wakes it without app cookies or credentials.
        void fetch(health, { credentials:'omit', mode:'no-cors', cache:'no-store', signal:warmup.signal }).catch(() => {})
      }
      setConnection('connecting')
      const ws = new WebSocket(endpoint)
      socket.current = ws
      openTimer = setTimeout(() => ws.close(), health && !currentSession.current && attempt === 0 ? 25_000 : 6500)
      ws.onopen = () => {
        if (disposed || socket.current !== ws) return
        clearTimeout(openTimer)
        attempt = 0
        setConnection('online')
        const last = currentSession.current
        tryingResume.current = Boolean(last)
        if (last) send({type:'resume',code:last.code,token:last.token})
        const probe = () => { if (!document.hidden) send({type:'ping',clientMs:performance.now()}) }
        probe()
        ping = setInterval(probe, 4000)
      }
      ws.onmessage = ({data}) => {
        if (disposed || socket.current !== ws) return
        let msg: RaceMessage
        try { msg = JSON.parse(data) } catch { return }
        if (msg.type === 'session') {
          const next = {code:msg.code,role:msg.role,token:msg.token,playerId:msg.playerId}
          currentSession.current = next
          tryingResume.current = false
          storeSession(key, next)
          setSession(next)
          setError('')
        } else if (msg.type === 'state') setRoom(msg.room)
        else if (msg.type === 'pong') setRtt(Math.round(Math.max(0, performance.now() - msg.clientMs)))
        else if (msg.type === 'error') {
          if (tryingResume.current && ['room-expired','room-not-found','session-invalid','invalid-code'].includes(msg.code)) clearSession(msg.message)
          else setError(msg.message)
          tryingResume.current = false
        } else if (msg.type === 'closed') {
          // Treat the server's room closure as final, without waiting for a
          // proxy to relay the old WebSocket's closing handshake.
          if (!releaseSocket(ws)) return
          tryingResume.current = false
          clearSession(departures[msg.reason] ?? '경기 연결이 종료됐어요.')
          ws.close()
          if (msg.reason !== 'replaced') scheduleReconnect()
        }
      }
      ws.onerror = () => { if (!disposed && socket.current === ws) setConnection('offline') }
      ws.onclose = (event) => {
        if (!releaseSocket(ws)) return
        if (event.code === 4001) {
          clearSession('다른 탭에서 같은 참가 세션이 열렸어요. 이 탭은 연결을 해제했습니다.')
          return
        }
        scheduleReconnect()
      }
    }

    function reconnectOnWake() {
      if (document.hidden || socket.current) return
      clearTimeout(reconnect)
      connect()
    }

    retryNow.current = () => { clearTimeout(reconnect); connect() }
    const kick = setTimeout(connect, 0)
    window.addEventListener('online', reconnectOnWake)
    document.addEventListener('visibilitychange', reconnectOnWake)
    return () => {
      disposed = true
      window.removeEventListener('online', reconnectOnWake)
      document.removeEventListener('visibilitychange', reconnectOnWake)
      clearTimeout(kick)
      clearTimeout(reconnect)
      clearTimeout(openTimer)
      clearInterval(ping)
      warmup?.abort()
      const closing = socket.current
      socket.current = null
      closing?.close()
    }
  }, [code, key, role, send])

  return {connection, session, room, error, setError, rtt, send, retry}
}
