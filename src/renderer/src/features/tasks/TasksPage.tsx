import { useSelection } from '@/app/selection'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  Columns3,
  LayoutDashboard,
  List,
  ListChecks,
  Plus,
  RefreshCw,
  ClipboardList,
  ClipboardCheck,
} from 'lucide-react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { projectURL } from '@/features/projects/common'
import { BuildProvider, type BuildSession } from '@/features/game-build/BuildProvider'
import { lockedFeature } from '@/features/game-build/build-views'
import type { Project } from '../../../../shared/projects'
import { reviewItems, TaskReviews } from './TaskReviews'
import { TaskPlanDialog } from './TaskPlanDialog'
import type { SubmissionLinks, TaskFields, TaskSnapshot } from '../../../../shared/tasks'
import { needsReason, transitionError, transitions } from '../../../../shared/task-workflow'
import { FeatureTasks } from './FeatureTasks'
import { Filters } from './TaskFilters'
import { TaskBoard } from './TaskBoard'
import { TasksOverview } from './TasksOverview'
import { TaskMoveDialog } from './TaskMoveDialog'
import { emptyFilters, filteredTasks, taskItems, unchanged, type Move, type TaskItem } from './task-board'
import '../game-build/build-pages.css'
import './task-board.css'

const views = [
  ['overview', 'Overview', LayoutDashboard],
  ['board', 'Board', Columns3],
  ['list', 'List', List],
  ['reviews', 'Reviews', ClipboardCheck],
] as const

export function TasksPage({ project }: { project: Project }) {
  return (
    <BuildProvider key={project.id} id={project.id}>
      {(session) => <Workspace project={project} {...session} />}
    </BuildProvider>
  )
}

