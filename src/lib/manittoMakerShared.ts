export const MANITTO_MAKER_MIN_MEMBERS = 2
export const MANITTO_MAKER_MAX_MEMBERS = 50
export const MANITTO_MAKER_DEFAULT_CAPACITY = 20
export const MANITTO_MAKER_TOKEN_HEADER = 'x-manitto-maker-guest-token'

export function isManittoMakerToken(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value)
}

export function isManittoMakerCode(value: string): boolean {
  return /^[A-Za-z0-9_-]{12}$/.test(value)
}

export function normalizeManittoMakerName(value: string): string {
  return value.trim().replace(/\s+/g, ' ')
}

export function isManittoMakerName(value: string): boolean {
  return value.length >= 1 && value.length <= 24 && !/[\p{Cc}\p{Cf}]/u.test(value)
}

export function isManittoMakerTitle(value: string): boolean {
  return value.length >= 2 && value.length <= 60 && !/[\p{Cc}\p{Cf}]/u.test(value)
}

export function isManittoMakerCapacity(value: number): boolean {
  return Number.isInteger(value) && value >= MANITTO_MAKER_MIN_MEMBERS && value <= MANITTO_MAKER_MAX_MEMBERS
}

export type ManittoMakerMissionId = 'pray' | 'word' | 'serve' | 'thanks'

export type ManittoMakerMissionCategory = 'online' | 'offline'

export type ManittoMakerMissionCategoryMeta = {
  readonly id: ManittoMakerMissionCategory
  readonly label: string
  readonly hint: string
}

// The two mission groups shown in the check screen, in display order.
export const manittoMakerMissionCategories: readonly ManittoMakerMissionCategoryMeta[] = [
  { id: 'online', label: '온라인 미션', hint: '들키지 않게 온라인·혼자서 실천' },
  { id: 'offline', label: '오프라인 미션', hint: '모임에서 직접 만나 함께 실천' },
] as const

export type ManittoMakerMission = {
  readonly id: ManittoMakerMissionId
  readonly category: ManittoMakerMissionCategory
  readonly title: string
  readonly description: string
}

// Mission ids are stored in Supabase (completed_missions CHECK constraint), so the
// four ids stay unchanged while their wording and online/offline grouping change.
export const manittoMakerMissions: readonly ManittoMakerMission[] = [
  { id: 'pray', category: 'online', title: '오늘의 중보', description: '마니또를 위해 오늘 한 번, 이름을 부르며 조용히 기도해 보세요.' },
  { id: 'word', category: 'online', title: '말씀 필사하기', description: '직접 보내면 마니또인 걸 알 수 있으니, 떠올린 말씀을 노트에 직접 필사하며 묵상해 보세요.' },
  { id: 'serve', category: 'offline', title: '조용한 섬김', description: '모임에서 상대에게 필요한 작은 도움을 한 가지 건네 보세요.' },
  { id: 'thanks', category: 'offline', title: '진짜 진짜 가짜', description: '나에 대한 진짜 이야기 2개와 가짜 이야기 1개를 써서, 오프라인 모임에서 마니또가 내가 누군지 맞혀 보게 해 보세요.' },
] as const

export function isManittoMakerMissionCategory(value: unknown): value is ManittoMakerMissionCategory {
  return value === 'online' || value === 'offline'
}

// Falls back to the canonical mission list so older responses without a category
// field still land in the right group.
export function getManittoMakerMissionCategoryForId(missionId: ManittoMakerMissionId): ManittoMakerMissionCategory {
  return manittoMakerMissions.find((mission) => mission.id === missionId)?.category ?? 'online'
}

export function getManittoMakerMissionCategoryMeta(category: ManittoMakerMissionCategory): ManittoMakerMissionCategoryMeta {
  return manittoMakerMissionCategories.find((entry) => entry.id === category) ?? manittoMakerMissionCategories[0]
}

const manittoMakerMissionIds: readonly string[] = manittoMakerMissions.map((mission) => mission.id)

export function isManittoMakerMissionId(value: unknown): value is ManittoMakerMissionId {
  return typeof value === 'string' && manittoMakerMissionIds.includes(value)
}

// Keeps only known mission ids, removes duplicates, and returns them in the
// canonical checklist order so percentages and checklists always agree.
export function sanitizeManittoMakerMissions(value: unknown): ManittoMakerMissionId[] {
  if (!Array.isArray(value)) return []
  const completed = new Set(value.filter(isManittoMakerMissionId))
  return manittoMakerMissions.map((mission) => mission.id).filter((id) => completed.has(id))
}

export type ManittoMakerMissionProgress = {
  completed: number
  total: number
  percent: number
}

export function computeMissionProgress(completedIds: unknown): ManittoMakerMissionProgress {
  const total = manittoMakerMissions.length
  const completed = sanitizeManittoMakerMissions(completedIds).length
  return { completed, total, percent: total ? Math.round((completed / total) * 100) : 0 }
}

export function getManittoMakerMission(code: string): ManittoMakerMission {
  const index = [...code].reduce((sum, character) => sum + character.charCodeAt(0), 0)
  return manittoMakerMissions[index % manittoMakerMissions.length]
}

export type ManittoMakerRoomStats = {
  participantCount: number
  activeCount: number
  totalChecks: number
  possibleChecks: number
  averagePercent: number
}

type MissionStatsRow = { completed_missions?: unknown }

// Anonymous aggregate only: never exposes names or who is matched to whom.
export function buildManittoMakerRoomStats(
  rows: readonly MissionStatsRow[],
  missionsAvailable: boolean,
): ManittoMakerRoomStats {
  const missionCount = manittoMakerMissions.length
  const participantCount = rows.length
  let activeCount = 0
  let totalChecks = 0
  for (const row of rows) {
    const count = missionsAvailable ? sanitizeManittoMakerMissions(row.completed_missions).length : 0
    if (count > 0) activeCount += 1
    totalChecks += count
  }
  const possibleChecks = participantCount * missionCount
  return {
    participantCount,
    activeCount,
    totalChecks,
    possibleChecks,
    averagePercent: possibleChecks > 0 ? Math.round((totalChecks / possibleChecks) * 100) : 0,
  }
}

export type ManittoMakerDbError = { code?: string | null; message?: string | null } | null | undefined

// The mission column is added by a separate SQL migration. Until that SQL is
// applied PostgREST answers with 42703 (undefined column) or PGRST204 (column
// missing from the schema cache), so room screens keep working without missions.
export function isManittoMakerMissionsColumnMissing(error: ManittoMakerDbError): boolean {
  if (!error) return false
  if (error.code === '42703' || error.code === 'PGRST204') return true
  const message = error.message ?? ''
  return /completed_missions/i.test(message) && /does not exist|schema cache|unknown column/i.test(message)
}
