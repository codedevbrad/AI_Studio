import { useState } from 'react'
import { ArrowLeft, Pencil } from 'lucide-react'
import { useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import type { Project } from '../../../../shared/projects'
import type { Feature } from '../../../../shared/game-build'
import { BuildProvider, type BuildSession } from './BuildProvider'
import { Milestones } from './Milestones'
import { FeatureForm } from './BuildForms'
import { Revisions, RevisionDetail, FeatureHistory } from './Revisions'
import './build-pages.css'

export function GameBuild({ project }: { project: Project }) {
  return <BuildProvider key={project.id} id={project.id}>
    {session => <BuildPages project={project} {...session} />}
  </BuildProvider>
}

type Props = BuildSession & { project: Project }

function BuildPages(props: Props) {
  const { project, build } = props
  const [params, navigate] = useSearchParams()
  const tab = params.get('tab') ?? 'milestones'
  const revision = build.revisions.find(r => r.number === Number(params.get('revision')))
  const openRevision = (number: number) => navigate({ ...Object.fromEntries(params), revision: String(number) })
  const selected = params.get('milestone') ?? build.milestones[0]?.id ?? null
  const feature = build.features.find(f => f.id === params.get('feature'))
  const openFeature = (id: string) => navigate({ tab, feature: id, milestone: selected ?? '' })
  function back() {
    const next = new URLSearchParams(params)
    next.delete(revision ? 'revision' : 'feature')
    navigate(next)
  }
  return (
    <section className="project-page game-build" data-game-build aria-labelledby="build-heading">
      <div className="build-header">
        <h1 id="build-heading">Game Build</h1>
        <span>{project.name}</span>
      </div>
      <nav className="gb-tabs" aria-label="Game Build views">
        {['milestones', 'timeline'].map(t => <button key={t} data-build-tab={t}
          aria-pressed={tab === t} onClick={() => navigate({tab: t})}>{t}</button>)}
      </nav>
      {revision ? <RevisionDetail record={revision} build={build} back={back} openFeature={openFeature} /> :
       feature ? <FeatureDetails key={feature.id} {...props} feature={feature} back={back} openRevision={openRevision} /> :
       tab === 'timeline' ? <div className="gb-stack">
         <h2>Project timeline</h2>
         <small>Every reported change, newest first · {build.revisions.length} revisions</small>
         <Revisions records={build.revisions} openRevision={openRevision} />
       </div> :
        <Milestones {...props} selected={selected || null}
          onSelect={id => navigate({ milestone: id ?? '' })} openFeature={openFeature} />}
    </section>
  )
}

function FeatureDetails({ feature, back, openRevision, ...props }: Props & {
  feature: Feature; back: () => void; openRevision: (n: number) => void
}) {
  const [editing, setEditing] = useState(false)
  const milestone = props.build.milestones.find(m => m.id === feature.milestoneId)
  return <div className="gb-stack" data-feature-details>
    <div className="gb-between">
      <Button variant="outline" size="sm" onClick={back}><ArrowLeft /> Back</Button>
      <Button size="sm" data-detail-edit onClick={() => setEditing(true)}><Pencil /> Edit feature</Button>
    </div>
    <div className="gb-panel gb-stack">
      <div className="gb-between">
        <small className="gb-tag">{milestone?.title ?? 'Independent work'}</small>
        <span data-build-status={feature.status}>{feature.status}</span>
      </div>
      <h2>{feature.title}</h2>
      <small>{feature.category} · {feature.kind}</small>
      <p className="gb-text">{feature.description || 'Add a brief to explain this feature.'}</p>
    </div>
    <FeatureHistory {...props} feature={feature} openRevision={openRevision} />
    {editing && <FeatureForm {...props} feature={feature} milestoneId={feature.milestoneId}
      onClose={() => setEditing(false)} />}
  </div>
}
