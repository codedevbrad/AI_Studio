import { useEffect, useState } from 'react'
import { ArrowUpRight, Blocks, CircleCheck, RotateCcw } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { featureURL, fileURL } from '@/features/game-build/GameFiles'
import type { WorkDetail, WorkSummary } from '../../../../shared/work-sessions'
import { sessionResult } from './session-result'

const labels: Record<string, string> = {
  start: 'Started',
  progress: 'Progress',
  checklist: 'Checklist',
  evidence: 'Evidence',
  block: 'Blocked',
  submit: 'Submitted for review',
  review: 'Review',
  'changes-requested': 'Changes requested',
  'review-passed': 'Review passed',
  finish: 'Session finished',
  cancel: 'Session cancelled',
  interrupt: 'Interrupted',
  reconcile: 'Reconciled',
  'request-stop': 'Stop requested',
  'acknowledge-stop': 'Stop acknowledged',
  release: 'Session released',
}

function reportLabel(command: string) {
  return Object.hasOwn(labels, command) ? labels[command] : 'Report'
}

export function sessionSummary({ command, summary }: WorkSummary) {
  if (command === 'review-passed' || command === 'changes-requested') return summary
  return reportLabel(command) + ' · ' + summary
}

export function SessionResult({ session, empty }: { session: WorkSummary; empty?: string }) {
  const result = sessionResult(session)
  if (result === null) return empty ? <span>{empty}</span> : null
  if (typeof result === 'number') {
    const label = session.state === 'Finished' ? 'Session completion' : 'Last reported progress'
    return (
      <>
        <progress aria-label={label} max={100} value={result} />
        <span>{result}%</span>
      </>
    )
  }
  if (result === 'No decision') return <span>{result}</span>
  const passed = result === 'Passed'
  const Icon = passed ? CircleCheck : RotateCcw
  return (
    <span className={`inline-flex items-center gap-1.5 font-medium ${passed ? 'text-primary' : 'text-amber-200'}`}>
      <Icon size={14} aria-hidden="true" /> {result}
    </span>
  )
}

export function ReportTime({ at }: { at: string }) {
  const date = new Date(at)
  return (
    <time dateTime={at} title={date.toLocaleString()}>
      {date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
    </time>
  )
}

type Page = WorkDetail & { cursor: number | undefined }
type Props = { session: WorkSummary; linked: boolean; initial?: WorkDetail | undefined }

export function WorkReports({ session, linked, initial }: Props) {
  const { id, projectId, featureId, taskId, lastEventId } = session
  const [range, setRange] = useState<{ eventId: string; before: number }>()
  const before = range?.eventId === lastEventId ? range.before : undefined
  const [page, setPage] = useState<Page | undefined>(() =>
    initial ? { ...initial, events: initial.events.slice().reverse(), cursor: undefined } : undefined,
  )
  const [problem, setProblem] = useState('')
  const pending = !problem && (!page || (before !== undefined && page.cursor !== before))

  useEffect(() => {
    let active = true
    async function read() {
      try {
        const result = initial && before === undefined
          ? { ...initial, ok: true as const, type: 'detail' as const, projectId }
          : await window.studio.workSessions(projectId, {
              type: 'detail', sessionId: id, ...(before !== undefined && { before }),
            })
        if (!active) return
        if (!result.ok || result.type !== 'detail' || result.projectId !== projectId ||
          result.session.id !== id || result.session.projectId !== projectId ||
          result.session.taskId !== taskId || result.session.lastEventId !== lastEventId) {
          setProblem('This session may have changed. Refresh work sessions to see the latest reports.')
          return
        }
        setProblem('')
        setPage(previous => {
          const events = result.events.slice().reverse()
          if (!previous || previous.session.id !== id)
            return { ...result, cursor: before, events }
          if (before !== undefined)
            return previous.cursor === before ? previous :
              { ...result, cursor: before, events: [...previous.events, ...events] }
          // Retain loaded history only if this page overlaps it. A burst of
          // more than one page of reports must not leave an invisible gap.
          const last = events.findIndex(event => event.eventId === previous.session.lastEventId)
          if (last < 0) return { ...result, cursor: before, events }
          const limit = Math.max(events.length, previous.events.length)
          const merged = [...events.slice(0, last), ...previous.events]
          return {
            ...result, cursor: before, older: previous.older || merged.length > limit,
            events: merged.slice(0, limit),
          }
        })
      } catch {
        if (active) setProblem('Could not read this session. Reopen it to try again.')
      }
    }
    void read()
    return () => { active = false }
  }, [projectId, taskId, id, before, lastEventId, initial])

  function files(paths: string[]) {
    return paths.map(path => (
      <code key={path} dir="ltr" data-work-file={path}>
        {linked ? <Link to={fileURL(projectId, path, featureId)}>{path}</Link> : path}
      </code>
    ))
  }

  return (
    <div className="work-reports">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link className="inline-flex min-w-0 items-center gap-1.5" data-work-feature={featureId}
          to={featureURL(projectId, featureId)}>
          <Blocks size={14} aria-hidden="true" />
          {session.feature}
          <ArrowUpRight size={14} aria-hidden="true" />
        </Link>
        <span>Started <ReportTime at={session.started} /></span>
      </div>
      {session.stale && (
        <p className="text-amber-200">No recent update. Check with the employee before assuming work has stopped.</p>
      )}
      {page && (
        <>
          <dl>
            <dt>Skills</dt>
            <dd data-work-skills>
              {page.skills.map(skill => skill.name + ' v' + skill.version).join(' · ') || 'None recorded'}
            </dd>
            {!!page.tools.length && <><dt>Tools requested</dt><dd>{page.tools.join(' · ')}</dd></>}
            {!!page.inputs.length && <><dt>Inputs</dt><dd>{files(page.inputs)}</dd></>}
            {!!page.outputs.length && <><dt>Planned outputs</dt><dd>{files(page.outputs)}</dd></>}
          </dl>
          <ol aria-label="Session reports, newest first">
            {page.events.map(event => (
              <li key={event.eventId} data-work-report={event.eventId}>
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <strong>{reportLabel(event.command)}</strong>
                  {event.progress !== null && <span>{event.progress}%</span>}
                  <ReportTime at={event.at} />
                </div>
                <p className="whitespace-pre-wrap text-foreground">{event.summary}</p>
                {files(event.files)}
              </li>
            ))}
          </ol>
          {!page.events.length && <p>No reports recorded.</p>}
        </>
      )}
      {pending && <p role="status">Loading reports…</p>}
      {problem && <p role="alert">{problem}</p>}
      {page?.older && !!page.events.length && !problem && (
        <Button
          type="button" size="sm" variant="outline" className="justify-self-start"
          data-work-older={id} disabled={pending} onClick={() => setRange({ eventId: lastEventId, before: page.events.at(-1)!.sequence })}
        >
          Show older reports
        </Button>
      )}
    </div>
  )
}
