'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import type { Provider } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { UnblindWordmark } from '@/app/components/ui/UnblindWordmark'
import { getSafeWebAuthReturn } from '@/lib/missionRoomReturn'
import { isStandaloneEnvironment } from '@/lib/pwaInstall'

type SocialProvider = Extract<Provider, 'google'>

const providerNames: Record<SocialProvider, string> = {
  google: 'Google',
}

function GoogleIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5">
      <path
        fill="#4285F4"
        d="M21.6 12.2c0-.7-.1-1.5-.2-2.2H12v4.3h5.4a4.6 4.6 0 0 1-2 3v2.8h3.3c1.9-1.8 2.9-4.4 2.9-7.9Z"
      />
      <path
        fill="#34A853"
        d="M12 22c2.7 0 5-.9 6.7-2.4l-3.3-2.8c-.9.6-2.1 1-3.4 1a5.9 5.9 0 0 1-5.6-4.1H3v2.9A10 10 0 0 0 12 22Z"
      />
      <path
        fill="#FBBC05"
        d="M6.4 13.7a6 6 0 0 1 0-3.8V7H3a10 10 0 0 0 0 9.1l3.4-2.4Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.8c1.6 0 3 .5 4.1 1.6l3.1-3A10 10 0 0 0 3 7l3.4 2.9A5.9 5.9 0 0 1 12 5.8Z"
      />
    </svg>
  )
}

