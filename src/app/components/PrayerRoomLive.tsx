'use client'

import Link from 'next/link'
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { SystemIcon } from '@/app/components/ui/SystemIcon'
import type { WorldChatSafety } from '@/lib/worldChatSafety'
import {
  parsePrayerRoomMessage, prayerRoomLiveVersion, prayerRoomMessageHint, prayerRoomMessageLimit, type PrayerRoomMessage, type PrayerRoomPosition, type PrayerRoomSnapshot,
} from '@/lib/prayerRoomLive'
import { PrayerRoomSafety } from './PrayerRoomSafety'
import styles from './PrayerRoomLive.module.css'

const emptyRoom: PrayerRoomSnapshot = { peers: [], messages: [], chatSent: false }
const exchangeUrl = '/api/prayer-room/live'
const pollInterval = 3200
/** 조용한 동석: 펼침/접힘 선택을 기억하는 localStorage 키. */
export const PRAYER_CHAT_EXPANDED_KEY = 'bw:chat-expanded:v1'

export function getPrayerChatBarLabel(live: Pick<LiveRoom, 'status' | 'peers'>): string {
  if (live.status === 'ready') return live.peers.length === 0 ? '조용히 머무는 중' : `함께 기도 중 ${live.peers.length + 1}명`
  if (live.status === 'unavailable') return '현재 입장할 수 없어요'
  return live.status === 'retry' ? '다시 연결하는 중…' : '방에 연결하는 중…'
}

/** 접힌 동안 새로 도착한 메시지를 센다(내가 보낸 메시지는 제외). */
export function countNewUnreadMessages(
  seen: ReadonlySet<string>,
  messages: readonly PrayerRoomMessage[],
): { count: number; seen: Set<string> } {
  const next = new Set(seen)
  let count = 0
  for (const message of messages) {
    if (next.has(message.id)) continue
    next.add(message.id)
    if (message.mine === true) continue
    count += 1
  }
  return { count, seen: next }
}

export function readStoredChatExpanded(storage: Pick<Storage, 'getItem'> | null | undefined): boolean | null {
  if (!storage) return null
  try {
    const value = storage.getItem(PRAYER_CHAT_EXPANDED_KEY)
    if (value === '1') return true
    if (value === '0') return false
    return null
  } catch {
    return null
  }
}

export function storeChatExpanded(expanded: boolean, storage: Pick<Storage, 'setItem'> | null | undefined) {
  if (!storage) return
  try {
    storage.setItem(PRAYER_CHAT_EXPANDED_KEY, expanded ? '1' : '0')
  } catch {
    // Private mode or a full storage quota must not break chatting.
  }
}

function chatStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}
type ExchangeResult = { response: Response; data: PrayerRoomSnapshot & { error?: string } }
type LiveRoom = Pick<PrayerRoomSnapshot, 'peers' | 'messages'> & {
  status: 'connecting' | 'ready' | 'retry' | 'unavailable'
  updatePosition: (value: PrayerRoomPosition) => void
  send: (chat?: string) => Promise<boolean>
  // The standalone local art review deliberately has no account actions.
  safety?: WorldChatSafety
  // Signed-out guests see a login prompt instead of chat and never hit the live APIs.
  guest?: boolean
}

