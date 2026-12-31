'use client'

import { useId } from 'react'

/**
 * 오찬추(오늘의 찬양 추천) 플레이어 진입 아이콘.
 *
 * The classic click-wheel app icon, kept exactly as minimal as the reference
 * (rounded squircle · frosted donut ring · centre opening · ◀◀ / ▶▶) — only the
 * colour changes: a clearly navy gradient (#3260AE → #163066 → #081534) with a
 * softly translucent white ring masked out at the centre so the navy shows
 * straight through the donut hole.
 */
export function OchanchuWheelIcon({
  size = 44,
  className,
}: {
  size?: number
  className?: string
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const baseId = `${uid}-base`
  const ringId = `${uid}-ring`
  const donutMaskId = `${uid}-donut`

  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      role="img"
      aria-label="오찬추 플레이어"
      data-ochanchu-wheel
    >
      <defs>
        <linearGradient id={baseId} x1="32" y1="2" x2="32" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#3260AE" />
          <stop offset="0.5" stopColor="#163066" />
          <stop offset="1" stopColor="#081534" />
        </linearGradient>
        <linearGradient id={ringId} x1="32" y1="6.6" x2="32" y2="57.4" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#DCE8FF" stopOpacity="0.32" />
          <stop offset="1" stopColor="#DCE8FF" stopOpacity="0.20" />
        </linearGradient>
        {/* Donut mask: the frosted ring is drawn, then the centre opening is cut
            away so the navy gradient behind it is fully visible through the hole. */}
        <mask id={donutMaskId} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
          <circle cx="32" cy="32" r="25.4" fill="#FFFFFF" />
          <circle cx="32" cy="32" r="10.6" fill="#000000" />
        </mask>
      </defs>

      {/* iOS squircle — navy gradient */}
      <rect x="2" y="2" width="60" height="60" rx="13.5" fill={`url(#${baseId})`} />

      {/* Frosted donut ring: softly translucent white over the navy, centre hole masked out */}
      <circle cx="32" cy="32" r="25.4" fill={`url(#${ringId})`} mask={`url(#${donutMaskId})`} />

      {/* ◀◀ / ▶▶ — one path so the translucent white stays uniform (no overlap brightening) */}
      <path
        d="M9.3 32L13.8 27.6V36.4L9.3 32ZM14 32L18.5 27.6V36.4L14 32ZM54.7 32L50.2 27.6V36.4L54.7 32ZM50 32L45.5 27.6V36.4L50 32Z"
        fill="#FFFFFF"
        fillOpacity="0.84"
      />
    </svg>
  )
}
