'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import {
  VERSE_2027_BACKGROUNDS, VERSE_2027_CAPSULE, VERSE_2027_NAME_MAX, VERSE_2027_STORAGE_KEY,
  VERSE_2027_THEMES, VERSE_2027_TRANSLATION, beginVerse2027Draw, canRedrawVerse2027, findVerse2027,
  normalizeVerse2027Name, parseVerse2027State, redrawVerse2027, serializeVerse2027State,
  verse2027NameLine, withVerse2027Skin,
  type Verse2027, type Verse2027State, type VerseSkin, type VerseTheme,
} from '@/lib/verse2027'
import { renderVerse2027CardBlob, verseCardFontSize } from './verse2027Card'
import styles from './verse-2027.module.css'

type Phase = 'loading' | 'pick' | 'shuffle' | 'reveal' | 'result'

function BackIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M19 12H5m7 7-7-7 7-7" />
    </svg>
  )
}

/** N2 열린 책 라인 마크 — 캔버스 저장 이미지와 같은 선. */
function BookMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 64 48" width="64" height="48" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M32 11.5c-5-3.8-11.6-4.8-22-4.2v30.4c10.4-.6 17 .4 22 4.2 5-3.8 11.6-4.8 22-4.2V7.3c-10.4-.6-17 .4-22 4.2Z" />
      <path d="M32 11.5v30.4M32 2.4v5.6" />
      <circle cx="32" cy="1.8" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  )
}

function CardArt({ verse, skin, name }: { verse: Verse2027; skin: VerseSkin; name: string }) {
  const fontPx = verseCardFontSize(verse)
  const style = { '--verse-font': `${(fontPx / 888 * 100).toFixed(3)}cqw` } as CSSProperties
  return (
    <article className={styles.card} data-verse-card data-skin={skin} data-verse-id={verse.id} style={style}>
      <span className={styles.cardRim} aria-hidden="true" />
      <p className={styles.capsule}>{VERSE_2027_CAPSULE}</p>
      <BookMark className={styles.mark} />
      <p className={styles.nameLine}>{verse2027NameLine(name)}</p>
      <div className={styles.verse} data-verse-text>
        {verse.lines.map((line, index) => <span key={index}>{line}</span>)}
      </div>
      <span className={styles.rule} aria-hidden="true" />
      <p className={styles.reference}>{verse.reference}</p>
      <p className={styles.translation}>{VERSE_2027_TRANSLATION}</p>
      <p className={styles.brand}>UNBLIND · BIBLE WORLD</p>
    </article>
  )
}

