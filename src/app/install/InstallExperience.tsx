'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { PageHeader } from '@/app/components/ui/AppShell'
import { SystemIcon } from '@/app/components/ui/SystemIcon'
import { OPEN_INSTALL_EVENT } from '@/app/components/PwaLifecycle'
import {
  buildExternalBrowserUrl,
  buildInstallShareText,
  detectInAppBrowser,
  detectPwaPlatform,
  displayInstallUrl,
  getInAppBrowserCopy,
  isStandaloneEnvironment,
  resolveInstallUrl,
  type InAppBrowserCopy,
  type InAppBrowserKind,
  type PwaPlatform,
} from '@/lib/pwaInstall'
import { InstallQrCode } from './InstallQrCode'
import {
  AddToHomeIllustration,
  AndroidHomeAddGlyph,
  AndroidMenuGlyph,
  HomeAddSheetIllustration,
  ShareButtonIllustration,
} from './InstallIllustrations'

type InstallEnvironment = {
  platform: PwaPlatform
  inAppBrowser: InAppBrowserKind
  standalone: boolean
  installUrl: string
  externalUrl: string | null
}

type GuideTab = 'ios' | 'android' | 'share'

const PRIMARY_BUTTON =
  'ub-button-primary flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[18px] px-5 text-center active:scale-[0.99] disabled:opacity-60'
const SECONDARY_BUTTON =
  'ub-liquid-inset flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-[16px] px-2.5 text-center active:scale-[0.99]'

const IOS_STEPS = [
  {
    title: '하단 공유 버튼 탭',
    description: 'Safari 아래쪽 네모+화살표 버튼이에요.',
    illustration: <ShareButtonIllustration />,
  },
  {
    title: '‘홈 화면에 추가’ 탭',
    description: '공유 목록을 아래로 조금 내리면 보여요.',
    illustration: <HomeAddSheetIllustration />,
  },
  {
    title: '오른쪽 위 ‘추가’ 탭',
    description: '홈 화면에 앱 아이콘이 생겨요.',
    illustration: <AddToHomeIllustration />,
  },
] as const

const IOS_TEXT_STEPS = [
  'Safari 하단의 공유(네모+화살표) 버튼을 탭해요',
  '목록 아래의 ‘홈 화면에 추가’를 탭해요',
  '오른쪽 위 ‘추가’를 탭하면 홈 화면에 아이콘이 생겨요',
] as const

const ANDROID_TEXT_STEPS = [
  'Chrome에서 이 페이지를 열어요',
  '‘앱 설치 시작’을 누르고 설치창에서 추가를 승인해요',
  '홈 화면의 언블라인드 아이콘으로 실행해요',
] as const

export function InstallExperience() {
  const [env, setEnv] = useState<InstallEnvironment | null>(null)
  const [tab, setTab] = useState<GuideTab>('ios')

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const userAgent = navigator.userAgent
      const platform = detectPwaPlatform(userAgent, {
        maxTouchPoints: navigator.maxTouchPoints,
        platform: navigator.platform,
      })
      const inAppBrowser = detectInAppBrowser(userAgent)
      const standalone = isStandaloneEnvironment(
        window.matchMedia('(display-mode: standalone)').matches,
        (navigator as Navigator & { standalone?: boolean }).standalone,
      )
      const currentUrl = window.location.href
      const currentOrigin = window.location.origin

      setEnv({
        platform,
        inAppBrowser,
        standalone,
        installUrl: resolveInstallUrl(currentUrl),
        externalUrl: buildExternalBrowserUrl({
          url: currentUrl,
          currentOrigin,
          platform,
          inAppBrowser,
        }),
      })
      setTab(platform === 'ios' ? 'android' : 'ios')
    }, 0)

    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    const handleInstalled = () => {
      setEnv((current) =>
        current && !current.standalone ? { ...current, standalone: true } : current,
      )
    }
    window.addEventListener('appinstalled', handleInstalled)
    return () => window.removeEventListener('appinstalled', handleInstalled)
  }, [])

  const inAppCopy = env ? getInAppBrowserCopy(env.inAppBrowser, env.platform) : null

  return (
    <>
      {env && !env.standalone && inAppCopy && (
        <InAppBanner
          copy={inAppCopy}
          externalUrl={env.externalUrl}
          installUrl={env.installUrl}
        />
      )}

      <PageHeader
        eyebrow="iOS · Android 무료 설치"
        title="앱으로 설치하기"
        titleSize="compact"
        description={
          env?.standalone
            ? '홈 화면의 언블라인드 아이콘으로 언제든 다시 열 수 있어요.'
            : '기기에 맞는 설치 방법을 보여드려요.'
        }
      />

      {!env ? (
        <div
          role="status"
          className="ub-reading-surface rounded-[24px] p-5 text-center text-[14px] text-[var(--ub-text-secondary)]"
        >
          사용 중인 기기를 확인하는 중…
        </div>
      ) : env.standalone ? (
        <div className="space-y-4">
          <InstalledCard />
          <ShareCard installUrl={env.installUrl} heading="친구에게 공유하기" />
        </div>
      ) : (
        <div className="space-y-4">
          {env.platform === 'ios' && <IosInstallCard />}
          {env.platform === 'android' && <AndroidInstallCard inAppBrowser={env.inAppBrowser} />}
          {env.platform === 'desktop' && <DesktopQrCard installUrl={env.installUrl} />}

          <GuideTabs tab={tab} onChange={setTab} installUrl={env.installUrl} />

          <p className="px-3 text-center text-[12px] font-medium leading-[18px] text-[var(--ub-text-on-brand-secondary)]">
            설치 후에는 홈 화면의 언블라인드 아이콘으로 열려요. 새 버전은 앱 안에서 업데이트 버튼으로
            안내해요.
          </p>

          <Link
            href="/"
            className="ub-liquid-inset flex min-h-[52px] items-center justify-center rounded-[16px] px-5 text-center"
          >
            <span className="text-[15px] font-semibold leading-[20px]">언블라인드로 돌아가기</span>
          </Link>
        </div>
      )}
    </>
  )
}

