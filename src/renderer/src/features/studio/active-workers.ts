import { signalTTL } from '../../../../shared/activity-state'
import type { WorkQuery, WorkReply, WorkSummary } from '../../../../shared/work-sessions'

type Status = Pick<WorkSummary, 'stopRequestedAt' | 'state' | 'stale'>

export function attentionReason(session: Status) {
  if (session.stopRequestedAt) return 'Stop pending'
  if (session.state === 'Blocked' || session.state === 'Interrupted') return session.state
  return session.stale ? 'Stale' : null
}

export function workerSummary(rows: WorkSummary[], now: number) {
  const active: WorkSummary[] = []
  const attention: WorkSummary[] = []
  let expires = Infinity
  for (const row of rows) {
    if (row.ended || row.state === 'Finished' || row.state === 'Cancelled') continue
    const deadline = Date.parse(row.updated) + signalTTL
    const session = !row.stale && now >= deadline ? { ...row, stale: true } : row
    if (attentionReason(session)) attention.push(session)
    else {
      active.push(session)
      expires = Math.min(expires, deadline)
    }
  }
  return { sessions: [...active, ...attention], active: active.length, expires }
}

// The bridge pages the selected game's sessions. Discard a partial result
// when the project changes or session updates reorder pages mid-read.
export async function readWorkers(
  project: string,
  read: (projectId: string, query: WorkQuery) => Promise<WorkReply>,
  cancelled: () => boolean,
) {
  const rows: WorkSummary[] = []
  const ids = new Set<string>()
  let count: number | undefined
  while (!cancelled()) {
    const page = await read(project, { type: 'list', filter: 'open', offset: rows.length })
    if (!page.ok || page.type !== 'list' || page.projectId !== project)
      throw Error('Worker list unavailable')
    count ??= page.counts.open
    if (page.counts.open !== count || (page.more && !page.sessions.length))
      throw Error('Worker list changed')
    for (const session of page.sessions) {
      if (session.projectId !== project || ids.has(session.id)) throw Error('Invalid worker list')
      ids.add(session.id)
      rows.push(session)
    }
    if (!page.more) {
      if (rows.length !== count) throw Error('Incomplete worker list')
      return rows
    }
  }
  return []
}
