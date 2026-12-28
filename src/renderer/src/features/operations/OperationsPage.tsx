import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ArrowUpRight, FlaskConical, History, MessageSquareText, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { projectURL } from '@/features/projects/common'
import type { LiveRun } from '../../../../shared/live-review'
import type { RunRecord } from '../../../../shared/runs'
import { RunRow } from './RunRow'
import './operations.css'

type HistoryPage = { reviews: LiveRun[] | null; rehearsals: RunRecord[] | null }

async function rehearsals(game: string, focusId?: string) {
  const reply = await window.studio
    .runs(game, { type: 'read', ...(focusId && { focusId }) })
    .catch(() => null)
  if (!reply?.ok || reply.snapshot.projectId !== game) return null
  return reply.snapshot.runs.filter((run) => run.projectId === game)
}

function HistoryGroup({
  kind, rows, focus, toggle,
}: {
  kind: 'live' | 'run'
  rows: LiveRun[] | RunRecord[] | null
  focus: string | null
  toggle: (id: string) => void
}) {
  const [limit, setLimit] = useState(10)
  const review = kind === 'live'
  const title = review ? 'Codex reviews' : 'Rehearsals'
  const Icon = review ? MessageSquareText : FlaskConical
  if (!rows) return <p className="op-alert" role="alert">Could not load {title.toLowerCase()}.</p>
  if (!rows.length && !focus) return null
  const missing = !!focus && !rows.some((row) => row.id === focus)
  const visible = rows.filter((row, index) => index < limit || row.id === focus)
  return (
    <section
      className="panel"
      data-run-group={kind}
      data-live-reviews={review || undefined}
      aria-label={title}
    >
      <div className="op-controls op-group-head">
        <h2>
          <Icon size={16} /> {title} <span>{rows.length}</span>
        </h2>
        {!review && <span className="op-badge">Simulation history</span>}
      </div>
      {missing && (
        <p className="op-warning px-4 pb-3" role="status">
          This record is unavailable in the selected game.
        </p>
      )}
      <ul>
        {visible.map((run) => (
          <RunRow
            key={run.id}
            run={run}
            open={run.id === focus}
            onToggle={() => toggle(run.id)}
          />
        ))}
      </ul>
      {visible.length < rows.length && (
        <Button className="m-3" size="sm" variant="outline" onClick={() => setLimit(limit + 10)}>
          Show more {title.toLowerCase()}
        </Button>
      )}
    </section>
  )
}

export function OperationsPage({ id }: { id: string }) {
  const [params, setParams] = useSearchParams()
  const focus = params.get('run')
  const live = params.get('live')
  const [page, setPage] = useState<HistoryPage>()
  const [refresh, setRefresh] = useState(0)
  const [older, setOlder] = useState<{ id: string; record: RunRecord | undefined }>()

  useEffect(() => {
    let active = true
    async function read() {
      const [reply, runs] = await Promise.all([
        window.studio.liveReview(id, { type: 'read' }).catch(() => null),
        rehearsals(id),
      ])
      if (!active) return
      const reviews = reply?.ok && reply.projectId === id
        ? reply.runs.filter((run) => run.projectId === id)
        : null
      setPage({ reviews, rehearsals: runs })
    }
    void read()
    return () => { active = false }
  }, [id, refresh])

  // A task submission or previous-attempt link can point beyond the recent page.
  const lookup = focus && page?.rehearsals && !page.rehearsals.some((run) => run.id === focus)
    ? focus : null
  useEffect(() => {
    if (!lookup) return
    let active = true
    void rehearsals(id, lookup).then((runs) => {
      if (active) setOlder({ id: lookup, record: runs?.find((run) => run.id === lookup) })
    })
    return () => { active = false }
  }, [id, lookup])

  const loading = !page || (lookup && lookup !== older?.id)
  const extra = older?.id === lookup ? older?.record : undefined
  const empty = !live && !focus && page?.reviews?.length === 0 && page.rehearsals?.length === 0
  function toggle(key: 'live' | 'run', value: string) {
    setParams(params.get(key) === value ? {} : { [key]: value }, { replace: true })
  }
  return (
    <section className="operations" data-operations>
      <div className="op-controls justify-between">
        <div>
          <h1>Operations</h1>
          <p>Read-only history for this game. Statuses show the last recorded state.</p>
        </div>
        <Button
          data-run-refresh
          size="sm"
          variant="outline"
          disabled={!!loading}
          onClick={() => { setPage(undefined); setOlder(undefined); setRefresh(refresh + 1) }}
        >
          <RefreshCw /> Refresh history
        </Button>
      </div>
      {loading && <p role="status">Loading history…</p>}
      {empty && (
        <div className="panel op-empty" data-history-empty>
          <History size={30} aria-hidden="true" />
          <h2>No previous reviews or rehearsals</h2>
          <p>Open an assigned task to review its brief and copy it into chat.</p>
          <Button asChild size="sm" variant="outline">
            <Link to={projectURL(id) + '/tasks'}>
              Open Tasks <ArrowUpRight />
            </Link>
          </Button>
        </div>
      )}
      {page && !loading && (
        <>
          <HistoryGroup
            kind="live"
            rows={page.reviews}
            focus={live}
            toggle={(value) => toggle('live', value)}
          />
          <HistoryGroup
            kind="run"
            rows={extra && page.rehearsals ? [extra, ...page.rehearsals] : page.rehearsals}
            focus={focus}
            toggle={(value) => toggle('run', value)}
          />
        </>
      )}
    </section>
  )
}
