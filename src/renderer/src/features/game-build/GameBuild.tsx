import { useSelection } from '@/app/selection'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Pencil } from 'lucide-react'
import { useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import type { Project } from '../../../../shared/projects'
import { categories, type Category, type Feature } from '../../../../shared/game-build'
import { BuildProvider, type BuildSession } from './BuildProvider'
import { Milestones } from './Milestones'
import { HandoffButton } from './Contributions'
import { FileLinks } from './GameFiles'
import { FeatureForm } from './BuildForms'
import { Revisions, RevisionDetail, FeatureHistory } from './Revisions'
import { Overview, Categories, Features } from './BuildViews'
import { buildSummary } from './build-views'
import { FeatureTasks } from '../tasks/FeatureTasks'
import { FeatureProgress, ProgressProvider } from './TaskProgress'
import './build-pages.css'

export function GameBuild({ project }: { project: Project }) {
  return (
    <BuildProvider key={project.id} id={project.id}>
      {(session) => (
        <ProgressProvider build={session.build} refresh={session.refresh}>
          <BuildPages project={project} {...session} />
        </ProgressProvider>
      )}
    </BuildProvider>
  )
}

type Props = BuildSession & { project: Project }

function BuildPages(props: Props) {
  const { project, build } = props
  const [params, navigate] = useSearchParams()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.closest('.game-content')?.scrollTo(0, 0)
  }, [params])
  const tab = params.get('tab') ?? 'overview'
  const revision = build.revisions.find((r) => r.number === Number(params.get('revision')))
  const openRevision = (number: number) =>
    navigate({ ...Object.fromEntries(params), revision: String(number) })
  const selected = params.get('milestone') ?? build.milestones[0]?.id ?? null
  const feature = build.features.find((f) => f.id === params.get('feature'))
  const milestone = build.milestones.find(m => m.id === selected)
  useSelection(feature?.title ?? milestone?.title)
  useEffect(() => {
    const next = new URLSearchParams(params)
    if (!revision) next.delete('revision')
    if (!feature) next.delete('feature')
    if (!milestone && selected) next.delete('milestone')
    if (next.size !== params.size) navigate(next, { replace: true })
  }, [revision, feature, milestone, selected, params, navigate])
  const openFeature = (id: string) => {
    const next = new URLSearchParams(params)
    next.set('feature', id)
    next.delete('revision')
    navigate(next)
  }
  const openMilestone = (id: string | null) => navigate({ tab: 'milestones', milestone: id ?? '' })
  const view = {
    build,
    openFeature,
    openRevision,
    openMilestone,
    category: categories.find((c) => c === params.get('category')),
    show: (tab: string, category?: Category) => {
      if (tab === 'milestones') {
        // Choose the next review once on navigation. Keep the selection stable during approval.
        openMilestone(buildSummary(build).focusId ?? build.milestones[0]?.id ?? null)
      } else {
        navigate(category ? { tab, category } : { tab })
      }
    },
  }
  function back() {
    const next = new URLSearchParams(params)
    next.delete(revision ? 'revision' : 'feature')
    navigate(next)
  }
  return (
    <section className="project-page game-build" data-game-build aria-labelledby="build-heading">
      <div className="build-header">
        <h1 ref={heading} id="build-heading">
          Game Build
        </h1>
        <span>{project.name}</span>
        <HandoffButton build={build} connected={!!project.root} />
      </div>
      <nav className="gb-tabs" aria-label="Game Build views">
        {['overview', 'milestones', 'features', 'timeline', 'categories'].map((t) => (
          <button key={t} data-build-tab={t} aria-pressed={tab === t} onClick={() => view.show(t)}>
            {t}
          </button>
        ))}
      </nav>
      {revision ? (
        <RevisionDetail record={revision} build={build} back={back} openFeature={openFeature} />
      ) : feature ? (
        <FeatureDetails
          key={feature.id}
          {...props}
          feature={feature}
          back={back}
          openMilestone={openMilestone}
          openRevision={openRevision}
        />
      ) : tab === 'overview' ? (
        <Overview {...view} />
      ) : tab === 'features' ? (
        <Features key={view.category ?? ''} {...view} />
      ) : tab === 'categories' ? (
        <Categories {...view} />
      ) : tab === 'timeline' ? (
        <div className="gb-stack">
          <h2>Project timeline</h2>
          <small>Every reported change, newest first · {build.revisions.length} revisions</small>
          <Revisions records={build.revisions} openRevision={openRevision} />
        </div>
      ) : (
        <>
          <Milestones
            {...props}
            selected={selected || null}
            onSelect={openMilestone}
            openFeature={openFeature}
          />
          {!selected && build.revisions.some((r) => !r.milestoneTitle) && (
            <div className="gb-stack">
              <h3>Revisions outside milestones</h3>
              <Revisions
                records={build.revisions.filter((r) => !r.milestoneTitle)}
                openRevision={openRevision}
              />
            </div>
          )}
        </>
      )}
    </section>
  )
}

function FeatureDetails({
  feature,
  back,
  openMilestone,
  openRevision,
  ...props
}: Props & {
  feature: Feature
  back: () => void
  openMilestone: (id: string) => void
  openRevision: (n: number) => void
}) {
  const [editing, setEditing] = useState(false)
  const milestone = props.build.milestones.find((m) => m.id === feature.milestoneId)
  return (
    <div className="gb-stack" data-feature-details>
      <div className="gb-between">
        <Button variant="outline" size="sm" onClick={back}>
          <ArrowLeft /> Back
        </Button>
        <Button
          size="sm"
          data-detail-edit
          disabled={!!milestone?.approvedAt}
          onClick={() => setEditing(true)}
        >
          <Pencil /> Edit feature
        </Button>
      </div>
      <div className="gb-panel gb-stack">
        <div className="gb-between">
          <small className="gb-tag">{milestone?.title ?? 'Independent work'}</small>
          <span data-build-status={feature.status}>{feature.status}</span>
        </div>
        <h2>{feature.title}</h2>
        <small>
          {feature.category} · {feature.kind}
        </small>
        <p className="gb-text">{feature.description || 'No feature brief yet.'}</p>
        <FeatureProgress feature={feature} detail />
        {milestone?.approvedAt && (
          <div className="gb-between">
            <small>
              This milestone is approved. Reopen it to edit features, tasks or file links.
            </small>
            <Button size="sm" variant="outline" onClick={() => openMilestone(milestone.id)}>
              View milestone
            </Button>
          </div>
        )}
      </div>
      <FeatureTasks
        key={feature.id}
        build={props.build}
        feature={feature}
        locked={!!milestone?.approvedAt}
        refresh={props.refresh}
      />
      <FileLinks {...props} feature={feature} />
      <FeatureHistory {...props} feature={feature} openRevision={openRevision} />
      {editing && !milestone?.approvedAt && (
        <FeatureForm
          {...props}
          feature={feature}
          milestoneId={feature.milestoneId}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  )
}