export function Verse2027Client() {
  const [phase, setPhase] = useState<Phase>('loading')
  const [state, setState] = useState<Verse2027State | null>(null)
  const [skin, setSkin] = useState<VerseSkin>('dark')
  const [name, setName] = useState('')
  const [theme, setTheme] = useState<VerseTheme | null>(null)
  const [flipKey, setFlipKey] = useState(0)
  const [busy, setBusy] = useState<'save' | 'share' | null>(null)
  const [toast, setToast] = useState('')
  const [shuffleTheme, setShuffleTheme] = useState<VerseTheme | null>(null)
  const timers = useRef<number[]>([])
  const toastTimer = useRef<number | undefined>(undefined)

  const clearTimers = useCallback(() => {
    timers.current.forEach((timer) => window.clearTimeout(timer))
    timers.current = []
  }, [])

  const persist = useCallback((next: Verse2027State) => {
    try {
      window.localStorage.setItem(VERSE_2027_STORAGE_KEY, serializeVerse2027State(next))
    } catch { /* 저장소가 막혀 있으면 이번 화면에서만 보여 준다. */ }
  }, [])

  const flashToast = useCallback((message: string) => {
    setToast(message)
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), 3200)
  }, [])

  useEffect(() => {
    // 첫 프레임 뒤에 저장된 말씀을 복원한다(서버 렌더와 어긋나지 않게).
    const frame = window.requestAnimationFrame(() => {
      let restored: Verse2027State | null = null
      try {
        restored = parseVerse2027State(window.localStorage.getItem(VERSE_2027_STORAGE_KEY))
      } catch { restored = null }
      if (restored) {
        setState(restored)
        setSkin(restored.skin)
        setName(restored.name)
        setPhase('result')
      } else {
        const prefersLight = window.matchMedia?.('(prefers-color-scheme: light)').matches
        setSkin(prefersLight ? 'light' : 'dark')
        setPhase('pick')
      }
    })
    return () => {
      window.cancelAnimationFrame(frame)
      clearTimers()
      if (toastTimer.current) window.clearTimeout(toastTimer.current)
    }
  }, [clearTimers])

  const verse = useMemo(() => (state ? findVerse2027(state.verseId) : undefined), [state])

  const runDraw = useCallback((produce: () => Verse2027State | null, label: VerseTheme) => {
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    clearTimers()
    setShuffleTheme(label)
    setPhase('shuffle')
    timers.current.push(window.setTimeout(() => {
      const next = produce()
      if (!next) { setPhase(state ? 'result' : 'pick'); return }
      setState(next)
      setSkin(next.skin)
      persist(next)
      setFlipKey((key) => key + 1)
      setPhase('reveal')
      timers.current.push(window.setTimeout(() => setPhase('result'), reduced ? 40 : 980))
    }, reduced ? 320 : 2250))
  }, [clearTimers, persist, state])

  function submitPick(event?: FormEvent) {
    event?.preventDefault()
    if (!theme || phase === 'shuffle') return
    const picked = theme
    runDraw(() => beginVerse2027Draw(picked, name, { skin, random: Math.random }), picked)
  }

  function redraw() {
    if (!state || !canRedrawVerse2027(state) || phase === 'shuffle') return
    const current = state
    runDraw(() => redrawVerse2027(current, { random: Math.random }), current.theme)
  }

  function changeSkin(next: VerseSkin) {
    setSkin(next)
    setState((previous) => {
      if (!previous) return previous
      const updated = withVerse2027Skin(previous, next)
      persist(updated)
      return updated
    })
  }

  const cardName = state?.name ?? normalizeVerse2027Name(name)
  const canRedraw = canRedrawVerse2027(state)

  const downloadBlob = useCallback((blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 5000)
  }, [])

  async function buildBlob() {
    if (!verse) throw new Error('no verse')
    return renderVerse2027CardBlob({ verse, name: cardName, skin })
  }

  async function savePng() {
    if (!verse || busy) return
    setBusy('save')
    try {
      const blob = await buildBlob()
      downloadBlob(blob, `unblind-2027-verse-${verse.id}-${skin}.png`)
      flashToast('1080×1920 말씀카드로 저장했어요')
    } catch {
      flashToast('이미지를 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.')
    } finally {
      setBusy(null)
    }
  }

  async function shareCard() {
    if (!verse || busy) return
    setBusy('share')
    try {
      const blob = await buildBlob()
      const filename = `unblind-2027-verse-${verse.id}-${skin}.png`
      const file = new File([blob], filename, { type: 'image/png' })
      const url = `${window.location.origin}/bible-world/2027-verse`
      const title = '2027 바이블 월드 말씀카드'
      const text = `${verse.reference} (${VERSE_2027_TRANSLATION})\n${verse.text}`
      const navigatorWithShare = navigator as Navigator & { canShare?: (data: ShareData) => boolean }
      if (navigatorWithShare.share) {
        try {
          if (navigatorWithShare.canShare?.({ files: [file] })) {
            await navigatorWithShare.share({ files: [file], title, text })
            return
          }
          await navigatorWithShare.share({ title, text, url })
          return
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') return
        }
      }
      // 공유 시트가 없는 브라우저: 카드를 저장하고 링크를 복사한다.
      downloadBlob(blob, filename)
      try { await navigator.clipboard?.writeText(url) } catch { /* 클립보드 권한이 없으면 저장만 한다. */ }
      flashToast('공유 시트가 없어 이미지를 저장하고 링크를 복사했어요')
    } catch {
      flashToast('공유하지 못했어요. 잠시 뒤 다시 시도해 주세요.')
    } finally {
      setBusy(null)
    }
  }

  const themeInfo = VERSE_2027_THEMES.find((item) => item.theme === shuffleTheme)

  return (
    <div className={styles.page} data-verse2027-root data-skin={skin} data-verse2027-phase={phase}>
      <div className={styles.backdrop} aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={VERSE_2027_BACKGROUNDS.dark} alt="" data-bg="dark" data-active={skin === 'dark'} draggable={false} decoding="async" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={VERSE_2027_BACKGROUNDS.light} alt="" data-bg="light" data-active={skin === 'light'} draggable={false} decoding="async" />
      </div>

      <header className={styles.topBar}>
        <Link className={styles.back} href="/bible-world" prefetch={false} aria-label="바이블 월드로 돌아가기">
          <BackIcon />
        </Link>
        <p className={styles.brandLockup}>
          <span className={styles.brandSerif}>UNBLIND</span>
          <i aria-hidden="true">·</i>
          <span className={styles.brandSerif}>BIBLE WORLD</span>
        </p>
        <span className={styles.topSpacer} aria-hidden="true" />
      </header>

      {phase === 'loading' && <main className={styles.center} aria-busy="true"><p className={styles.loadingCopy}>2027 말씀카드를 준비하는 중</p></main>}

      {phase === 'pick' && (
        <main className={styles.pick} data-verse2027-pick>
          <section className={styles.intro}>
            <p className={styles.eyebrow}><BookMark className={styles.eyebrowMark} />2027 말씀카드</p>
            <h1 className={styles.headline}>한 해를 여는<br />말씀 한 장</h1>
            <p className={styles.sub}>5개의 기도 키워드 중 지금 마음에 닿는 하나를 골라요.</p>
          </section>

          <form className={styles.form} onSubmit={submitPick}>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>이름 <small>선택 · 최대 {VERSE_2027_NAME_MAX}자</small></span>
              <input
                className={styles.input}
                data-verse-name
                value={name}
                onChange={(event) => setName(normalizeVerse2027Name(event.target.value))}
                maxLength={VERSE_2027_NAME_MAX}
                placeholder="이름 또는 닉네임"
                autoComplete="off"
                enterKeyHint="done"
              />
            </label>

            <fieldset className={styles.themes} role="radiogroup" aria-label="기도 키워드">
              <legend className={styles.fieldLabel}>기도 키워드</legend>
              <div className={styles.themeGrid}>
                {VERSE_2027_THEMES.map((item) => (
                  <button
                    key={item.theme}
                    type="button"
                    role="radio"
                    aria-checked={theme === item.theme}
                    data-theme-chip={item.theme}
                    className={styles.themeChip}
                    onClick={() => setTheme(item.theme)}
                  >
                    <strong>{item.theme}</strong>
                    <span>{item.caption}<br />{item.hint}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            <button className={styles.drawButton} type="submit" disabled={!theme} data-verse-draw>
              <span>2027 말씀 뽑기</span>
            </button>
            <p className={styles.pickHint}>로그인 없이 바로 뽑고, 이미지로 간직할 수 있어요.</p>
          </form>
        </main>
      )}

      {(phase === 'shuffle' || phase === 'reveal' || phase === 'result') && (
        <main className={styles.result} data-verse2027-result>
          {phase === 'shuffle' ? (
            <section className={styles.shuffle} data-verse2027-shuffle aria-live="polite">
              <div className={styles.shuffleDeck} aria-hidden="true">
                <span className={styles.shuffleCard} />
                <span className={`${styles.shuffleCard} ${styles.shuffleCardMid}`} />
                <span className={`${styles.shuffleCard} ${styles.shuffleCardTop}`}>
                  <BookMark className={styles.shuffleMark} />
                </span>
                <span className={styles.shuffleGlow} />
              </div>
              <p className={styles.shuffleKeyword}>{themeInfo?.theme ?? state?.theme ?? ''}</p>
              <p className={styles.shuffleCopy}>말씀을 뽑는 중…</p>
            </section>
          ) : state && verse ? (
            <>
              <p className={styles.resultEyebrow} data-verse-theme>
                <span>{state.theme}</span>
                <i aria-hidden="true">·</i>
                <span>2027 말씀카드</span>
              </p>
              <div className={styles.stage} data-flipping={phase === 'reveal' ? 'true' : 'false'}>
                <div key={flipKey} className={styles.flipper}>
                  <CardArt verse={verse} skin={skin} name={state.name} />
                </div>
              </div>
              <section className={styles.actions} aria-label="말씀카드 저장과 공유">
                <div className={styles.skinToggle} role="group" aria-label="카드 스킨">
                  <button type="button" aria-pressed={skin === 'dark'} data-skin-toggle="dark" onClick={() => changeSkin('dark')}>
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 14.5A8.2 8.2 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" /></svg>
                    다크
                  </button>
                  <button type="button" aria-pressed={skin === 'light'} data-skin-toggle="light" onClick={() => changeSkin('light')}>
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2.5M12 19.5V22M4.2 4.2l1.8 1.8M18 18l1.8 1.8M2 12h2.5M19.5 12H22M4.2 19.8 6 18M18 6l1.8-1.8" /></svg>
                    라이트
                  </button>
                </div>
                <div className={styles.primaryRow}>
                  <button type="button" className={styles.primary} data-verse-save onClick={() => void savePng()} disabled={busy !== null} aria-busy={busy === 'save'}>
                    <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4v11m0 0 4-4m-4 4-4-4M5 19.5h14" /></svg>
                    <span>{busy === 'save' ? '저장 중…' : '이미지 저장'}</span>
                  </button>
                  <button type="button" className={styles.secondary} data-verse-share onClick={() => void shareCard()} disabled={busy !== null} aria-busy={busy === 'share'}>
                    <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 15V4m0 0 4 4m-4-4L8 8M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13" /></svg>
                    <span>{busy === 'share' ? '준비 중…' : '공유하기'}</span>
                  </button>
                </div>
                {canRedraw ? (
                  <button type="button" className={styles.redraw} data-verse-redraw onClick={redraw}>
                    <span>한 번 더 뽑기</span>
                    <small>올해 딱 1번 · 다른 말씀으로</small>
                  </button>
                ) : (
                  <p className={styles.locked} data-verse-locked>
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2.4" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
                    올해 내 말씀으로 확정됐어요
                  </p>
                )}
              </section>
            </>
          ) : null}
        </main>
      )}

      <p className={styles.toast} role="status" aria-live="polite" data-visible={toast ? 'true' : 'false'}>{toast}</p>
    </div>
  )
}
