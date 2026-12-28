import { describe, expect, it } from 'vitest'
import {
  DEFAULT_INSTALL_URL,
  buildExternalBrowserUrl,
  buildInstallShareText,
  detectInAppBrowser,
  detectPwaPlatform,
  displayInstallUrl,
  getInAppBrowserCopy,
  isInAppBrowser,
  isStandaloneEnvironment,
  resolveInstallUrl,
  toSafeSameOriginUrl,
} from '../src/lib/pwaInstall'

const UA = {
  iphoneSafari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  iphoneChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  ipadSafari:
    'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  macSafari:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  androidChrome:
    'Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.39 Mobile Safari/537.36',
  androidSamsung:
    'Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
  androidWebView:
    'Mozilla/5.0 (Linux; Android 14; SM-S918N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.39 Mobile Safari/537.36',
  desktopChrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  desktopWhale:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Whale/3.24.223.21 Safari/537.36',
  kakaotalkIos:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.5.0',
  kakaotalkAndroid:
    'Mozilla/5.0 (Linux; Android 14; SM-S928N Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.6478.71 Mobile Safari/537.36 Kakaotalk/10.4.6',
  instagramIos:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.23.95 (iPhone15,2; iOS 18_1; ko_KR; ko-KR; scale=3.00; 1179x2556)',
  instagramAndroid:
    'Mozilla/5.0 (Linux; Android 14; SM-S918N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.6478.122 Mobile Safari/537.36 Instagram 350.0.0.23.95 Android (34/14; ko_KR; 450dpi; 1080x2340)',
  naverIos:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 NAVER(inapp; search; 1500; 12.10.0)',
  lineIos:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari/604.1 Line/14.16.0',
  facebookIos:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/476.0.0.40.102;FBDV/iPhone15,2;FBSV/18.1]',
  twitterIos:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Twitter for iPhone',
}

describe('PWA platform detection', () => {
  it.each([
    ['iPhone Safari', UA.iphoneSafari, 'ios'],
    ['iPhone Chrome', UA.iphoneChrome, 'ios'],
    ['iPad Safari', UA.ipadSafari, 'ios'],
    ['KakaoTalk iOS', UA.kakaotalkIos, 'ios'],
    ['KakaoTalk Android', UA.kakaotalkAndroid, 'android'],
    ['Chrome Android', UA.androidChrome, 'android'],
    ['Samsung Internet', UA.androidSamsung, 'android'],
    ['Desktop Chrome', UA.desktopChrome, 'desktop'],
  ] as const)('detects %s as %s', (_name, userAgent, expected) => {
    expect(detectPwaPlatform(userAgent)).toBe(expected)
  })

  it('treats iPadOS desktop-mode Safari as iOS only when touch points exist', () => {
    expect(detectPwaPlatform(UA.macSafari, { platform: 'MacIntel', maxTouchPoints: 5 })).toBe('ios')
    expect(detectPwaPlatform(UA.macSafari, { platform: 'MacIntel', maxTouchPoints: 0 })).toBe('desktop')
    expect(detectPwaPlatform(UA.macSafari)).toBe('desktop')
  })
})

describe('in-app browser detection', () => {
  it.each([
    ['KakaoTalk iOS', UA.kakaotalkIos, 'kakaotalk'],
    ['KakaoTalk Android', UA.kakaotalkAndroid, 'kakaotalk'],
    ['Instagram iOS', UA.instagramIos, 'instagram'],
    ['Instagram Android', UA.instagramAndroid, 'instagram'],
    ['Naver app', UA.naverIos, 'naver'],
    ['LINE', UA.lineIos, 'line'],
    ['Facebook', UA.facebookIos, 'facebook'],
    ['Android WebView', UA.androidWebView, 'other-inapp'],
    ['Twitter iOS', UA.twitterIos, 'other-inapp'],
  ] as const)('flags %s as %s', (_name, userAgent, expected) => {
    expect(detectInAppBrowser(userAgent)).toBe(expected)
  })

  it.each([
    ['iPhone Safari', UA.iphoneSafari],
    ['iPhone Chrome', UA.iphoneChrome],
    ['Chrome Android', UA.androidChrome],
    ['Samsung Internet', UA.androidSamsung],
    ['Desktop Chrome', UA.desktopChrome],
    ['Naver Whale desktop', UA.desktopWhale],
  ] as const)('leaves %s as a regular browser', (_name, userAgent) => {
    expect(detectInAppBrowser(userAgent)).toBe('none')
  })

  it('knows when a browser is in-app', () => {
    expect(isInAppBrowser('none')).toBe(false)
    expect(isInAppBrowser('kakaotalk')).toBe(true)
    expect(isInAppBrowser('other-inapp')).toBe(true)
  })
})

