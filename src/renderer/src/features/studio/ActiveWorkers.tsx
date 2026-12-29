import { useEffect, useState } from 'react'
import { ArrowUpRight, UserRound } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { useWorkChange } from '@/features/activity/useWorkChange'
import { projectURL } from '@/features/projects/common'
import { taskNumber } from '@/features/tasks/TaskDialog'
import { Portrait } from '@/features/team/Portrait'
import type { TeamSnapshot } from '../../../../shared/team'
import type { WorkSummary } from '../../../../shared/work-sessions'
import { attentionReason, readWorkers, workerSummary } from './active-workers'
import './active-workers.css'

interface Snapshot {
  project: string
  rows: WorkSummary[] | null
  now: number
}

export function useActiveWorkers(project: string | undefined) {
  const [page, setPage] = useState<Snapshot>()
  const [revision, setRevision] = useState(0)
  const refresh = () => setRevision(n => n + 1)
  useWorkChange(project, 'sessions', refresh)
  useEffect(() => {
    if (!project) {
      setPage(undefined)
      return
    }
    let cancelled = false
    function store(rows: WorkSummary[] | null) {
      if (!cancelled && project) setPage({ project, rows, now: Date.now() })
    }
    void readWorkers(project, window.studio.workSessions, () => cancelled)
      .then(store, () => store(null))
    return () => { cancelled = true }
  }, [project, revision])

  const current = page?.project === project ? page : undefined
  const { sessions, active, expires } = workerSummary(current?.rows ?? [], current?.now ?? 0)
  useEffect(() => {
    if (!Number.isFinite(expires)) return
    const timer = window.setTimeout(() => {
      setPage(p => p && { ...p, now: Date.now() })
    }, Math.max(1, expires - Date.now()))
    return () => window.clearTimeout(timer)
  }, [expires])
  return { sessions, active, loading: !!project && !current, error: current?.rows === null, refresh }
}

interface Props {
  work: ReturnType<typeof useActiveWorkers>
  team: TeamSnapshot | undefined
  focus: (id: string) => void
  profile: (id: string) => void
}

function elapsed(at: string, now: number) {
  const seconds = Math.max(0, Math.floor((now - Date.parse(at)) / 1000))
  if (seconds < 10) return 'Just now'
  if (seconds < 60) return seconds + 's ago'
  if (seconds < 3600) return Math.floor(seconds / 60) + 'm ago'
  if (seconds < 86400) return Math.floor(seconds / 3600) + 'h ago'
  return new Date(at).toLocaleDateString()
}

export function ActiveWorkers({ work, team, focus, profile }: Props) {
  const { sessions, active, loading, error, refresh } = work
  const [now, setNow] = useState(Date.now)
  const populated = sessions.length > 0
  useEffect(() => {
    if (!populated) return
    const timer = window.setInterval(() => setNow(Date.now()), 10000)
    return () => window.clearInterval(timer)
  }, [populated])

  const employees = new Map(team?.employees.filter(e => !e.archived).map(e => [e.id, e]))
  const members = new Map(team?.members.map(m => [m.employeeId, m]))

  return (
    <div data-active-workers className="studio-workers">
      {error ? (
        <div role="alert" className="worker-message">
          Could not load workers.
          <Button size="sm" variant="outline" onClick={refresh}>Retry</Button>
        </div>
      ) : !active && (
        <p role="status" className="worker-message">{loading ? 'Loading workers…' : 'No active workers'}</p>
      )}
      {sessions.map((session, index) => {
        const { id, projectId, employeeId, employee, taskId, state, progress, updated } = session
        const person = employees.get(employeeId)
        const member = members.get(employeeId)
        const seated = !!member && member.desk !== null
        const reason = attentionReason(session)
        const base = projectURL(projectId)
        return (
          <article key={id} data-worker-session={id}>
            {index === active && <h3>Needs attention · {sessions.length - active}</h3>}
            <div className="worker-item">
              <button type="button" className="worker-face" data-worker-profile={employeeId}
                disabled={!person || !member} onClick={() => profile(employeeId)}
                aria-label={'Open profile for ' + employee}>
                {person ? <Portrait {...person} /> : <UserRound size={22} />}
              </button>
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                  <button type="button" className="worker-name" disabled={!person || !seated}
                    data-worker-focus={employeeId} onClick={() => focus(employeeId)}
                    aria-label={'Focus desk for ' + employee}>{employee}</button>
                  <span data-worker-state={reason ?? state} data-attention={!!reason}>{reason ?? state}</span>
                </div>
                <p>{session.department ?? 'No department'} · {member?.role && member.role + ' · '}{session.role}{member && !seated && ' · Unseated'}</p>
              </div>
              <div className="worker-detail">
                <Link data-worker-task={taskId} to={base + '/tasks?task=' + encodeURIComponent(taskId)}>
                  <span className="font-mono">{taskNumber(session.number)}</span> · {session.title}
                </Link>
                <Link data-worker-operation={id} to={base + '/operations?session=' + encodeURIComponent(id)}
                  title={session.summary} className="worker-report">
                  <span className="line-clamp-2">{session.summary}</span>
                  <ArrowUpRight size={13} aria-hidden="true" />
                </Link>
                <div className="worker-meta">
                  {progress !== null && (
                    <>
                      <progress aria-label={'Reported progress for ' + employee} value={progress} max={100} />
                      <span>{progress}%</span>
                    </>
                  )}
                  <time dateTime={updated} title={new Date(updated).toLocaleString()}>{elapsed(updated, now)}</time>
                </div>
              </div>
            </div>
          </article>
        )
      })}
    </div>
  )
}
