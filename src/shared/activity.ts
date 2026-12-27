import type { DeskSignal, ReportMode } from './activity-state'
import { gamePathComponent } from './game-path.ts'
import { safeText } from './skill-validation.ts'

export const activitySignalsChannel = 'studio:activity-signals'
export type SignalsReply = { ok: true; signals: DeskSignal[] } | { ok: false; error: string }
export const activityReadChannel = 'studio:activity-read'
export const activityChangedChannel = 'studio:activity-changed'
export const activityAlertsChannel = 'studio:activity-alerts'
export const activityChannel = 'studio:activity'
export const maxActivityBytes = 16 * 1024
const reports = [
  'work.started',
  'work.progress',
  'work.blocked',
  'work.completed',
  'work.failed',
  'files.changed',
  'test.passed',
  'test.failed',
  'delivery.reported',
  'preview.added',
] as const
const observations = ['file.created', 'file.modified', 'file.deleted'] as const

export interface ActivityEvent {
  schemaVersion: 1
  projectId: string
  eventId: string
  source: 'codex' | 'tool' | 'filesystem'
  timestamp: string
  type: (typeof reports)[number] | (typeof observations)[number]
  employeeId?: string
  taskId?: string
  sessionId?: string
  runId?: string
  payload: {
    summary: string
    files?: string[]
    previews?: string[]
    skills?: { id: string; version: number }[]
    progress?: number
    mode?: ReportMode
  }
}

export interface ActivityRecord {
  sequence: number
  receivedAt: string
  event: ActivityEvent
  employeeName: string | null
  taskTitle: string | null
  featureId: string | null
  milestoneId: string | null
}

export type ActivityDiagnostic = 'malformed' | 'oversize' | 'invalid' | 'reference' | 'conflict'
export interface ActivityPage {
  records: ActivityRecord[]
  diagnostics: { reason: ActivityDiagnostic; at: string }[]
}
export type ActivityReply = { ok: true; page: ActivityPage } | { ok: false; error: string }

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('Invalid activity record.')
}

function fields(data: unknown, keys: readonly string[]): asserts data is Record<string, unknown> {
  check(
    data &&
      typeof data === 'object' &&
      !Array.isArray(data) &&
      Object.getPrototypeOf(data) === Object.prototype &&
      Object.keys(data).every((k) => keys.includes(k)),
  )
}

function identifier(value: unknown): asserts value is string {
  check(typeof value === 'string' && /^[a-z0-9][a-z0-9._:-]{0,127}$/i.test(value))
  safeText(value, 128)
}

function paths(value: unknown, previews = false): string[] {
  check(Array.isArray(value) && value.length > 0 && value.length <= (previews ? 8 : 64))
  const result: string[] = []
  for (const path of value) {
    check(typeof path === 'string' && path.length <= 512)
    const parts = path.split('/')
    check(parts.length <= 20 && parts.every(gamePathComponent))
    if (previews) check(/\.(png|jpe?g|wav|glb)$/i.test(path))
    result.push(path)
  }
  check(new Set(result).size === result.length)
  return result
}

const attribution = ['employeeId', 'taskId', 'sessionId', 'runId'] as const
const envelope = ['schemaVersion', 'eventId', 'projectId', 'source', 'timestamp', 'type', 'payload']

// Rebuild a canonical object for idempotency. Only a native observer can use file.* types.
export function parseActivity(
  input: unknown,
  projectId: string,
  origin: 'report' | 'observation' = 'report',
): ActivityEvent {
  const observed = origin === 'observation'
  check(observed || origin === 'report')
  fields(input, observed ? envelope : [...envelope, ...attribution])
  const { schemaVersion, eventId, source, timestamp, type, payload } = input
  check(schemaVersion === 1 && input.projectId === projectId)
  identifier(projectId)
  check(
    typeof eventId === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(eventId),
  )
  check(
    typeof timestamp === 'string' &&
      timestamp.length === 24 &&
      Number.isFinite(Date.parse(timestamp)) &&
      new Date(timestamp).toISOString() === timestamp,
  )
  const kind = (observed ? observations : reports).find((t) => t === type)
  check(kind)
  check(source === 'filesystem' || source === 'codex' || source === 'tool')
  check(observed === (source === 'filesystem'))
  fields(
    payload,
    observed ? ['summary', 'files'] : ['summary', 'files', 'previews', 'progress', 'skills', 'mode'],
  )
  const { summary, progress, skills } = payload
  safeText(summary, 500)
  check(
    !/[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]|[a-z]:[\\/]|\\\\|(?:^|\s)\/(?:home|users|var|tmp|etc)\//iu.test(
      summary,
    ),
  )
  const event: ActivityEvent = {
    schemaVersion,
    eventId,
    projectId,
    source,
    timestamp,
    type: kind,
    payload: { summary: summary.trim() },
  }
  for (const key of attribution) {
    if (Object.hasOwn(input, key)) {
      const value = input[key]
      identifier(value)
      event[key] = value
    }
  }
  if ('files' in payload) event.payload.files = paths(payload.files)
  if ('previews' in payload) event.payload.previews = paths(payload.previews, true)
  if (observed) check(event.payload.files?.length === 1)
  if (kind === 'files.changed') check(event.payload.files)
  if (kind === 'preview.added') check(event.payload.previews)
  if ('mode' in payload) {
    const mode = payload.mode
    check(event.employeeId && (kind === 'work.started' || kind === 'work.progress'))
    check(mode === 'typing' || mode === 'modelling' || mode === 'testing' || mode === 'waiting' || mode === 'attention')
    event.payload.mode = mode
  }
  if ('progress' in payload) {
    check(
      typeof progress === 'number' &&
        Number.isInteger(progress) &&
        progress >= 0 &&
        progress <= 100 &&
        kind === 'work.progress',
    )
    event.payload.progress = progress
  }
  if ('skills' in payload) {
    check(Array.isArray(skills) && skills.length > 0 && skills.length <= 16 && event.employeeId)
    const ids = new Set<string>()
    event.payload.skills = []
    for (const item of skills) {
      fields(item, ['id', 'version'])
      const { id, version } = item
      identifier(id)
      check(
        !ids.has(id) && typeof version === 'number' && Number.isSafeInteger(version) && version > 0,
      )
      ids.add(id)
      event.payload.skills.push({ id, version })
    }
  }
  check(new TextEncoder().encode(JSON.stringify(event)).byteLength <= maxActivityBytes)
  return event
}