export function usePrayerRoomLive(viewer: string | null): LiveRoom {
  const guest = viewer === null
  const [snapshot, setSnapshot] = useState(emptyRoom)
  const [status, setStatus] = useState<LiveRoom['status']>('connecting')
  const position = useRef<PrayerRoomPosition | null>(null)
  const active = useRef(false)
  const visit = useRef<string | null>(null)
  const busy = useRef<{ visitId: string; pending: Promise<ExchangeResult> } | null>(null)
  const retryAt = useRef(0)
  const visibilityRevision = useRef(0)

  const expire = useCallback(() => {
    setSnapshot(emptyRoom)
    setStatus('unavailable')
    retryAt.current = Infinity
  }, [])

  const exchange = useCallback(async (chat?: string) => {
    if (!viewer || !active.current || !position.current || document.visibilityState !== 'visible' || Date.now() < retryAt.current) return false
    const visitId = visit.current ?? crypto.randomUUID()
    visit.current = visitId
    if (busy.current?.visitId === visitId) {
      if (!chat) return false
      await busy.current.pending.catch(() => undefined)
    }
    if (!active.current || visit.current !== visitId || busy.current?.visitId === visitId || Date.now() < retryAt.current) return false
    const revision = visibilityRevision.current
    const current = fetch(exchangeUrl, {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-World-Viewer': viewer },
      body: JSON.stringify({ roomVersion: prayerRoomLiveVersion, visitId, position: position.current, ...(chat ? { chat } : {}) }),
      signal: AbortSignal.timeout(7000),
    }).then(async (response): Promise<ExchangeResult> => ({
      response,
      // A proxy or an expired session may return HTML or an empty body.
      data: response.status === 401 || response.status === 403 ? emptyRoom : await response.json(),
    }))
    busy.current = { visitId, pending: current }
    try {
      const { response, data } = await current
      if (!active.current || visit.current !== visitId || retryAt.current === Infinity) return false
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          expire()
        } else {
          const retryAfter = Number(response.headers.get('Retry-After'))
          if (retryAfter > 0) retryAt.current = Date.now() + retryAfter * 1000
        }
        throw new Error(data.error ?? '연결을 다시 시도하고 있어요.')
      }
      // A poll started before a block must not put the actor or the chat back.
      if (revision === visibilityRevision.current) setSnapshot(data)
      setStatus('ready')
      if (chat && !data.chatSent) throw new Error('채팅은 4초에 한 번 보낼 수 있어요.')
      return Boolean(chat)
    } catch (error) {
      if (chat) throw error
      if (active.current && visit.current === visitId) setStatus((value) => value === 'unavailable' ? value : 'retry')
      return false
    } finally {
      if (busy.current?.pending === current) busy.current = null
    }
  }, [viewer, expire])

  const safety = useCallback<WorldChatSafety>(async (request) => {
    if (!viewer) throw new Error('로그인 후 함께 나눌 수 있어요.')
    const visitId = visit.current
    const message = request.action === 'block' || request.action === 'report'
      ? snapshot.messages.find(item => item.id === request.messageId && item.mine === false) : undefined
    if ('messageId' in request && !message) throw new Error('지금은 선택할 수 없는 메시지예요.')
    const response = await fetch('/api/prayer-room/safety', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-World-Viewer': viewer },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(8000),
    })
    const result = await response.json().catch(() => null)
    if (!active.current || visitId !== visit.current || retryAt.current === Infinity) {
      throw new Error('채팅 연결이 바뀌었어요. 다시 시도해 주세요.')
    }
    if (response.status === 401 || response.status === 403) expire()
    if (!response.ok || result?.ok !== true || (request.action === 'list' && !Array.isArray(result.blocks))) {
      throw new Error(result?.error || '처리 결과를 확인하지 못했어요. 다시 시도해 주세요.')
    }
    if (request.action === 'block' || request.action === 'unblock') {
      visibilityRevision.current++
      // Nicknames are unique in the snapshot. The server alone resolves the
      // message to an account, and filters subsequent messages and presence.
      if (message) setSnapshot(previous => ({
        ...previous,
        messages: previous.messages.filter(item => item.nickname !== message.nickname),
        peers: previous.peers.filter(item => item.nickname !== message.nickname),
      }))
      void exchange()
    }
    return result
  }, [exchange, expire, snapshot.messages, viewer])

  const updatePosition = useCallback((value: PrayerRoomPosition) => {
    position.current = value
    if (!visit.current && active.current && document.visibilityState === 'visible') void exchange()
  }, [exchange])

  const clearPresence = useCallback(() => {
    active.current = false
    const visitId = visit.current
    visit.current = null
    if (!viewer || !visitId) return
    const sendLeave = () => {
      void fetch(exchangeUrl, {
        method: 'POST',
        keepalive: true,
        headers: { 'Content-Type': 'application/json', 'X-World-Viewer': viewer },
        body: JSON.stringify({ roomVersion: prayerRoomLiveVersion, visitId, leave: true }),
      }).catch(() => undefined)
    }
    const pending = busy.current
    if (pending?.visitId === visitId) void pending.pending.then(sendLeave, sendLeave)
    else sendLeave()
  }, [viewer])

  useEffect(() => {
    if (!viewer) return
    active.current = true
    const poll = () => {
      if (document.visibilityState === 'visible') void exchange()
    }
    const restore = () => {
      active.current = true
      poll()
    }
    poll()
    const timer = window.setInterval(poll, pollInterval)
    document.addEventListener('visibilitychange', poll)
    window.addEventListener('pageshow', restore)
    window.addEventListener('pagehide', clearPresence)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', poll)
      window.removeEventListener('pageshow', restore)
      window.removeEventListener('pagehide', clearPresence)
      clearPresence()
    }
  }, [viewer, exchange, clearPresence])

  const guestPosition = useCallback(() => undefined, [])
  const guestSend = useCallback(async () => false, [])

  if (guest) {
    // No polling, no safety calls, no X-World-Viewer requests: a guest is simply present locally.
    return { status: 'ready', peers: emptyRoom.peers, messages: emptyRoom.messages, updatePosition: guestPosition, send: guestSend, guest: true }
  }

  return { status, peers: snapshot.peers, messages: snapshot.messages, updatePosition, send: exchange, safety }
}

