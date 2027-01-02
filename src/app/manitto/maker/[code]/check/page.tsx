import type { Metadata } from 'next'
import { AppShell } from '@/app/components/ui/AppShell'
import ManittoMakerCheck from './ManittoMakerCheck'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: '이름으로 마니또·진짜 진짜 가짜 확인 | 언블라인드',
  description: '모임 명단에 적힌 이름으로 기도 마니또와 진짜 진짜 가짜(진짜 이야기 2개, 가짜 이야기 1개)를 확인합니다.',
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