describe('external browser escape URLs', () => {
  const origin = 'https://unbd.vercel.app'
  const installUrl = 'https://unbd.vercel.app/install'

  it('opens the iOS KakaoTalk external browser for the same origin', () => {
    expect(
      buildExternalBrowserUrl({
        url: installUrl,
        currentOrigin: origin,
        platform: 'ios',
        inAppBrowser: 'kakaotalk',
      }),
    ).toBe(`kakaotalk://web/openExternal?url=${encodeURIComponent(installUrl)}`)
  })

  it('keeps the query string through the KakaoTalk external browser', () => {
    const url = 'https://unbd.vercel.app/install?from=share'
    expect(
      buildExternalBrowserUrl({
        url,
        currentOrigin: origin,
        platform: 'android',
        inAppBrowser: 'kakaotalk',
      }),
    ).toBe(`kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`)
  })

  it('builds the Android Chrome intent URL for a non-Kakao in-app browser', () => {
    expect(
      buildExternalBrowserUrl({
        url: installUrl,
        currentOrigin: origin,
        platform: 'android',
        inAppBrowser: 'instagram',
      }),
    ).toBe('intent://unbd.vercel.app/install#Intent;scheme=https;package=com.android.chrome;end')
  })

  it('keeps the path and query in the Android intent URL and drops the fragment', () => {
    expect(
      buildExternalBrowserUrl({
        url: 'https://unbd.vercel.app/install?from=naver#top',
        currentOrigin: origin,
        platform: 'android',
        inAppBrowser: 'naver',
      }),
    ).toBe(
      'intent://unbd.vercel.app/install?from=naver#Intent;scheme=https;package=com.android.chrome;end',
    )
  })

  it.each([
    ['another origin', 'https://evil.example/install', origin],
    ['a look-alike host', 'https://unbd.vercel.app.evil.example/install', origin],
    ['credentials in the URL', 'https://unbd.vercel.app@evil.example/install', origin],
    ['a protocol-relative URL', '//evil.example/install', origin],
    ['a javascript URL', 'javascript:alert(1)', origin],
    ['a data URL', 'data:text/html,<script>alert(1)</script>', origin],
    ['a downgraded protocol', 'http://unbd.vercel.app/install', origin],
    ['a different port', 'https://unbd.vercel.app:8443/install', origin],
    ['an empty URL', '', origin],
    ['an invalid origin', installUrl, 'not a url'],
  ])('refuses %s', (_name, url, currentOrigin) => {
    expect(
      buildExternalBrowserUrl({
        url,
        currentOrigin,
        platform: 'ios',
        inAppBrowser: 'kakaotalk',
      }),
    ).toBeNull()
    expect(
      buildExternalBrowserUrl({
        url,
        currentOrigin,
        platform: 'android',
        inAppBrowser: 'instagram',
      }),
    ).toBeNull()
  })

  it('rejects HTTP targets for the Android Chrome intent', () => {
    expect(
      buildExternalBrowserUrl({
        url: 'http://localhost:3100/install',
        currentOrigin: 'http://localhost:3100',
        platform: 'android',
        inAppBrowser: 'instagram',
      }),
    ).toBeNull()
  })

  it('does not build an external URL outside an in-app browser', () => {
    expect(
      buildExternalBrowserUrl({
        url: installUrl,
        currentOrigin: origin,
        platform: 'ios',
        inAppBrowser: 'none',
      }),
    ).toBeNull()
  })

  it('has no direct escape for iOS non-Kakao in-app browsers', () => {
    expect(
      buildExternalBrowserUrl({
        url: installUrl,
        currentOrigin: origin,
        platform: 'ios',
        inAppBrowser: 'instagram',
      }),
    ).toBeNull()
  })

  it('validates the same-origin helper on its own', () => {
    expect(toSafeSameOriginUrl('/install?from=kakao', origin)).toBe(
      'https://unbd.vercel.app/install?from=kakao',
    )
    expect(toSafeSameOriginUrl('https://evil.example/', origin)).toBeNull()
    expect(toSafeSameOriginUrl(installUrl, 'ftp://unbd.vercel.app')).toBeNull()
  })
})

