import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import type { BuildSnapshot, Feature } from '../../../../shared/game-build'
import { taskProgress } from '../../../../shared/task-progress'
import type { Task } from '../../../../shared/tasks'
import type { BuildSession } from './BuildProvider'
import './task-progress.css'

type Counts = ReturnType<typeof taskProgress>
type Reading = { projectId: string; version: number } & ({ tasks: Task[] } | { error: string })

function indexProgress(build: BuildSnapshot, tasks: Task[]) {
  const features = new Map<string, Counts>()
  const groups = new Map<string | null, string[]>([[null, []]])
  for (const milestone of build.milestones) groups.set(milestone.id, [])
  for (const feature of build.features) {
    features.set(feature.id, taskProgress(tasks, [feature.id]))
    groups.get(feature.milestoneId)?.push(feature.id)
  }
  const milestones = new Map<string | null, Counts>()
  for (const [id, ids] of groups) milestones.set(id, taskProgress(tasks, ids))
  return { tasks, features, milestones }
}

const Progress = createContext<ReturnType<typeof indexProgress> | null>(null)

export function useTaskProgress() {
  return useContext(Progress)
}

export function ProgressProvider({
  build,
  refresh,
  children,
}: Pick<BuildSession, 'build' | 'refresh'> & {
  children: ReactNode
}) {
  const { projectId, version } = build
  const [reading, setReading] = useState<Reading>()
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    const key = { projectId, version }
    void window.studio
      .tasks(projectId, { type: 'read' })
      .then((reply) => {
        if (!active) return
        if (!reply.ok) setReading({ ...key, error: reply.error })
        else if (reply.snapshot.projectId !== projectId || reply.snapshot.version !== version)
          setReading({ ...key, error: 'The game changed. Refresh before reviewing progress.' })
        else setReading({ ...key, tasks: reply.snapshot.tasks })
      })
      .catch(() => {
        if (active) setReading({ ...key, error: 'Could not load task progress.' })
      })
    return () => {
      active = false
    }
  }, [projectId, version, retry])

  // A previous game's counts or an older task snapshot must never unlock a decision.
  const current = reading?.projectId === projectId && reading.version === version ? reading : null
  const progress = useMemo(
    () => (current && 'tasks' in current ? indexProgress(build, current.tasks) : null),
    [build, current],
  )
  return (
    <Progress.Provider value={progress}>
      {!current && (
        <p className="sr-only" role="status">
          Checking required tasks…
        </p>
      )}
      {current && 'error' in current && (
        <div className="gb-between gb-panel" data-progress-error>
          <p role="alert" className="text-sm text-amber-200">
            {current.error}
          </p>
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              setReading(undefined)
              await refresh()
              setRetry((n) => n + 1)
            }}
          >
            Refresh progress
          </Button>
        </div>
      )}
      {children}
    </Progress.Provider>
  )
}

function TaskCount({ counts }: { counts: Counts }) {
  return (
    <span className="build-task-count">
      <span data-required-tasks>
        {counts.completed}/{counts.total} required tasks completed
      </span>
      {counts.cancelled > 0 && <span> · {counts.cancelled} cancelled</span>}
    </span>
  )
}

function Risk({ count }: { count: number }) {
  return (
    count > 0 && (
      <span className="build-task-warning" data-task-risk>
        {count} completed {count === 1 ? 'task has' : 'tasks have'} unmet prerequisites.
      </span>
    )
  )
}

export function FeatureProgress({
  feature,
  detail = false,
}: {
  feature: Feature
  detail?: boolean
}) {
  const counts = useTaskProgress()?.features.get(feature.id)
  if (!counts) return null
  const unfinished = counts.completed < counts.total
  return (
    <span className="feature-task-count" data-feature-task-progress={feature.id}>
      <TaskCount counts={counts} />
      <Risk count={counts.atRisk} />
      {feature.status === 'Done' && unfinished && (
        <span className="build-task-warning" data-progress-blocked>
          Required work is still open.
        </span>
      )}
      {detail && counts.ready && feature.status !== 'Done' && (
        <span>
          {counts.total
            ? 'Review the work before marking this feature Done.'
            : 'Set this feature’s status manually.'}
        </span>
      )}
    </span>
  )
}

export function ProgressSummary({
  features,
  group,
}: {
  features: Feature[]
  group?: string | null
}) {
  const index = useTaskProgress()
  const counts =
    group === undefined
      ? index &&
        taskProgress(
          index.tasks,
          features.map((f) => f.id),
        )
      : index?.milestones.get(group)
  const done = features.filter((f) => f.status === 'Done').length
  return (
    <div
      className="build-progress-summary"
      data-milestone-progress={group === undefined ? undefined : (group ?? 'independent')}
    >
      <div>
        <span data-feature-total>
          {done}/{features.length} features done
        </span>
        {features.length > 0 && (
          <progress aria-label="Features marked Done" value={done} max={features.length} />
        )}
      </div>
      <div>
        {counts ? (
          <>
            <TaskCount counts={counts} />
            {counts.total > 0 && (
              <progress
                aria-label="Required tasks completed"
                value={counts.completed}
                max={counts.total}
              />
            )}
          </>
        ) : (
          <span>Task counts unavailable</span>
        )}
      </div>
      {counts && <Risk count={counts.atRisk} />}
    </div>
  )
}
