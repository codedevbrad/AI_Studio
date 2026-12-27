import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import {
  ArrowUpRight,
  ChevronDown,
  LocateFixed,
  MessageSquareText,
  RefreshCw,
  Timer,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { projectURL } from '@/features/projects/common'
import type { LiveReply, LiveRun } from '../../../../shared/live-review'
import './live-reviews.css'

const states = {
  starting: 'Starting',
  running: 'Running',
  stopping: 'Stop requested',
  interrupted: 'Interrupted · status unknown',
  failed: 'Failed',
  cancelled: 'Cancelled',
  completed: 'Review returned',
  'timed-out': 'Timed out',
}
type Control = { type: 'stop' | 'resolve'; id: string }
type Snapshot = Extract<LiveReply, { ok: true }>

function holdsSlot(run: LiveRun) {
  return ['starting', 'running', 'stopping', 'interrupted'].includes(run.state)
}

function useLiveReviews(game: string) {
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [pending, setPending] = useState<Control>()
  const writing = useRef(false)

  useEffect(() => {
    if (pending) return
    let live = true
    let reading = false
    let again = false
    async function read() {
      if (reading) {
        again = true
        return
      }
      reading = true
      do {
        again = false
        const reply = await window.studio.liveReview(game, { type: 'read' }).catch(() => null)
        if (!live || writing.current) return
        if (reply?.ok && reply.projectId === game) {
          setSnapshot(reply)
          setError('')
        } else setError(reply && !reply.ok ? reply.error : 'Could not verify live review status.')
      } while (again && live)
      reading = false
    }
    const unsubscribe = window.studio.onActivityChanged((id) => {
      if (id === game) void read()
    })
    void read()
    return () => {
      live = false
      unsubscribe()
    }
  }, [game, pending, refresh])

  async function control(action: Control) {
    if (writing.current) return
    writing.current = true
    setPending(action)
    setNotice('')
    try {
      const reply = await window.studio.liveReview(game, action)
      if (!reply.ok) setNotice(reply.error)
      else if (reply.projectId === game) setSnapshot(reply)
      else throw Error()
    } catch {
      setNotice('Could not confirm the request. Check the latest status before trying again.')
    } finally {
      writing.current = false
      setPending(undefined)
    }
  }
  function reload() {
    setRefresh((version) => version + 1)
    setNotice('')
  }
  return { snapshot, pending, control, error, notice, reload }
}

function Duration({ run }: { run: LiveRun }) {
  const [now, setNow] = useState(Date.now)
  const active = holdsSlot(run) && run.state !== 'interrupted'
  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [active])
  const elapsed = (active ? now : Date.parse(run.updatedAt)) - Date.parse(run.startedAt)
  const seconds = Math.max(0, Math.floor(elapsed / 1000))
  return (
    <span className="op-time" title="Elapsed time and review limit">
      <Timer size={13} />
      {run.state === 'interrupted' || !Number.isFinite(seconds)
        ? 'Unknown'
        : Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')}
      {' / '}
      {run.minutes} min
      {active && seconds >= 60 * run.minutes && (
        <span className="op-warning">Limit reached · awaiting confirmation</span>
      )}
    </span>
  )
}

interface RowProps {
  run: LiveRun
  open: boolean
  toggle: () => void
  control: (action: Control) => void
  disabled: boolean
}

function LiveRow({ run, open, toggle, control, disabled }: RowProps) {
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    button.current?.focus({ preventScroll: true })
    button.current?.scrollIntoView({ block: 'nearest' })
  }, [open])
  const base = projectURL(run.projectId)
  return (
    <li className="op-row" data-live-run={run.id} data-live-state={run.state}>
      <div className="op-summary">
        <button
          ref={button}
          className="op-toggle"
          type="button"
          data-live-toggle
          aria-expanded={open}
          onClick={toggle}
        >
          <ChevronDown size={15} />
          <span className="op-description">
            <span className="op-controls">
              <span className="op-state">{states[run.state]}</span>
              <span>{run.owner}</span>
              <Duration run={run} />
              <time dateTime={run.updatedAt}>{new Date(run.updatedAt).toLocaleString()}</time>
            </span>
            <strong>{run.title}</strong>
            <span>{run.message}</span>
            {run.state === 'interrupted' && (
              <span className="op-warning">
                The slot stays reserved. Verify in Codex that this review has stopped before
                releasing it.
              </span>
            )}
          </span>
        </button>
        <div className="op-controls op-actions">
          {holdsSlot(run) && (
            <Link data-live-follow to={base + '/studio'} state={{ followEmployee: run.employeeId }}>
              <LocateFixed size={14} /> Follow
            </Link>
          )}
          <Link data-live-task to={base + '/tasks?task=' + encodeURIComponent(run.taskId)}>
            T-{String(run.number).padStart(3, '0')} <ArrowUpRight size={13} />
          </Link>
          {(run.state === 'starting' || run.state === 'running') && (
            <Button
              variant="outline"
              size="sm"
              data-live-stop
              disabled={disabled}
              onClick={() => control({ type: 'stop', id: run.id })}
            >
              Request stop
            </Button>
          )}
          {run.state === 'interrupted' && (
            <Button
              variant="outline"
              size="sm"
              data-live-resolve
              disabled={disabled}
              onClick={() => control({ type: 'resolve', id: run.id })}
            >
              Resolve interruption
            </Button>
          )}
        </div>
      </div>
      {open && (
        <div className="live-detail">
          <dl className="live-scope">
            <div>
              <dt>Reviewer</dt>
              <dd>{run.reviewer}</dd>
            </div>
            <div>
              <dt>Model</dt>
              <dd>{run.model}</dd>
            </div>
            <div>
              <dt>Reasoning</dt>
              <dd>{run.effort}</dd>
            </div>
            <div>
              <dt>Provider events</dt>
              <dd>{run.progress}</dd>
            </div>
          </dl>
          <p>
            Review <code>{run.id}</code>
          </p>
          {run.result ? (
            <>
              <strong>Codex response · advisory only</strong>
              <pre tabIndex={0} aria-label="Codex response" data-live-result>
                {run.result}
              </pre>
              <p>
                Verify these suggestions yourself. Task approval and Unreal playtesting are
                separate.
              </p>
            </>
          ) : (
            <p>
              {run.state === 'stopping' ? 'Awaiting stop confirmation.' : 'No response recorded.'}
            </p>
          )}
        </div>
      )}
    </li>
  )
}

