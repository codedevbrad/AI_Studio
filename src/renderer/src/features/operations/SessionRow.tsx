import { useEffect, useId, useRef, useState } from 'react'
import { ArrowUpRight, ChevronDown, LocateFixed, OctagonPause, UserRound } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { projectURL } from '@/features/projects/common'
import { ReportTime, WorkReports, reportLabel } from '@/features/tasks/WorkReports'
import { taskNumber } from '@/features/tasks/TaskDialog'
import { Portrait } from '@/features/team/Portrait'
import { executionLabels } from '../../../../shared/execution'
import type { Employee } from '../../../../shared/team'
import type { WorkDetail, WorkSummary } from '../../../../shared/work-sessions'

interface Props {
  row: WorkSummary
  employee: Employee | undefined
  initial: WorkDetail | undefined
  open: boolean
  linked: boolean
  onToggle: () => void
  onUpdated: (notice: string) => void
}

function Controls({ row, onUpdated }: Pick<Props, 'row' | 'onUpdated'>) {
  const [busy, setBusy] = useState(false)
  const [confirmation, setConfirmation] = useState<string>()
  const confirmed = confirmation === row.lastEventId
  const [error, setError] = useState('')
  const stop = row.stopRequestedAt
  const recoverable = !!stop || row.stale || row.state === 'Blocked' || row.state === 'Interrupted'

  async function change(release: boolean) {
    if (busy || row.ended || (release && !(recoverable && confirmed))) return
    setBusy(true)
    setError('')
    const target = { sessionId: row.id, lastEventId: row.lastEventId }
    try {
      const reply = await window.studio.controlSession(row.projectId, release
        ? { ...target, type: 'release', confirmedStopped: true }
        : { ...target, type: 'request-stop' })
      if (reply.ok && reply.projectId === row.projectId && reply.sessionId === row.id) {
        onUpdated(release ? 'Session released. The task stage is unchanged.' : 'Stop request recorded.')
        return
      }
      setError(reply.ok ? 'Refresh to check the session.' : reply.error)
    } catch {
      setError('Could not confirm the change. Refresh before trying again.')
    }
    setConfirmation(undefined)
    setBusy(false)
  }

  return (
    <div className="ops-control" aria-busy={busy}>
      {stop ? (
        <div data-op-pending role="status">
          <strong>Stop requested · <ReportTime at={stop} /></strong>
          <p>Awaiting acknowledgement. Contact the worker to confirm they have stopped.</p>
        </div>
      ) : (
        <>
          <Button
            size="sm" variant="outline" data-op-stop disabled={busy}
            onClick={() => void change(false)}
          >
            <OctagonPause /> Request stop
          </Button>
          <p>This records a request in Studio. It cannot stop a worker or close a conversation.</p>
        </>
      )}
      {recoverable && (
        <div className="grid gap-2 border-t pt-3">
          <p>Release closes this session and frees its reservations. The task stays at its current stage.</p>
          <label className="flex cursor-pointer items-start gap-2 text-foreground">
            <input
              type="checkbox" data-op-confirm className="mt-0.5 accent-primary"
              checked={confirmed} disabled={busy} onChange={e => setConfirmation(e.target.checked ? row.lastEventId : undefined)}
            />
            I’ve confirmed that {row.employee} has stopped work on this session.
          </label>
          <Button
            size="sm" variant="outline" disabled={!confirmed || busy} data-op-release
            onClick={() => void change(true)}
          >
            Release session
          </Button>
        </div>
      )}
      {error && <p role="alert" className="op-alert">{error}</p>}
    </div>
  )
}

export function SessionRow({ row, employee, open, initial, linked, onToggle, onUpdated }: Props) {
  const detail = useId()
  const button = useRef<HTMLButtonElement>(null)
  const base = projectURL(row.projectId)
  const pending = row.stopRequestedAt && !row.ended
  const state = pending ? 'Stop requested' : row.stale ? row.state + ' · Stale' : row.state
  const attention = pending || row.stale || row.state === 'Blocked' || row.state === 'Interrupted'

  useEffect(() => {
    if (!open) return
    button.current?.focus({ preventScroll: true })
    button.current?.scrollIntoView({ block: 'nearest' })
  }, [open])

  return (
    <li className="ops-session" data-attention={!!attention}>
      <button
        ref={button} type="button" className="ops-select" data-op-session={row.id}
        aria-expanded={open} aria-controls={open ? detail : undefined} onClick={onToggle}
      >
        <span className="ops-avatar">
          {employee ? <Portrait {...employee} /> : <UserRound size={19} aria-hidden="true" />}
        </span>
        <span className="ops-identity">
          <strong>{row.employee}</strong>
          <span>{row.role} · {executionLabels[row.execution]}</span>
        </span>
        <span className="ops-work">
          <strong><span>{taskNumber(row.number)}</span> {row.title}</strong>
          <span>{reportLabel(row.command)} · {row.summary}</span>
        </span>
        <span className="ops-latest">
          <span className="ops-status" data-state={row.state}>{state}</span>
          <ReportTime at={row.stopRequestedAt ?? row.updated} />
        </span>
        <span className="ops-percent">
          {row.progress !== null ? (
            <>
              <progress aria-label="Last reported progress" max={100} value={row.progress} />
              <span>{row.progress}%</span>
            </>
          ) : <span>Unreported</span>}
        </span>
        <ChevronDown size={17} aria-hidden="true" />
      </button>
      {open && (
        <div className="ops-expand" id={detail}>
          <aside>
            <div className="grid gap-1">
              <h3>{row.title}</h3>
              <span>{row.employee} · {row.role}</span>
              <span>{row.department ?? 'No department recorded'} · {executionLabels[row.execution]}</span>
              <span>Task stage · {row.taskStatus}</span>
            </div>
            <div className="op-controls">
              <Button asChild size="sm" variant="outline">
                <Link data-op-task to={base + '/tasks?task=' + encodeURIComponent(row.taskId)}>
                  Open task <ArrowUpRight />
                </Link>
              </Button>
              {employee && (
                <Button asChild size="sm" variant="outline">
                  <Link data-op-desk to={base + '/studio'} state={{ locate: row.employeeId }}>
                    <LocateFixed /> Find desk
                  </Link>
                </Button>
              )}
            </div>
            {row.ended ? (
              <p>Session closed · <ReportTime at={row.ended} /></p>
            ) : (
              <Controls row={row} onUpdated={onUpdated} />
            )}
          </aside>
          <div className="min-w-0">
            <h3>Reports &amp; evidence</h3>
            <WorkReports session={row} initial={initial} linked={linked} />
          </div>
        </div>
      )}
    </li>
  )
}
