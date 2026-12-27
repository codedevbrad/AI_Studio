import { useState } from 'react'
import { ArrowLeft, Pencil } from 'lucide-react'
import { useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import type { Project } from '../../../../shared/projects'
import type { Feature } from '../../../../shared/game-build'
import { BuildProvider, type BuildSession } from './BuildProvider'
import { Milestones } from './Milestones'
import { FeatureForm } from './BuildForms'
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
  const selected = params.get('milestone') ?? build.milestones[0]?.id ?? null
  const feature = build.features.find(f => f.id === params.get('feature'))
  const openFeature = (id: string) => navigate({ ...Object.fromEntries(params), feature: id })
  function back() {
    const next = new URLSearchParams(params)
    next.delete('feature')
    navigate(next)
  }
  return (
    <section className="project-page game-build" data-game-build aria-labelledby="build-heading">
      <div className="build-header">
        <h1 id="build-heading">Game Build</h1>
        <span>{project.name}</span>
      </div>
      {feature ? <FeatureDetails key={feature.id} {...props} feature={feature} back={back} /> :
        <Milestones {...props} selected={selected || null}
          onSelect={id => navigate({ milestone: id ?? '' })} openFeature={openFeature} />}
    </section>
  )
}

function FeatureDetails({ feature, back, ...props }: Props & { feature: Feature; back: () => void }) {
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
    {editing && <FeatureForm {...props} feature={feature} milestoneId={feature.milestoneId}
      onClose={() => setEditing(false)} />}
  </div>
}
