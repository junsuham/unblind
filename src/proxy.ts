import { NextResponse, type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabaseProxy'

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname
  // The public kit has browser-only tools and never needs a Supabase session.
  if (path === '/kit') return NextResponse.next()
  // The public 바이블 월드 share page must answer link-preview scrapers (Instagram, KakaoTalk, YouTube)
  // with an instant 200 and full OG tags, without a Supabase session.
  if (path === '/bible-world') return NextResponse.next()
  // QR guests use an independent, short-lived racing session, not a Supabase account.
  if (path === '/bible-racing' || path === '/bible-racing/join') return NextResponse.next()
  if (/^\/bible-world\/art-v1\/(chapel|mary-pixel-v2|paul-v1|village-church-v2)\.glb$/.test(path)) return NextResponse.next()
  if (process.env.NODE_ENV === 'development' && path === '/pray/chapel/review') return NextResponse.next()
  return await updateSession(request)
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|sw.js|offline.html|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
