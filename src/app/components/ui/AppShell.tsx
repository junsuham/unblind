'use client'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { SystemIcon, type SystemIconName } from './SystemIcon'

type AppShellProps = {
  children: ReactNode
  bottomBar?: ReactNode
  showTopLogo?: boolean
  showTopSearch?: boolean
  contentMode?: 'scroll' | 'contained'
  topTitle?: string
  topBackHref?: string
  topTrailing?: ReactNode
}

function TopLogoBar({
  title,
  backHref,
  trailing,
  showSearch,
}: {
  title?: string
  backHref?: string
  trailing?: ReactNode
  showSearch: boolean
}) {
  const [searchOpen, setSearchOpen] = useState(false)
  const searchId = useId()
  const searchInputRef = useRef<HTMLInputElement>(null)
  const searchTriggerRef = useRef<HTMLButtonElement>(null)

  function closeSearch() {
    setSearchOpen(false)
    searchTriggerRef.current?.focus()
  }

  function toggleSearch() {
    if (searchOpen) {
      closeSearch()
      return
    }

    // Keep focus inside the tap/click gesture so iOS can open the keyboard.
    flushSync(() => setSearchOpen(true))
    searchInputRef.current?.focus()
  }

  return (
    <header className={`ub-logo-surface ${title ? 'ub-logo-surface--monogram' : 'ub-logo-surface--wordmark'} -mx-4 -mt-[calc(18px+env(safe-area-inset-top))] mb-4 border-b border-white/18 px-4 pt-[env(safe-area-inset-top)]`}>
      <div className="ub-header-layout mx-auto flex min-h-[56px] max-w-[430px] items-center gap-2">
        <div className="ub-header-identity flex min-w-0 flex-1 items-center gap-1">
          {backHref ? (
            <Link
              href={backHref}
              aria-label="이전 화면으로 이동"
              className="ub-header-control ub-header-back text-[30px] font-light leading-none"
            >
              <span aria-hidden>‹</span>
            </Link>
          ) : (
            <Link
              href="/"
              aria-label="언블라인드 홈으로 이동"
              className={`ub-header-brand ${title ? 'w-[44px]' : 'w-[108px]'}`}
            >
              {title ? (
                <Image
                  src="/brand/unblind-monogram-orange-v8.webp"
                  alt=""
                  width={36}
                  height={36}
                  preload
                  unoptimized
                  className="block h-9 w-9 object-contain"
                />
              ) : (
                <Image
                  src="/brand/unblind-wordmark-relief-v5.png"
                  alt=""
                  width={104}
                  height={23}
                  preload
                  className="ub-brand-logo block h-[23px] w-[104px] object-contain"
                />
              )}
            </Link>
          )}
          {title && (
            <h1 className="ub-logo-title min-w-0 py-2 text-[1.375rem] font-extrabold leading-tight tracking-[-0.025em] text-white">{title}</h1>
          )}
        </div>

        <div className="ub-header-actions flex shrink-0 items-center justify-end gap-1">
          {trailing ?? (showSearch && (
            <button
              ref={searchTriggerRef}
              type="button"
              onClick={toggleSearch}
              aria-label={searchOpen ? '검색창 닫기' : '게시글 검색'}
              aria-controls={searchId}
              aria-expanded={searchOpen}
              className="ub-header-control ub-search-trigger"
            >
              <SystemIcon name={searchOpen ? 'close' : 'search'} size={22} />
            </button>
          ))}
          <Link href="/activity" aria-label="내 정보" className="ub-header-control">
            <SystemIcon name="person" size={23} />
          </Link>
        </div>
      </div>
      {showSearch && !trailing && (
        <form
          id={searchId}
          action="/search"
          method="get"
          role="search"
          aria-label="빠른 게시글 검색"
          hidden={!searchOpen}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              closeSearch()
            }
          }}
          className="ub-top-search mx-auto max-w-[430px] pb-3"
        >
          <div className="ub-search-control flex min-h-[46px] min-w-0 items-center gap-2 rounded-full border border-[var(--ub-control-border)] bg-[var(--ub-surface-reading)] pl-3 pr-1 text-[var(--ub-text-primary)]">
            <SystemIcon name="search" size={18} className="hidden shrink-0 text-[var(--ub-text-tertiary)] min-[360px]:block" />
            <input
              ref={searchInputRef}
              name="q"
              type="search"
              enterKeyHint="search"
              aria-label="게시글 검색어"
              placeholder="게시글 검색"
              className="ub-search-input min-w-0 flex-1 bg-transparent text-[1rem] text-[var(--ub-text-primary)] placeholder:text-[var(--ub-text-tertiary)]"
            />
            <button type="submit" className="ub-button-primary ub-inline-search-submit">검색</button>
          </div>
        </form>
      )}
    </header>
  )
}

