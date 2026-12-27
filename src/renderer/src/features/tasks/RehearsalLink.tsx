import { ArrowUpRight, FlaskConical } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { useRunTimeline } from '@/features/operations/RunTimeline'
import { projectURL } from '@/features/projects/common'
import type { Task } from '../../../../shared/tasks'

export function RehearsalPicker({
  task,
  selected,
  change,
}: {
  task: Task
  selected: string
  change: (id: string) => void
}) {
  const { projectId } = useParams()
  const timeline = useRunTimeline()
  const runs = timeline?.filter(
    (run) =>
      run.projectId === projectId &&
      run.taskId === task.id &&
      run.source === 'simulation' &&
      run.state === 'delivered' &&
      run.hasDelivery === 1 &&
      run.employeeId === task.assignment?.ownerId &&
      run.reviewerId === task.assignment?.reviewerId,
  )
  if (!selected && !runs?.length)
    return timeline === null ? <small>Rehearsal history is unavailable.</small> : null
  return (
    <label>
      Attach a rehearsal (optional)
      <select
        data-attach-rehearsal
        value={selected}
        onChange={(event) => change(event.target.value)}
      >
        <option value="">No rehearsal</option>
        {selected && !runs?.some((run) => run.id === selected) && (
          <option value={selected}>Unavailable · {selected.slice(0, 8)}</option>
        )}
        {runs?.map((run) => (
          <option key={run.id} value={run.id}>
            {new Date(run.updatedAt).toLocaleString()} · {run.owner} · {run.id.slice(0, 8)}
          </option>
        ))}
      </select>
      <small>Simulation only. Describe the actual work and checks in Delivery evidence.</small>
    </label>
  )
}

export function RehearsalLink({ id }: { id: string }) {
  const { projectId } = useParams()
  if (!projectId) return null
  return (
    <Link
      className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
      data-review-rehearsal={id}
      to={projectURL(projectId) + '/operations?run=' + encodeURIComponent(id)}
    >
      <FlaskConical size={14} />
      Rehearsal {id.slice(0, 8)} · Simulation only
      <ArrowUpRight size={13} />
    </Link>
  )
}