export function LiveReviews({ game }: { game: string }) {
  const [params, setParams] = useSearchParams()
  const focus = params.get('live')
  const [limit, setLimit] = useState(4)
  const { snapshot, pending, control, error, notice, reload } = useLiveReviews(game)
  const runs = snapshot?.runs.filter((run) => run.projectId === game) ?? []
  const visible = runs.filter((run, index) => index < limit || run.id === focus || holdsSlot(run))
  const occupied = runs.some(holdsSlot)
  return (
    <section className="panel live-reviews" data-live-reviews aria-label="Live Codex reviews">
      <div className="live-line justify-between p-4">
        <div>
          <div className="live-line">
            <h2 className="live-line text-lg">
              <MessageSquareText size={18} /> Live Codex reviews
            </h2>
            <span className="live-chip">Text-only trial</span>
          </div>
          <p role="status" className="mt-1 text-xs">
            {error
              ? 'Current status unknown.'
              : !snapshot
                ? 'Loading live reviews…'
                : snapshot.otherActive
                  ? 'Live slot occupied in another game.'
                  : occupied
                    ? 'Live slot reserved for this game.'
                    : 'No active review. Request one from a task’s execution brief.'}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          data-live-refresh
          disabled={!!pending}
          aria-label="Refresh live reviews"
          title="Refresh live reviews"
          onClick={reload}
        >
          <RefreshCw />
        </Button>
      </div>
      {(error || notice) && (
        <p role="alert" data-live-error className="op-alert mx-3 mb-3">
          {error || notice} {error && snapshot && 'Showing the last known state.'}
        </p>
      )}
      {snapshot && focus && !runs.some((run) => run.id === focus) && (
        <p className="op-warning px-4 pb-3" role="status">
          This live review is unavailable in the selected game’s history.
        </p>
      )}
      {!!runs.length && (
        <ul>
          {visible.map((run) => (
            <LiveRow
              key={run.id}
              run={run}
              open={run.id === focus}
              toggle={() => setParams(run.id === focus ? {} : { live: run.id }, { replace: true })}
              disabled={!!pending || !!error}
              control={control}
            />
          ))}
        </ul>
      )}
      {visible.length < runs.length && (
        <Button variant="outline" size="sm" className="m-3" onClick={() => setLimit(limit + 10)}>
          Show older reviews
        </Button>
      )}
    </section>
  )
}
