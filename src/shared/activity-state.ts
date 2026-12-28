import type { ActivityEvent } from './activity'
import type { ManualStatus } from './team'

export const signalTTL = 5 * 60 * 1000
export type ReportMode = 'typing' | 'modelling' | 'testing' | 'waiting' | 'attention'
export type Signal = {
  employeeId: string
  eventId: string
  sequence: number
  source: 'codex' | 'tool'
  type: ActivityEvent['type']
  timestamp: string
  receivedAt: string
  sessionId?: string
  runId?: string
  taskId?: string
  mode?: ReportMode
}
// Rehearsals are a projection of the Studio run ledger only. No imported
// report, game file or pose preview can supply a rehearsal signal.
export type RehearsalSignal = {
  source: 'simulation'
  runId: string
  employeeId: string
  state: 'running' | 'waiting' | 'stopping' | 'interrupted'
  deadline: number
  eventId?: never
}
export type LiveSignal = Omit<RehearsalSignal, 'source' | 'state'> & {
  source: 'live'
  state: 'starting' | 'running' | 'stopping' | 'interrupted'
}
export type DeskSignal = Signal | RehearsalSignal | LiveSignal
export type EmployeeState = {
  origin: 'report' | 'manual' | 'idle' | 'unavailable' | 'demo' | 'simulation' | 'live'
  mode: ReportMode | null
  label: string
  expiresAt?: number
  eventId?: string
  runId?: string
  runState?: RehearsalSignal['state'] | 'starting' | 'stale'
  sessions: number
}

const priority = { typing: 1, modelling: 1, testing: 1, waiting: 2, attention: 3 }

// A terminal report closes this session. Other evidence, including changed
// files and previews, cannot start, change or extend a work signal.
function reportMode(signal: Signal): ReportMode | null | undefined {
  switch (signal.type) {
    case 'work.started':
    case 'work.progress':
      return signal.mode ?? 'typing'
    case 'work.blocked':
    case 'work.failed':
    case 'test.failed':
      return 'attention'
    case 'delivery.reported':
      return 'waiting'
    case 'work.completed':
    case 'test.passed':
      return null
    default:
      return undefined
  }
}

type Session = { signal: Signal; time: number; until: number; mode: ReportMode | null }

function newer(a: Session, b: Session) {
  return a.time > b.time || (a.time === b.time && a.signal.sequence > b.signal.sequence)
}

function title(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

const runModes = {
  starting: ['Connecting', 'waiting'],
  running: ['Running', 'typing'],
  waiting: ['Waiting', 'waiting'],
  stopping: ['Stop pending', 'waiting'],
  interrupted: ['Interrupted · Unknown', 'attention'],
  stale: ['Limit reached · Check status', 'attention'],
} as const

function execution(signal: RehearsalSignal | LiveSignal, now: number): EmployeeState {
  // The clock cannot finish or cancel a run. Keep its seat visible until
  // the next adapter step or an explicit resolution changes the ledger.
  const stale = signal.state !== 'interrupted' && now >= signal.deadline
  const runState = stale ? 'stale' : signal.state
  const [label, mode] = runModes[runState]
  return {
    origin: signal.source,
    label: (signal.source === 'live' ? 'Codex · ' : 'Rehearsal · ') + label,
    mode,
    runId: signal.runId,
    runState,
    sessions: signal.source === 'live' && signal.state === 'running' ? 1 : 0,
    ...(!stale && runState !== 'interrupted' && { expiresAt: signal.deadline }),
  }
}

export function reconcileEmployee(
  employeeId: string,
  manual: ManualStatus | null,
  online: boolean,
  signals: readonly DeskSignal[],
  now: number,
  demo = false,
): EmployeeState {
  if (online && employeeId) {
    const run = signals.find(
      (item) =>
        (item.source === 'simulation' || item.source === 'live') && item.employeeId === employeeId,
    )
    if (run?.source === 'simulation' || run?.source === 'live') return execution(run, now)
  }
  if (demo) return { origin: 'demo', mode: null, label: 'Demo', sessions: 0 }
  if (manual)
    return { origin: 'manual', mode: null, label: 'Manual · ' + title(manual), sessions: 0 }
  if (!online) return { origin: 'unavailable', mode: null, label: 'Unavailable', sessions: 0 }

  const latest = new Map<string, Session>()
  for (const signal of signals) {
    if (!employeeId || signal.employeeId !== employeeId) continue
    if (signal.source !== 'codex' && signal.source !== 'tool') continue
    const { source, sessionId, runId, taskId } = signal
    const mode = reportMode(signal)
    if (mode === undefined || (mode && !Object.hasOwn(priority, mode))) continue
    const time = Date.parse(signal.timestamp)
    const received = Date.parse(signal.receivedAt)
    // A report dated after receipt never becomes eligible as the clock advances.
    // Replaying an old report cannot restart its five-minute window.
    const until = time + signalTTL
    if (!(time <= received && received <= now && now < until)) continue
    const key = JSON.stringify([source, sessionId, runId, sessionId || runId ? null : taskId])
    const current = latest.get(key)
    const next = { signal, time, until, mode }
    if (!current || newer(next, current)) latest.set(key, next)
  }

  let chosen: Session | undefined
  let sessions = 0
  let expiresAt = Infinity
  for (const report of latest.values()) {
    if (!report.mode) continue
    sessions++
    // Even an obscured session expiring changes the displayed session count.
    expiresAt = Math.min(expiresAt, report.until)
    const rank = chosen?.mode ? priority[report.mode] - priority[chosen.mode] : 1
    if (!chosen || rank > 0 || (rank === 0 && newer(report, chosen))) chosen = report
  }
  if (!chosen?.mode) return { origin: 'idle', mode: null, label: 'Idle', sessions: 0 }
  return {
    origin: 'report',
    mode: chosen.mode,
    label: 'Reported · ' + (chosen.mode === 'attention' ? 'Needs attention' : title(chosen.mode)),
    eventId: chosen.signal.eventId,
    sessions,
    expiresAt,
  }
}
