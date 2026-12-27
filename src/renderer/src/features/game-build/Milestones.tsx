import { useEffect, useState } from 'react'
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CircleAlert,
  ChevronDown,
  CircleDashed,
  CircleCheck,
  CircleDot,
  ClipboardCheck,
  Flag,
  Gamepad2,
  GitBranch,
  Palette,
  Pencil,
  Plus,
  SquareArrowOutUpRight,
} from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { projectURL } from '@/features/projects/common'
import { overviewLabels } from '../../../../shared/overview'
import type { GameOverview, Project } from '../../../../shared/projects'
import type { BuildChange, BuildSnapshot, Feature, Milestone } from '../../../../shared/game-build'
import { FeatureForm, MilestoneForm, type FormActions } from './BuildForms'
import { MilestoneReview, Suggestions } from './MilestoneReview'
import { milestoneProgress } from './build-views'
import { FeatureProgress, ProgressSummary, useTaskProgress } from './TaskProgress'
import './game-build.css'

type Props = Omit<FormActions, 'onClose'> & {
  project: Project
  build: BuildSnapshot
  openFeature: (id: string) => void
  selected: string | null
  onSelect: (milestoneId: string | null) => void
}

type Editor =
  { type: 'milestone'; milestone: Milestone | null } | { type: 'feature'; feature: Feature | null }

const milestoneStates = {
  checking: { icon: CircleDashed, label: 'Unverified' },
  blocked: { icon: CircleAlert, label: 'Needs work' },
  planned: { icon: CircleDashed, label: 'Planned' },
  active: { icon: CircleDot, label: 'Active' },
  ready: { icon: ClipboardCheck, label: 'Ready' },
  approved: { icon: CircleCheck, label: 'Approved' },
}

