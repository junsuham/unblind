import type { Metadata } from 'next'
import { AppShell } from '@/app/components/ui/AppShell'
import ManittoMakerCheck from './ManittoMakerCheck'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: '이름으로 마니또·미션 확인 | 언블라인드',
  description: '모임 명단에 적힌 이름으로 기도 마니또와 미션 달성 현황을 확인합니다.',
  robots: { index: false, follow: false },
}

export default async function ManittoMakerCheckPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return (
    <AppShell topTitle="기도 마니또" topBackHref={`/manitto/maker/${code}`}>
      <ManittoMakerCheck code={code} />
    </AppShell>
  )
}