export function AppShell({
  children,
  bottomBar,
  showTopLogo = true,
  showTopSearch = true,
  contentMode = 'scroll',
  topTitle,
  topBackHref,
  topTrailing,
}: AppShellProps) {
  return (
    <div className={showTopLogo ? 'ub-app-frame ub-app-frame--brand-top' : 'ub-app-frame'}>
      {showTopLogo && <a href="#ub-main-content" className="ub-skip-link">본문 바로가기</a>}
      <main
        className={`ub-app-scroll ub-app-surface overflow-x-hidden px-4 pt-[calc(18px+env(safe-area-inset-top))] text-[var(--ub-text-on-brand-primary)] ${
          contentMode === 'contained' ? 'ub-app-scroll--contained' : ''
        } ${bottomBar ? 'pb-6' : 'pb-[calc(24px+env(safe-area-inset-bottom))]'}`}
      >
        {showTopLogo && (
          <TopLogoBar
            title={topTitle}
            backHref={topBackHref}
            trailing={topTrailing}
            showSearch={showTopSearch}
          />
        )}

        <section
          id="ub-main-content"
          tabIndex={-1}
          className={`mx-auto w-full max-w-[430px] ${
            contentMode === 'contained' ? 'ub-app-content--contained' : ''
          }`}
        >
          {children}
        </section>
      </main>
      {bottomBar}
    </div>
  )
}

type PageHeaderProps = {
  eyebrow?: string
  title: ReactNode
  titleSize?: 'large' | 'compact'
  description?: string
  backHref?: string
  backLabel?: string
  action?: ReactNode
}

export function PageHeader({
  eyebrow,
  title,
  titleSize = 'large',
  description,
  backHref,
  backLabel = '뒤로',
  action,
}: PageHeaderProps) {
  return (
    <header className="mb-6">
      {backHref && (
        <Link
          href={backHref}
          className="ub-liquid-inset mb-4 inline-flex min-h-11 items-center rounded-[var(--ub-radius-pill)] px-4 ios-title text-[var(--ub-color-brand-label)] active:bg-[var(--ub-surface-pressed)]"
        >
          ‹ {backLabel}
        </Link>
      )}

      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          {eyebrow && (
            <p className="mb-1 ios-caption font-semibold text-[var(--ub-text-on-brand-tertiary)]">
              {eyebrow}
            </p>
          )}

          <h1
            className={
              titleSize === 'compact'
                ? 'ub-wrap-heading text-[1.6875rem] font-bold leading-[1.26] tracking-[-0.02em] text-[var(--ub-text-on-brand-primary)]'
                : 'ub-wrap-heading ios-large-title text-[var(--ub-text-on-brand-primary)]'
            }
          >
            {title}
          </h1>
        </div>

        {action}
      </div>

      {description && (
        <p className="mt-3 ios-body text-[var(--ub-text-on-brand-secondary)]">
          {description}
        </p>
      )}
    </header>
  )
}

type GlassCardProps = {
  children: ReactNode
  className?: string
}

export function GlassCard({ children, className = '' }: GlassCardProps) {
  return (
    <div
      className={`ub-reading-surface rounded-[var(--ub-radius-xl)] p-5 text-[var(--ub-text-primary)] ${className}`}
    >
      {children}
    </div>
  )
}

type IosListGroupProps = {
  children: ReactNode
  title?: string
  footer?: ReactNode
}

export function IosListGroup({ children, title, footer }: IosListGroupProps) {
  return (
    <div className="mb-6">
      {title && (
        <p className="mb-2 px-4 ios-caption font-semibold uppercase tracking-[0.04em] text-[var(--ub-text-on-brand-tertiary)]">
          {title}
        </p>
      )}

      <div className="ub-list overflow-hidden rounded-[18px] text-[var(--ub-text-primary)]">
        {children}
      </div>

      {footer && (
        <div className="mt-2 px-4 ios-caption text-[var(--ub-text-on-brand-primary)]/80">
          {footer}
        </div>
      )}
    </div>
  )
}

type IosListRowProps = {
  href?: string
  title: string
  subtitle?: string
  leading?: ReactNode
  trailing?: ReactNode
}