describe('install URL and share copy', () => {
  it('defaults to the canonical install address', () => {
    expect(DEFAULT_INSTALL_URL).toBe('https://unbd.vercel.app/install')
    expect(resolveInstallUrl()).toBe('https://unbd.vercel.app/install')
    expect(resolveInstallUrl(null)).toBe('https://unbd.vercel.app/install')
  })

  it('uses the canonical origin for the production domain', () => {
    expect(resolveInstallUrl('https://unbd.vercel.app/install?from=kakao')).toBe(
      'https://unbd.vercel.app/install',
    )
  })

  it('keeps a verified HTTPS custom domain but drops preview and local hosts', () => {
    expect(resolveInstallUrl('https://unblind.church/some/page')).toBe('https://unblind.church/install')
    expect(resolveInstallUrl('https://unblind-git-pwa-polish-junsuham.vercel.app/install')).toBe(
      DEFAULT_INSTALL_URL,
    )
    expect(resolveInstallUrl('http://unbd.vercel.app/install')).toBe(DEFAULT_INSTALL_URL)
    expect(resolveInstallUrl('http://localhost:3100/install')).toBe(DEFAULT_INSTALL_URL)
    expect(resolveInstallUrl('https://user:pass@unbd.vercel.app/install')).toBe(DEFAULT_INSTALL_URL)
    expect(resolveInstallUrl('not a url')).toBe(DEFAULT_INSTALL_URL)
  })

  it('builds the 10-second install share message', () => {
    expect(buildInstallShareText()).toBe(
      '언블라인드를 홈 화면 앱으로 10초 만에 설치해 보세요!\nhttps://unbd.vercel.app/install',
    )
    expect(buildInstallShareText('https://unblind.church/install')).toBe(
      '언블라인드를 홈 화면 앱으로 10초 만에 설치해 보세요!\nhttps://unblind.church/install',
    )
  })

  it('formats the visible URL without the protocol', () => {
    expect(displayInstallUrl('https://unbd.vercel.app/install')).toBe('unbd.vercel.app/install')
  })
})

describe('in-app browser copy', () => {
  it('explains KakaoTalk with a Safari/Chrome escape button', () => {
    const copy = getInAppBrowserCopy('kakaotalk', 'ios')
    expect(copy).toMatchObject({
      appName: '카카오톡',
      title: '카카오톡 안에서는 설치가 막혀 있어요',
      escapeLabel: 'Safari / Chrome으로 바로 열기',
      manualHint: '버튼이 안 열리면 오른쪽 아래 ⋯ → 다른 브라우저로 열기',
    })
  })

  it('explains other in-app browsers and offers Chrome only on Android', () => {
    expect(getInAppBrowserCopy('instagram', 'ios')).toMatchObject({
      appName: '인스타그램',
      title: '인스타/네이버 등 앱 안 브라우저에서는 설치가 안 돼요',
      escapeLabel: null,
      manualHint: '오른쪽 위 ⋯ → Safari에서 열기',
    })
    expect(getInAppBrowserCopy('naver', 'android')).toMatchObject({
      appName: '네이버',
      escapeLabel: 'Chrome으로 바로 열기',
    })
  })

  it('returns nothing for a regular browser', () => {
    expect(getInAppBrowserCopy('none', 'ios')).toBeNull()
  })
})

describe('standalone environment', () => {
  it('detects installed app display modes', () => {
    expect(isStandaloneEnvironment(true, false)).toBe(true)
    expect(isStandaloneEnvironment(false, true)).toBe(true)
    expect(isStandaloneEnvironment(false, false)).toBe(false)
    expect(isStandaloneEnvironment(false, undefined)).toBe(false)
  })
})
