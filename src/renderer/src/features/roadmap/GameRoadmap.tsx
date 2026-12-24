import { effectiveBranch, nextSubphase, siblings } from '../../../../shared/phase-groups'
import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  FileText,
  GitBranch,
  Pencil,
  Plus,
  RefreshCw,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { ProjectView } from '../../../../shared/projects'
import type { GamePhase, GamePhaseDraft, RoadmapMode } from '../../../../shared/game-roadmap'
import type { RepositoryInfo } from '../../../../shared/repositories'
import { Banner, Checklist, PhaseList, Progress, type VisualPlan } from './Presentation'
import { PhaseEditor } from './PhaseEditor'
import { blank, fields, useGamePlans } from './useGamePlans'
import './game-roadmap.css'

function asPlan(p: GamePhase): VisualPlan {
  return { ...p, outcome: p.description, dependsOn: p.dependsOn.join(', '), file: p.id + '.md' }
}

function Branch({
  name,
  repo,
  open,
}: {
  name: string
  repo: RepositoryInfo | undefined
  open: () => void
}) {
  if (!name) return <span>No branch assigned</span>
  const ref = repo?.branches.find((b) => b.name === name)
  const state = !repo?.git
    ? 'Git unavailable'
    : !ref
      ? 'Planned'
      : {
          local: 'Local only',
          published: 'Published',
          ahead: 'Ahead ' + ref.ahead,
          behind: 'Behind ' + ref.behind,
          diverged: 'Diverged',
          unavailable: 'Unavailable',
        }[ref.state]
  const link = repo?.origin && repo.trackedBranches.includes(name)
  const content = (
    <>
      <GitBranch />
      {name}
      {link && <ArrowUpRight />}
      <span>{state}</span>
    </>
  )
  return link ? (
    <button type="button" className="road-branch" title="Open branch on GitHub" onClick={open}>
      {content}
    </button>
  ) : (
    <span className="road-branch">{content}</span>
  )
}

function Setup({ busy, init }: { busy: boolean; init: (mode: RoadmapMode) => void }) {
  return (
    <section className="road-detail space-y-4 p-6">
      <h2 className="text-xl font-semibold">Start a game roadmap</h2>
      <p>
        Save your plan as Markdown in this game’s Documentation/Roadmap folder. Start empty, use 12
        suggested Unreal phases or prepare a planning brief to share with Codex.
      </p>
      <div className="phase-actions">
        <Button
          disabled={busy}
          data-init-roadmap="empty"
          variant="outline"
          onClick={() => init('empty')}
        >
          Start empty
        </Button>
        <Button disabled={busy} data-init-roadmap="unreal" onClick={() => init('unreal')}>
          Use Unreal template
        </Button>
        <Button
          disabled={busy}
          data-init-roadmap="codex"
          variant="outline"
          onClick={() => init('codex')}
        >
          Create Codex brief
        </Button>
      </div>
    </section>
  )
}