export default function LoginPage() {
  const searchParams = useSearchParams()
  const safeNext = getSafeWebAuthReturn(searchParams.get('next'))
  const [pendingProvider, setPendingProvider] =
    useState<SocialProvider | null>(null)
  const [passkeyPending, setPasskeyPending] = useState(false)
  const [passkeySupported, setPasskeySupported] = useState(false)
  const [installedApp, setInstalledApp] = useState(false)
  const [errorMessage, setErrorMessage] = useState(
    searchParams.get('error') ?? ''
  )

  useEffect(() => {
    document.documentElement.classList.add('ub-login-active')
    const timer = window.setTimeout(() => {
      setPasskeySupported(Boolean(window.PublicKeyCredential && window.isSecureContext))
      setInstalledApp(
        isStandaloneEnvironment(
          window.matchMedia('(display-mode: standalone)').matches,
          (navigator as Navigator & { standalone?: boolean }).standalone,
        ),
      )
    }, 0)
    return () => {
      window.clearTimeout(timer)
      document.documentElement.classList.remove('ub-login-active')
    }
  }, [])

  async function handlePasskeyLogin() {
    setPasskeyPending(true)
    setErrorMessage('')
    try {
      const { data, error } = await supabase.auth.signInWithPasskey()
      if (error || !data.session) {
        setErrorMessage(error?.code === 'passkey_disabled'
          ? '패스키 로그인이 아직 활성화되지 않았습니다. Google로 로그인해주세요.'
          : '등록된 Face ID·지문 패스키를 확인하지 못했습니다.')
        return
      }
      window.location.assign(safeNext)
    } catch {
      setErrorMessage('패스키 로그인을 완료하지 못했습니다.')
    } finally {
      setPasskeyPending(false)
    }
  }

  async function handleSocialLogin(provider: SocialProvider) {
    setPendingProvider(provider)
    setErrorMessage('')

    try {
      const siteUrl =
        window.location.hostname.endsWith('.vercel.app')
          ? 'https://unbd.vercel.app'
          : window.location.origin.replace(/\/$/, '')

      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${siteUrl}/auth/callback?next=${encodeURIComponent(safeNext)}`,
          scopes: 'openid email profile https://www.googleapis.com/auth/user.birthday.read',
        },
      })

      if (error) {
        setErrorMessage(
          `${providerNames[provider]} 로그인을 시작하지 못했습니다. 잠시 후 다시 시도해주세요.`
        )
        setPendingProvider(null)
      }
    } catch {
      setErrorMessage(
        `${providerNames[provider]} 로그인 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.`
      )
      setPendingProvider(null)
    }
  }

  const isSubmitting = pendingProvider !== null || passkeyPending

  return (
    <main className="ub-login-hero relative flex min-h-[100dvh] flex-col overflow-hidden px-5 pb-[calc(24px+env(safe-area-inset-bottom))] pt-[calc(22px+env(safe-area-inset-top))] text-[var(--ub-text-on-brand-primary)]">
      <div aria-hidden className="ub-login-ornament pointer-events-none absolute -right-24 top-[22%] h-80 w-80 rounded-full border-[48px]" />
      <div aria-hidden className="ub-login-ornament pointer-events-none absolute -left-24 bottom-[12%] h-72 w-72 rotate-12 rounded-[72px] border-[44px]" />

      <div className="relative z-10 mx-auto flex w-full max-w-[430px] flex-1 flex-col">
        <div className="flex justify-center pt-[3vh]">
          <UnblindWordmark size="hero" label="UNBLIND" />
        </div>

        <section className="ub-login-card my-auto px-5 pb-5 pt-7 text-center sm:px-6">
          <div className="flex flex-col items-center">
            <p className="text-[16px] font-semibold leading-[24px] tracking-[-0.02em] text-[var(--ub-text-on-brand-secondary)]">
              세상을 바꾸는 사랑의 목소리
            </p>
            <h1 className="mt-2 break-keep text-[32px] font-extrabold leading-[40px] tracking-[-0.045em] text-[var(--ub-text-on-brand-primary)] sm:text-[36px] sm:leading-[45px]">
              기독교 익명 중보 커뮤니티
            </h1>
            <p className="mt-4 max-w-[340px] break-keep text-[13.5px] font-semibold leading-[20px] text-[var(--ub-text-on-brand-secondary)]">
              “내가 너희를 사랑한 것 같이 너희도 서로 사랑하라” · 요한복음 15:12
            </p>
          </div>

          <div className="mt-6">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => handleSocialLogin('google')}
              className="ub-login-provider flex min-h-[58px] w-full items-center justify-center gap-3 rounded-[18px] px-5 text-[17px] font-bold transition-transform disabled:cursor-not-allowed disabled:opacity-55"
            >
              <GoogleIcon />
              {pendingProvider === 'google'
                ? 'Google 연결 중…'
                : 'Google로 계속하기'}
            </button>
            {passkeySupported && (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void handlePasskeyLogin()}
                className="ub-on-brand-glass mt-2.5 flex min-h-[54px] w-full items-center justify-center gap-2 rounded-[18px] px-5 text-[16px] font-bold text-[var(--ub-text-on-brand-primary)] active:scale-[0.99] disabled:opacity-55"
              >
                {passkeyPending ? 'Face ID·지문 확인 중…' : 'Face ID·지문으로 로그인'}
              </button>
            )}
          </div>
        </section>

        <p className="mt-4 break-keep px-2 text-center text-[12px] font-medium leading-[18px] text-[var(--ub-text-on-brand-secondary)]">
          계속하면 <Link href="/policies/terms" className="underline underline-offset-2">이용약관</Link>과{' '}
          <Link href="/policies/privacy" className="underline underline-offset-2">개인정보 처리방침</Link>에 동의하게 됩니다.
        </p>

        {errorMessage && (
          <div role="alert" className="ub-on-brand-glass mt-3 rounded-[16px] p-4 text-[14px] leading-[20px] text-[var(--ub-text-on-brand-secondary)]">
            {errorMessage}
          </div>
        )}

        {!installedApp && (
          <Link
            href="/install"
            className="ub-on-brand-glass mx-auto mt-3 inline-flex min-h-11 items-center justify-center gap-1.5 self-center rounded-full px-4 text-[var(--ub-text-on-brand-primary)] active:scale-[0.98]"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="6.5" y="2.5" width="11" height="19" rx="2.8" />
              <path d="M10.5 18h3" />
              <path d="M12 7.5v5M9.8 10.3 12 12.5l2.2-2.2" />
            </svg>
            <span className="text-[12.5px] font-semibold leading-[16px]">홈 화면 앱으로 설치하기</span>
          </Link>
        )}
      </div>
    </main>
  )
}