function CopyButton({
  text,
  label,
  ariaLabel,
  className,
  labelClassName = 'text-[13px] font-semibold leading-[17px]',
}: {
  text: string
  label: string
  ariaLabel?: string
  className: string
  labelClassName?: string
}) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const resetTimer = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (resetTimer.current !== null) window.clearTimeout(resetTimer.current)
    },
    [],
  )

  async function handleCopy() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable')
      await navigator.clipboard.writeText(text)
      setState('copied')
    } catch {
      setState('failed')
    }
    if (resetTimer.current !== null) window.clearTimeout(resetTimer.current)
    resetTimer.current = window.setTimeout(() => setState('idle'), 2400)
  }

  const copied = state === 'copied'
  const failed = state === 'failed'

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label={ariaLabel ?? label}
      title={failed ? '복사가 안 되면 화면의 주소를 길게 눌러 선택하세요.' : undefined}
      className={className}
    >
      <span aria-live="polite" className="inline-flex min-w-0 items-center justify-center gap-1.5">
        {copied && <SystemIcon name="check" size={16} />}
        <span
          className={`truncate ${labelClassName} ${
            copied || failed
              ? 'text-[var(--ub-color-brand-label)]'
              : 'text-[var(--ub-text-primary)]'
          }`}
        >
          {copied ? '복사했어요' : failed ? '복사 실패' : label}
        </span>
      </span>
    </button>
  )
}

function InAppBanner({
  copy,
  externalUrl,
  installUrl,
}: {
  copy: InAppBrowserCopy
  externalUrl: string | null
  installUrl: string
}) {
  return (
    <div className="mb-4 rounded-[26px] bg-[var(--ub-color-brand)] p-[2px] shadow-[var(--ub-shadow-soft)]">
      <section
        aria-labelledby="in-app-banner-title"
        className="rounded-[24px] bg-[var(--ub-surface-card-strong)] p-4 text-[var(--ub-text-primary)] backdrop-blur-[24px] backdrop-saturate-[1.95]"
      >
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-[var(--ub-color-brand)] text-white shadow-sm">
            <SystemIcon name="external" size={21} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ub-color-brand-label)]">
              {copy.appName} 안에서 열림
            </p>
            <h2
              id="in-app-banner-title"
              className="mt-0.5 break-keep text-[16px] font-bold leading-[22px] tracking-[-0.02em]"
            >
              {copy.title}
            </h2>
            <p className="mt-1 break-keep text-[12.5px] leading-[18px] text-[var(--ub-text-secondary)]">
              {copy.description}
            </p>
          </div>
        </div>

        {externalUrl && copy.escapeLabel && (
          <a
            href={externalUrl}
            className="ub-button-primary mt-3 flex min-h-[50px] w-full items-center justify-center gap-2 rounded-[16px] px-4 text-center active:scale-[0.99]"
          >
            <SystemIcon name="external" size={18} />
            <span className="text-[15.5px] font-bold leading-[20px]">{copy.escapeLabel}</span>
          </a>
        )}

        <div className="mt-2.5 flex items-center justify-between gap-2">
          <p className="min-w-0 flex-1 break-keep text-[11.5px] font-medium leading-[15px] text-[var(--ub-text-secondary)]">
            {copy.manualHint}
          </p>
          <CopyButton
            text={installUrl}
            label="설치 주소 복사"
            className="ub-liquid-inset flex min-h-10 shrink-0 items-center justify-center rounded-full px-3 active:scale-[0.98]"
            labelClassName="text-[12px] font-bold leading-[15px]"
          />
        </div>
      </section>
    </div>
  )
}

