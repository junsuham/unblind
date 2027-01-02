import { existsSync, readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { formatFaithCheckinHeading } from '../src/lib/dailyFaith'
import { GET, POST } from '@/app/api/faith-checkin/route'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const exists = (path: string) => existsSync(new URL(path, import.meta.url))

/* ───────────────────────── 1. 주간 마니또 제거 (DB 무변경) ───────────────────────── */

describe('주간 마니또 제거 — UI/진입점만 사라지고 DB 코드는 남긴다', () => {
  it('주간 마니또 전용 페이지·API·관리자 화면과 관련 컴포넌트·라이브러리가 삭제됐다', () => {
    for (const path of [
      '../src/app/manitto/page.tsx',
      '../src/app/api/manitto/route.ts',
      '../src/app/admin/manitto/page.tsx',
      '../src/app/components/HomeManittoFinder.tsx',
      '../src/lib/manitto.ts',
      '../src/lib/homeManitto.ts',
      '../mobile/src/app/(tabs)/manitto.tsx',
    ]) {
      expect(exists(path), path).toBe(false)
    }
    // Weekly manitto has no entry point left anywhere in src, mobile, or the home drawer.
    for (const file of [
      '../src/app/components/DailyFaithCheckIn.tsx',
      '../src/lib/faithInsights.ts',
      '../src/lib/notificationHref.ts',
      '../src/app/admin/page.tsx',
      '../src/app/settings/account/AccountSettings.tsx',
      '../mobile/src/app/account.tsx',
      '../mobile/src/app/(tabs)/_layout.tsx',
    ]) {
      const source = read(file)
      expect(source, file).not.toMatch(/['"`]\/manitto|마니또|manitto_enabled,\s*label|id: 'manitto'/)
    }
    expect(read('../src/app/counsel/page.tsx')).toContain("redirect('/')")
  })

  it('마니또 만들기(PR #54)만 복원됐고 홈 서랍 카드는 /manitto/maker로만 연결된다', () => {
    for (const path of [
      '../src/app/manitto/maker/page.tsx',
      '../src/app/api/manitto/maker/route.ts',
      '../src/lib/manittoMakerShared.ts',
      '../public/app-thumbs/thumb-manitto.jpg',
      '../tests/manittoMakerApi.test.ts',
    ]) {
      expect(exists(path), path).toBe(true)
    }
    const drawer = read('../src/app/components/HomeAppDrawer.tsx')
    expect(drawer).toContain("href: '/manitto/maker'")
    expect(drawer).toContain("title: '마니또 만들기'")
    expect(drawer).not.toContain('/api/manitto')
    expect(drawer).not.toContain("href: '/manitto'")
    expect(drawer).not.toContain('주간 마니또')
    expect(read('../src/app/manitto/maker/page.tsx')).toContain('topBackHref="/"')
    expect(read('../src/app/manitto/maker/page.tsx')).not.toContain('topBackHref="/manitto"')
  })

  it('DB 테이블·컬럼을 다루는 서버 코드와 마이그레이션은 그대로 유지된다 (DROP/DELETE 없음)', () => {
    expect(read('../src/app/api/cron/keepalive/route.ts')).toContain("from('manitto_maker_rooms').delete().lt('expires_at', now)")
    expect(read('../src/lib/push.ts')).toContain("'manitto_enabled'")
    expect(read('../src/app/api/account/settings/route.ts')).toContain('manitto_enabled')
    expect(read('../src/app/api/admin/config/route.ts')).toContain("from('manitto_settings')")
    // No new migration and no drop of manitto tables.
    expect(exists('../supabase/migrations/20261227150000_manitto_maker_two_truths_one_lie.sql')).toBe(true)
  })
})

/* ───────────────────────── 4b. 날짜·요일 헤딩 (KST) ───────────────────────── */

describe('M.D(요일), 나의 마음은? — 오늘 KST 기준 헤딩', () => {
  it('12월 31일 목요일 오후를 `12.31(목), 나의 마음은?` 로 표시한다', () => {
    expect(formatFaithCheckinHeading(new Date('2026-12-31T05:00:00.000Z'))).toBe('12.31(목), 나의 마음은?')
    expect(formatFaithCheckinHeading(new Date('2026-12-31T14:59:59.000Z'))).toBe('12.31(목), 나의 마음은?')
  })

  it('KST 자정을 넘기면 날짜와 요일이 함께 바뀐다 (UTC 15:00 = KST 00:00)', () => {
    expect(formatFaithCheckinHeading(new Date('2026-12-31T15:00:00.000Z'))).toBe('1.1(금), 나의 마음은?')
    expect(formatFaithCheckinHeading(new Date('2027-01-03T15:00:00.000Z'))).toBe('1.4(월), 나의 마음은?')
    expect(formatFaithCheckinHeading(new Date('2027-01-01T14:59:59.000Z'))).toBe('1.1(금), 나의 마음은?')
  })

  it('일~토 요일 표기를 모두 정확히 쓴다', () => {
    const days = [
      ['2026-12-27T03:00:00.000Z', '12.27(일), 나의 마음은?'],
      ['2026-12-28T03:00:00.000Z', '12.28(월), 나의 마음은?'],
      ['2026-12-29T03:00:00.000Z', '12.29(화), 나의 마음은?'],
      ['2026-12-30T03:00:00.000Z', '12.30(수), 나의 마음은?'],
      ['2026-12-31T03:00:00.000Z', '12.31(목), 나의 마음은?'],
      ['2027-01-01T03:00:00.000Z', '1.1(금), 나의 마음은?'],
      ['2027-01-02T03:00:00.000Z', '1.2(토), 나의 마음은?'],
    ] as const
    for (const [iso, expected] of days) expect(formatFaithCheckinHeading(new Date(iso))).toBe(expected)
  })

  it(' 홈 체크인 카드는 헤딩을 동적으로 만들고 예전 고정 문구를 쓰지 않는다', () => {
    const checkin = read('../src/app/components/DailyFaithCheckIn.tsx')
    expect(checkin).toContain('formatFaithCheckinHeading()')
    expect(checkin).toContain('useSyncExternalStore(subscribeToday, getHeading')
    expect(checkin).not.toContain('오늘의 마음은?')
    expect(checkin).not.toContain('getTodayLabel')
    expect(checkin).toContain('suppressHydrationWarning')
  })
})

/* ───────────────────────── 4b. 누르는 즉시 저장 + 롤백 + 토스트 ───────────────────────── */

describe('마음 7칩 즉시 저장 — 날씨·오늘의 안내 제거, 별도 체크/저장 버튼 없음', () => {
  it('체크 버튼과 ub-checkin-submit 을 제거하고 칩 onClick 에서 바로 저장한다', () => {
    const checkin = read('../src/app/components/DailyFaithCheckIn.tsx')
    expect(checkin).not.toContain('ub-checkin-submit')
    expect(checkin).not.toContain('saveCheckin')
    expect(checkin).toContain('onClick={() => chooseMood(option.value)}')
    expect(checkin).not.toContain('chooseWeather')
    expect(checkin).not.toContain('faithWeatherOptions')
    expect(checkin).not.toContain('오늘의 안내')
    expect(checkin).not.toContain('저장됨')
    expect(checkin).toContain('void persistMood(nextMood, previous)')
    // Optimistic update, rollback to the confirmed choice, and a short toast.
    expect(checkin).toContain('setMood(nextMood)')
    expect(checkin).toContain('setMood(previousMood)')
    expect(checkin).toContain('role={toast.error ? \'alert\' : \'status\'}')
    expect(checkin).toContain("method: 'POST'")
    expect(checkin).toContain('body: JSON.stringify({ mood: nextMood })')
    expect(checkin).toContain('saveFaithMoodPreference')
    expect(checkin).toContain('readFaithMoodPreference')
    expect(read('../src/app/components/DailyFaithCheckIn.module.css')).toContain('flex-wrap: nowrap;')
  })
})

/* ───────────────────────── 4c. 오찬추 미니 CD 버튼 ───────────────────────── */

describe('오찬추 미니 CD 버튼 — A안 ochanchu_btn_A_cd_disc', () => {
  it('실버 CD(다크) / 딥 네이비 바이닐(라이트) + 샴페인·앤틱 골드 중앙 링', () => {
    expect(exists('../src/app/components/OchanchuWheelIcon.tsx')).toBe(false)
    const icon = read('../src/app/components/OchanchuCdDisc.tsx')
    expect(icon).toContain('data-ochanchu-cd-disc')
    for (const token of ['var(--cd-base-1)', 'var(--cd-disc-1)', 'var(--cd-gold-1)', 'var(--cd-hole)']) {
      expect(icon).toContain(token)
    }
    expect(icon).toContain('viewBox="0 0 100 100"')
    const css = read('../src/app/components/DailyFaithCheckIn.module.css')
    expect(css).toContain('--cd-base-1: #FFFFFF;')
    expect(css).toContain('--cd-disc-1: #FFFFFF;')
    expect(css).toContain('--cd-gold-1: #E4CB8E;')
    expect(css).toContain('--cd-base-1: #22376A;')
    expect(css).toContain('--cd-disc-1: #3A4C72;')
    expect(css).toContain('--cd-gold-1: #FBF3DC;')
  })

  it('우상단 CD는 오찬추 페이지로 가고, 미니 재생 조작은 GlobalPraisePlayer와 연결된다', () => {
    const checkin = read('../src/app/components/DailyFaithCheckIn.tsx')
    expect(checkin).toContain("import { OchanchuCdDisc } from './OchanchuCdDisc'")
    expect(checkin).toContain('data-ochanchu-cd-trigger')
    expect(checkin).toContain('aria-label="오찬추 페이지로 이동"')
    expect(checkin).toContain('href={praisePageHref}')
    expect(checkin).toContain('/praise?track=')
    expect(checkin).toContain('OPEN_PRAISE_PLAYER_EVENT')
    expect(checkin).toContain('officialPraiseTracks.slice(0, 10)')
    expect(checkin).toContain('startIndex')
    expect(checkin).toContain('sendPraisePlayerCommand')
    expect(checkin).toContain('aria-label="이전 찬양"')
    expect(checkin).toContain('aria-label={playing ? \'일시정지\' : \'재생\'}')
    expect(checkin).toContain('aria-label="다음 찬양"')
    expect(checkin).not.toContain('OchanchuWheelIcon')
    expect(checkin).not.toContain('praiseWheel')
    const layout = checkin.indexOf('<FaithAvatar')
    const cd = checkin.indexOf('data-ochanchu-cd-trigger')
    const moods = checkin.indexOf('data-mood-row')
    expect(layout).toBeGreaterThan(-1)
    expect(cd).toBeGreaterThan(layout)
    expect(moods).toBeGreaterThan(cd)
    expect(read('../src/app/page.tsx')).toContain('praiseTracks={praisePlaylist}')
    // 오늘의 찬양 카드는 홈 앱 서랍에 없고 캐릭터창 CD 버튼 하나로 통합됐다.
    const drawer = read('../src/app/components/HomeAppDrawer.tsx')
    expect(drawer).not.toContain("id: 'praise'")
    expect(drawer).not.toContain("title: '오늘의 찬양'")
    expect(drawer).not.toContain('aria-label="오늘의 찬양"')
    expect(read('../src/app/page.tsx')).toContain('<HomeAppDrawer />')
    const globalPlayer = read('../src/app/components/GlobalPraisePlayer.tsx')
    expect(globalPlayer).toContain('OPEN_PRAISE_PLAYER_EVENT')
    expect(globalPlayer).toContain('PRAISE_PLAYER_COMMAND_EVENT')
    expect(globalPlayer).toContain('syncPraisePlayerState')
  })
})

/* ───────────────────────── 4a. 통합 캐릭터·배경 시트 ───────────────────────── */

describe('내 캐릭터 타일 → 캐릭터·배경 통합 시트', () => {
  it('이모지 선택 버튼 제거, 현재 캐릭터+배경 조합 타일이 그 자리를 채운다', () => {
    const avatar = read('../src/app/components/FaithAvatar.tsx')
    const css = read('../src/app/components/FaithAvatar.module.css')
    expect(avatar).not.toContain('🕹️')
    expect(avatar).not.toContain('🖼️')
    expect(avatar).not.toContain('customizeButton')
    expect(css).not.toContain('🕹️')
    expect(avatar).toContain('data-my-character={avatar.id}')
    expect(avatar).toContain('data-my-scene={scene.id}')
    expect(avatar).toContain('aria-haspopup="dialog"')
    // The tile shows the live combination: scene image + pixel sprite (no weather layer).
    expect(avatar).toContain('<Image')
    expect(avatar).toContain('src={scene.src}')
    expect(avatar).toContain('<FaithAvatarSprite avatar={avatar}')
  })

  it('시트 하나에서 캐릭터와 배경을 함께 바꾸고, 누르는 즉시 저장한다 (적용 버튼 없음)', () => {
    const avatar = read('../src/app/components/FaithAvatar.tsx')
    const css = read('../src/app/components/FaithAvatar.module.css')
    expect(avatar).toContain('role="dialog"')
    expect(avatar).toContain('aria-modal="true"')
    expect(avatar).toContain('data-character-studio')
    // Portalled to <body> so the backdrop-filtered card never traps the fixed sheet.
    expect(avatar).toContain('createPortal(')
    expect(avatar).toContain('document.body')
    expect(avatar).toContain('성경 인물 분류')
    expect(avatar).toContain('선택할 성경 인물')
    expect(avatar).toContain('선택할 성경 속 배경')
    expect(avatar).toContain('onClick={() => chooseCharacter(preset)}')
    expect(avatar).toContain('onClick={() => chooseScene(option)}')
    expect(avatar).toContain('saveBibleAvatarPreset(storageScope, preset.id)')
    expect(avatar).toContain('saveBibleAvatarSceneId(storageScope, option.id')
    expect(avatar).not.toContain('applyButton')
    expect(avatar).not.toContain('이 캐릭터 적용')
    expect(avatar).not.toContain('이 배경 적용')
    // iOS 26 liquid glass sheet: blurred glass fill, rim gradient, top sheen.
    expect(css).toContain('var(--ub-liquid-fill-strong)')
    expect(css).toContain('backdrop-filter: var(--ub-glass-blur)')
    expect(css).toContain('var(--ub-glass-rim)')
    expect(css).toContain('var(--ub-liquid-sheen)')
  })
})

/* ───────────────────────── faith-checkin API — 즉시 저장 upsert ───────────────────────── */

const api = vi.hoisted(() => ({
  user: vi.fn(),
  guard: vi.fn(),
  existing: null as null | { mood: string; faith_weather: string; checkin_date: string },
  conflict: false,
  writes: [] as Array<{ kind: string; payload: Record<string, unknown> }>,
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/communityRequestUser', () => ({ getCommunityRequestUser: api.user }))
vi.mock('@/lib/mutationGuard', () => ({ guardMutation: api.guard }))
vi.mock('@/lib/supabaseAdmin', () => ({
  supabaseAdmin: {
    from: () => {
      let kind: 'read' | 'update' | 'insert' = 'read'
      let payload: Record<string, unknown> = {}
      const query: Record<string, unknown> = {}
      query.select = () => query
      query.eq = () => query
      query.update = (patch: Record<string, unknown>) => { kind = 'update'; payload = patch; return query }
      query.insert = (row: Record<string, unknown>) => { kind = 'insert'; payload = row; return query }
      query.maybeSingle = async () => ({ data: api.existing, error: null })
      query.single = async () => {
        if (kind === 'insert') {
          api.writes.push({ kind, payload })
          if (api.conflict) return { data: null, error: { code: '23505', message: 'duplicate' } }
          api.existing = payload as typeof api.existing
          return { data: api.existing, error: null }
        }
        if (kind === 'update') {
          api.writes.push({ kind, payload })
          api.existing = { ...(api.existing ?? {}), ...payload } as typeof api.existing
          return { data: api.existing, error: null }
        }
        return { data: api.existing, error: null }
      }
      return query
    },
  },
}))

const base = 'https://app.test'
const post = (body: unknown) => POST(new Request(`${base}/api/faith-checkin`, {
  method: 'POST',
  headers: { origin: base, 'content-type': 'application/json' },
  body: JSON.stringify(body),
}))

describe('faith-checkin API — 칩 탭마다 저장하고, 이미 있으면 업데이트한다', () => {
  beforeEach(() => {
    api.user.mockReset().mockResolvedValue({ id: 'member-1' })
    api.guard.mockReset().mockResolvedValue(null)
    api.existing = null
    api.conflict = false
    api.writes = []
  })

  it('게스트는 401, 잘못된 값은 400', async () => {
    api.user.mockResolvedValueOnce(null)
    expect((await post({ mood: 'peaceful' })).status).toBe(401)
    expect((await post({ mood: 'angry', faithWeather: 'sunny' })).status).toBe(400)
    expect((await post({})).status).toBe(400)
  })

  it('처음 저장은 마음만으로 되고, 날씨가 없으면 legacy NOT NULL을 위해 sunny를 채운다', async () => {
    expect((await post({ faithWeather: 'sunny' })).status).toBe(400)
    const created = await post({ mood: 'grateful' })
    expect(created.status).toBe(200)
    expect(api.writes).toEqual([{ kind: 'insert', payload: expect.objectContaining({ mood: 'grateful', faith_weather: 'sunny' }) }])
    expect(await created.json()).toMatchObject({ checkin: { mood: 'grateful', faith_weather: 'sunny' } })
  })

  it('새 감정 joy·lethargic은 DB CHECK 제약에 맞춰 grateful·tired로 안전하게 매핑한다', async () => {
    const joy = await post({ mood: 'joy' })
    expect(joy.status).toBe(200)
    expect(api.writes.at(-1)).toEqual({
      kind: 'insert',
      payload: expect.objectContaining({ mood: 'grateful', faith_weather: 'sunny' }),
    })

    api.existing = null
    api.writes = []
    const lethargic = await post({ mood: 'lethargic' })
    expect(lethargic.status).toBe(200)
    expect(api.writes.at(-1)).toEqual({
      kind: 'insert',
      payload: expect.objectContaining({ mood: 'tired', faith_weather: 'sunny' }),
    })
  })

  it('이미 저장된 날에는 바꾼 항목만 즉시 업데이트한다', async () => {
    api.existing = { mood: 'grateful', faith_weather: 'sunny', checkin_date: '2026-12-31' }
    const moodOnly = await post({ mood: 'peaceful' })
    expect(moodOnly.status).toBe(200)
    expect(await moodOnly.json()).toMatchObject({ checkin: { mood: 'peaceful', faith_weather: 'sunny' } })

    const weatherOnly = await post({ faithWeather: 'rainy' })
    expect(weatherOnly.status).toBe(200)
    expect(await weatherOnly.json()).toMatchObject({ checkin: { mood: 'peaceful', faith_weather: 'rainy' } })
    expect(api.writes.map((write) => write.kind)).toEqual(['update', 'update'])
    expect(api.writes[0].payload).toEqual({ mood: 'peaceful' })
    expect(api.writes[1].payload).toEqual({ faith_weather: 'rainy' })
  })

  it('동시에 만들어진 행(23505)은 업데이트로 이어서 저장한다', async () => {
    api.conflict = true
    const raced = await post({ mood: 'tired', faithWeather: 'cloudy' })
    expect(raced.status).toBe(200)
    expect(api.writes.map((write) => write.kind)).toEqual(['insert', 'update'])
    expect(await raced.json()).toMatchObject({ checkin: { mood: 'tired', faith_weather: 'cloudy' } })
  })

  it('GET 은 오늘의 저장값을 그대로 돌려준다', async () => {
    api.existing = { mood: 'lonely', faith_weather: 'rainy', checkin_date: '2026-12-31' }
    const response = await GET(new Request(`${base}/api/faith-checkin`))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ checkin: api.existing })
  })
})
