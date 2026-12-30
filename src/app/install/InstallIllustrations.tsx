import type { ReactNode } from 'react'

function IllustrationFrame({ children, label }: { children: ReactNode; label: string }) {
  return (
    <svg
      viewBox="0 0 96 64"
      width={96}
      height={64}
      role="img"
      aria-label={label}
      className="h-16 w-24 shrink-0"
    >
      {children}
    </svg>
  )
}

/** Step 1 — the Safari bottom toolbar with the share button highlighted. */
export function ShareButtonIllustration() {
  return (
    <IllustrationFrame label="Safari 하단 공유 버튼 위치">
      <rect
        x="4"
        y="4"
        width="88"
        height="56"
        rx="14"
        strokeWidth="1.5"
        className="fill-[var(--ub-surface-muted)] stroke-[var(--ub-separator)]"
      />
      {/* Back and forward chevrons */}
      <path
        d="M17 25 l-4.2 4.5 4.2 4.5"
        fill="none"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-[var(--ub-text-tertiary)]"
      />
      <path
        d="M27.5 25 l4.2 4.5 -4.2 4.5"
        fill="none"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-[var(--ub-text-tertiary)]"
      />
      {/* Bookmarks */}
      <path
        d="M66.5 25 h5 v9.5 l-2.5-1.8 -2.5 1.8 z"
        fill="none"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-[var(--ub-text-tertiary)]"
      />
      {/* Tabs */}
      <rect
        x="75.5"
        y="24.5"
        width="7"
        height="7"
        rx="2"
        fill="none"
        strokeWidth="1.5"
        className="stroke-[var(--ub-text-tertiary)]"
      />
      <rect
        x="79"
        y="28"
        width="7"
        height="7"
        rx="2"
        strokeWidth="1.5"
        className="fill-[var(--ub-surface-muted)] stroke-[var(--ub-text-tertiary)]"
      />
      {/* Highlighted share button: a square with an upward arrow */}
      <circle
        cx="48"
        cy="29.5"
        r="12"
        strokeWidth="1.6"
        className="fill-[var(--ub-surface-brand-soft)] stroke-[var(--ub-color-brand)]"
      />
      <path
        d="M43.6 30.5 v4.6 a1.8 1.8 0 0 0 1.8 1.8 h5.2 a1.8 1.8 0 0 0 1.8-1.8 v-4.6"
        fill="none"
        strokeWidth="1.7"
        strokeLinecap="round"
        className="stroke-[var(--ub-color-brand)]"
      />
      <path
        d="M48 33.6 V24.6 M44.9 27.7 L48 24.6 l3.1 3.1"
        fill="none"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-[var(--ub-color-brand)]"
      />
      <text
        x="48"
        y="54.5"
        textAnchor="middle"
        fontSize="8.5"
        fontWeight="700"
        className="fill-[var(--ub-color-brand-label)]"
      >
        공유 버튼
      </text>
    </IllustrationFrame>
  )
}

/** Step 2 — the share sheet list with "홈 화면에 추가" highlighted. */
export function HomeAddSheetIllustration() {
  return (
    <IllustrationFrame label="공유 목록의 홈 화면에 추가 항목">
      <rect
        x="4"
        y="4"
        width="88"
        height="56"
        rx="14"
        strokeWidth="1.5"
        className="fill-[var(--ub-surface-muted)] stroke-[var(--ub-separator)]"
      />
      {/* Row 1: copy link */}
      <rect
        x="12"
        y="11.5"
        width="8.5"
        height="8.5"
        rx="2.4"
        fill="none"
        strokeWidth="1.4"
        className="stroke-[var(--ub-text-tertiary)]"
      />
      <text x="25" y="18.4" fontSize="8" fontWeight="600" className="fill-[var(--ub-text-tertiary)]">
        링크 복사
      </text>
      {/* Highlighted row: add to home screen */}
      <rect
        x="8"
        y="25"
        width="80"
        height="19"
        rx="7"
        strokeWidth="1.5"
        className="fill-[var(--ub-surface-brand-soft)] stroke-[var(--ub-color-brand)]"
      />
      <rect
        x="13.5"
        y="31"
        width="7.5"
        height="7.5"
        rx="1.8"
        fill="none"
        strokeWidth="1.5"
        className="stroke-[var(--ub-color-brand)]"
      />
      <path
        d="M17.25 32.6 v4.4 M15.05 34.8 h4.4"
        strokeWidth="1.5"
        strokeLinecap="round"
        className="stroke-[var(--ub-color-brand)]"
      />
      <text
        x="25"
        y="37.8"
        fontSize="7.5"
        fontWeight="700"
        className="fill-[var(--ub-color-brand-label)]"
      >
        홈 화면에 추가
      </text>
      {/* Row 3: favorite */}
      <path
        d="M16.5 47.5 l1.4 2.8 3.1.5 -2.2 2.1 .5 3 -2.8-1.5 -2.8 1.5 .5-3 -2.2-2.1 3.1-.5 z"
        fill="none"
        strokeWidth="1.3"
        strokeLinejoin="round"
        className="stroke-[var(--ub-text-tertiary)]"
      />
      <text x="25" y="54.8" fontSize="8" fontWeight="600" className="fill-[var(--ub-text-tertiary)]">
        즐겨찾기
      </text>
    </IllustrationFrame>
  )
}