export function MilestoneStrip({
  build,
  selectedId,
  onSelect,
}: {
  build: BuildSnapshot
  selectedId: string | null
  onSelect: (id: string) => void
}) {
  const progress = useTaskProgress()
  return (
    <div className="milestone-strip" role="group" aria-label="Milestones">
      {milestoneProgress(build).map(({ milestone, total, done, state: featureState }, index) => {
        const counts = progress?.milestones.get(milestone.id)
        const state =
          featureState !== 'ready' || counts?.ready ? featureState : counts ? 'blocked' : 'checking'
        const active = milestone.id === selectedId
        const { icon: Icon, label } = milestoneStates[state]
        return (
          <button
            key={milestone.id}
            data-milestone={milestone.id}
            data-state={state}
            aria-pressed={active}
            onClick={() => onSelect(milestone.id)}
          >
            <span className="flex items-center justify-between gap-1 text-xs">
              <span className="font-mono font-semibold">M{String(index + 1).padStart(2, '0')}</span>
              <span className="milestone-state">
                <Icon aria-hidden="true" size={13} />
                {label}
              </span>
            </span>
            <b>{milestone.title}</b>
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              <progress
                value={done}
                max={total || 1}
                aria-label={milestone.title + ' features done'}
              />
              <span className="shrink-0">
                {total ? done + '/' + total + ' features' : 'No features'}
              </span>
            </span>
            {counts && counts.total > 0 && (
              <span
                className={
                  counts.atRisk || state === 'blocked'
                    ? 'build-task-warning text-xs'
                    : 'text-xs text-muted-foreground'
                }
              >
                {counts.completed}/{counts.total} tasks completed{counts.atRisk > 0 && ' · At risk'}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

const foundations = {
  art: {
    icon: Palette,
    question: 'What should the world look and feel like?',
    fields: ['artStyle', 'worldType'],
  },
  gameplay: {
    icon: Gamepad2,
    question: 'What will players do, and what keeps them coming back?',
    fields: ['genre', 'perspective', 'multiplayer', 'platform'],
  },
} as const

function ProjectBrief({
  project,
  fields,
}: {
  project: Project
  fields: readonly (keyof GameOverview)[]
}) {
  const facts = fields.filter((key) => project.overview?.[key])
  return (
    <div className="build-brief">
      {facts.length ? (
        <dl>
          {facts.map((key) => (
            <div key={key}>
              <dt>{overviewLabels[key]}</dt>
              <dd>{project.overview?.[key]}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p>No details yet. Add them to the game overview in Project Settings.</p>
      )}
      <Button asChild size="sm" variant="outline">
        <Link to={projectURL(project.id) + '/settings'}>
          Project Settings <SquareArrowOutUpRight aria-hidden="true" />
        </Link>
      </Button>
    </div>
  )
}

export function Milestones({
  project,
  build,
  save,
  openFeature,
  selected,
  onSelect,
  error = null,
}: Props) {
  const [editor, setEditor] = useState<Editor>()
  const [pending, setPending] = useState(false)
  const [previousIds, setPreviousIds] = useState<Set<string>>()
  const milestone = build.milestones.find((m) => m.id === selected)
  const locked = !!milestone?.approvedAt
  const features = build.features.filter((feature) => feature.milestoneId === selected)
  const pinned = features.filter((feature) => feature.foundation)
  const regular = features.filter((feature) => !feature.foundation)
  const independent = build.features.filter((feature) => !feature.milestoneId)
  const editableMilestones = build.milestones.filter((m) => !m.foundation)
  const formActions = { save, error, onClose: () => setEditor(undefined) }

  // Let SQLite assign the ID, then select that record even when titles are identical.
  useEffect(() => {
    if (!previousIds) return
    const created = build.milestones.find((m) => !previousIds.has(m.id))
    if (created) {
      setPreviousIds(undefined)
      onSelect(created.id)
    }
  }, [build.milestones, previousIds, onSelect])

  async function run(change: BuildChange) {
    if (pending) return
    setPending(true)
    try {
      await save(change)
    } finally {
      setPending(false)
    }
  }

  function orderControls(target: 'feature' | 'milestone', item: Feature | Milestone) {
    const group = target === 'milestone' ? editableMilestones : regular
    if (group.length < 2 || item.foundation) return null
    const index = group.findIndex((other) => other.id === item.id)
    return ([-1, 1] as const).map((direction) => {
      const way = direction === -1 ? 'up' : 'down'
      const Icon = direction === -1 ? ArrowUp : ArrowDown
      const title = 'Move ' + item.title + ' ' + way
      const blocked = target === 'milestone' && !!editableMilestones[index + direction]?.approvedAt
      return (
        <Button
          key={way}
          size="sm"
          variant="outline"
          className="px-2"
          title={title}
          aria-label={title}
          data-move-milestone={target === 'milestone' ? way : undefined}
          data-move-feature={target === 'feature' ? way : undefined}
          disabled={pending || locked || blocked || !group[index + direction]}
          onClick={() => void run({ type: 'move', target, id: item.id, direction })}
        >
          <Icon aria-hidden="true" />
        </Button>
      )
    })
  }

  function featureActions(feature: Feature) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          data-edit-feature={feature.id}
          aria-label={'Edit ' + feature.title}
          disabled={pending || locked}
          onClick={() => setEditor({ type: 'feature', feature })}
        >
          <Pencil aria-hidden="true" /> Edit
        </Button>
        {orderControls('feature', feature)}
      </div>
    )
  }

  return (
    <div className="grid min-w-0 gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Milestones</h2>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            data-new-milestone
            onClick={() => setEditor({ type: 'milestone', milestone: null })}
          >
            <Plus aria-hidden="true" /> New milestone
          </Button>
          <Button
            size="sm"
            disabled={pending || locked}
            data-new-feature
            onClick={() => setEditor({ type: 'feature', feature: null })}
          >
            <Plus aria-hidden="true" /> New feature
          </Button>
        </div>
      </div>
      {(build.milestones.length > 1 || !selected) && (
        <MilestoneStrip build={build} selectedId={selected} onSelect={onSelect} />
      )}
      <details className="build-milestone" open key={selected}>
        <summary>
          {milestone ? (
            <Flag aria-hidden="true" size={18} />
          ) : (
            <GitBranch aria-hidden="true" size={18} />
          )}
          <span>{milestone?.title ?? 'Independent work'}</span>
          <small>
            {features.length} {features.length === 1 ? 'feature' : 'features'}
          </small>
          <ChevronDown aria-hidden="true" size={18} />
        </summary>
        {milestone && (
          <div className="build-milestone-actions">
            <p className="whitespace-pre-wrap text-sm text-muted-foreground">
              {milestone.description}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                data-edit-milestone
                disabled={pending || locked}
                onClick={() => setEditor({ type: 'milestone', milestone })}
              >
                <Pencil aria-hidden="true" /> Edit milestone
              </Button>
              {orderControls('milestone', milestone)}
            </div>
          </div>
        )}
        <ProgressSummary features={features} group={selected} />
        {milestone && (
          <MilestoneReview milestone={milestone} features={features} run={run} pending={pending} />
        )}
        {!!pinned.length && (
          <div className="build-cards">
            {pinned.map((feature) => {
              const { icon: Icon, question, fields } = foundations[feature.foundation!]
              return (
                <details
                  className="build-card"
                  key={feature.id}
                  data-foundation={feature.foundation}
                  data-feature-row={feature.id}
                >
                  <summary>
                    <span className="build-cover">
                      <span className="build-category">
                        <Icon size={15} aria-hidden="true" /> {feature.category}
                      </span>
                    </span>
                    <span className="build-card-text">
                      <strong>{feature.title}</strong>
                      <ChevronDown aria-hidden="true" size={18} />
                      <span className="whitespace-pre-wrap">{feature.description || question}</span>
                      <span className="build-feature-status" data-status={feature.status}>
                        {feature.status}
                      </span>
                      <FeatureProgress feature={feature} />
                    </span>
                  </summary>
                  <ProjectBrief project={project} fields={fields} />
                  <div className="flex flex-wrap items-center gap-2 px-5 pb-5">
                    <Button
                      size="sm"
                      data-open-feature={feature.id}
                      aria-label={'Open ' + feature.title}
                      onClick={() => openFeature(feature.id)}
                    >
                      Open feature <ArrowRight aria-hidden="true" />
                    </Button>
                    {featureActions(feature)}
                  </div>
                </details>
              )
            })}
          </div>
        )}
        {!!regular.length && (
          <ul className="build-feature-list panel">
            {regular.map((feature) => (
              <li key={feature.id} data-feature-row={feature.id}>
                <button data-open-feature={feature.id} onClick={() => openFeature(feature.id)}>
                  <span className="grid min-w-0 gap-1">
                    <b className="text-sm font-semibold">{feature.title}</b>
                    <span className="text-xs text-muted-foreground">
                      {feature.kind} · {feature.category}
                    </span>
                    <FeatureProgress feature={feature} />
                  </span>
                  <span className="build-feature-status" data-status={feature.status}>
                    {feature.status}
                  </span>
                </button>
                {featureActions(feature)}
              </li>
            ))}
          </ul>
        )}
        {milestone && (
          <Suggestions
            milestone={milestone}
            features={build.features}
            run={run}
            pending={pending}
          />
        )}
        {!milestone && !features.length && (
          <p className="mt-3 text-sm text-muted-foreground">
            Use New feature to record work outside milestones.
          </p>
        )}
      </details>
      {milestone && (
        <button
          className="build-independent"
          data-milestone="independent"
          onClick={() => onSelect(null)}
        >
          <GitBranch className="text-primary" size={18} aria-hidden="true" />
          <span>Independent work</span>
          <span className="text-xs text-muted-foreground">
            {independent.length} {independent.length === 1 ? 'feature' : 'features'} outside
            milestones
          </span>
          <ArrowRight size={16} aria-hidden="true" className="ml-auto" />
        </button>
      )}
      {editor?.type === 'milestone' && (!editor.milestone || !locked) && (
        <MilestoneForm
          {...formActions}
          milestone={editor.milestone}
          onSaved={() => {
            if (!editor.milestone) setPreviousIds(new Set(build.milestones.map((m) => m.id)))
          }}
        />
      )}
      {editor?.type === 'feature' && !locked && (
        <FeatureForm
          {...formActions}
          build={build}
          feature={editor.feature}
          milestoneId={selected}
          onSaved={onSelect}
        />
      )}
    </div>
  )
}