function InstalledCard() {
  return (
    <section aria-labelledby="install-complete-title" className="ub-reading-surface rounded-[26px] p-5 text-center">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[var(--ub-success-soft)] text-[var(--ub-success)]">
        <svg
          viewBox="0 0 24 24"
          width={32}
          height={32}
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-8 w-8"
        >
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
      </div>
      <h2
        id="install-complete-title"
        className="mt-3 break-keep text-[22px] font-bold leading-[29px] tracking-[-0.03em]"
      >
        이미 앱으로 설치돼 있어요
      </h2>
      <p className="mx-auto mt-1.5 max-w-[290px] break-keep text-[13.5px] leading-[20px] text-[var(--ub-text-secondary)]">
        홈 화면의 언블라인드 아이콘으로 열면 주소창 없이 전체 화면으로 바로 시작돼요.
      </p>
      <Link href="/" className={`${PRIMARY_BUTTON} mt-4`}>
        <SystemIcon name="home" size={19} />
        <span className="text-[16px] font-bold leading-[21px]">홈으로 이동</span>
      </Link>
    </section>
  )
}

function IosInstallCard() {
  return (
    <section aria-labelledby="ios-install-title" className="ub-reading-surface rounded-[26px] p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ub-color-brand-label)]">
            iPhone · iPad 설치
          </p>
          <h2
            id="ios-install-title"
            className="mt-0.5 break-keep text-[18px] font-bold leading-[24px] tracking-[-0.02em]"
          >
            홈 화면에 추가하는 3단계
          </h2>
        </div>
        <span className="shrink-0 rounded-full bg-[var(--ub-surface-brand-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--ub-color-brand-label)]">
          Safari 기준
        </span>
      </div>

      <ol className="mt-2.5 space-y-2" aria-label="아이폰 설치 단계">
        {IOS_STEPS.map((step, index) => (
          <li
            key={step.title}
            className="flex items-center gap-2.5 rounded-[18px] border border-[var(--ub-separator)] bg-[var(--ub-surface-muted)] p-2"
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--ub-color-brand)] text-[12px] font-bold text-white">
              {index + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className="break-keep text-[14px] font-bold leading-[19px]">{step.title}</p>
              <p className="mt-0.5 break-keep text-[11.5px] leading-[16px] text-[var(--ub-text-secondary)]">
                {step.description}
              </p>
            </div>
            {step.illustration}
          </li>
        ))}
      </ol>

      <p className="mt-2.5 rounded-[14px] bg-[var(--ub-surface-brand-soft)] px-3 py-2 text-center text-[12px] font-semibold leading-[17px] text-[var(--ub-color-brand-label)]">
        Apple 정책상 마지막 ‘추가’는 직접 눌러야 해요.
      </p>
    </section>
  )
}

function DownloadGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      width={20}
      height={20}
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5"
    >
      <path d="M12 4v11" />
      <path d="M7.5 10.5 12 15l4.5-4.5" />
      <path d="M5 19.5h14" />
    </svg>
  )
}

