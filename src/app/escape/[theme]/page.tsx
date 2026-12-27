import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { isCurrentUserAdmin } from '@/lib/adminAuth'
import { requireBetaUser } from '@/lib/betaAuth'
import { AppShell, BottomTabBar } from '@/app/components/ui/AppShell'
import { getTheme, isValidThemeId } from '@/lib/bibleEscape'
import EscapeRoom from '../EscapeRoom'

export const dynamic = 'force-dynamic'

type EscapeThemePageProps = {
  params: Promise<{ theme: string }>
}

export async function generateMetadata({ params }: EscapeThemePageProps): Promise<Metadata> {
  const { theme } = await params
  if (!isValidThemeId(theme)) return { title: '바이블 방탈출 | UNBLIND' }
  const themeData = getTheme(theme)
  return {
    title: `${themeData.title} | 바이블 방탈출 | UNBLIND`,
    description: `${themeData.subtitle} — ${themeData.rooms.length}개 방을 풀어 탈출하는 포인트 앤 클릭 방탈출`,
  }
}

export default async function EscapeThemePage({ params }: EscapeThemePageProps) {
  await requireBetaUser()
  const { theme } = await params
  if (!isValidThemeId(theme)) notFound()
  const themeData = getTheme(theme)
  const isAdmin = await isCurrentUserAdmin()

  return (
    <AppShell topTitle="바이블 방탈출" topBackHref="/escape" bottomBar={<BottomTabBar active="home" />}>
      <EscapeRoom themeId={themeData.id} isAdmin={isAdmin} />
    </AppShell>
  )
}
