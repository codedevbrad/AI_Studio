import { useEffect, useState, useRef } from 'react'
import { ListChecks, Pencil, Plus, RefreshCw, UserRoundPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useLibrary } from '@/features/projects/store'
import type { BuildSnapshot, Feature } from '../../../../shared/game-build'
import type { Task, TaskSnapshot } from '../../../../shared/tasks'
import { canAssignTask, canEditTask } from '../../../../shared/task-workflow'
import { WorkflowEditor, WorkflowSummary } from './WorkflowEditor'
import { TaskDetails } from './TaskDetails'
import { ReportingContext } from './ReportingContext'
import { AssignmentEditor, AssignmentSummary } from './AssignmentEditor'
import { TaskEditor } from './TaskEditor'
import { TaskConflict, taskNumber, type SaveTask } from './TaskDialog'
import './tasks.css'

interface Props {
  build: BuildSnapshot
  feature: Feature
  locked: boolean
  refresh: () => Promise<void>
  taskId?: string
  onSaved?: (id: string) => void
  onCloseNew?: () => void
}

type Editor =
  | { type: 'edit'; task: Task | null; version: number }
  | { type: 'assign'; task: Task; version: number }
  | {
      type: 'workflow'
      operation: 'transition' | 'dependencies' | 'hold'
      task: Task
      version: number
    }

