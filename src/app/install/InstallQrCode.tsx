'use client'

import qrcode from 'qrcode-generator'
import { useMemo } from 'react'

export function InstallQrCode({
  url,
  label = '언블라인드 설치 QR 코드',
  className = '',
}: {
  url: string
  label?: string
  className?: string
}) {
  const { path, size } = useMemo(() => {
    const qr = qrcode(0, 'M')
    qr.addData(url)
    qr.make()
    const count = qr.getModuleCount()
    const margin = 4
    let shape = ''
    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) {
        if (qr.isDark(row, col)) {
          shape += `M${col + margin},${row + margin}h1v1h-1z`
        }
      }
    }
    return { path: shape, size: count + margin * 2 }
  }, [url])

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      className={className}
    >
      <rect width={size} height={size} fill="#ffffff" />
      <path fill="#1c110e" d={path} />
    </svg>
  )
}