type ChatProps = {
  live: ReturnType<typeof usePrayerRoomLive>
  space?: '마을' | '교회'
  /** 조용한 동석: 마을·예배당에서 기본 접힌 한 줄 바로 시작한다. */
  defaultCollapsed?: boolean
}

export function PrayerRoomChat({ live, space = '교회', defaultCollapsed = false }: ChatProps) {
  // Unmount the entire composer, including its private draft and notices.
  if (live.status === 'unavailable') {
    return (
      <section className={styles.chat} aria-label={`${space} 채팅`} data-world-chat-expired="">
        <p role="status" className={styles.audience}>채팅 연결이 종료됐어요. 다시 로그인해 주세요.</p>
      </section>
    )
  }
  return <PrayerRoomComposer live={live} space={space} defaultCollapsed={defaultCollapsed} />
}

function PrayerRoomComposer({ live, space, defaultCollapsed = false }: ChatProps) {
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [notice, setNotice] = useState('')
  const [menu, setMenu] = useState<{ messageId?: string } | null>(null)
  const [collapsed, setCollapsed] = useState(defaultCollapsed)
  const [unread, setUnread] = useState(0)
  const seenMessages = useRef<Set<string> | null>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const thread = useRef<HTMLUListElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const pinned = useRef(true)
  const hint = useId()
  const lastMessage = live.messages.at(-1)?.id

  useEffect(() => {
    if (!defaultCollapsed) return
    const stored = readStoredChatExpanded(chatStorage())
    if (stored === null) return
    // Defer one tick so the stored choice applies after hydration without a mismatch.
    const timer = window.setTimeout(() => setCollapsed(!stored), 0)
    return () => window.clearTimeout(timer)
  }, [defaultCollapsed])

  useEffect(() => {
    const seen = seenMessages.current
    if (seen === null) {
      // Already on screen before collapsing: never badge old messages.
      seenMessages.current = new Set(live.messages.map((message) => message.id))
      return
    }
    const result = countNewUnreadMessages(seen, live.messages)
    seenMessages.current = result.seen
    if (collapsed && result.count > 0) setUnread((count) => count + result.count)
  }, [live.messages, collapsed])

  useEffect(() => {
    if (pinned.current && thread.current) thread.current.scrollTop = thread.current.scrollHeight
  }, [lastMessage])

  useEffect(() => {
    const input = inputRef.current
    const frame = input?.closest<HTMLElement>('[data-prayer-room-viewport]')
    const viewport = window.visualViewport
    if (!input || !frame || !viewport) return
    let normalHeight = viewport.height
    let resetTimer = 0

    const reset = () => {
      window.clearTimeout(resetTimer)
      frame.removeAttribute('data-prayer-keyboard')
      frame.style.removeProperty('--prayer-visible-height')
      frame.style.removeProperty('--prayer-visible-top')
    }

    const sync = () => {
      const focused = document.activeElement === input
      if (!focused) {
        if (frame.hasAttribute('data-prayer-keyboard') && normalHeight - viewport.height > 72) {
          // Wait for the keyboard transition before moving nearby tap targets.
          window.clearTimeout(resetTimer)
          resetTimer = window.setTimeout(reset, 280)
        } else {
          normalHeight = viewport.height
          reset()
        }
      } else if (viewport.scale <= 1.05 && Math.max(normalHeight, window.innerHeight) - viewport.height > 72) {
        window.clearTimeout(resetTimer)
        frame.style.setProperty('--prayer-visible-height', `${viewport.height}px`)
        frame.style.setProperty('--prayer-visible-top', `${viewport.offsetTop}px`)
        frame.setAttribute('data-prayer-keyboard', '')
      } else reset()
    }

    input.addEventListener('focus', sync)
    input.addEventListener('blur', sync)
    viewport.addEventListener('resize', sync)
    viewport.addEventListener('scroll', sync)
    return () => {
      input.removeEventListener('focus', sync)
      input.removeEventListener('blur', sync)
      viewport.removeEventListener('resize', sync)
      viewport.removeEventListener('scroll', sync)
      reset()
    }
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending) return
    const text = parsePrayerRoomMessage(draft)
    if (!text) { setNotice(prayerRoomMessageHint); return }
    setSending(true)
    setNotice('')
    try {
      if (!await live.send(text)) throw new Error('연결이 바쁩니다. 잠시 후 다시 보내주세요.')
      pinned.current = true
      if (thread.current) thread.current.scrollTop = thread.current.scrollHeight
      setDraft('')
    } catch (error) {
      setNotice(error instanceof Error && error.name !== 'TimeoutError' && error.name !== 'TypeError' ? error.message : '전송되지 않았어요. 잠시 후 다시 시도해주세요.')
    } finally {
      setSending(false)
    }
  }

  const connection = live.status === 'ready' ? `함께 있는 사람 ${live.peers.length + 1}명`
    : live.status === 'unavailable' ? '현재 입장할 수 없어요'
      : live.status === 'retry' ? '다시 연결하는 중…' : '방에 연결하는 중…'

  function expandChat() {
    setCollapsed(false)
    setUnread(0)
    storeChatExpanded(true, chatStorage())
  }

  function collapseChat() {
    setCollapsed(true)
    storeChatExpanded(false, chatStorage())
  }

  if (collapsed) {
    return (
      <section aria-label={`${space} 채팅`} className={`${styles.chat} ${styles.chatCollapsed}`} data-chat-collapsed="">
        <div className={styles.collapsedBar}>
          <span className={styles.collapsedDot} data-state={live.status} aria-hidden="true" />
          <span className={styles.collapsedLabel}>{getPrayerChatBarLabel(live)}</span>
          {unread > 0 && (
            <span className={styles.unreadBadge} aria-label={`새 메시지 ${unread}개`} data-unread-count={unread}>+{unread}</span>
          )}
          <button type="button" className={styles.openChat} aria-expanded={false} onClick={expandChat}>
            채팅 열기
          </button>
        </div>
        <span role="status" className="sr-only">{connection}</span>
      </section>
    )
  }

  if (live.guest) {
    return (
      <section aria-label={`${space} 채팅`} className={styles.chat} data-chat-guest="">
        <div className={styles.chatHeader}>
          <div className={styles.audience} aria-hidden="true">
            <span>마을 · 교회 공용</span>
            <span>최근 15분 · 개인정보 입력 금지</span>
          </div>
          <button type="button" className={styles.collapseChat} aria-expanded={true} onClick={collapseChat}>
            접기
          </button>
        </div>
        <div className={styles.guestNotice}>
          <p>로그인하면 함께 나눌 수 있어요</p>
          <Link href="/login?next=/pray" className={styles.guestLogin}>로그인</Link>
        </div>
      </section>
    )
  }

  return (
    <section aria-label={`${space} 채팅`} className={styles.chat}>
      <div className={styles.chatHeader}>
        <div className={styles.audience} aria-hidden="true">
          <span>마을 · 교회 공용</span>
          <span>최근 15분 · 개인정보 입력 금지</span>
        </div>
        <button type="button" className={styles.collapseChat} aria-expanded={true} onClick={collapseChat}>
          접기
        </button>
      </div>
      <ul
        ref={thread}
        hidden={!live.messages.length}
        aria-label="최근 대화"
        className={styles.thread}
        onScroll={(event) => {
          const e = event.currentTarget
          pinned.current = e.scrollHeight - e.scrollTop - e.clientHeight < 28
        }}
      >
        {live.messages.map(({ id, nickname, text, mine }) => (
          <li key={id}>
            {live.safety && mine === false
              ? <button type="button" className={styles.messageAction} aria-haspopup="dialog" onClick={() => setMenu({ messageId: id })}>
                  <b>{nickname}</b><span>{text}</span><span className="sr-only">신고·차단</span>
                  <span aria-hidden="true" className={styles.more}>•••</span>
                </button>
              : <><b>{nickname}</b><span>{text}</span></>}
          </li>
        ))}
      </ul>
      <form onSubmit={submit} className={styles.compose}>
        <div className={styles.field}>
          <span className={styles.fieldIcon} aria-hidden="true">
            <SystemIcon name="message" size={18} />
            <span className={styles.connectionDot} data-state={live.status} />
          </span>
          <input
            ref={inputRef}
            aria-label="보낼 채팅 메시지"
            aria-describedby={hint}
            value={draft}
            maxLength={prayerRoomMessageLimit}
            onChange={(event) => setDraft(event.target.value)}
            enterKeyHint="send"
            autoComplete="off"
          />
        </div>
        <button
          type="submit"
          aria-label="채팅 보내기"
          disabled={live.status !== 'ready' || sending || !draft.trim()}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor">
            <path d="M21.3 3.1a1 1 0 0 1 1 1.2l-3.7 15.3a1 1 0 0 1-1.5.6l-5.4-3.5-2.5 2.6a.7.7 0 0 1-1.1-.5v-4.3l9-8.2-10.2 6.8-4.1-1.6a1 1 0 0 1 0-1.9l18-6.4Z" />
          </svg>
        </button>
        {live.safety
          ? <button type="button" aria-label="신고·문의" title="최근 대화 · 신고 · 차단 관리" ref={menuButton}
              aria-haspopup="dialog" className={styles.report} onClick={() => setMenu({})}>
              <SystemIcon name="flag" size={17} />
            </button>
          : <Link href="/support" aria-label="신고·문의" title="신고·문의" className={styles.report}>
              <SystemIcon name="flag" size={17} />
            </Link>}
      </form>
      {menu && live.safety && <PrayerRoomSafety initialId={menu.messageId} messages={live.messages} safety={live.safety}
        dismiss={() => {
          setMenu(null)
          if (document.activeElement === document.body) menuButton.current?.focus({ preventScroll: true })
        }} />}
      <span role="status" className="sr-only">{connection}</span>
      <p id={hint} className="sr-only">마을과 교회에서 최근 15분 대화를 함께 봅니다. 같은 공간의 회원에게 닉네임과 캐릭터가 보여요. {space === '교회' && '기도 자세도 보여요. '}개인 정보는 쓰지 마세요.</p>
      {notice && <p role="status" className={styles.notice}>{notice}</p>}
    </section>
  )
}
