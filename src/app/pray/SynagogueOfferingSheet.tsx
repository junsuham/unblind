'use client'

import Link from 'next/link'
import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import {
  SYNAGOGUE_INTENTION_LABELS,
  SYNAGOGUE_INTENTION_TAGS,
  SYNAGOGUE_OFFERING_LABELS,
  SYNAGOGUE_PREVIEW_BADGE,
  type SynagogueIntentionTag,
  type SynagogueOfferingKind,
  type SynagogueOfferingsPayload,
} from '@/lib/synagogueOfferings'
import styles from './SynagogueOfferingSheet.module.css'

type Props = {
  open: boolean
  /** Signed-out visitors try the lamps and stones locally; saving needs a login. */
  guest?: boolean
  payload: SynagogueOfferingsPayload
  busy: SynagogueOfferingKind | null
  error: string
  onClose: () => void
  onPlace: (kind: SynagogueOfferingKind, intentionTag: SynagogueIntentionTag | null) => void
  onPreviewToggle: (kind: SynagogueOfferingKind) => void
}

function LampIcon() {
  return (
    <svg className={styles.icon} viewBox="0 0 32 28" aria-hidden="true">
      <path className={styles.iconFlame} d="M16 2.2c2.6 2.7 3.7 4.8 3.7 6.5a3.7 3.7 0 0 1-7.4 0c0-1.7 1.1-3.8 3.7-6.5Z" />
      <path className={styles.iconBody} d="M27.4 14.4c1.5-.5 2.5-1.6 2.8-3 .2-.7-.6-1.1-1.1-.7-.8.6-1.8 1.1-3.1 1.3" />
      <path className={styles.iconBody} d="M4.4 14.4h23.2c-.6 5.1-4.7 8.9-9.4 8.9h-4.4c-4.7 0-8.8-3.8-9.4-8.9Z" />
      <path className={styles.iconBody} d="M12.8 23.3h6.4l-1.1 2.6h-4.2Z" />
    </svg>
  )
}

function StoneIcon() {
  return (
    <svg className={styles.icon} viewBox="0 0 32 28" aria-hidden="true">
      <ellipse className={styles.iconBody} cx="16" cy="21" rx="11" ry="4.6" />
      <ellipse className={styles.iconBody} cx="14.4" cy="12.8" rx="7.4" ry="3.8" />
      <ellipse className={styles.iconBody} cx="19.2" cy="6.4" rx="4.4" ry="2.8" />
    </svg>
  )
}

export function SynagogueOfferingSheet(props: Props) {
  if (!props.open) return null
  return <OfferingDialog {...props} />
}

function OfferingDialog({ guest = false, payload, busy, error, onClose, onPlace, onPreviewToggle }: Props) {
  const modal = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const label = useId()
  const [selectedTag, setSelectedTag] = useState<SynagogueIntentionTag | null>(() => {
    const mine = payload.offerings.find((offering) => offering.isMine && offering.intentionTag)
    return mine?.intentionTag ?? null
  })

  useEffect(() => {
    modal.current?.showModal()
    heading.current?.focus({ preventScroll: true })
  }, [])

  function close() {
    modal.current?.close()
    onClose()
  }

  function handleDialogClick(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget) close()
  }

  function activate(kind: SynagogueOfferingKind) {
    if (busy) return
    if (!payload.dbReady) {
      onPreviewToggle(kind)
      return
    }
    if (payload.mine[kind]) return
    onPlace(kind, selectedTag)
  }

  const rows: { kind: SynagogueOfferingKind; icon: ReactNode }[] = [
    { kind: 'oil_lamp', icon: <LampIcon /> },
    { kind: 'memorial_stone', icon: <StoneIcon /> },
  ]

  return (
    <dialog
      ref={modal}
      className={styles.sheet}
      aria-labelledby={label}
      data-synagogue-offering-sheet=""
      data-db-ready={payload.dbReady ? '' : undefined}
      data-guest={guest ? '' : undefined}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onClick={handleDialogClick}
    >
      <div className={styles.surface}>
        <header className={styles.header}>
          <div className={styles.topRow}>
            <p className={styles.kicker}>회당</p>
            <button type="button" className={styles.close} aria-label="닫기" onClick={close}>×</button>
          </div>
          <h2 ref={heading} id={label} tabIndex={-1} className={styles.title}>등잔 · 돌</h2>
          <p className={styles.counts} data-offering-counts>
            올리브유 등잔 {payload.counts.oil_lamp} · 기념돌 {payload.counts.memorial_stone}
          </p>
        </header>

        <div className={styles.chips} role="group" aria-label="기도 지향">
          {SYNAGOGUE_INTENTION_TAGS.map((tag) => (
            <button
              key={tag}
              type="button"
              className={styles.chip}
              aria-pressed={selectedTag === tag}
              onClick={() => setSelectedTag(selectedTag === tag ? null : tag)}
            >
              {SYNAGOGUE_INTENTION_LABELS[tag]}
            </button>
          ))}
        </div>

        <div className={styles.actions}>
          {rows.map(({ kind, icon }) => {
            const done = payload.mine[kind]
            const disabled = busy !== null || (payload.dbReady && done)
            return (
              <button
                key={kind}
                type="button"
                className={styles.action}
                data-kind={kind}
                data-done={done ? '' : undefined}
                aria-pressed={done}
                disabled={disabled}
                onClick={() => activate(kind)}
              >
                {icon}
                <span className={styles.actionLabel}>
                  {done ? (
                    <>
                      {SYNAGOGUE_OFFERING_LABELS[kind].done} <span aria-hidden="true">✓</span>
                    </>
                  ) : SYNAGOGUE_OFFERING_LABELS[kind].action}
                </span>
                <span className={styles.duration}>{SYNAGOGUE_OFFERING_LABELS[kind].duration}</span>
              </button>
            )
          })}
        </div>

        {!payload.dbReady && !guest && <p className={styles.previewBadge} role="status">{SYNAGOGUE_PREVIEW_BADGE}</p>}
        {guest && <div className={styles.guestNotice} data-offering-guest="">
          <p>내 등잔·기념돌을 저장하려면 로그인이 필요해요</p>
          <Link href="/login?next=/pray" className={styles.guestLogin}>로그인하고 저장</Link>
        </div>}
        {error && <p className={styles.error} role="alert">{error}</p>}
      </div>
    </dialog>
  )
}
