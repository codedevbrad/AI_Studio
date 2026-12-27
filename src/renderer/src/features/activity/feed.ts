import type { ActivityEvent, ActivityPage, ActivityRecord } from '../../../../shared/activity'
import type { StudioBridge } from '../../../../shared/studio'

export const sourceLabels = { codex: 'Codex', tool: 'Tool', filesystem: 'File system' }
export const eventLabels: Record<ActivityEvent['type'], string> = {
  'work.started': 'Started',
  'work.progress': 'In progress',
  'work.blocked': 'Blocked',
  'work.completed': 'Completed',
  'work.failed': 'Failed',
  'files.changed': 'Files changed',
  'test.passed': 'Test passed',
  'test.failed': 'Test failed',
  'delivery.reported': 'Delivery',
  'preview.added': 'Preview added',
  'file.created': 'File created',
  'file.modified': 'File modified',
  'file.deleted': 'File deleted',
}

export function initials(name: string) {
  const words = name.trim().split(/\s+/)
  const first = Array.from(words[0]!)[0] ?? ''
  const last = words.length > 1 ? Array.from(words.at(-1)!)[0] : ''
  return (first + last).toLocaleUpperCase()
}

// A group never crosses another event or attribution boundary. Use receipt
// time because the producer's clock may differ from the local clock.
function repeated(newest: ActivityRecord, older: ActivityRecord) {
  const a = newest.event
  const b = older.event
  const files = a.payload.files
  return (
    (a.type === 'file.modified' || a.type === 'files.changed') &&
    a.type === b.type &&
    a.source === b.source &&
    a.employeeId === b.employeeId &&
    a.taskId === b.taskId &&
    a.runId === b.runId &&
    a.sessionId === b.sessionId &&
    a.projectId === b.projectId &&
    Math.abs(Date.parse(newest.receivedAt) - Date.parse(older.receivedAt)) <= 60_000 &&
    files &&
    files.length === b.payload.files?.length &&
    files.every((path, i) => path === b.payload.files![i])
  )
}

export function groupFeed(records: ActivityRecord[]) {
  const groups: ActivityRecord[][] = []
  for (const record of records) {
    const previous = groups.at(-1)
    if (previous && repeated(previous[0]!, record)) previous.push(record)
    else groups.push([record])
  }
  return groups
}

export function unreadLabel(records: ActivityRecord[], through: number) {
  // Sequence numbers can skip across games. Count actual events, before grouping.
  const count = records.filter((record) => record.sequence > through).length
  return (count === 100 ? '100+' : String(count)) + ' unread'
}

type Bridge = Pick<StudioBridge, 'activity' | 'activityRead' | 'onActivityChanged'>

// Coalesce notifications received while a page is in flight into one retry.
// Disposal also invalidates a response from an earlier visit to the same game.
export function followFeed(
  id: string,
  bridge: Bridge,
  ready: (page: ActivityPage, through: number) => void,
  failed: () => void,
) {
  let disposed = false
  let loading = false
  let pending = false
  async function refresh() {
    if (disposed) return
    if (loading) {
      pending = true
      return
    }
    loading = true
    try {
      const [result, through] = await Promise.all([bridge.activity(id), bridge.activityRead(id)])
      if (disposed) return
      if (
        !result.ok ||
        through === null ||
        result.page.records.some((r) => r.event.projectId !== id)
      ) {
        failed()
      } else ready(result.page, through)
    } catch {
      if (!disposed) failed()
    } finally {
      loading = false
      if (pending && !disposed) {
        pending = false
        void refresh()
      }
    }
  }
  const unsubscribe = bridge.onActivityChanged((game) => {
    if (game === id) void refresh()
  })
  void refresh()
  return () => {
    disposed = true
    unsubscribe()
  }
}
