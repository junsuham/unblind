import type { Metadata } from 'next'
import { requireBetaUser } from '@/lib/betaAuth'
import { AppShell, BottomTabBar } from '@/app/components/ui/AppShell'
import EscapeLobby from './EscapeLobby'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: '바이블 방탈출 | UNBLIND',
  description:
    '성경 속 장면을 직접 눌러 단서를 찾고 잠긴 문을 여는 포인트 앤 클릭 방탈출 — 송구영신 새해의 문, 예수님의 공생애, 구약, 사도행전 4개 테마',
}

export default async function EscapePage() {
  await requireBetaUser()

  return (
    <AppShell topTitle="바이블 방탈출" topBackHref="/" bottomBar={<BottomTabBar active="home" />}>
      <EscapeLobby />
    </AppShell>
  )
}