function AndroidInstallCard({ inAppBrowser }: { inAppBrowser: InAppBrowserKind }) {
  const inApp = inAppBrowser !== 'none'

  return (
    <section aria-labelledby="android-install-title" className="ub-reading-surface rounded-[26px] p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ub-color-brand-label)]">
            Android 설치
          </p>
          <h2
            id="android-install-title"
            className="mt-0.5 break-keep text-[18px] font-bold leading-[24px] tracking-[-0.02em]"
          >
            버튼 한 번이면 설치가 시작돼요
          </h2>
        </div>
        <span className="shrink-0 rounded-full bg-[var(--ub-surface-brand-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--ub-color-brand-label)]">
          Chrome 기준
        </span>
      </div>

      {inApp ? (
        <p className="mt-3 rounded-[16px] bg-[var(--ub-surface-brand-soft)] px-3 py-2.5 text-center text-[12.5px] font-semibold leading-[17px] text-[var(--ub-color-brand-label)]">
          앱 안에서는 설치창이 열리지 않아요. 위 버튼으로 Chrome을 연 뒤 설치해 주세요.
        </p>
      ) : (
        <button
          type="button"
          data-install-start=""
          onClick={() => window.dispatchEvent(new Event(OPEN_INSTALL_EVENT))}
          className="ub-button-primary mt-3 flex min-h-[58px] w-full items-center justify-center gap-2 rounded-[18px] px-5 active:scale-[0.99]"
        >
          <DownloadGlyph />
          <span className="text-[17px] font-bold leading-[22px]">앱 설치 시작</span>
        </button>
      )}

      <div className="mt-3.5 rounded-[18px] border border-[var(--ub-separator)] bg-[var(--ub-surface-muted)] p-3">
        <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ub-text-tertiary)]">
          설치창이 안 뜰 때
        </p>
        <ol className="mt-2 space-y-2" aria-label="안드로이드 수동 설치 단계">
          <li className="flex items-center gap-2.5">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--ub-color-brand)] text-[12px] font-bold text-white">
              1
            </span>
            <p className="min-w-0 flex-1 break-keep text-[13px] font-semibold leading-[18px]">
              Chrome 오른쪽 위 메뉴 버튼을 탭해요
            </p>
            <AndroidMenuGlyph />
          </li>
          <li className="flex items-center gap-2.5">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--ub-color-brand)] text-[12px] font-bold text-white">
              2
            </span>
            <p className="min-w-0 flex-1 break-keep text-[13px] font-semibold leading-[18px]">
              ‘홈 화면에 추가’ 또는 ‘앱 설치’를 탭해요
            </p>
            <AndroidHomeAddGlyph />
          </li>
        </ol>
      </div>

      <p className="mt-3 text-center text-[12px] font-medium leading-[17px] text-[var(--ub-text-secondary)]">
        설치를 승인하면 홈 화면에 언블라인드 아이콘이 추가돼요.
      </p>
    </section>
  )
}

function DesktopQrCard({ installUrl }: { installUrl: string }) {
  const shareText = buildInstallShareText(installUrl)

  return (
    <section aria-labelledby="desktop-qr-title" className="ub-reading-surface rounded-[26px] p-5 text-center">
      <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ub-color-brand-label)]">
        PC · 모임 공유
      </p>
      <h2
        id="desktop-qr-title"
        className="mt-0.5 break-keep text-[19px] font-bold leading-[26px] tracking-[-0.02em]"
      >
        폰 카메라로 스캔하면 바로 열려요
      </h2>
      <p className="mt-1.5 break-keep text-[13px] leading-[19px] text-[var(--ub-text-secondary)]">
        아래 QR을 찍거나 설치 링크를 복사해서 모임에 공유하세요.
      </p>

      <div className="mt-4 flex justify-center">
        <div className="rounded-[22px] bg-white p-3 shadow-[0_12px_28px_-14px_rgba(72,38,26,0.4)] ring-1 ring-black/5">
          <InstallQrCode url={installUrl} className="h-[176px] w-[176px]" />
        </div>
      </div>
      <p className="mt-3 select-all text-[13px] font-bold tracking-[0.01em] text-[var(--ub-text-primary)]">
        {displayInstallUrl(installUrl)}
      </p>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <CopyButton text={installUrl} label="링크 복사" className={SECONDARY_BUTTON} />
        <CopyButton text={shareText} label="카톡 공지 문구 복사" className={SECONDARY_BUTTON} />
      </div>
      <p className="mt-2.5 break-keep text-[11.5px] leading-[16px] text-[var(--ub-text-tertiary)]">
        ‘카톡 공지 문구 복사’는 카톡방에 그대로 붙여넣을 수 있어요.
      </p>
    </section>
  )
}

function ShareCard({ installUrl, heading }: { installUrl: string; heading: string }) {
  const shareText = buildInstallShareText(installUrl)

  return (
    <section aria-label={heading} className="ub-reading-surface rounded-[26px] p-5 text-center">
      <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ub-color-brand-label)]">
        QR · 링크
      </p>
      <h2 className="mt-0.5 break-keep text-[18px] font-bold leading-[24px] tracking-[-0.02em]">
        {heading}
      </h2>
      <p className="mt-1.5 break-keep text-[12.5px] leading-[18px] text-[var(--ub-text-secondary)]">
        친구가 폰 카메라로 찍거나 링크를 누르면 설치 화면이 열려요.
      </p>

      <div className="mt-3.5 flex justify-center">
        <div className="rounded-[20px] bg-white p-2.5 shadow-[0_10px_24px_-14px_rgba(72,38,26,0.4)] ring-1 ring-black/5">
          <InstallQrCode url={installUrl} className="h-[148px] w-[148px]" />
        </div>
      </div>
      <p className="mt-2 select-all text-[12.5px] font-bold text-[var(--ub-text-primary)]">
        {displayInstallUrl(installUrl)}
      </p>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <CopyButton text={installUrl} label="링크 복사" className={SECONDARY_BUTTON} />
        <CopyButton text={shareText} label="카톡 공지 문구 복사" className={SECONDARY_BUTTON} />
      </div>
    </section>
  )
}