function GamePlans({ project, identity }: { project: ProjectView; identity: string }) {
  const { phaseId } = useParams()
  const navigate = useNavigate()
  const { data, repository, reading, busy, draft, changeDraft, refresh, write, error, setError } =
    useGamePlans(project.id, identity)
  const [confirm, setConfirm] = useState('')
  const phases = data?.phases ?? []
  const phase =
    phases.find((item) => item.id === phaseId) ??
    phases.find((item) => item.status === 'In progress') ??
    phases.find((item) => !['Archived', 'Complete'].includes(item.status)) ??
    phases[0]
  const branch = phase ? effectiveBranch(phases, phase) : ''
  const level = phase ? siblings(phases, phase) : []
  const index = phase ? level.indexOf(phase) : -1
  const subNumber = phase && nextSubphase(phases, phase.number)
  // Pin the default selection before a status change or reorder can move it.
  const base = '/projects/' + project.id + '/roadmap'
  const selected = phase?.id
  useEffect(() => {
    if (selected && selected !== phaseId && !draft && !busy) {
      void navigate(base + '/' + selected, { replace: true })
    }
  }, [base, selected, phaseId, draft, busy, navigate])
  const revision = data?.revision ?? ''
  const confirmation = revision + phase?.id
  const select = (id = '') => {
    setConfirm('')
    void navigate(base + (id ? '/' + id : ''))
  }
  function edit(item?: GamePhase, number?: string) {
    if (busy) return
    const original = item ? fields(item) : null
    setConfirm('')
    setError('')
    changeDraft({
      id: item?.id ?? null,
      original,
      revision,
      phase: original ?? { ...blank(phases), ...(number ? { number } : {}) },
    })
  }
  async function save() {
    if (!draft) return
    const next = {
      ...draft.phase,
      deliverables: draft.phase.deliverables.map((line) => line.trim()).filter(Boolean),
    }
    const result = await write(
      draft.id
        ? { type: 'save', id: draft.id, phase: next, revision: draft.revision }
        : { type: 'create', phase: next, revision: draft.revision },
    )
    if (result)
      select(draft.id ?? result.phases.find((p) => !phases.some((old) => old.id === p.id))?.id)
  }
  function patch(change: Partial<GamePhaseDraft>) {
    if (phase)
      void write({ type: 'save', id: phase.id, revision, phase: { ...fields(phase), ...change } })
  }
  async function openBranch() {
    if (!phase) return
    try {
      const result = await window.studio.repository(project.id, {
        type: 'branch',
        branch,
      })
      if (!result.ok) setError(result.error)
    } catch {
      setError('Unable to open this branch.')
    }
  }
  return (
    <div className="road-page game-road" data-game-roadmap>
      <div className="road-head">
        <h1>Game roadmap</h1>
        <div className="phase-actions">
          <Button
            variant="outline"
            aria-label="Refresh game roadmap"
            title="Reload files and local Git refs"
            disabled={busy || reading}
            onClick={() => void refresh()}
            className="px-3"
          >
            <RefreshCw className={reading ? 'animate-spin' : ''} />
          </Button>
          {data?.initialized && !draft && (
            <Button data-new-phase disabled={busy} onClick={() => edit()}>
              <Plus />
              New phase
            </Button>
          )}
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p role="status">Reading game roadmap…</p>}
      {data &&
        (draft ? (
          <PhaseEditor
            draft={draft}
            phases={phases}
            revision={revision}
            busy={busy}
            branches={repository?.branches.map((ref) => ref.name) ?? []}
            change={(next) => {
              changeDraft(next)
              setError('')
            }}
            save={() => void save()}
          />
        ) : !data.initialized ? (
          <Setup busy={busy} init={(mode) => void write({ type: 'init', mode })} />
        ) : !phase ? (
          <div className="road-detail space-y-2 p-6">
            <h2 className="text-lg font-semibold">No phases yet</h2>
            <p>Use New phase to add the first milestone for {project.name}.</p>
            <p className="text-muted-foreground">
              Documentation/Roadmap
              {data.brief ? '/Planning.md · Review the planning brief with Codex when ready.' : ''}
            </p>
          </div>
        ) : (
          <>
            <Progress plans={phases.filter((p) => p.status !== 'Archived').map(asPlan)} />
            <div className="road-body" aria-busy={busy}>
              <PhaseList plans={phases.map(asPlan)} selected={phase.id} select={select} />
              <article className="road-detail" aria-labelledby="road-phase-title">
                <Banner plan={asPlan(phase)} />
                <div className="road-meta">
                  <div className="flex flex-wrap items-center gap-2">
                    <Branch name={branch} repo={repository} open={() => void openBranch()} />
                    {branch && !phase.branch && <small>Inherited from parent</small>}
                  </div>
                  <div className="phase-actions">
                    {phase.dependsOn.length ? 'Depends on' : 'No prerequisites'}
                    {phase.dependsOn.map((id) => {
                      const dependency = phases.find((p) => p.id === id)
                      return (
                        <button
                          type="button"
                          className="text-primary hover:underline"
                          key={id}
                          title={dependency?.title}
                          onClick={() => select(id)}
                        >
                          Phase {dependency?.number}
                        </button>
                      )
                    })}
                  </div>
                </div>
                {phase.description && (
                  <p className="mx-6 mt-4 whitespace-pre-wrap">{phase.description}</p>
                )}
                <fieldset className="phase-actions mx-6 mt-4" disabled={busy}>
                  {subNumber && (
                    <Button
                      data-new-subphase
                      size="sm"
                      variant="outline"
                      onClick={() => edit(undefined, subNumber)}
                    >
                      <Plus /> New subphase
                    </Button>
                  )}
                  <Button data-edit-phase size="sm" onClick={() => edit(phase)}>
                    <Pencil />
                    Edit phase
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!index}
                    aria-label="Move phase up"
                    title="Move phase up"
                    onClick={() =>
                      void write({ type: 'move', id: phase.id, revision, direction: -1 })
                    }
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={index === level.length - 1}
                    aria-label="Move phase down"
                    title="Move phase down"
                    onClick={() =>
                      void write({ type: 'move', id: phase.id, revision, direction: 1 })
                    }
                  >
                    <ArrowDown />
                  </Button>
                  {phase.status !== 'Archived' && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        patch({ status: phase.status === 'Complete' ? 'In progress' : 'Complete' })
                      }
                    >
                      {phase.status === 'Complete' ? 'Reopen' : 'Mark complete'}
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      patch({ status: phase.status === 'Archived' ? 'Planned' : 'Archived' })
                    }
                  >
                    {phase.status === 'Archived' ? 'Restore' : 'Archive'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-destructive"
                    onClick={() => setConfirm(confirmation)}
                  >
                    Delete
                  </Button>
                </fieldset>
                {confirm === confirmation && (
                  <div role="alert" className="space-y-3 px-6">
                    <p>
                      Delete {phase.id}.md from this game? This removes the phase and its notes. Git
                      branches stay intact.
                    </p>
                    <div className="phase-actions">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => setConfirm('')}
                      >
                        Cancel
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={async () => {
                          if (
                            await write({ type: 'delete', id: phase.id, revision, confirm: true })
                          )
                            select()
                        }}
                      >
                        Confirm deletion
                      </Button>
                    </div>
                  </div>
                )}
                <Checklist
                  key={phase.id}
                  plan={asPlan(phase)}
                  disabled={busy}
                  toggle={(i) =>
                    patch({
                      checks: phase.checks.map((c, j) => (i === j ? { ...c, done: !c.done } : c)),
                    })
                  }
                />
                {phase.verification && (
                  <div className="mx-6 mb-5">
                    <h3 className="mb-1 font-semibold">Verification</h3>
                    <p className="whitespace-pre-wrap text-muted-foreground">
                      {phase.verification}
                    </p>
                  </div>
                )}
                <footer>
                  <span>
                    <FileText />
                    Documentation/Roadmap/{phase.id}.md
                  </span>
                  {phase.updated && <span>Updated {phase.updated.slice(0, 10)}</span>}
                  {phase.completed && <span>Completed {phase.completed.slice(0, 10)}</span>}
                </footer>
              </article>
            </div>
          </>
        ))}
    </div>
  )
}

export function GameRoadmap({ project }: { project: ProjectView }) {
  const identity = JSON.stringify([project.id, project.root])
  if (!project.root)
    return (
      <div className="road-page" data-game-roadmap>
        <div className="road-head">
          <h1>Game roadmap</h1>
        </div>
        <p>Create a workspace or link an Unreal project to store a roadmap for {project.name}.</p>
      </div>
    )
  return <GamePlans key={identity} identity={identity} project={project} />
}
