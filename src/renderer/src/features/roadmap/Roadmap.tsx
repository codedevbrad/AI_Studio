import { useSelection } from '@/app/selection'
import { useSearchParams } from 'react-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowUpRight, BookMarked, CircleAlert, FileText, GitBranch, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type {
  BranchReport,
  PhasePlan,
  RoadmapReply,
  RoadmapTarget,
} from '../../../../shared/roadmap'
import { Banner, Checklist, Progress, PhaseList, doneCount } from './Presentation'

type OpenLink = (target: RoadmapTarget) => void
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
  else if (!git.originMatches)
    state = ref?.local ? 'Local · origin unavailable' : 'Origin unavailable'
  else if (ref?.local) state = 'Local only'
  return (
    <span className="road-branch">
      <GitBranch /> {plan.branch} <span>{state}</span>
    </span>
  )
}

function PhaseDetails({ plan, git, open }: { plan: PhasePlan; git: BranchReport; open: OpenLink }) {
  return (
    <article className="road-detail" aria-labelledby="road-phase-title">
      <Banner plan={plan} />
      <div className="road-meta">
        <Branch plan={plan} git={git} open={open} />
        <span>{plan.dependsOn === '—' ? 'No prerequisites' : 'Depends on ' + plan.dependsOn}</span>
      </div>
      <Checklist key={plan.number} plan={plan} />
      <footer>
        <span>
          <FileText />
          docs/roadmap/{plan.file}
        </span>
        <span>
          {!git.available
            ? 'Git unavailable'
            : git.originMatches
              ? 'Branches from local Git refs'
              : 'AI Studio origin unavailable'}
        </span>
      </footer>
    </article>
  )
}

export function Roadmap() {
  const [data, setData] = useState<RoadmapReply>()
  const [params, setParams] = useSearchParams()
  const selected = params.get('phase')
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
  const plan =
    plans.find((p) => p.number === selected) ??
    plans.find((p) => p.status === 'Current') ??
    plans.find((p) => p.status !== 'Complete' || doneCount(p) < p.checks.length) ??
    plans[0]
  useSelection(selected && plan ? 'Phase ' + plan.number : undefined)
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
          <Button variant="outline" onClick={refresh} disabled={loading}>
            Retry
          </Button>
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
              select={(id) => {
                setParams({ phase: id })
                setLinkError('')
              }}
            />
            <PhaseDetails plan={plan} git={data.git} open={open} />
          </div>
        </>
      )}
    </div>
  )
}