/** Step 3 — the "추가" button in the top right and the new home screen icon. */
export function AddToHomeIllustration() {
  return (
    <IllustrationFrame label="오른쪽 위 추가 버튼과 홈 화면 아이콘">
      <defs>
        <clipPath id="ub-install-home-icon-clip">
          <rect x="12" y="32" width="22" height="22" rx="6" />
        </clipPath>
      </defs>
      <rect
        x="4"
        y="4"
        width="88"
        height="56"
        rx="14"
        strokeWidth="1.5"
        className="fill-[var(--ub-surface-muted)] stroke-[var(--ub-separator)]"
      />
      {/* Browser top bar */}
      <line x1="4" y1="20" x2="92" y2="20" strokeWidth="1.5" className="stroke-[var(--ub-separator)]" />
      <rect x="12" y="8.5" width="30" height="8" rx="4" className="fill-[var(--ub-surface-card)]" />
      <rect x="16" y="11" width="20" height="3" rx="1.5" className="fill-[var(--ub-separator)]" />
      {/* Highlighted "추가" button */}
      <rect x="58" y="6" width="28" height="13.5" rx="6.75" className="fill-[var(--ub-color-brand)]" />
      <text x="72" y="15.6" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#ffffff">
        추가
      </text>
      {/* Dashed arrow from the button to the home screen icon */}
      <path
        d="M61 21.5 C61 26.5 43 24.3 27.5 29.4"
        fill="none"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeDasharray="2.6 2.2"
        className="stroke-[var(--ub-color-brand)]"
      />
      <path
        d="M28.8 26.5 L25 30.1 l5 1.3"
        fill="none"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-[var(--ub-color-brand)]"
      />
      {/* The installed app icon on the home screen */}
      <image
        href="/icons/icon-192-v8.png"
        x="12"
        y="32"
        width="22"
        height="22"
        clipPath="url(#ub-install-home-icon-clip)"
      />
      <rect
        x="12"
        y="32"
        width="22"
        height="22"
        rx="6"
        fill="none"
        strokeWidth="1.2"
        className="stroke-[var(--ub-separator)]"
      />
      <text x="40" y="40.5" fontSize="8" fontWeight="700" className="fill-[var(--ub-text-primary)]">
        홈 화면
      </text>
      <text x="40" y="50.5" fontSize="8" fontWeight="600" className="fill-[var(--ub-text-secondary)]">
        아이콘 실행
      </text>
    </IllustrationFrame>
  )
}

/** Android manual fallback: the ⋮ menu button. */
export function AndroidMenuGlyph() {
  return (
    <svg viewBox="0 0 32 32" width={32} height={32} aria-hidden="true" className="h-8 w-8 shrink-0">
      <rect
        x="1"
        y="1"
        width="30"
        height="30"
        rx="9"
        strokeWidth="1.5"
        className="fill-[var(--ub-surface-brand-soft)] stroke-[var(--ub-color-brand)]"
      />
      <circle cx="16" cy="9.5" r="1.9" className="fill-[var(--ub-color-brand)]" />
      <circle cx="16" cy="16" r="1.9" className="fill-[var(--ub-color-brand)]" />
      <circle cx="16" cy="22.5" r="1.9" className="fill-[var(--ub-color-brand)]" />
    </svg>
  )
}

/** Android manual fallback: "홈 화면에 추가 / 앱 설치". */
export function AndroidHomeAddGlyph() {
  return (
    <svg viewBox="0 0 32 32" width={32} height={32} aria-hidden="true" className="h-8 w-8 shrink-0">
      <rect
        x="1"
        y="1"
        width="30"
        height="30"
        rx="9"
        strokeWidth="1.5"
        className="fill-[var(--ub-surface-brand-soft)] stroke-[var(--ub-color-brand)]"
      />
      <rect
        x="7.5"
        y="7.5"
        width="17"
        height="17"
        rx="4.5"
        fill="none"
        strokeWidth="1.8"
        className="stroke-[var(--ub-color-brand)]"
      />
      <path
        d="M16 11.5 v9 M11.5 16 h9"
        strokeWidth="1.8"
        strokeLinecap="round"
        className="stroke-[var(--ub-color-brand)]"
      />
    </svg>
  )
}
