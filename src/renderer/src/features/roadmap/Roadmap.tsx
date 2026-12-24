import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  BookMarked,
  Check,
  ChevronDown,
  Circle,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  FileText,
  GitBranch,
  ListChecks,
  RefreshCw,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { BranchReport, PhasePlan, RoadmapReply, RoadmapTarget } from '../../../../shared/roadmap'
import { Summit } from './Summit'
import './roadmap.css'

type Filter = 'All' | 'To do' | 'Done'
type OpenLink = (target: RoadmapTarget) => void

function doneCount(plan: PhasePlan) {
  return plan.checks.filter((item) => item.done).length
}

// Keep Markdown inert. The briefs use backticks for file names and commands.
function InlineText({ text }: { text: string }) {
  return text.split(/(`[^`]+`)/g).map((part, i) =>
    i % 2 ? <code key={i}>{part.slice(1, -1)}</code> : part,
  )
}

function Progress({ plans }: { plans: PhasePlan[] }) {
  const finished = plans.filter((phase) => phase.status === 'Complete').length
  const checks = plans.flatMap((phase) => phase.checks)
  const done = checks.filter((item) => item.done).length
  return (
    <section className="road-progress" aria-label="Overall progress">
      <span><strong>{finished} of {plans.length}</strong> phases complete</span>
      <div className="road-meter" aria-hidden="true">
        {plans.map((phase) => <i key={phase.number} data-state={phase.status} />)}
      </div>
      <span><CircleCheck className="text-primary" /><strong>{done}</strong> done</span>
      <span><Circle /><strong>{checks.length - done}</strong> to do</span>
    </section>
  )
}

function PhaseList({ plans, selected, select }: {
  plans: PhasePlan[]
  selected: string
  select: (id: string) => void
}) {
  return (
    <section className="road-index" aria-label="Phases">
      <div className="road-labels"><span>Phases</span><span>Checks</span></div>
      <ol>
        {plans.map((plan) => {
          const Icon = plan.status === 'Complete' ? Check : plan.status === 'Current' ? CircleDashed : Circle
          return (
            <li key={plan.number}>
              <button
                type="button"
                data-phase={plan.number}
                data-state={plan.status}
                aria-pressed={selected === plan.number}
                onClick={() => select(plan.number)}
                title={plan.outcome}
              >
                <span className="road-node"><Icon aria-hidden="true" /></span>
                <span className="sr-only">{plan.status} phase </span>
                <span className="road-number">{plan.number}</span>
                <span>{plan.title}</span>
                <span className="road-count">{doneCount(plan)}/{plan.checks.length}</span>
              </button>
            </li>
          )
        })}
      </ol>
      <label className="road-picker">
        Phase
        <select value={selected} onChange={(event) => select(event.target.value)}>
          {plans.map((p) => (
            <option key={p.number} value={p.number}>
              {p.number} · {p.title} — {p.status} ({doneCount(p)}/{p.checks.length})
            </option>
          ))}
        </select>
      </label>
    </section>
  )
}

function Branch({ plan, git, open }: { plan: PhasePlan; git: BranchReport; open: OpenLink }) {
  const ref = git.branches[plan.branch]
  if (ref?.tracked)
    return (
      <button
        type="button"
        className="road-branch"
        title="Open branch on GitHub"
        onClick={() => open(`phase:${plan.number}`)}
      >
        <GitBranch /> {plan.branch} <ArrowUpRight />
      </button>
    )
  let state = plan.status === 'Planned' ? 'Planned branch' : 'No matching ref'
  if (!git.available) state = 'Git unavailable'
  else if (!git.originMatches) state = ref?.local ? 'Local · origin unavailable' : 'Origin unavailable'
  else if (ref?.local) state = 'Local only'
  return (
    <span className="road-branch">
      <GitBranch /> {plan.branch} <span>{state}</span>
    </span>
  )
}

function Checklist({ plan }: { plan: PhasePlan }) {
  const [filter, setFilter] = useState<Filter>('All')
  const done = doneCount(plan)
  const counts = { All: plan.checks.length, 'To do': plan.checks.length - done, Done: done }
  const items = plan.checks.filter((item) => filter === 'All' || item.done === (filter === 'Done'))
  return (
    <section className="road-checks" aria-label="Exit checklist">
      <div className="road-checks-head">
        <h3><ListChecks />Exit checklist</h3>
        <div role="group" aria-label="Filter checks">
          {(['All', 'To do', 'Done'] as const).map((name) => (
            <button
              type="button"
              key={name}
              aria-pressed={name === filter}
              onClick={() => setFilter(name)}
              data-filter={name}
            >
              {name} <span>{counts[name]}</span>
            </button>
          ))}
        </div>
      </div>
      <ul aria-live="polite">
        {items.map(({ text, done }, index) => (
          <li key={index} data-done={done}>
            {done ? <CircleCheck aria-hidden="true" /> : <Circle aria-hidden="true" />}
            <span>
              <span className="sr-only">{done ? 'Done. ' : 'To do. '}</span>
              <InlineText text={text} />
            </span>
          </li>
        ))}
        {!items.length && <li>{filter === 'Done' ? 'No checks completed yet.' : 'All checks complete.'}</li>}
      </ul>
      <details>
        <summary>
          <span>Deliverables <span className="text-muted-foreground">({plan.deliverables.length})</span></span>
          <ChevronDown />
        </summary>
        <ol>
          {plan.deliverables.map((text, index) => <li key={index}><InlineText text={text} /></li>)}
        </ol>
      </details>
    </section>
  )
}

function PhaseDetails({ plan, git, open }: { plan: PhasePlan; git: BranchReport; open: OpenLink }) {
  return (
    <article className="road-detail" aria-labelledby="road-phase-title">
      <div className="road-banner">
        <Summit />
        <div className="road-eyebrow">
          Phase {plan.number}
          <span data-state={plan.status}>{plan.status}</span>
        </div>
        <h2 id="road-phase-title" aria-live="polite">{plan.title}</h2>
        <p><InlineText text={plan.goal} /></p>
      </div>
      <div className="road-meta">
        <Branch plan={plan} git={git} open={open} />
        <span>{plan.dependsOn === '—' ? 'No prerequisites' : 'Depends on ' + plan.dependsOn}</span>
      </div>
      <Checklist key={plan.number} plan={plan} />
      <footer>
        <span><FileText />docs/roadmap/{plan.file}</span>
        <span>{!git.available ? 'Git unavailable' : git.originMatches
          ? 'Branches from local Git refs' : 'AI Studio origin unavailable'}</span>
      </footer>
    </article>
  )
}

export function Roadmap() {
  const [data, setData] = useState<RoadmapReply>()
  const [selected, setSelected] = useState('')
  const [loading, setLoading] = useState(false)
  const [linkError, setLinkError] = useState('')
  const request = useRef<symbol | null>(null)
  const refresh = useCallback(async () => {
    const id = Symbol()
    request.current = id
    setLoading(true)
    setLinkError('')
    try {
      const result = await window.studio.getRoadmap()
      if (request.current === id) setData(result)
    } catch {
      if (request.current === id)
        setData({ ok: false, error: 'Cannot reach the studio. Retry or restart AI Studio.' })
    } finally {
      if (request.current === id) setLoading(false)
    }
  }, [])
  useEffect(() => {
    void refresh()
    window.addEventListener('focus', refresh)
    return () => {
      request.current = null
      window.removeEventListener('focus', refresh)
    }
  }, [refresh])

  const open = async (target: RoadmapTarget) => {
    setLinkError('')
    try {
      const result = await window.studio.openRoadmapLink(target)
      if (!result.ok) setLinkError(result.error)
    } catch {
      setLinkError('Unable to reach the desktop link handler.')
    }
  }
  const plans = data?.ok ? data.plans : []
  const plan = plans.find((p) => p.number === selected)
    ?? plans.find((p) => p.status === 'Current')
    ?? plans.find((p) => p.status !== 'Complete' || doneCount(p) < p.checks.length)
    ?? plans[0]
  return (
    <div className="road-page">
      <div className="road-head">
        <h1>Development roadmap</h1>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            aria-label="Refresh roadmap"
            title="Reload roadmap files and local Git refs"
            disabled={loading}
            onClick={refresh}
            className="px-3"
          >
            <RefreshCw className={loading ? 'animate-spin' : ''} />
          </Button>
          <Button
            variant="outline"
            aria-label="Open codedevbrad/AI_Studio on GitHub"
            onClick={() => void open('repository')}
          >
            <BookMarked /> codedevbrad/AI_Studio <ArrowUpRight />
          </Button>
        </div>
      </div>
      {linkError && <p role="alert">{linkError}</p>}
      {!data && <p role="status">Reading AI Studio roadmap…</p>}
      {data && !data.ok && (
        <div className="panel flex items-center gap-4 p-5" role="alert">
          <CircleAlert className="shrink-0" />
          <p className="grow">{data.error}</p>
          <Button variant="outline" onClick={refresh} disabled={loading}>Retry</Button>
        </div>
      )}
      {data?.ok && !plan && <p role="status">No phases in the roadmap.</p>}
      {data?.ok && plan && (
        <>
          <Progress plans={plans} />
          <div className="road-body" aria-busy={loading}>
            <PhaseList
              plans={plans}
              selected={plan.number}
              select={(id) => { setSelected(id); setLinkError('') }}
            />
            <PhaseDetails plan={plan} git={data.git} open={open} />
          </div>
        </>
      )}
    </div>
  )
}
