'use client'

import Image from 'next/image'
import { useEffect, useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { bibleAvatarScenes, saveBibleAvatarSceneId, type BibleAvatarSceneId } from '@/lib/bibleAvatarScenes'
import type { FaithMood, FaithWeather } from '@/lib/dailyFaith'
import { bibleAvatarPresets, saveBibleAvatarPreset, type BibleAvatarPreset } from '@/lib/pixelAvatar'
import { FaithAvatarSprite } from './FaithAvatarSprite'
import { FaithAvatarWeather } from './FaithAvatarWeather'
import { FaithWeatherIcon } from './FaithWeatherIcon'
import { SystemIcon } from './ui/SystemIcon'
import { useBibleAvatarScene } from './useBibleAvatarScene'
import { useFaithAvatar } from './useFaithAvatar'
import styles from './FaithAvatar.module.css'

const weatherNames: Record<FaithWeather, string> = {
  sunny: '맑음', partly_cloudy: '구름 조금', cloudy: '흐림', rainy: '비',
}

const avatarGroups: Array<{ gender: BibleAvatarPreset['gender']; label: string }> = [
  { gender: 'male', label: '남성 인물' },
  { gender: 'female', label: '여성 인물' },
]

type StudioToast = { text: string; error?: boolean }

/**
 * 내 캐릭터 — the current character + background combination fills the left
 * column of the home check-in card. Tapping it opens one liquid-glass sheet
 * where both the character and the background change and save on tap.
 */
export function FaithAvatar({
  mood, weather, storageScope, characterName, compact = false,
}: {
  mood: FaithMood | null
  weather: FaithWeather | null
  storageScope: string
  characterName: string
  /** Kept for the home check-in slot; the tile always renders in its compact form. */
  compact?: boolean
}) {
  const { ready, avatar } = useFaithAvatar(storageScope, characterName)
  const scene = useBibleAvatarScene(storageScope)
  const id = useId()
  const titleId = `${id}-studio-title`
  const characterTitleId = `${id}-character-title`
  const sceneTitleId = `${id}-scene-title`
  const [sheetOpen, setSheetOpen] = useState(false)
  const [gender, setGender] = useState<BibleAvatarPreset['gender']>('male')
  const [toast, setToast] = useState<StudioToast | null>(null)

  const candidates = bibleAvatarPresets.filter((preset) => preset.gender === gender)

  useEffect(() => {
    if (!sheetOpen) return
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setSheetOpen(false)
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [sheetOpen])

  function openStudio() {
    setGender(avatar.gender)
    setToast(null)
    setSheetOpen(true)
  }

  function chooseCharacter(preset: BibleAvatarPreset) {
    if (!ready || preset.id === avatar.id) return
    try {
      saveBibleAvatarPreset(storageScope, preset.id)
      setToast({ text: `${preset.name} 캐릭터로 바꿨어요.` })
    } catch {
      setToast({ error: true, text: '이 브라우저에 선택을 저장할 수 없어요.' })
    }
  }

  function chooseScene(option: (typeof bibleAvatarScenes)[number]) {
    if (option.id === scene.id) return
    try {
      saveBibleAvatarSceneId(storageScope, option.id as BibleAvatarSceneId)
      setToast({ text: `${option.name} 배경으로 바꿨어요.` })
    } catch {
      setToast({ error: true, text: '이 브라우저에 배경을 저장할 수 없어요.' })
    }
  }

  return (
    <>
      <button
        type="button"
        className={compact ? `${styles.tile} ${styles.compact}` : styles.tile}
        onClick={openStudio}
        aria-haspopup="dialog"
        aria-expanded={sheetOpen}
        aria-label={`내 캐릭터 ${avatar.name} · ${scene.name} · 캐릭터와 배경 바꾸기`}
        data-my-character={avatar.id}
        data-my-scene={scene.id}
      >
        <span className={styles.tileScene} data-weather={weather ?? 'unset'} data-mood={mood ?? 'unset'}>
          <Image
            src={scene.src}
            alt=""
            fill
            sizes="96px"
            loading="eager"
            className={styles.sceneImage}
            unoptimized
          />
          <FaithAvatarWeather weather={weather} sceneId={scene.id} />
          {ready ? (
            <FaithAvatarSprite avatar={avatar} name={characterName} size={62} className={styles.sprite} mood={mood} />
          ) : (
            <span className={styles.loadingSprite} role="status">불러오는 중</span>
          )}
          {weather && (
            <span className={styles.weatherBadge} role="img" aria-label={weatherNames[weather]}>
              <FaithWeatherIcon weather={weather} />
            </span>
          )}
          <span className={styles.tileShine} aria-hidden="true" />
        </span>
        <span className={styles.tileCaption} aria-hidden="true">
          <strong>{ready ? avatar.name : '내 캐릭터'}</strong>
        </span>
      </button>

      {sheetOpen && typeof document !== 'undefined' && createPortal(
        <div
          className={styles.sheetScrim}
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setSheetOpen(false)
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className={styles.sheet}
            data-character-studio
          >
            <span className={styles.sheetSheen} aria-hidden="true" />
            <header className={styles.sheetHead}>
              <div className={styles.sheetHeading}>
                <p className={styles.sheetEyebrow}>MY CHARACTER</p>
                <h2 id={titleId} className={styles.sheetTitle}>내 캐릭터</h2>
              </div>
              <button
                type="button"
                className={styles.sheetClose}
                onClick={() => setSheetOpen(false)}
                aria-label="내 캐릭터 닫기"
              >
                <SystemIcon name="close" size={16} />
              </button>
            </header>

            <div className={styles.sheetPreview} aria-hidden="true">
              <span className={styles.previewScene}>
                <Image src={scene.src} alt="" fill sizes="360px" className={styles.sceneImage} unoptimized />
                <FaithAvatarWeather weather={weather} sceneId={scene.id} />
                {ready && <FaithAvatarSprite avatar={avatar} name={characterName} size={104} className={styles.previewSprite} mood={mood} />}
              </span>
              <span className={styles.previewCopy}>
                <strong>{avatar.name}</strong>
                <small>{scene.name} · {scene.reference}</small>
              </span>
            </div>

            <div className={styles.sheetBody}>
              <section className={styles.sheetSection} aria-labelledby={characterTitleId}>
                <div className={styles.sectionHead}>
                  <h3 id={characterTitleId}>캐릭터</h3>
                  <div className={styles.groups} role="group" aria-label="성경 인물 분류">
                    {avatarGroups.map((group) => (
                      <button
                        key={group.gender}
                        type="button"
                        aria-pressed={gender === group.gender}
                        onClick={() => setGender(group.gender)}
                      >
                        {group.label}
                        <span>{bibleAvatarPresets.filter((preset) => preset.gender === group.gender).length}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className={styles.characters} role="group" aria-label="선택할 성경 인물">
                  {candidates.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={preset.id === avatar.id}
                      aria-label={`${preset.name} 캐릭터 선택`}
                      className={styles.character}
                      onClick={() => chooseCharacter(preset)}
                    >
                      <span className={styles.tileArt}>
                        <Image src={preset.src} alt="" width={88} height={88} className={styles.tileImage} unoptimized />
                      </span>
                      <span>{preset.name}</span>
                      {preset.id === avatar.id && <span className={styles.check} aria-hidden>✓</span>}
                    </button>
                  ))}
                </div>
              </section>

              <section className={styles.sheetSection} aria-labelledby={sceneTitleId}>
                <div className={styles.sectionHead}>
                  <h3 id={sceneTitleId}>배경</h3>
                </div>
                <div className={styles.scenes} role="group" aria-label="선택할 성경 속 배경">
                  {bibleAvatarScenes.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={option.id === scene.id}
                      aria-label={`${option.name} 배경 선택`}
                      className={styles.sceneOption}
                      onClick={() => chooseScene(option)}
                    >
                      <span className={styles.scenePreview}>
                        <Image src={option.thumbnailSrc} alt="" fill sizes="(max-width: 410px) 28vw, 120px" unoptimized />
                      </span>
                      <span className={styles.sceneOptionTitle}>{option.name}</span>
                      <small>{option.reference}</small>
                      {option.id === scene.id && <span className={styles.check} aria-hidden>✓</span>}
                    </button>
                  ))}
                </div>
              </section>
            </div>

            <footer className={styles.sheetFoot}>
              <p role={toast?.error ? 'alert' : 'status'} className={styles.notice} data-error={Boolean(toast?.error)}>
                {toast?.text ?? '누르는 즉시 캐릭터와 배경이 바뀌어요.'}
              </p>
              <button type="button" className={styles.doneButton} onClick={() => setSheetOpen(false)}>
                완료
              </button>
            </footer>
          </section>
        </div>,
        document.body
      )}
    </>
  )
}