export function FeatureTasks({
  build,
  feature,
  locked,
  refresh,
  taskId,
  onSaved,
  onCloseNew,
}: Props) {
  const { projectId, version } = build
  const project = useLibrary((state) =>
    state.activeId === projectId ? state.projects.find((item) => item.id === projectId) : undefined,
  )
  const [snapshot, setSnapshot] = useState<TaskSnapshot>()
  const createOnly = taskId === 'new'
  const submitted = useRef(false)
  const [editor, setEditor] = useState<Editor | undefined>(() =>
    createOnly ? { type: 'edit', task: null, version } : undefined,
  )
  const [problem, setProblem] = useState('')
  const [retry, setRetry] = useState(0)
  const [loading, setLoading] = useState(true)
  const current = snapshot?.projectId === projectId && snapshot.version === version
  const stale = !!editor && (editor.version !== version || locked)

  useEffect(() => {
    if (current) return
    let active = true
    setLoading(!snapshot)
    setProblem('')
    void window.studio
      .tasks(projectId, { type: 'read' })
      .then((reply) => {
        if (!active) return
        if (!reply.ok) setProblem(reply.error)
        else if (reply.snapshot.projectId !== projectId || reply.snapshot.version !== version) {
          setProblem('The game has changed. Refresh to load the current tasks.')
        } else setSnapshot(previous => previous && previous.version > reply.snapshot.version ? previous : reply.snapshot)
        setLoading(false)
      })
      .catch(() => {
        if (!active) return
        setProblem('Could not read the tasks for this game.')
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [projectId, version, current, retry, snapshot])

  async function reload() {
    setLoading(true)
    await refresh()
    setSnapshot(undefined)
    setRetry((n) => n + 1)
  }

  const save: SaveTask = async (change) => {
    // Keep the revision that was visible when the dialog opened.
    if (locked || !current || !editor || editor.version !== version)
      return 'This task may have changed. Cancel and refresh the tasks before editing.'
    const reply = await window.studio.tasks(projectId, { ...change, version: editor.version })
    if (!reply.ok) return reply.error
    if (reply.snapshot.projectId !== projectId) throw new Error('Wrong project')
    await refresh()
    setSnapshot(previous => previous && previous.version > reply.snapshot.version ? previous : reply.snapshot)
    setLoading(false)
    if (change.type === 'save' && !change.id && onSaved) {
      const previous = new Set(snapshot.tasks.map((t) => t.id))
      const added = reply.snapshot.tasks.find(
        (t) => t.featureId === feature.id && !previous.has(t.id),
      )
      if (added) {
        submitted.current = true
        onSaved(added.id)
      }
    }
    return null
  }
  // Keep task rows and open session reports mounted while the next board revision loads.
  const tasks = snapshot?.projectId === projectId
    ? snapshot.tasks.filter(
        (task) => task.featureId === feature.id && (!taskId || task.id === taskId),
      )
    : []
  const close = () => {
    setEditor(undefined)
    if (createOnly && !submitted.current) onCloseNew?.()
  }
  if (createOnly && snapshot)
    return (
      <TaskConflict.Provider value={stale}>
        <TaskEditor feature={feature} task={null} save={save} onClose={close} />
      </TaskConflict.Provider>
    )

  return (
    <section className="gb-panel gb-stack task-panel" data-feature-tasks aria-label="Feature tasks">
      <div className="gb-between">
        <h3 className="flex items-center gap-2">
          <ListChecks size={18} className="text-primary" aria-hidden="true" /> Tasks
          {current && ' · ' + tasks.length}
        </h3>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            aria-label="Refresh tasks"
            title="Refresh tasks"
            data-refresh-tasks
            disabled={loading}
            onClick={() => void reload()}
          >
            <RefreshCw aria-hidden="true" />
          </Button>
          {!taskId && (
            <Button
              size="sm"
              data-new-task
              disabled={locked || !current || loading}
              onClick={() => setEditor({ type: 'edit', task: null, version })}
            >
              <Plus aria-hidden="true" /> New task
            </Button>
          )}
        </div>
      </div>
      {problem && (
        <p className="text-sm text-destructive" role="alert">
          {problem}
        </p>
      )}
      {loading && <small role="status">Reading tasks…</small>}
      {current && !tasks.length && (
        <small>
          {taskId
            ? 'Task unavailable for this feature.'
            : locked
              ? 'No tasks in this approved feature.'
              : 'Start with a title for the backlog or add a brief to plan the work.'}
        </small>
      )}
      {tasks.map((task) => (
        <article className="task-row" key={task.id} data-task-row={task.id}>
          <div className="gb-between">
            <div className="grid min-w-0 gap-1">
              <div className="task-meta">
                <small className="gb-tag">{taskNumber(task.number)}</small>
                <span data-task-status={task.status}>{task.status}</span>
                <span data-task-priority={task.priority}>{task.priority} priority</span>
                <span>{task.category}</span>
              </div>
              <h4>{task.title}</h4>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                data-edit-task={task.id}
                disabled={locked || !current || loading || !canEditTask(task)}
                aria-label={'Edit ' + taskNumber(task.number)}
                onClick={() => setEditor({ type: 'edit', task, version })}
              >
                <Pencil aria-hidden="true" /> Edit
              </Button>
              <Button
                size="sm"
                variant="outline"
                data-assign-task={task.id}
                disabled={locked || !current || loading || !canAssignTask(task) || !task.description.trim()}
                aria-label={(task.assignment ? 'Reassign ' : 'Assign ') + taskNumber(task.number)}
                onClick={() => setEditor({ type: 'assign', task, version })}
              >
                <UserRoundPlus aria-hidden="true" /> {task.assignment ? 'Reassign' : 'Assign'}
              </Button>
            </div>
          </div>
          <WorkflowSummary
            task={task}
            tasks={snapshot!.tasks}
            locked={locked || !current || loading}
            onOpen={(operation) => setEditor({ type: 'workflow', task, operation, version })}
          />
          {task.status === 'Backlog' && !locked && <small>Add a brief to assign this task.</small>}
          {task.assignment && <AssignmentSummary assignment={task.assignment} />}
          <TaskDetails
            task={task}
            game={projectId}
            version={version}
            focused={task.id === taskId}
            linked={!!project?.root && project.status !== 'Disconnected'}
            events={snapshot?.history.filter((e) => e.taskId === task.id) ?? []}
          />
          {project && !loading && <ReportingContext project={project} task={task} />}
        </article>
      ))}
      <TaskConflict.Provider value={stale}>
        {editor?.type === 'workflow' && snapshot && (
          <WorkflowEditor
            task={editor.task}
            tasks={snapshot.tasks}
            features={build.features}
            history={snapshot.history}
            operation={editor.operation}
            save={save}
            onClose={close}
          />
        )}
        {!createOnly && editor?.type === 'edit' && (
          <TaskEditor feature={feature} task={editor.task} save={save} onClose={close} />
        )}
        {editor?.type === 'assign' && snapshot && (
          <AssignmentEditor snapshot={snapshot} task={editor.task} save={save} onClose={close} />
        )}
      </TaskConflict.Provider>
    </section>
  )
}