export function IosListRow({
  href,
  title,
  subtitle,
  leading,
  trailing,
}: IosListRowProps) {
  const rowClass = 'ub-list-row flex min-h-[64px] items-center gap-3 px-4 py-3'
  const content = (
    <>
      {leading && (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[var(--ub-surface-brand-soft)] text-[22px]">
          {leading}
        </div>
      )}

      <div className="min-w-0 flex-1">
        <p className="ub-wrap-heading ios-title text-[var(--ub-text-primary)]">
          {title}
        </p>

        {subtitle && (
          <p className="mt-0.5 ios-secondary">
            {subtitle}
          </p>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2 text-[15px] text-[var(--ub-text-tertiary)]">
        {trailing}

        {href && (
          <span aria-hidden="true" className="text-[24px] leading-none text-[var(--ub-text-tertiary)]">
            ›
          </span>
        )}
      </div>
    </>
  )

  if (href) {
    return (
      <Link href={href} className={`${rowClass} ub-list-link`}>
        {content}
      </Link>
    )
  }

  return <div className={rowClass}>{content}</div>
}

type NoticeCardProps = {
  title: string
  children: ReactNode
  tone?: 'default' | 'warning' | 'danger'
}

export function NoticeCard({
  title,
  children,
  tone = 'default',
}: NoticeCardProps) {
  const className =
    tone === 'danger'
      ? 'border-[var(--ub-danger-border)] bg-[var(--ub-danger-soft)] text-[var(--ub-danger-text)]'
      : tone === 'warning'
        ? 'border-[var(--ub-warning-border)] bg-[var(--ub-warning-soft)] text-[var(--ub-warning-text)]'
        : 'ub-reading-surface text-[var(--ub-text-secondary)]'

  return (
    <div
      className={`rounded-[var(--ub-radius-lg)] border p-4 ios-secondary ${className}`}
    >
      <p className="ios-title text-[var(--ub-text-primary)]">{title}</p>
      <div className="mt-1">{children}</div>
    </div>
  )
}

type PrimaryButtonLikeProps = {
  href: string
  children: ReactNode
}

export function PrimaryLink({ href, children }: PrimaryButtonLikeProps) {
  return (
    <Link
      href={href}
      className="ub-button-primary flex min-h-[52px] items-center justify-center rounded-[16px] px-5 text-center ios-title"
    >
      {children}
    </Link>
  )
}

export function SecondaryLink({ href, children }: PrimaryButtonLikeProps) {
  return (
    <Link
      href={href}
      className="ub-liquid-inset flex min-h-[52px] items-center justify-center rounded-[16px] px-5 text-center ios-title text-[var(--ub-color-brand-label)] active:bg-[var(--ub-surface-pressed)]"
    >
      {children}
    </Link>
  )
}

type BottomTabKey =
  | 'home'
  | 'prayer'
  | 'faith'
  | 'daily'
  | 'notifications'
  | 'write'

type BottomTabBarProps = {
  active?: string
}

type BoardActivity = Record<'prayer' | 'faith' | 'daily', string | null>

type NavigationBadgesResult = {
  activity?: BoardActivity
  unreadNotifications?: number
}

const bottomTabs: {
  key: BottomTabKey
  label: string
  href: string
  icon: SystemIconName
}[] = [
  {
    key: 'home',
    label: '홈',
    href: '/',
    icon: 'home',
  },
  {
    key: 'prayer',
    label: '기도',
    href: '/pray',
    icon: 'prayer',
  },
  {
    key: 'faith',
    label: '신앙',
    href: '/board/faith',
    icon: 'heart',
  },
  {
    key: 'daily',
    label: '일상',
    href: '/board/daily',
    icon: 'sun',
  },
  {
    key: 'notifications',
    label: '알림',
    href: '/notifications',
    icon: 'bell',
  },
  {
    key: 'write',
    label: '글쓰기',
    href: '/post/new',
    icon: 'compose',
  },
]

export function BottomTabBar({ active }: BottomTabBarProps) {
  const router = useRouter()
  const [isKeyboardActive, setIsKeyboardActive] = useState(false)
  const [newBoards, setNewBoards] = useState<Set<string>>(new Set())
  const [hasUnreadNotifications, setHasUnreadNotifications] = useState(false)

  useEffect(() => {
    function isTextInputTarget(target: EventTarget | null) {
      if (!(target instanceof HTMLElement)) {
        return false
      }

      const tagName = target.tagName

      return (
        (target instanceof HTMLInputElement && !['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit'].includes(target.type)) ||
        tagName === 'TEXTAREA' ||
        tagName === 'SELECT' ||
        target.isContentEditable
      )
    }

    function handleFocusIn(event: FocusEvent) {
      if (isTextInputTarget(event.target)) {
        setIsKeyboardActive(true)
      }
    }

    function handleFocusOut() {
      window.setTimeout(() => {
        const activeElement = document.activeElement
        setIsKeyboardActive(isTextInputTarget(activeElement))
      }, 120)
    }

    window.addEventListener('focusin', handleFocusIn)
    window.addEventListener('focusout', handleFocusOut)

    return () => {
      window.removeEventListener('focusin', handleFocusIn)
      window.removeEventListener('focusout', handleFocusOut)
    }
  }, [])

  useEffect(() => {
    const storageKey = 'unblind-board-seen-v1'

    function refreshBadges() {
      fetch('/api/navigation/badges')
        .then((response) => response.ok ? response.json() : null)
        .then((result: NavigationBadgesResult | null) => {
        if (!result?.activity) return

        setHasUnreadNotifications(active === 'notifications' ? false : (result.unreadNotifications ?? 0) > 0)

        let stored: string | null = null
        let seen: Partial<BoardActivity> = {}
        try {
          stored = window.localStorage.getItem(storageKey)
          seen = stored ? JSON.parse(stored) as Partial<BoardActivity> : {}
        } catch {
          stored = null
          seen = {}
        }

        if (!stored) {
          try {
            window.localStorage.setItem(storageKey, JSON.stringify(result.activity))
          } catch {
            // Badges remain optional when Safari blocks local storage.
          }
          return
        }

        const next = new Set<string>()
        for (const board of ['prayer', 'faith', 'daily'] as const) {
          const newest = result.activity[board]
          if (newest && newest > (seen[board] ?? '')) next.add(board)
        }

        if (active === 'prayer' || active === 'faith' || active === 'daily') {
          seen[active] = result.activity[active]
          next.delete(active)
          try {
            window.localStorage.setItem(storageKey, JSON.stringify(seen))
          } catch {
            // Keep the in-memory badge state without failing the tab bar.
          }
        }
        setNewBoards(next)
        })
        .catch(() => undefined)
    }

    refreshBadges()
    const interval = window.setInterval(refreshBadges, 30_000)
    return () => window.clearInterval(interval)
  }, [active])

  useEffect(() => {
    const routes = ['/', '/pray', '/board/faith', '/board/daily', '/notifications', '/post/new']
    const prefetchTimer = window.setTimeout(() => {
      routes.forEach((route) => router.prefetch(route))
    }, 700)
    return () => window.clearTimeout(prefetchTimer)
  }, [router])

  return (
    <nav aria-label="하단 탐색" data-input-focused={isKeyboardActive || undefined} className="ub-app-tabbar z-40 flex w-full shrink-0 justify-center">
      <div className="ub-app-tabbar-content grid w-full max-w-[430px] grid-cols-6 items-center overflow-visible px-1">
        {bottomTabs.map((tab) => {
          const isActive = active === tab.key
          const isBoard = tab.key === 'prayer' || tab.key === 'faith' || tab.key === 'daily'
          const isWrite = tab.key === 'write'
          const hasNewActivity = (isBoard && newBoards.has(tab.key)) || (tab.key === 'notifications' && hasUnreadNotifications)

          return (
            <Link
              key={tab.key}
              href={tab.href}
              prefetch
              aria-current={isActive ? 'page' : undefined}
              aria-label={hasNewActivity ? `${tab.label} · ${tab.key === 'notifications' ? '읽지 않은 알림 있음' : '새 글 또는 댓글 있음'}` : undefined}
              className="ub-app-tabbar-link relative flex min-w-0 flex-col items-center justify-center rounded-[14px] active:bg-[var(--ub-surface-pressed)]"
            >
              {hasNewActivity && (
                <span aria-hidden="true" className="absolute z-[1] left-[calc(50%+8px)] top-2 h-2 w-2 rounded-full bg-[#ff3b30] ring-2 ring-[var(--ub-tabbar-background)]" />
              )}
              <span
                className={
                  isWrite || isActive
                    ? 'ub-app-tabbar-icon text-[var(--ub-color-brand-label)]'
                    : 'ub-app-tabbar-icon text-[var(--ub-text-secondary)]'
                }
              >
                <SystemIcon
                  name={tab.icon}
                  size={isWrite ? 24 : 22}
                  filled={isActive && !isWrite}
                />
              </span>

              <span
                className={
                  isWrite
                    ? 'ub-app-tabbar-label max-w-full truncate text-[11px] font-semibold leading-[13px] text-[var(--ub-color-brand-label)]'
                    : isActive
                      ? 'ub-app-tabbar-label max-w-full truncate text-[11px] font-bold leading-[13px] text-[var(--ub-color-brand-label)]'
                      : 'ub-app-tabbar-label max-w-full truncate text-[11px] leading-[13px] text-[var(--ub-text-secondary)]'
                }
              >
                {tab.label}
              </span>
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
