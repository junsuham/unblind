'use client'

import { usePathname } from 'next/navigation'
import { AppRouteLoading } from '@/app/components/AppRouteLoading'
import { isImmersiveEscapePath } from '@/lib/escapeWorld3D'
import world3dStyles from './escape/escape3d.module.css'

/**
 * 루트 로딩 경계 — 방탈출 몰입형 플레이 화면(/escape/<theme>)으로 넘어갈 때는
 * 앱 스켈레톤(밝은 앱 셸)을 보여 주지 않고 금빛 도착 베일을 그린다.
 */
export default function LoadingPage() {
  const pathname = usePathname()
  if (isImmersiveEscapePath(pathname)) {
    return (
      <div className={world3dStyles.immersiveBoot} data-escape-immersion data-escape-loading>
        <div
          className={`${world3dStyles.arrivalVeil} ${world3dStyles.arrivalVeilHolding}`}
          data-escape-arrival-veil
          data-arrival-state="loading"
          aria-hidden="true"
        >
          <span className={world3dStyles.arrivalCaption}>성경 속으로 들어가는 중…</span>
        </div>
      </div>
    )
  }
  return <AppRouteLoading />
}
