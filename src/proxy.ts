import { NextResponse, type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabaseProxy'

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname
  // The public kit has browser-only tools and never needs a Supabase session.
  if (path === '/kit') return NextResponse.next()
  // QR guests use an independent, short-lived racing session, not a Supabase account.
  if (path === '/bible-racing' || path === '/bible-racing/join') return NextResponse.next()
  return await updateSession(request)
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|sw.js|offline.html|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
