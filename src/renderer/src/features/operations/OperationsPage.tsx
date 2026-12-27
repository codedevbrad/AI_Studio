import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import {
  ArrowUpRight,
  CircleGauge,
  FlaskConical,
  History,
  ListOrdered,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  StepForward,
  Workflow,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { projectURL } from '@/features/projects/common'
import type { RunRecord } from '../../../../shared/runs'
import { RunReview } from './RunReview'
import { RunRow } from './RunRow'
import { LiveReviews } from './LiveReviews'
import { useRunTimeline } from './RunTimeline'
import { useRuns } from './useRuns'
import './operations.css'

const groups = [
  ['proposed', 'Awaiting approval', ShieldCheck],
  ['active', 'Active', CircleGauge],
  ['queued', 'Queue', ListOrdered],
  ['history', 'Recent history', History],
] as const

function groupOf({ state }: RunRecord) {
  if (state === 'proposed' || state === 'queued') return state
  return ['running', 'waiting', 'stopping', 'interrupted'].includes(state) ? 'active' : 'history'
}

const maxBatch = 16

export function OperationsPage({ id }: { id: string }) {
  const [params, setParams] = useSearchParams()
  const focusId = params.get('run')
  const { snapshot, send, pending, error } = useRuns(id, focusId)
  const [picked, setPicked] = useState<string[]>([])
  const [review, setReview] = useState<RunRecord[]>([])
  const [recentLimit, setRecentLimit] = useState(10)
  const runs = snapshot?.runs ?? []
  const active = runs.filter((run) => groupOf(run) === 'active')
  const live = useRunTimeline()?.some(
    (r) =>
      r.source === 'live' && ['starting', 'running', 'stopping', 'interrupted'].includes(r.state),
  )
  const localSlots = active.length + Number(!!live)
  const occupied = localSlots + (snapshot?.otherActive ?? 0)
  const canAdvance =
    active.some((run) => run.state !== 'interrupted') ||
    (!snapshot?.paused && runs.some((run) => run.state === 'queued'))
  const selected = runs.filter(
    (run) => run.state === 'proposed' && picked.includes(run.id) && !snapshot?.waiting[run.id],
  )
  const disabled = !!pending || !!error

  async function approve() {
    if (await send({ type: 'approve', ids: review.map((run) => run.id) })) {
      setReview([])
      setPicked([])
    }
  }

  return (
    <section className="operations" data-operations>
      <h1>Operations</h1>
      <LiveReviews key={id} game={id} />
      <div className="op-controls justify-between">
        <div>
          <div className="op-controls">
            <h2 className="text-lg">Rehearsal queue</h2>
            <span className="op-badge">
              <FlaskConical size={14} /> Rehearsal only
            </span>
          </div>
          <p>Local simulation. No Codex calls, game edits or task approvals.</p>
        </div>
        <div className="op-controls">
          <Button
            data-run-refresh
            size="sm"
            variant="outline"
            aria-label="Refresh rehearsals"
            title="Refresh rehearsals"
            disabled={!!pending}
            onClick={() => void send({ type: 'read', ...(focusId && { focusId }) })}
          >
            <RefreshCw />
          </Button>
          {snapshot && (
            <>
              <Button
                data-run-pause
                size="sm"
                variant="outline"
                aria-pressed={snapshot.paused}
                disabled={disabled}
                onClick={() => void send({ type: 'pause', paused: !snapshot.paused })}
              >
                {snapshot.paused ? <Play /> : <Pause />}
                {snapshot.paused ? 'Resume dispatch' : 'Pause dispatch'}
              </Button>
              <Button
                data-run-advance
                size="sm"
                disabled={disabled || !canAdvance}
                onClick={() => void send({ type: 'advance' })}
              >
                <StepForward /> Advance one step
              </Button>
            </>
          )}
        </div>
      </div>
      {error && (
        <div className="op-alert" role="alert">
          {error} {snapshot && 'Status may be outdated. Refresh to check the latest state.'}
        </div>
      )}
      {!snapshot && !error && <p role="status">Loading rehearsals…</p>}
      {snapshot && (
        <>
          <div className="op-capacity" data-run-capacity>
            <div className="op-controls">
              <span className="op-slots" aria-hidden="true">
                {Array.from({ length: snapshot.limit }, (_, index) => (
                  <i key={index} data-used={index < occupied} data-local={index < localSlots} />
                ))}
              </span>
              <strong>
                {occupied} / {snapshot.limit} studio slots occupied
              </strong>
              <span>
                {localSlots} here · {snapshot.otherActive} in other games · One per employee
              </span>
            </div>
            <p role="status">
              {snapshot.paused ? (
                <strong className="op-warning">
                  New live reviews and rehearsals paused for this game.{' '}
                </strong>
              ) : (
                'Approved rehearsals start as slots open. '
              )}
              Each step advances this game’s running and waiting simulations and confirms pending
              stops.
            </p>
          </div>
          {focusId && !runs.some((run) => run.id === focusId) && (
            <p className="op-warning" role="status">
              This rehearsal is unavailable in the current game’s recent history.
            </p>
          )}
          {!runs.length && (
            <div className="panel op-empty">
              <Workflow size={30} aria-hidden="true" />
              <h2>No rehearsals yet</h2>
              <p>
                Open an assigned task, review its execution brief and propose a rehearsal. You’ll
                approve the scope here.
              </p>
              <Button asChild size="sm" variant="outline">
                <Link to={projectURL(id) + '/tasks'}>
                  Open Tasks <ArrowUpRight />
                </Link>
              </Button>
            </div>
          )}
          {groups.map(([key, label, Icon]) => {
            const items = runs.filter((run) => groupOf(run) === key)
            if (!items.length) return null
            // The scheduler considers the oldest queued proposal first.
            if (key === 'queued') items.reverse()
            const limit =
              key === 'history'
                ? Math.max(recentLimit, items.findIndex((run) => run.id === focusId) + 1)
                : items.length
            return (
              <section className="panel op-group" data-run-group={key} key={key}>
                <div className="op-controls op-group-head">
                  <h2>
                    <Icon size={16} />
                    {label} <span>{items.length}</span>
                  </h2>
                  {key === 'proposed' && (
                    <div className="op-controls">
                      <span>Select up to {maxBatch}</span>
                      <Button
                        size="sm"
                        variant="outline"
                        data-run-approve-selected
                        disabled={disabled || !selected.length}
                        onClick={() => setReview(selected)}
                      >
                        Review selected ({selected.length})
                      </Button>
                    </div>
                  )}
                </div>
                <ul>
                  {items.slice(0, limit).map((run) => (
                    <RunRow
                      key={run.id}
                      run={run}
                      open={focusId === run.id}
                      checked={selected.includes(run)}
                      full={selected.length >= maxBatch}
                      disabled={disabled}
                      blocked={snapshot.waiting[run.id] ?? ''}
                      onToggle={() =>
                        setParams(focusId === run.id ? {} : { run: run.id }, { replace: true })
                      }
                      onSelect={() =>
                        setPicked(
                          selected.includes(run)
                            ? selected.filter((item) => item !== run).map((item) => item.id)
                            : [...selected.map((item) => item.id), run.id],
                        )
                      }
                      onApprove={() => setReview([run])}
                      onReconcile={() => void send({ type: 'reconcile', id: run.id })}
                      onStop={() =>
                        void send({
                          type: run.state === 'proposed' ? 'decline' : 'cancel',
                          id: run.id,
                        })
                      }
                    />
                  ))}
                </ul>
                {limit < items.length && (
                  <Button
                    className="m-3"
                    size="sm"
                    variant="outline"
                    onClick={() => setRecentLimit(limit + 10)}
                  >
                    Show more history
                  </Button>
                )}
              </section>
            )
          })}
          {!!review.length && (
            <RunReview
              snapshot={snapshot}
              runs={review}
              busy={!!pending}
              error={error}
              onClose={() => setReview([])}
              onApprove={() => void approve()}
            />
          )}
        </>
      )}
    </section>
  )
}
