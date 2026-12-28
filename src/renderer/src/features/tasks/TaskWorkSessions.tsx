import { usePreferences } from '@/app/preferences'
import { useEffect, useId, useState } from 'react'
import { Link } from 'react-router'
import { useWorkChange } from '@/features/activity/useWorkChange'
import { Activity, ArrowUpRight, ChevronDown, RefreshCw } from 'lucide-react'
import { projectURL } from '@/features/projects/common'
import { Button } from '@/components/ui/button'
import { executionLabels } from '../../../../shared/execution'
import type { WorkSummary } from '../../../../shared/work-sessions'
import { WorkReports, reportLabel, ReportTime } from './WorkReports'
import './work-sessions.css'

type Scope = { game: string; taskId: string; linked: boolean }
type Page = { offset: number; sessions: WorkSummary[]; next: number | null }

export function TaskWorkSessions({ focused, ...scope }: Scope & { focused: boolean }) {
  // A feature can display many task rows. Only fetch an opened row there.
  const [open, setOpen] = useState(() => focused && usePreferences.getState().expandWork)
  const [refresh, setRefresh] = useState(0)
  useWorkChange(open ? scope.game : undefined, 'sessions', () => setRefresh(n => n + 1))
  return (
    <section className="task-work" data-work-task={scope.taskId} aria-label="Work sessions">
      <div className="flex items-center justify-between gap-2 p-2">
        <h4>
          <button
            type="button"
            className="flex cursor-pointer items-center gap-2 p-1 text-sm"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <Activity className="text-primary" size={16} aria-hidden="true" />
            Work sessions
            <ChevronDown size={14} aria-hidden="true" />
          </button>
        </h4>
        {open && (
          <Button
            type="button" size="sm" variant="outline" data-work-refresh
            aria-label="Refresh work sessions"
            onClick={() => setRefresh(n => n + 1)}
          >
            <RefreshCw aria-hidden="true" /> Refresh
          </Button>
        )}
      </div>
      {open && <SessionList refresh={refresh} {...scope} />}
    </section>
  )
}

function SessionList({ game, taskId, linked, refresh }: Scope & { refresh: number }) {
  const [request, setRequest] = useState({ offset: 0, refresh })
  const offset = request.refresh === refresh ? request.offset : 0
  const [page, setPage] = useState<Page>()
  const [failed, setFailed] = useState(false)
  const pending = !failed && (!page || (offset > 0 && page.offset !== offset))

  useEffect(() => {
    let active = true
    async function read() {
      try {
        const result = await window.studio.workSessions(game, { type: 'list', taskId, offset })
        if (!active) return
        if (!result.ok || result.type !== 'list' || result.projectId !== game ||
          result.sessions.some(s => s.projectId !== game || s.taskId !== taskId)) {
          setFailed(true)
          return
        }
        setFailed(false)
        setPage(previous => {
          // New attempts appear at the front. Keep the older, explicitly opened rows.
          const prior = previous?.sessions ?? []
          const ids = new Set(result.sessions.map(s => s.id))
          const rest = prior.filter(s => !ids.has(s.id))
          const sessions = offset ? [...rest, ...result.sessions] : [...result.sessions, ...rest]
          const exhausted = !offset && previous?.next === null && prior.some(s => ids.has(s.id))
          return {
            offset, sessions,
            next: result.more && !exhausted && result.sessions.length ? sessions.length : null,
          }
        })
      } catch {
        if (active) setFailed(true)
      }
    }
    void read()
    return () => { active = false }
  }, [game, taskId, offset, refresh])

  return (
    <>
      {page && !page.sessions.length && (
        <p className="px-3 pb-3 text-muted-foreground">No work sessions recorded for this task.</p>
      )}
      {page?.sessions.map(session => (
        <Attempt key={session.id} session={session} linked={linked} />
      ))}
      {pending && <p className="p-3" role="status">Loading sessions…</p>}
      {failed && <p className="p-3" role="alert">Could not read sessions. Refresh to try again.</p>}
      {page?.next && !failed && (
        <Button
          type="button" size="sm" variant="outline" className="m-3"
          data-work-more disabled={pending} onClick={() => setRequest({ offset: page.next!, refresh })}
        >
          Show more sessions
        </Button>
      )}
    </>
  )
}

function Attempt({ session, linked }: { session: WorkSummary; linked: boolean }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const { progress, stale, state } = session
  return (
    <div className="border-t">
      <button
        type="button" className="work-attempt" data-work-attempt={session.id}
        aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}
      >
        <span className="grid min-w-0 gap-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <strong className="text-sm text-foreground">{session.employee}</strong>
            <span>{session.role}{session.department && ' · ' + session.department}</span>
            <span className="rounded bg-muted px-1.5 text-xs text-foreground">
              {executionLabels[session.execution]}
            </span>
            <span className="work-state" data-work-state={state} data-stale={stale}>
              {state}{stale && ' · Stale'}
              {session.stopRequestedAt && !session.ended && ' · Stop requested'}
            </span>
          </span>
          <span className="line-clamp-2 text-foreground">
            {reportLabel(session.command)} · {session.summary}
          </span>
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <ReportTime at={session.stopRequestedAt ?? session.updated} />
            {progress !== null && (
              <span className="inline-flex items-center gap-2">
                <progress aria-label="Reported progress" max={100} value={progress} />
                {progress}%
              </span>
            )}
          </span>
        </span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {open && (
        <div id={id}>
          <Link
            className="mx-3 mt-3 inline-flex items-center gap-1 font-medium text-primary hover:underline"
            data-work-session={session.id}
            to={projectURL(session.projectId) + '/operations?session=' + encodeURIComponent(session.id)}
          >
            Open in Operations <ArrowUpRight size={14} aria-hidden="true" />
          </Link>
          <WorkReports session={session} linked={linked} />
        </div>
      )}
    </div>
  )
}
