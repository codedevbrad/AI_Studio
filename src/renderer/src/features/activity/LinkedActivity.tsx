import { useState, useEffect } from 'react'
import { Link, useParams } from 'react-router'
import { ArrowUpRight } from 'lucide-react'
import type { ActivityRecord } from '../../../../shared/activity'
import { projectURL } from '@/features/projects/common'
import { useWorkChange } from './useWorkChange'
import { ActivityDialog } from './ActivityDetails'
import { eventLabels, sourceLabels } from './feed'
import './linked.css'

type Target = { taskId: string; employeeId?: never } | { employeeId: string; taskId?: never }
export function LinkedActivity(target: Target) {
  const { projectId } = useParams()
  const key = target.taskId ? 'taskId' : 'employeeId'
  const id = target.taskId ?? target.employeeId
  const [records, setRecords] = useState<ActivityRecord[] | null>()
  const [selected, setSelected] = useState<ActivityRecord>()
  const [refresh, setRefresh] = useState(0)
  useWorkChange(projectId, 'activity', () => setRefresh((n) => n + 1))
  useEffect(() => {
    if (!projectId || !id) return
    let live = true
    async function read() {
      if (!projectId) return
      try {
        const reply = await window.studio.activitySearch(projectId, { [key]: id })
        if (live)
          setRecords(
            reply.ok
              ? reply.result.records
                  .filter((r) => r.event.projectId === projectId && r.event[key] === id)
                  .slice(0, 5)
              : null,
          )
      } catch {
        if (live) setRecords(null)
      }
    }
    void read()
    return () => {
      live = false
    }
  }, [projectId, key, id, refresh])
  if (!projectId || !id) return null
  return (
    <section className="linked-history" data-linked-history={id} aria-label="Reported work">
      <div>
        <strong>Recent reports</strong>
        <button type="button" onClick={() => setRefresh((n) => n + 1)}>
          Refresh
        </button>
      </div>
      {records === undefined ? (
        <p role="status">Loading activity…</p>
      ) : records === null ? (
        <p role="alert">Unable to read activity. Try refreshing.</p>
      ) : records.length === 0 ? (
        <p>No linked reports in this game yet.</p>
      ) : (
        <ol>
          {records.map((row) => (
            <li key={row.sequence}>
              <button
                type="button"
                aria-haspopup="dialog"
                data-linked-report={row.event.eventId}
                onClick={() => setSelected(row)}
              >
                <small>
                  {eventLabels[row.event.type]} ·{' '}
                  {row.employeeName ?? sourceLabels[row.event.source]} ·{' '}
                  {new Date(row.receivedAt).toLocaleString()}
                </small>
                <strong>{row.event.payload.summary}</strong>
                {target.employeeId && row.taskTitle && <span>{row.taskTitle}</span>}
                {row.event.payload.skills && (
                  <span>
                    {row.event.payload.skills.map((s) => s.id + ' v' + s.version).join(' · ')}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ol>
      )}
      <Link
        data-linked-activity={id}
        to={projectURL(projectId) + '/activity?' + key + '=' + encodeURIComponent(id)}
      >
        All activity <ArrowUpRight size={14} aria-hidden="true" />
      </Link>
      {selected && <ActivityDialog records={[selected]} onClose={() => setSelected(undefined)} />}
    </section>
  )
}

export function TaskActivity({ taskId }: { taskId: string }) {
  const [open, setOpen] = useState(false)
  return (
    <details
      className="task-history"
      data-task-activity={taskId}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>Reported activity</summary>
      {open && <LinkedActivity key={taskId} taskId={taskId} />}
    </details>
  )
}
