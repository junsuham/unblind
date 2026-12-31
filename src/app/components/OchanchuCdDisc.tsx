'use client'

import { useId } from 'react'

/**
 * 오찬추 진입용 미니 CD 버튼 아이콘.
 * A안 `ochanchu_btn_A_cd_disc`의 실버 CD(다크) / 딥 네이비 바이닐(라이트)을
 * 한 SVG로 쓰고, 색은 버튼의 CSS 변수로 테마에 맞춰 바꾼다.
 */
export function OchanchuCdDisc({
  size = 30,
  className,
}: {
  size?: number
  className?: string
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const id = (name: string) => `${uid}-${name}`

  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      aria-hidden="true"
      focusable="false"
      data-ochanchu-cd-disc
    >
      <defs>
        <linearGradient id={id('base')} x1="0.18" y1="0" x2="0.82" y2="1">
          <stop offset="0" stopColor="var(--cd-base-1)" />
          <stop offset="0.42" stopColor="var(--cd-base-2)" />
          <stop offset="0.8" stopColor="var(--cd-base-3)" />
          <stop offset="1" stopColor="var(--cd-base-4)" />
        </linearGradient>
        <linearGradient id={id('gloss')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--cd-gloss-1)" />
          <stop offset="1" stopColor="var(--cd-gloss-2)" />
        </linearGradient>
        <linearGradient id={id('rim')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--cd-rim-1)" />
          <stop offset="0.2" stopColor="var(--cd-rim-2)" />
          <stop offset="0.72" stopColor="var(--cd-rim-2)" />
          <stop offset="1" stopColor="var(--cd-rim-2)" />
        </linearGradient>
        <radialGradient id={id('disc')} cx="0.36" cy="0.3" r="0.82">
          <stop offset="0" stopColor="var(--cd-disc-1)" />
          <stop offset="0.38" stopColor="var(--cd-disc-2)" />
          <stop offset="0.8" stopColor="var(--cd-disc-3)" />
          <stop offset="1" stopColor="var(--cd-disc-3)" />
        </radialGradient>
        <linearGradient id={id('gold')} x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0" stopColor="var(--cd-gold-1)" />
          <stop offset="0.48" stopColor="var(--cd-gold-2)" />
          <stop offset="1" stopColor="var(--cd-gold-3)" />
        </linearGradient>
        <linearGradient id={id('sheen')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--cd-sheen)" stopOpacity="0" />
          <stop offset="0.5" stopColor="var(--cd-sheen)" stopOpacity="0.85" />
          <stop offset="1" stopColor="var(--cd-sheen)" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={id('fade')} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#fff" stopOpacity="0.95" />
          <stop offset="0.72" stopColor="#fff" stopOpacity="0.75" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <clipPath id={id('clip')}>
          <rect x="0.9" y="0.9" width="98.2" height="98.2" rx="26.4" />
        </clipPath>
        <clipPath id={id('discClip')}>
          <circle cx="50" cy="50" r="36" />
        </clipPath>
        <mask id={id('discMask')}>
          <circle cx="50" cy="50" r="36" fill={`url(#${id('fade')})`} />
        </mask>
      </defs>

      <rect x="0.9" y="0.9" width="98.2" height="98.2" rx="26.4" fill={`url(#${id('base')})`} />
      <g clipPath={`url(#${id('clip')})`}>
        <rect x="0.9" y="0.9" width="98.2" height="46" fill={`url(#${id('gloss')})`} opacity="0.55" />
        <rect x="0.9" y="96.5" width="98.2" height="3.4" fill="var(--cd-bottom-shadow)" />
      </g>
      <rect
        x="1.5"
        y="1.5"
        width="97"
        height="97"
        rx="25.8"
        fill="none"
        stroke={`url(#${id('rim')})`}
        strokeWidth="1.25"
      />

      <circle cx="50" cy="50" r="36" fill={`url(#${id('disc')})`} />
      <g clipPath={`url(#${id('discClip')})`}>
        <g mask={`url(#${id('discMask')})`}>
          <g transform="rotate(-38 50 50)">
            <rect x="-20" y="27" width="140" height="12" fill={`url(#${id('sheen')})`} opacity="0.75" />
            <rect x="-20" y="46" width="140" height="3.4" fill={`url(#${id('sheen')})`} opacity="0.45" />
            <rect x="-20" y="71" width="140" height="7" fill={`url(#${id('sheen')})`} opacity="0.35" />
          </g>
          <g transform="rotate(52 50 50)">
            <rect x="-20" y="20" width="140" height="6" fill={`url(#${id('sheen')})`} opacity="0.22" />
          </g>
        </g>
        <circle cx="50" cy="50" r="33.2" fill="none" stroke="var(--cd-groove-light)" strokeWidth="0.55" />
        <circle cx="50" cy="50" r="30.4" fill="none" stroke="var(--cd-groove-dark)" strokeWidth="0.45" />
        <circle cx="50" cy="50" r="27.4" fill="none" stroke="var(--cd-groove-light)" strokeWidth="0.55" />
        <circle cx="50" cy="50" r="24.4" fill="none" stroke="var(--cd-groove-dark)" strokeWidth="0.45" />
        <circle cx="50" cy="50" r="21.4" fill="none" stroke="var(--cd-groove-light)" strokeWidth="0.55" />
        <circle cx="50" cy="50" r="18.4" fill="none" stroke="var(--cd-groove-dark)" strokeWidth="0.45" />
        <circle cx="50" cy="50" r="15.4" fill="none" stroke="var(--cd-groove-light)" strokeWidth="0.55" />
      </g>
      <circle cx="50" cy="50" r="35.55" fill="none" stroke="var(--cd-disc-edge)" strokeWidth="0.9" />
      <path
        d="M 22.5 35.5 A 31 31 0 0 1 44.5 16.2"
        fill="none"
        stroke="var(--cd-arc)"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <circle cx="50" cy="50" r="13.2" fill={`url(#${id('gold')})`} />
      <circle cx="50" cy="50" r="13.2" fill="none" stroke="var(--cd-label-stroke)" strokeWidth="0.7" />
      <circle cx="50" cy="50" r="10.6" fill="none" stroke="var(--cd-inner-stroke)" strokeWidth="0.55" />
      <circle cx="50" cy="50" r="5.9" fill="var(--cd-hole)" />
      <path d="M 48.6 47.1 L 53.6 50 L 48.6 52.9 Z" fill="var(--cd-triangle)" />
    </svg>
  )
}
