import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { isCurrentUserAdmin } from '@/lib/adminAuth'
import { getOptionalBetaUser } from '@/lib/betaAuth'
import { AppShell, BottomTabBar } from '@/app/components/ui/AppShell'
import { getTheme, isValidThemeId, isThemeLocked } from '@/lib/bibleEscape'
import { parseBibleWorldCharacter } from '@/lib/bibleWorld'
import { escapeBackHref, escapeEntryFromChapel } from '@/lib/escapeWorld3D'
import EscapeLockedNotice from '../EscapeLockedNotice'
import EscapeRoom from '../EscapeRoom'

export const dynamic = 'force-dynamic'

type EscapeThemePageProps = {
  params: Promise<{ theme: string }>
  searchParams: Promise<{ from?: string | string[]; character?: string | string[] }>
}

export async function generateMetadata({ params }: EscapeThemePageProps): Promise<Metadata> {
  const { theme } = await params
  if (!isValidThemeId(theme)) return { title: '바이블 방탈출 | UNBLIND' }
  const themeData = getTheme(theme)
  if (isThemeLocked(themeData)) {
    return {
      title: `${themeData.title} (준비 중) | 바이블 방탈출 | UNBLIND`,
      description: `${themeData.title} 테마는 오픈 준비 중입니다.`,
    }
  }
  return {
    title: `${themeData.title} | 바이블 방탈출 | UNBLIND`,
    description: `${themeData.subtitle} — ${themeData.rooms.length}개 방을 풀어 탈출하는 포인트 앤 클릭 방탈출`,
  }
}

export default async function EscapeThemePage({ params, searchParams }: EscapeThemePageProps) {
  // 게스트도 로그인 없이 바로 플레이한다 — 세션은 관리자 힌트 판정에만 쓴다.
  const session = await getOptionalBetaUser()
  const [{ theme }, query] = await Promise.all([params, searchParams])
  if (!isValidThemeId(theme)) notFound()
  const themeData = getTheme(theme)

  // 회당 두루마리(?from=chapel)로 들어왔으면 뒤로가기는 회당으로, 일반 진입은 기존 로비로.
  const fromChapel = escapeEntryFromChapel(query.from)
  const rawCharacter = Array.isArray(query.character) ? query.character[0] : query.character
  // 바이블 월드(/pray → /pray/chapel?character=…)에서 고른 캐릭터를 그대로 이어받는다.
  const initialCharacter = parseBibleWorldCharacter(rawCharacter)
  const backHref = escapeBackHref(fromChapel, parseBibleWorldCharacter(rawCharacter) ?? undefined)

  // 오픈 전 잠금 테마 — URL로 직접 들어와도 방을 열지 않고 안내 화면만 보여 준다.
  if (isThemeLocked(themeData)) {
    return (
      <AppShell topTitle="바이블 방탈출" topBackHref={backHref} bottomBar={<BottomTabBar active="home" />}>
        <EscapeLockedNotice theme={themeData} />
      </AppShell>
    )
  }

  // 관리자 힌트는 로그인한 관리자에게만 — 게스트는 항상 false.
  const isAdmin = session ? await isCurrentUserAdmin() : false

  // 플레이 화면은 앱 셸(상단 헤더·하단 탭바) 없이 풀스크린 몰입형으로만 렌더한다.
  return (
    <EscapeRoom
      themeId={themeData.id}
      isAdmin={isAdmin}
      fromChapel={fromChapel}
      initialCharacter={initialCharacter}
    />
  )
}
