import type { ActivityEvent, ActivityRecord } from './activity'
import { safeText } from './skill-validation.ts'

export const activitySearchChannel = 'studio:activity-search'
export const activityPageSize = 50
export const activityGroups = [
  'all',
  'attention',
  'tests',
  'blockers',
  'failures',
  'deliveries',
  'files',
] as const
export type ActivityGroup = (typeof activityGroups)[number]
export const activityAttentionTypes: readonly ActivityEvent['type'][] = [
  'work.blocked',
  'work.failed',
  'test.failed',
  'delivery.reported',
]

export interface ActivitySearchQuery {
  text?: string
  file?: string
  from?: string
  until?: string
  source?: 'all' | ActivityEvent['source']
  group?: ActivityGroup
  departmentId?: string
  employeeId?: string
  milestoneId?: string
  featureId?: string
  taskId?: string
  eventId?: string
  before?: number
  asOf?: number
}

export interface ActivityOption {
  id: string
  label: string
}

export interface ActivityReferences {
  task: string | null
  feature: string | null
  milestone: string | null
  skills: { id: string; version: number; name: string | null }[]
}

export interface ActivitySearchResult {
  references?: ActivityReferences
  records: ActivityRecord[]
  counts: Record<ActivityGroup, number>
  options: {
    departments: ActivityOption[]
    employees: ActivityOption[]
    milestones: ActivityOption[]
    features: ActivityOption[]
    tasks: ActivityOption[]
  }
  asOf: number
  latest: number
  hasMore: boolean
}

export type ActivitySearchReply =
  { ok: true; result: ActivitySearchResult } | { ok: false; error: string }

function check(value: unknown): asserts value {
  if (!value) throw new Error('Check the activity filters and date range.')
}

// UTC instants bracket the local days chosen in the renderer. The end is
// exclusive so the next day's midnight can never be included twice.
export function parseActivitySearch(input: unknown): ActivitySearchQuery {
  check(
    input &&
      typeof input === 'object' &&
      !Array.isArray(input) &&
      Object.getPrototypeOf(input) === Object.prototype,
  )
  const query: ActivitySearchQuery = {}
  for (const [key, value] of Object.entries(input) as [string, unknown][]) {
    switch (key) {
      case 'text':
      case 'file':
        safeText(value, key === 'file' ? 512 : 200, false)
        check(!/[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/u.test(value))
        if (value.trim())
          query[key] = key === 'file' ? value.trim().replaceAll('\\', '/') : value.trim()
        break
      case 'from':
      case 'until':
        check(
          typeof value === 'string' &&
            value.length === 24 &&
            Number.isFinite(Date.parse(value)) &&
            new Date(value).toISOString() === value,
        )
        query[key] = value
        break
      case 'departmentId':
      case 'employeeId':
      case 'milestoneId':
      case 'featureId':
      case 'taskId':
        safeText(value, 128)
        check(/^[a-z0-9][a-z0-9._:-]*$/i.test(value))
        query[key] = value
        break
      case 'eventId':
        check(
          typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value),
        )
        query.eventId = value
        break
      case 'group':
        check(activityGroups.includes(value as ActivityGroup))
        query.group = value as ActivityGroup
        break
      case 'source':
        check(value === 'all' || value === 'codex' || value === 'tool' || value === 'filesystem')
        query.source = value
        break
      case 'before':
      case 'asOf':
        check(
          typeof value === 'number' &&
            Number.isSafeInteger(value) &&
            value >= (key === 'before' ? 1 : 0),
        )
        query[key] = value
        break
      default:
        throw new Error('Unexpected activity filter.')
    }
  }
  check(!query.from || !query.until || query.from < query.until)
  return query
}
