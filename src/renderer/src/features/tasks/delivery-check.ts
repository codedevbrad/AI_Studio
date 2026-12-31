import type { ActivityRecord } from '../../../../shared/activity'
import type { BuildSnapshot } from '../../../../shared/game-build'
import type { StudioBridge } from '../../../../shared/studio'
import type { Task, TaskEvent } from '../../../../shared/tasks'

export interface DeliveryCheck {
  unlinked: string[]
  partial: boolean
}

// Check explicit attachments by ID even when they predate the current round.
// Other delivery and preview reports can flag omissions, but never link files.
export async function checkDeliveryLinks(
  bridge: Pick<StudioBridge, 'activitySearch'>,
  build: Pick<BuildSnapshot, 'projectId' | 'links'>,
  task: Pick<Task, 'id' | 'featureId' | 'createdAt'>,
  history: TaskEvent[],
): Promise<DeliveryCheck> {
  const { projectId } = build
  const { id: taskId, featureId } = task
  const [pass, submission, prior] = history.filter(e => e.taskId === taskId && e.review)
  if (pass?.review?.kind !== 'Review passed' || submission?.review?.kind !== 'Submitted')
    return { unlinked: [], partial: true }

  const linked = new Set(build.links.filter(l => l.featureId === featureId).map(l => l.path.toLowerCase()))
  const pending = new Set(submission.review.reportIds)
  const missing = new Map<string, string>()
  const from = prior?.at ?? task.createdAt
  function inspect(record: ActivityRecord) {
    const { event } = record
    if (event.projectId !== projectId || event.taskId !== taskId ||
      record.featureId !== featureId || event.source === 'filesystem') return
    if (!pending.delete(event.eventId) && (record.receivedAt < from ||
      (event.type !== 'delivery.reported' && event.type !== 'preview.added'))) return
    const { files = [], previews = [] } = event.payload
    for (const path of [...files, ...previews]) {
      const key = path.toLowerCase()
      if (!linked.has(key)) missing.set(key, path)
    }
  }

  // Bound searches to two recent pages plus at most eight attached reports.
  const query = { taskId, featureId }
  let partial = false
  for (const group of ['deliveries', 'files'] as const) {
    const page = await bridge.activitySearch(projectId, { ...query, group, from })
    if (!page.ok || page.result.hasMore) partial = true
    if (page.ok) page.result.records.forEach(inspect)
  }
  for (const eventId of pending) {
    const reply = await bridge.activitySearch(projectId, { ...query, eventId })
    const found = reply.ok && reply.result.records.find(r => r.event.eventId === eventId)
    if (found) inspect(found)
  }
  return { unlinked: [...missing.values()], partial: partial || !!pending.size }
}
