import Link from 'next/link'
import { useEffect, useId, useRef, useState } from 'react'
import { SystemIcon } from '@/app/components/ui/SystemIcon'
import type { PrayerRoomMessage } from '@/lib/prayerRoomLive'
import { worldChatReasons, type WorldChatAction, type WorldChatBlock, type WorldChatSafety } from '@/lib/worldChatSafety'
import styles from './PrayerRoomLive.module.css'

const titles = {
  recent: '최근 대화',
  actions: '채팅 신고·차단',
  report: '메시지 신고',
  block: '사용자 차단',
  blocks: '차단 목록',
  unblock: '차단 해제',
}
type Screen = keyof typeof titles
type Props = {
  initialId?: string
  messages: PrayerRoomMessage[]
  safety: WorldChatSafety
  dismiss: () => void
}

export function PrayerRoomSafety({ initialId, messages, safety, dismiss }: Props) {
  const [screen, setScreen] = useState<Screen>(initialId ? 'actions' : 'recent')
  const [messageId, setMessageId] = useState(initialId)
  const [reason, setReason] = useState<keyof typeof worldChatReasons>()
  const [blocks, setBlocks] = useState<WorldChatBlock[]>([])
  const [selectedBlock, setSelectedBlock] = useState<WorldChatBlock>()
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [error, setError] = useState('')
  const modal = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const label = useId()
  const message = messages.find(item => item.id === messageId && item.mine === false)
  const back = screen === 'unblock' ? 'blocks' : screen === 'report' || screen === 'block' ? 'actions' : 'recent'

  useEffect(() => { modal.current?.showModal() }, [])
  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
    if (body.current) body.current.scrollTop = 0
  }, [screen])

  function close() {
    if (busy) return
    modal.current?.close()
    dismiss()
  }

  function show(next: Screen, notice = '') {
    setScreen(next)
    setError('')
    setFeedback(notice)
    setReason(undefined)
  }

  async function submit(request: WorldChatAction) {
    if (busy) return
    setBusy(true)
    setError('')
    setFeedback('')
    try {
      const result = await safety(request)
      switch (request.action) {
        case 'report':
          show('actions', result.duplicate ? '이미 접수된 신고예요.' : '신고를 접수했어요. 운영자가 확인할게요.')
          break
        case 'block':
          show('recent', result.duplicate ? '이미 차단한 사용자예요.' : '사용자를 차단했어요.')
          break
        case 'list':
          setBlocks(result.blocks ?? [])
          show('blocks')
          break
        case 'unblock':
          setBlocks(items => items.filter(item => item.blockId !== request.blockId))
          show('blocks', '차단을 해제했어요.')
          break
      }
    } catch (cause) {
      setError(cause instanceof Error && cause.name === 'Error' ? cause.message : '처리 결과를 확인하지 못했어요. 다시 시도해 주세요.')
    } finally { setBusy(false) }
  }

  return (
    <dialog ref={modal} className={styles.safety} aria-labelledby={label}
      onCancel={event => { event.preventDefault(); close() }}>
      <header>
        {screen !== 'recent' && <button type="button" aria-label="이전으로" disabled={busy} onClick={() => show(back)}>
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 5-7 7 7 7" /></svg>
        </button>}
        <h2 ref={heading} id={label} tabIndex={-1}>{titles[screen]}</h2>
        <button type="button" aria-label="닫기" disabled={busy} onClick={close}><SystemIcon name="close" size={20} /></button>
      </header>
      <div role="status" className={styles.feedback}>{busy ? '처리 중…' : feedback}</div>
      {error && <p role="alert" className={styles.feedback}>{error}</p>}
      <div ref={body} className={styles.safetyBody} aria-busy={busy}>
        {screen === 'recent' ? <>
          <nav aria-label="채팅 관리">
            <button type="button" disabled={busy} onClick={() => submit({ action: 'list' })}>차단 목록</button>
            <Link href="/support" prefetch={false}>신고·문의</Link>
          </nav>
          {messages.length === 0 ? <p>최근 15분간 대화가 없어요.</p>
            : <ol aria-label="최근 15분 대화">
              {messages.slice().reverse().map(item => <li key={item.id}>
                {item.mine === false
                  ? <button type="button" disabled={busy} onClick={() => { setMessageId(item.id); show('actions') }}>
                      <span><b>{item.nickname}</b>{item.text}</span><small>신고·차단</small>
                    </button>
                  : <span><b>{item.nickname}{item.mine && ' · 나'}</b>{item.text}</span>}
              </li>)}
            </ol>}
        </> : screen === 'blocks' ? <>
          {blocks.length === 0 ? <p>차단한 사용자가 없어요.</p> : <ul aria-label="차단한 사용자">
            {blocks.map(item => <li key={item.blockId}>
              <button type="button" onClick={() => { setSelectedBlock(item); show('unblock') }}>
                <span>{item.nickname}</span><small>차단 해제</small>
              </button>
            </li>)}
          </ul>}
        </> : screen === 'unblock' && selectedBlock ? <>
          <p><strong>{selectedBlock.nickname}</strong>님의 차단을 해제할까요?</p>
          <p>상대방도 나를 차단하지 않았다면 서로의 대화가 다시 보여요.</p>
          <button type="button" className={styles.confirm} disabled={busy}
            onClick={() => submit({ action: 'unblock', blockId: selectedBlock.blockId })}>차단 해제하기</button>
        </> : !message ? <p>더 이상 볼 수 없는 메시지예요.</p> : <>
          <blockquote><b>{message.nickname}</b>{message.text}</blockquote>
          {screen === 'actions' && <>
            <button type="button" disabled={busy} onClick={() => show('report')}>
              <SystemIcon name="flag" size={18} />메시지 신고
            </button>
            <button type="button" disabled={busy} onClick={() => show('block')}>
              <SystemIcon name="person" size={18} />사용자 차단
            </button>
          </>}
          {screen === 'report' && <>
            <label htmlFor={label + '-reason'}>신고 사유</label>
            <div className={styles.reasonField}>
              <select id={label + '-reason'} value={reason ?? ''} disabled={busy}
                onChange={event => setReason(event.target.value as keyof typeof worldChatReasons)}>
                <option value="" disabled>사유를 선택해 주세요</option>
                {Object.entries(worldChatReasons).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
              </select>
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 9 7 7 7-7" /></svg>
            </div>
            <p>메시지와 사유를 운영자에게 보냅니다. 신고 원문은 처리가 끝나거나 접수 후 30일이 지나면 삭제 대상이 됩니다.</p>
            <button type="button" className={styles.confirm} disabled={busy || !reason}
              onClick={() => reason && submit({ action: 'report', messageId: message.id, reason })}>신고 접수하기</button>
          </>}
          {screen === 'block' && <>
            <p>마을·교회에서 서로의 채팅과 캐릭터가 보이지 않아요. 게시판에도 차단이 적용돼요.</p>
            <p>신고도 필요하다면 먼저 메시지를 신고해 주세요.</p>
            <button type="button" className={styles.confirm} disabled={busy}
              onClick={() => submit({ action: 'block', messageId: message.id })}>차단하기</button>
          </>}
        </>}
      </div>
    </dialog>
  )
}
