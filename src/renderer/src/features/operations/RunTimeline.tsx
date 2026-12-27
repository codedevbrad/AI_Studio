import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { ArrowUpRight, FlaskConical } from 'lucide-react'
import { Link } from 'react-router'
import { projectURL } from '@/features/projects/common'
import type { RunSummary } from '../../../../shared/runs'
import './timeline.css'

type Timeline = RunSummary[] | null | undefined
const TimelineContext = createContext<Timeline>(undefined)
export function useRunTimeline() {
  return useContext(TimelineContext)
}

// One bounded, read-only projection for the selected game. Never fetch a brief
// or invoke scheduling while reacting to unrelated file notifications.
export function RunTimelineProvider({ game, children }: { game: string; children: ReactNode }) {
  const [runs, setRuns] = useState<Timeline>()
  useEffect(() => {
    let live = true
    let pending = false
    let dirty = false
    async function refresh() {
      if (pending) {
        dirty = true
        return
      }
      pending = true
      do {
        dirty = false
        const result = await window.studio.runTimeline(game).catch(() => null)
        if (live && !dirty) setRuns(result?.ok && result.projectId === game ? result.runs : null)
      } while (live && dirty)
      pending = false
    }
    const stop = window.studio.onActivityChanged((id) => {
      if (game === id) void refresh()
    })
    void refresh()
    return () => {
      live = false
      stop()
    }
  }, [game])
  return <TimelineContext.Provider value={runs}>{children}</TimelineContext.Provider>
}

const states = {
  starting: 'Connecting',
  completed: 'Response ready',
  proposed: 'Awaiting approval',
  queued: 'Queued',
  running: 'Running',
  waiting: 'Waiting',
  stopping: 'Stop pending',
  interrupted: 'State unknown',
  cancelled: 'Cancelled',
  'timed-out': 'Timed out',
  failed: 'Failed',
  delivered: 'Finished',
  declined: 'Declined',
}
function status(run: RunSummary, now: number) {
  if (
    (run.state === 'running' || run.state === 'waiting') &&
    run.startedAt &&
    now >= Date.parse(run.startedAt) + run.minutes * 60000
  )
    return 'Limit reached · check status'
  return states[run.state]
}
type Filter = { employeeId?: string; taskId?: string; feed?: boolean; frozen?: boolean }
export function RunLinks({ employeeId, taskId, feed, frozen }: Filter) {
  const runs = useRunTimeline()
  const [held, setHeld] = useState<Timeline>(runs)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!frozen) setHeld(runs)
  }, [runs, frozen])
  const list = frozen ? held : runs
  const matches = list?.filter(
    (r) =>
      (!employeeId || r.employeeId === employeeId || r.reviewerId === employeeId) &&
      (!taskId || r.taskId === taskId),
  )
  const shown = feed ? matches?.slice(0, 2) : matches
  const ticking = shown?.some((r) => r.state === 'running' || r.state === 'waiting')
  useEffect(() => {
    if (!ticking || frozen) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [ticking, frozen])
  if (!employeeId && !shown?.length) return null
  return (
    <section
      data-run-links={feed ? 'feed' : employeeId ? 'employee' : 'task'}
      className="run-links"
      aria-label="Recent runs"
    >
      <h4>
        <FlaskConical size={14} /> {feed ? 'Runs' : 'Recent runs'}
      </h4>
      {employeeId && (
        <p>
          {list === null
            ? 'History unavailable. Reopen the project to retry.'
            : !list
              ? 'Loading runs…'
              : !shown?.length
                ? 'No recent runs for this employee.'
                : 'Codex reviews and rehearsals · owner and reviewer assignments'}
        </p>
      )}
      {shown?.map((run) => (
        <Link
          key={run.id}
          data-linked-run={run.id}
          to={
            projectURL(run.projectId) +
            (run.source === 'live' ? '/operations?live=' : '/operations?run=') +
            encodeURIComponent(run.id)
          }
        >
          <span>
            <strong>
              #{run.number} · {run.title}
            </strong>
            <small>
              {run.source === 'live' ? 'Codex' : 'Rehearsal'} ·{' '}
              {employeeId ? (run.employeeId === employeeId ? 'Owner' : 'Reviewer') : run.owner} ·{' '}
              {status(run, now)}
            </small>
          </span>
          <ArrowUpRight size={15} />
        </Link>
      ))}
    </section>
  )
}
