'use client'

import { useId } from 'react'

/**
 * 오찬추(오늘의 찬양 추천) 플레이어 진입 아이콘.
 *
 * The classic click-wheel app icon, kept exactly as minimal as the reference
 * (rounded squircle · frosted donut ring · centre opening · ◀◀ / ▶▶) — only the
 * colour changes: a clearly navy gradient (#3260AE → #163066 → #081534) with a
 * softly translucent white ring so the navy shows through the donut and centre.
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
      </defs>

      {/* iOS squircle — navy gradient */}
      <rect x="2" y="2" width="60" height="60" rx="13.5" fill={`url(#${baseId})`} />

      {/* Frosted donut ring: softly translucent white over the navy */}
      <circle cx="32" cy="32" r="25.4" fill={`url(#${ringId})`} />

      {/* Centre opening: no fill — the navy gradient behind shows straight through */}
      <circle cx="32" cy="32" r="10.6" fill="none" />

      {/* ◀◀ / ▶▶ — clean white triangles */}
      <g fill="#FFFFFF" fillOpacity="0.84">
        <polygon points="9.3,32 14.5,27.6 14.5,36.4" />
        <polygon points="13.3,32 18.5,27.6 18.5,36.4" />
        <polygon points="54.7,32 49.5,27.6 49.5,36.4" />
        <polygon points="50.7,32 45.5,27.6 45.5,36.4" />
      </g>
    </svg>
  )
}