function Workspace({ project, build, refresh }: BuildSession & { project: Project }) {
  const { projectId, version } = build
  const [params, setParams] = useSearchParams()
  const taskId = params.get('task')
  const [plan, setPlan] = useState<BuildSession['build']>()
  const view = views.find(([key]) => key === params.get('tab'))?.[0] ?? 'overview'
  const setView = (tab: typeof view) => setParams(tab === 'overview' ? {} : { tab })
  const [filters, setFilters] = useState(emptyFilters)
  const [snapshot, setSnapshot] = useState<TaskSnapshot>()
  const [readError, setReadError] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [dialog, setDialog] = useState<{
    move: Move
    items: TaskItem[]
    snapshot: TaskSnapshot
  }>()
  const [pending, setPending] = useState(false)
  const [retry, setRetry] = useState(0)
  const [loading, setLoading] = useState(true)
  const page = useRef<HTMLElement>(null)
  const focus = useRef<string | null>(null)
  const current = snapshot?.projectId === projectId && snapshot.version === version
  const selected = snapshot?.tasks.find(task => task.id === taskId)
  useSelection(selected?.title)
  useEffect(() => {
    if (current && taskId && taskId !== 'new' && !selected) setParams({ tab: 'list' }, { replace: true })
  }, [current, taskId, selected, setParams])
  const items = useMemo(() => taskItems(build, snapshot?.tasks ?? []), [build, snapshot])
  const scoped = view === 'reviews' && snapshot ? reviewItems(items, snapshot.history) : items
  const visible = filteredTasks(scoped, filters)
  const disabled = !current || pending || loading
  const canCreate = build.features.some((feature) => !lockedFeature(build, feature))

  useEffect(() => {
    if (current) return
    let active = true
    setLoading(!snapshot)
    setReadError('')
    void window.studio
      .tasks(projectId, { type: 'read' })
      .then((reply) => {
        if (!active) return
        if (!reply.ok) setReadError(reply.error)
        else if (reply.snapshot.projectId !== projectId || reply.snapshot.version !== version)
          setReadError('The game changed. Refresh to load its current tasks.')
        else setSnapshot(previous => previous && previous.version > reply.snapshot.version ? previous : reply.snapshot)
        setLoading(false)
      })
      .catch(() => {
        if (!active) return
        setReadError('Could not load the tasks for this game.')
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [current, projectId, version, retry, snapshot])

  useEffect(() => {
    page.current?.closest('.game-content')?.scrollTo(0, 0)
  }, [taskId])

  useEffect(() => {
    if (taskId || !focus.current || disabled) return
    const button = page.current?.querySelector<HTMLElement>(
      '[data-open-task="' + CSS.escape(focus.current) + '"]',
    )
    button?.focus({ preventScroll: true })
    button?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    focus.current = null
  }, [taskId, disabled])

  function open(id: string) {
    setNotice('')
    setError('')
    focus.current = id
    setParams(view === 'overview' ? { task: id } : { tab: view, task: id })
  }

  async function reload() {
    setLoading(true)
    setNotice('')
    setError('')
    await refresh()
    setSnapshot(undefined)
    setRetry((n) => n + 1)
  }

  async function acceptPlan(featureId: string, entries: TaskFields[]) {
    if (!plan || disabled || version !== plan.version)
      return 'Refresh the project before accepting a plan.'
    const result = await window.studio.tasks(projectId, {
      type: 'plan',
      featureId,
      entries,
      version: plan.version,
    })
    if (!result.ok) return result.error
    if (result.snapshot.projectId !== projectId) throw new Error('Wrong project')
    setSnapshot(result.snapshot)
    await refresh()
    setFilters({ ...emptyFilters, feature: featureId })
    setView('list')
    setNotice(
      'Added ' +
        entries.length +
        (entries.length === 1 ? ' task' : ' tasks') +
        ' to ' +
        build.features.find((f) => f.id === featureId)?.title +
        '.',
    )
    return null
  }

  async function commit(move: Move, reason: string, links: SubmissionLinks = {}) {
    if (disabled || move.item.locked || !snapshot || (dialog && dialog.snapshot.version !== version)) return
    setError('')
    setNotice('')
    const { task, number } = move.item
    const changed = move.to !== task.status
    const problem = changed && transitionError(task, snapshot.tasks, move.to, reason)
    if (problem) return setError(problem)
    if (unchanged(items, move)) return
    setPending(true)
    try {
      const reply = await window.studio.tasks(projectId, {
        type: 'move',
        id: task.id,
        to: move.to,
        beforeId: move.beforeId,
        ...links,
        reason: changed ? reason : '',
        version,
      })
      if (!reply.ok) return setError(reply.error)
      if (reply.snapshot.projectId !== projectId) throw new Error('Wrong project')
      await refresh()
      focus.current = task.id
      setSnapshot(previous => previous && previous.version > reply.snapshot.version ? previous : reply.snapshot)
      setLoading(false)
      setDialog(undefined)
      setNotice(number + (changed ? ' moved to ' : ' reordered in ') + move.to + '.')
    } catch {
      setError('Could not confirm the move. Refresh the tasks before retrying.')
    } finally {
      setPending(false)
    }
  }

  function move(change: Move, confirm: boolean) {
    if (disabled || change.item.locked || !snapshot) return
    setNotice('')
    setError('')
    const {
      item: { task },
      to,
    } = change
    if (
      confirm ||
      (transitions(task).includes(to) && (needsReason(task, to) || to === 'Completed'))
    ) {
      setDialog({ move: change, items, snapshot })
    } else void commit(change, '')
  }

  return (
    <section
      ref={page}
      className="project-page tasks-page"
      data-tasks-page
      aria-labelledby="tasks-title"
    >
      <div className="gb-between">
        <div className="tasks-heading">
          <h1 id="tasks-title">Tasks</h1>
          <span>{project.name}</span>
        </div>
        {!taskId && (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={pending || loading}
              data-tasks-refresh
              title="Refresh tasks"
              aria-label="Refresh tasks"
              onClick={() => void reload()}
            >
              <RefreshCw aria-hidden="true" />
            </Button>
            <Button
              size="sm"
              variant="outline"
              data-tasks-plan
              disabled={disabled || !canCreate}
              onClick={() => {
                setNotice('')
                setError('')
                setPlan(build)
              }}
            >
              <ClipboardList aria-hidden="true" /> Codex plan
            </Button>
            <Button
              size="sm"
              data-tasks-new
              disabled={disabled || !canCreate}
              onClick={() => open('new')}
            >
              <Plus aria-hidden="true" /> New task
            </Button>
          </div>
        )}
      </div>
      {plan && (
        <TaskPlanDialog
          build={build}
          initialFeatureId={filters.feature}
          onClose={() => setPlan(undefined)}
          onAccept={acceptPlan}
        />
      )}
      {readError && (
        <div className="gb-between">
          <p className="text-destructive" role="alert">
            {readError}
          </p>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void reload()}
            disabled={pending || loading}
          >
            Try again
          </Button>
        </div>
      )}
      {loading && !snapshot && (
        <p role="status" className="text-muted-foreground">
          Reading tasks…
        </p>
      )}
      {taskId ? (
        <TaskPageDetail
          id={taskId}
          key={taskId}
          build={build}
          refresh={refresh}
          featureId={
            taskId === 'new'
              ? filters.feature
              : snapshot?.tasks.find((task) => task.id === taskId)?.featureId
          }
          ready={current}
        />
      ) : (
        snapshot && (
          <>
            <nav className="gb-tabs" aria-label="Task views">
              {views.map(([key, label, Icon]) => (
                <button
                  key={key}
                  data-tasks-view={key}
                  aria-pressed={view === key}
                  onClick={() => {
                    setView(key)
                    setError('')
                    setNotice('')
                  }}
                >
                  <Icon aria-hidden="true" size={16} /> {label}
                </button>
              ))}
            </nav>
            {!!items.length && (
              <Filters
                filters={filters}
                onChange={setFilters}
                build={build}
                items={scoped}
                shown={visible.length}
              />
            )}
            {!canCreate && (
              <p className="text-sm text-muted-foreground">
                Create an editable feature or reopen its milestone in Game Build to add tasks.
              </p>
            )}
            {!dialog && (error || notice) && (
              <p role={error ? 'alert' : 'status'} className="tasks-feedback" data-tasks-feedback>
                {error || notice}
              </p>
            )}
            {!visible.length && !(view === 'reviews' && !scoped.length) ? (
              <div className="panel tasks-blank" data-tasks-empty>
                <ListChecks aria-hidden="true" size={30} />
                <h2>{items.length ? 'No matching tasks' : 'No tasks yet'}</h2>
                {items.length ? (
                  <p>Change the search or clear your filters to see more tasks.</p>
                ) : (
                  <p>
                    Each task starts with a feature from Game Build, including independent work.
                  </p>
                )}
                {!canCreate && (
                  <Link to={projectURL(projectId) + '/game-build?tab=milestones'}>
                    Open Game Build <ArrowUpRight size={14} />
                  </Link>
                )}
              </div>
            ) : view === 'reviews' ? (
              <TaskReviews items={visible} history={snapshot.history} open={open} />
            ) : view === 'overview' ? (
              <TasksOverview
                items={visible}
                open={open}
                list={(status) => {
                  setFilters({ ...filters, status })
                  setView('list')
                }}
              />
            ) : (
              <TaskBoard
                board={view === 'board'}
                visible={visible}
                items={items}
                open={open}
                pending={disabled}
                move={move}
              />
            )}
            {dialog && (
              <TaskMoveDialog
                build={build}
                initial={dialog.move}
                items={dialog.items}
                tasks={dialog.snapshot.tasks}
                history={dialog.snapshot.history}
                error={error}
                pending={pending}
                stale={dialog.snapshot.version !== version}
                save={(change, reason, links) => void commit(change, reason, links)}
                close={() => {
                  setDialog(undefined)
                  setError('')
                }}
              />
            )}
          </>
        )
      )}
    </section>
  )
}

function TaskPageDetail({
  id,
  featureId,
  build,
  refresh,
  ready,
}: Pick<BuildSession, 'build' | 'refresh'> & {
  id: string
  featureId: string | undefined
  ready: boolean
}) {
  const [choice, setChoice] = useState(featureId ?? '')
  const [creating, setCreating] = useState(false)
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const { state } = useLocation()
  const origin = state?.queueFrom
  const employee = state?.queueEmployee
  const creatingNew = id === 'new'
  const feature = build.features.find((f) => f.id === (creatingNew ? choice : featureId))
  const locked = !!feature && lockedFeature(build, feature)
  const milestone = build.milestones.find((m) => m.id === feature?.milestoneId)
  const base = projectURL(build.projectId)
  return (
    <div className="gb-stack">
      <div className="gb-between">
        {(origin === 'studio' || origin === 'team') && typeof employee === 'string' && employee ? (
          <Button
            size="sm"
            variant="outline"
            data-return-employee
            onClick={() =>
              navigate(base + '/' + origin, { state: { queueEmployee: employee }, replace: true })
            }
          >
            <ArrowLeft aria-hidden="true" /> Back to employee
          </Button>
        ) : (
          <Button size="sm" variant="outline" data-tasks-back onClick={() => setParams(params.has('tab') ? { tab: params.get('tab')! } : {})}>
            <ArrowLeft aria-hidden="true" /> Back to tasks
          </Button>
        )}
        {feature && !creatingNew && (
          <Link
            className="tasks-feature-link"
            to={
              base + '/game-build?' + new URLSearchParams({ tab: 'features', feature: feature.id })
            }
          >
            {milestone?.title ?? 'Independent work'} / {feature.title}{' '}
            <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        )}
      </div>
      {creatingNew && (
        <div className="gb-panel gb-stack tasks-picker">
          <h2>New task</h2>
          <label>
            Game Build feature
            <select
              className="gb-select"
              id="tasks-feature-picker"
              value={choice}
              onChange={(e) => setChoice(e.target.value)}
            >
              <option value="">Choose a feature</option>
              {build.features.map((f) => {
                const approved = lockedFeature(build, f)
                const group = build.milestones.find((m) => m.id === f.milestoneId)
                return (
                  <option key={f.id} value={f.id} disabled={approved}>
                    {group?.title ?? 'Independent work'} / {f.title}
                    {approved && ' · Approved'}
                  </option>
                )
              })}
            </select>
          </label>
          <Button
            className="justify-self-start"
            data-tasks-continue
            disabled={!feature || locked || !ready || creating}
            onClick={() => setCreating(true)}
          >
            Continue
          </Button>
        </div>
      )}
      {!creatingNew && !feature && ready && (
        <p role="alert">This task is unavailable in the selected game.</p>
      )}
      {locked && (
        <p className="gb-text">Reopen the approved milestone in Game Build to change this task.</p>
      )}
      {feature && (!creatingNew || creating) && (
        <FeatureTasks
          key={feature.id}
          build={build}
          refresh={refresh}
          feature={feature}
          locked={locked}
          taskId={id}
          onSaved={(savedId) => {
            if (creatingNew) setParams({ task: savedId }, { replace: true })
          }}
          onCloseNew={() => setCreating(false)}
        />
      )}
    </div>
  )
}
