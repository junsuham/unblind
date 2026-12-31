import { getCommunityRequestUser } from '@/lib/communityRequestUser'
import {
  getKoreaDate,
  isFaithMood,
  isFaithWeather,
  toStoredFaithMood,
  type FaithMood,
  type FaithWeather,
  type StoredFaithMood,
} from '@/lib/dailyFaith'
import { guardMutation } from '@/lib/mutationGuard'
import { supabaseAdmin } from '@/lib/supabaseAdmin'

const CHECKIN_COLUMNS = 'mood, faith_weather, checkin_date'

export async function GET(request: Request) {
  const user = await getCommunityRequestUser(request)
  if (!user) return Response.json({ error: '로그인이 필요합니다.' }, { status: 401 })

  const checkinDate = getKoreaDate()
  const { data, error } = await supabaseAdmin
    .from('faith_checkins')
    .select(CHECKIN_COLUMNS)
    .eq('user_id', user.id)
    .eq('checkin_date', checkinDate)
    .maybeSingle()

  if (error) {
    console.error('Faith check-in read failed:', error.message)
    return Response.json({ error: '오늘의 체크인을 확인하지 못했습니다.' }, { status: 500 })
  }

  return Response.json({ checkin: data ?? null })
}

/**
 * Today's check-in saves as soon as a mood chip is tapped, with no separate
 * submit step. The production `faith_checkins` schema still requires
 * `faith_weather` and only accepts the five original moods, so:
 * - `joy` is stored as `grateful`, `lethargic` as `tired` (no schema change).
 * - A first save without weather uses the legacy `sunny` value.
 * - An existing row keeps its weather when only the mood changes.
 */
export async function POST(request: Request) {
  const user = await getCommunityRequestUser(request)
  if (!user) return Response.json({ error: '로그인이 필요합니다.' }, { status: 401 })

  const blocked = await guardMutation(request, {
    bucket: 'faith-checkin',
    identity: user.id,
    limit: 24,
    windowSeconds: 60,
  })
  if (blocked) return blocked

  const body = await request.json().catch(() => null)
  const requestedMood = isFaithMood(body?.mood) ? body.mood as FaithMood : null
  const storedMood = requestedMood ? toStoredFaithMood(requestedMood) : null
  const faithWeather = isFaithWeather(body?.faithWeather) ? body.faithWeather as FaithWeather : null
  if (!storedMood && !faithWeather) {
    return Response.json({ error: '마음을 선택해주세요.' }, { status: 400 })
  }

  const checkinDate = getKoreaDate()
  const { data: existing, error: readError } = await supabaseAdmin
    .from('faith_checkins')
    .select(CHECKIN_COLUMNS)
    .eq('user_id', user.id)
    .eq('checkin_date', checkinDate)
    .maybeSingle()

  if (readError) {
    console.error('Faith check-in read failed:', readError.message)
    return Response.json({ error: '오늘의 체크인을 확인하지 못했습니다.' }, { status: 500 })
  }

  if (existing) {
    const patch: { mood?: StoredFaithMood; faith_weather?: FaithWeather } = {}
    if (storedMood) patch.mood = storedMood
    if (faithWeather) patch.faith_weather = faithWeather

    const { data, error } = await supabaseAdmin
      .from('faith_checkins')
      .update(patch)
      .eq('user_id', user.id)
      .eq('checkin_date', checkinDate)
      .select(CHECKIN_COLUMNS)
      .single()

    if (error) {
      console.error('Faith check-in update failed:', error.message)
      return Response.json({ error: '체크인을 저장하지 못했습니다.' }, { status: 500 })
    }

    return Response.json({ checkin: data })
  }

  if (!storedMood) {
    return Response.json({ error: '마음을 선택해주세요.' }, { status: 400 })
  }

  const insertRow = {
    user_id: user.id,
    checkin_date: checkinDate,
    mood: storedMood,
    // The old NOT NULL weather column has no meaning on the new home card,
    // so a new day starts with the least distracting legacy value.
    faith_weather: faithWeather ?? 'sunny',
  }
  const { data, error } = await supabaseAdmin
    .from('faith_checkins')
    .insert(insertRow)
    .select(CHECKIN_COLUMNS)
    .single()

  if (error) {
    if (error.code === '23505') {
      // Another tab created today's row a moment ago — update it with this tap instead.
      const { data: raced, error: raceError } = await supabaseAdmin
        .from('faith_checkins')
        .update({ mood: storedMood, faith_weather: insertRow.faith_weather })
        .eq('user_id', user.id)
        .eq('checkin_date', checkinDate)
        .select(CHECKIN_COLUMNS)
        .single()
      if (!raceError) return Response.json({ checkin: raced })
    }
    console.error('Faith check-in creation failed:', error.message)
    return Response.json({ error: '체크인을 저장하지 못했습니다.' }, { status: 500 })
  }

  return Response.json({ checkin: data })
}