function CompactGuideCard({ kind }: { kind: 'ios' | 'android' }) {
  const isIos = kind === 'ios'
  const steps = isIos ? IOS_TEXT_STEPS : ANDROID_TEXT_STEPS

  return (
    <div className="ub-reading-surface rounded-[22px] p-4">
      <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ub-color-brand-label)]">
        {isIos ? 'iPhone · iPad 설치' : 'Android 설치'}
      </p>
      <h3 className="mt-0.5 break-keep text-[16px] font-bold leading-[22px] tracking-[-0.02em]">
        {isIos ? 'Safari에서 3번 탭하면 끝나요' : 'Chrome에서 두 번이면 끝나요'}
      </h3>
      <ol className="mt-2.5 space-y-2" aria-label={isIos ? '아이폰 설치 단계 요약' : '안드로이드 설치 단계 요약'}>
        {steps.map((step, index) => (
          <li key={step} className="flex items-start gap-2.5">
            <span className="mt-[1px] flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--ub-surface-brand-soft)] text-[11px] font-bold text-[var(--ub-color-brand-label)]">
              {index + 1}
            </span>
            <p className="min-w-0 flex-1 break-keep text-[13px] leading-[19px] text-[var(--ub-text-primary)]">
              {step}
            </p>
          </li>
        ))}
      </ol>
      <p className="mt-2.5 break-keep text-[11.5px] leading-[16px] text-[var(--ub-text-secondary)]">
        {isIos
          ? '카카오톡·인스타 등 앱 안에서 열었다면 먼저 Safari로 열어 주세요.'
          : '설치창이 안 뜨면 Chrome 오른쪽 위 메뉴 → ‘홈 화면에 추가’ 또는 ‘앱 설치’를 누르세요.'}
      </p>
    </div>
  )
}

const GUIDE_TABS: { id: GuideTab; label: string; ariaLabel?: string }[] = [
  { id: 'ios', label: 'iPhone' },
  { id: 'android', label: 'Android' },
  { id: 'share', label: '친구에게 공유하기', ariaLabel: '친구에게 공유하기 QR' },
]

function GuideTabs({
  tab,
  onChange,
  installUrl,
}: {
  tab: GuideTab
  onChange: (next: GuideTab) => void
  installUrl: string
}) {
  return (
    <section aria-label="다른 기기 설치법과 공유">
      <p className="mb-2 px-1 text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ub-text-on-brand-tertiary)]">
        다른 기기 설치법 · 친구에게 공유
      </p>
      <div
        role="tablist"
        aria-label="설치 안내 선택"
        className="flex items-center gap-1 rounded-full border border-[var(--ub-glass-border)] bg-[var(--ub-surface-glass)] p-1 backdrop-blur-[18px]"
      >
        {GUIDE_TABS.map((item) => {
          const selected = tab === item.id
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`install-tab-${item.id}`}
              aria-selected={selected}
              aria-controls={`install-panel-${item.id}`}
              aria-label={item.ariaLabel}
              data-selected={selected}
              onClick={() => onChange(item.id)}
              className="ub-glass-tile flex min-h-10 min-w-0 flex-1 items-center justify-center rounded-full px-1.5 text-center active:scale-[0.98]"
            >
              <span
                className={`block text-[12px] font-bold leading-[14px] ${
                  selected
                    ? 'text-[var(--ub-color-brand-label)]'
                    : 'text-[var(--ub-text-secondary)]'
                }`}
              >
                {item.id === 'share' ? (
                  <>
                    친구에게
                    <br />
                    공유하기
                  </>
                ) : (
                  item.label
                )}
              </span>
            </button>
          )
        })}
      </div>

      <div
        role="tabpanel"
        id={`install-panel-${tab}`}
        aria-labelledby={`install-tab-${tab}`}
        className="mt-2.5"
      >
        {tab === 'ios' && <CompactGuideCard kind="ios" />}
        {tab === 'android' && <CompactGuideCard kind="android" />}
        {tab === 'share' && <ShareCard installUrl={installUrl} heading="친구에게 공유하기" />}
      </div>
    </section>
  )
}
