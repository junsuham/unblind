import type { Metadata } from 'next'
import { getOptionalBetaUser } from '@/lib/betaAuth'
import { AppShell, BottomTabBar } from '@/app/components/ui/AppShell'
import EscapeLobby from './EscapeLobby'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: '바이블 방탈출 | UNBLIND',
  description:
    '성경 속 장면을 직접 눌러 단서를 찾고 잠긴 문을 여는 포인트 앤 클릭 방탈출 — 신약 | 예수님의 공생애, 구약, 신약 | 사도행전',
}

export default async function EscapePage() {
  // 방탈출 로비는 게스트도 둘러본다 — 로그인하지 않아도 열린 테마를 바로 시작하고,
  // 진행 기록은 기존 localStorage(`unblind-bible-escape-v1`)에 그대로 저장된다.
  await getOptionalBetaUser()

  return (
    <AppShell topTitle="바이블 방탈출" topBackHref="/" bottomBar={<BottomTabBar active="home" />}>
      <EscapeLobby />
    </AppShell>
  )
}
