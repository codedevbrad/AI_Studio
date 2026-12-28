import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { ArrowUpRight, History } from 'lucide-react'
import { Link } from 'react-router'
import { projectURL } from '@/features/projects/common'
import type { RunSummary } from '../../../../shared/runs'
import { stateLabel, taskLabel } from './RunReview'
import './timeline.css'

type Timeline = RunSummary[] | null | undefined
const TimelineContext = createContext<Timeline>(undefined)

// Historical attempts never change with new activity. Load once per selected game.
export function RunTimelineProvider({ game, children }: { game: string; children: ReactNode }) {
  const [runs, setRuns] = useState<Timeline>()
  useEffect(() => {
    let active = true
    async function load() {
      const result = await window.studio.runTimeline(game).catch(() => null)
      if (active) {
        setRuns(result?.ok && result.projectId === game
          ? result.runs.filter((row) => row.projectId === game)
          : null)
      }
    }
    void load()
    return () => { active = false }
  }, [game])
  return <TimelineContext.Provider value={runs}>{children}</TimelineContext.Provider>
}

type Filter = { employeeId?: string; taskId?: string }
export function RunLinks({ employeeId, taskId }: Filter) {
  const history = useContext(TimelineContext)
  const matches = history?.filter((row) => employeeId
    ? row.employeeId === employeeId || row.reviewerId === employeeId
    : row.taskId === taskId)
  if (!employeeId && !matches?.length) return null
  return (
    <section
      data-run-links={employeeId ? 'employee' : 'task'}
      className="run-links"
      aria-label="Operations history"
    >
      <h4><History size={14} /> Operations history</h4>
      {employeeId && !matches?.length && (
        <p>{history === null
          ? 'History unavailable. Reopen the project to retry.'
          : history ? 'No recorded attempts for this employee.' : 'Loading history…'}</p>
      )}
      {matches?.map((run) => (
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
            <strong>{taskLabel(run)} · {run.title}</strong>
            <small>
              {run.source === 'live' ? 'Codex' : 'Rehearsal'} ·{' '}
              {employeeId ? (run.employeeId === employeeId ? 'Owner' : 'Reviewer') : run.owner} ·{' '}
              {stateLabel[run.state]}
            </small>
          </span>
          <ArrowUpRight size={15} />
        </Link>
      ))}
    </section>
  )
}
