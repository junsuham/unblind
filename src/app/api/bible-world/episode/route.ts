import { parseBibleEpisodeCommand, parseBibleEpisodeProgress } from '@/lib/bibleEpisodeState'
import { getCommunityRequestUser } from '@/lib/communityRequestUser'
import { guardMutation } from '@/lib/mutationGuard'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { matchesWorldViewer } from '@/lib/worldViewer'

const headers = { 'Cache-Control': 'private, no-store' }
const problem = (status: number, error: string) => Response.json({ error }, { status, headers })
const unavailable = () => problem(503, '여정 기록에 연결할 수 없어요. 잠시 뒤 다시 시도해 주세요.')

async function episode(request: Request) {
  try {
    const user = await getCommunityRequestUser(request)
    if (!user) return problem(401, '가입을 마친 계정으로 로그인해 주세요.')
    if (!matchesWorldViewer(request, user.id)) return problem(403, '계정이 바뀌었어요. 월드를 다시 열어 주세요.')

    let command = null
    if (request.method === 'POST') {
      const blocked = await guardMutation(request, {
        bucket: 'bible-world.episode', identity: user.id, limit: 30, windowSeconds: 60,
      })
      if (blocked) return blocked
      if (Number(request.headers.get('content-length')) > 512) return problem(413, '요청이 너무 큽니다.')
      command = parseBibleEpisodeCommand(await request.json().catch(() => null))
      if (!command) return problem(400, '여정 요청을 확인해 주세요.')
    }

    const { data, error } = await supabaseAdmin.rpc('bible_episode_progress_v1', {
      p_user_id: user.id, p_version: command?.version ?? null,
      p_action: command?.action ?? 'read', p_proof: command?.proof ?? null,
    })
    if (error?.code === '42501') return problem(403, '여정에 접근할 수 없어요.')
    const progress = parseBibleEpisodeProgress(data?.progress)
    if (error || !progress || ![200, 409, 422].includes(data?.status)) return unavailable()

    if (data.status === 409 || data.status === 422) {
      const message = data.status === 409
        ? '먼저 저장된 여정이 있어요. 최신 기록을 확인해 주세요.'
        : '지금 단계와 단서 순서를 다시 확인해 주세요.'
      return Response.json({ progress, error: message }, { status: data.status, headers })
    }
    return Response.json({ progress }, { headers })
  } catch {
    return unavailable()
  }
}

export { episode as GET, episode as POST }
