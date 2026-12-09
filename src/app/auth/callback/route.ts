import { NextResponse, type NextRequest } from 'next/server'
import type { EmailOtpType } from '@supabase/supabase-js'
import { createServerSupabase } from '@/lib/supabaseServer'
import { getMissionRoomGatePath, getMissionRoomReturn, getSafeWebAuthReturn } from '@/lib/missionRoomReturn'
import {
  getSafeMobileAuthRedirect,
  MOBILE_AUTH_REDIRECT_COOKIE,
} from '@/lib/mobileAuthRedirect'
import {
  SocialAgeError,
  verifyAndStoreSocialAge,
} from '@/lib/socialAge'

const emailOtpTypes = new Set<EmailOtpType>([
  'email',
  'email_change',
  'invite',
  'magiclink',
  'recovery',
  'signup',
])

function getLoginUrl(requestUrl: URL, message: string) {
  const next = getMissionRoomReturn(requestUrl.searchParams.get('next'))
  return new URL(getMissionRoomGatePath('/login', next, message), requestUrl.origin)
}

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url)
  const code = requestUrl.searchParams.get('code')
  const tokenHash = requestUrl.searchParams.get('token_hash')
  const type = requestUrl.searchParams.get('type')
  const authError = requestUrl.searchParams.get('error')
  const authErrorCode = requestUrl.searchParams.get('error_code')
  const safeNext = getSafeWebAuthReturn(requestUrl.searchParams.get('next'))
  const mobileRedirect = getSafeMobileAuthRedirect(
    request.cookies.get(MOBILE_AUTH_REDIRECT_COOKIE)?.value
  )

  if (mobileRedirect) {
    const callbackParams = [
      'code',
      'error',
      'error_code',
      'error_description',
    ] as const

    for (const key of callbackParams) {
      const value = requestUrl.searchParams.get(key)
      if (value) mobileRedirect.searchParams.set(key, value)
    }

    if (!code && !authError) {
      mobileRedirect.searchParams.set(
        'error_description',
        '모바일 로그인 인증 정보를 받지 못했습니다.'
      )
    }

    const response = NextResponse.redirect(mobileRedirect)
    response.cookies.set({
      name: MOBILE_AUTH_REDIRECT_COOKIE,
      value: '',
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      maxAge: 0,
      path: '/auth/callback',
    })

    return response
  }

  if (authError) {
    return NextResponse.redirect(
      getLoginUrl(
        requestUrl,
        authError === 'access_denied'
          ? '소셜 로그인이 취소되었습니다.'
          : `소셜 로그인을 완료하지 못했습니다. 진단 코드: ${authErrorCode ?? authError}`
      )
    )
  }

  if (!code && !(tokenHash && type && emailOtpTypes.has(type))) {
    return NextResponse.redirect(
      getLoginUrl(
        requestUrl,
        '로그인 인증 정보가 올바르지 않습니다. Google 로그인을 다시 시도해주세요.'
      )
    )
  }

  try {
    const supabase = await createServerSupabase()
    const authResult = code
      ? await supabase.auth.exchangeCodeForSession(code)
      : await supabase.auth.verifyOtp({
          token_hash: tokenHash!,
          type: type as EmailOtpType,
        })
    const { error } = authResult

    if (error) {
      console.error('Auth callback error:', {
        name: error.name,
        message: error.message,
        status: error.status,
        code: error.code,
      })

      return NextResponse.redirect(
        getLoginUrl(
          requestUrl,
          code
            ? '소셜 로그인 인증 세션이 만료되었습니다. 다시 로그인해주세요.'
            : '로그인 링크가 만료되었거나 이미 사용되었습니다.'
        )
      )
    }

    if (code) {
      const authenticatedUser = authResult.data.user
      const providerToken = authResult.data.session?.provider_token

      if (!authenticatedUser || authenticatedUser.app_metadata?.provider !== 'google') {
        await supabase.auth.signOut()
        return NextResponse.redirect(
          getLoginUrl(requestUrl, '현재는 Google 계정으로만 가입할 수 있습니다.')
        )
      }

      if (!providerToken) {
        await supabase.auth.signOut()
        return NextResponse.redirect(
          getLoginUrl(
            requestUrl,
            'Google 계정의 연령 확인 정보가 없습니다. 생년월일 권한에 동의한 뒤 다시 로그인해주세요.'
          )
        )
      }

      try {
        await verifyAndStoreSocialAge(authenticatedUser, providerToken)
      } catch (ageError) {
        await supabase.auth.signOut()
        const message =
          ageError instanceof SocialAgeError
            ? ageError.message
            : 'Google 계정의 연령을 확인하지 못했습니다. 잠시 후 다시 로그인해주세요.'
        return NextResponse.redirect(getLoginUrl(requestUrl, message))
      }
    }

    return NextResponse.redirect(new URL(safeNext, requestUrl.origin))
  } catch (error) {
    console.error('Unexpected auth callback error:', error)

    return NextResponse.redirect(
      getLoginUrl(
        requestUrl,
        '로그인 처리 중 오류가 발생했습니다. 잠시 후 다시 로그인해주세요.'
      )
    )
  }
}
