import type { ActivitySearchQuery } from '../../../../shared/activity-search'
import type { ActivityRecord } from '../../../../shared/activity'

export const emptyFilters = {
  text: '',
  file: '',
  start: '',
  end: '',
  source: 'all',
  departmentId: '',
  employeeId: '',
  milestoneId: '',
  featureId: '',
  taskId: '',
  eventId: '',
}
export type Filters = typeof emptyFilters
export type Scope = keyof Pick<
  Filters,
  'departmentId' | 'employeeId' | 'milestoneId' | 'featureId' | 'taskId' | 'eventId'
>

const keys: Scope[] = [
  'departmentId',
  'employeeId',
  'milestoneId',
  'featureId',
  'taskId',
  'eventId',
]
export function activityFilters(params: URLSearchParams): Filters {
  const result = { ...emptyFilters }
  for (const key of keys) result[key] = params.get(key) ?? ''
  return result
}
export function dateBoundary(day: string, exclusive = false) {
  const local = new Date(day + 'T00:00:00')
  if (!Number.isFinite(local.getTime())) throw Error('Choose a valid date.')
  if (exclusive) local.setDate(local.getDate() + 1)
  return local.toISOString()
}
export function activityQuery(filters: Filters): ActivitySearchQuery {
  const { start, end, text, file, source } = filters
  if (start && end && start > end) throw Error('Choose an end date on or after the start date.')
  const query: ActivitySearchQuery = { text: text.trim(), file: file.trim() }
  if (start) query.from = dateBoundary(start)
  if (end) query.until = dateBoundary(end, true)
  if (source === 'filesystem' || source === 'codex' || source === 'tool') query.source = source
  for (const key of keys) if (filters[key]) query[key] = filters[key]
  return query
}
const dates = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})
export function groupDays(records: ActivityRecord[]) {
  const days = new Map<string, ActivityRecord[]>()
  for (const row of records) {
    const date = dates.format(new Date(row.receivedAt))
    const list = days.get(date) ?? []
    list.push(row)
    days.set(date, list)
  }
  return Array.from(days.entries())
}
