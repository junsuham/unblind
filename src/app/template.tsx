'use client'

import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'
import { isImmersiveEscapePath } from '@/lib/escapeWorld3D'

/**
 * 페이지 진입 페이드(120ms) 래퍼.
 * 방탈출 몰입형 플레이 화면은 첫 프레임부터 금빛 베일이 화면을 채워야 하므로 이 페이드를 건너뛴다
 * (opacity 0에서 시작하며 뒤로 앱/흰 배경이 비치는 것을 막는다).
 */
export default function AppTemplate({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  if (isImmersiveEscapePath(pathname)) return <>{children}</>
  return <div className="ub-page-transition">{children}</div>
}
