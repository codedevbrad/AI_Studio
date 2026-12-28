import { ChevronRight, Eye, ListChecks, RefreshCw, TriangleAlert } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { projectURL } from '@/features/projects/common'
import { taskNumber } from '@/features/tasks/TaskDialog'
import { capacityWarnings } from '../../../../shared/task-matching'
import type { Membership } from '../../../../shared/team'
import { StatusBadge } from './StatusBadge'
import { ownerEffort, queueRows, queueSize } from './task-queues'
import type { Queues } from './useEmployeeQueues'

interface Props {
  name: string
  member: Membership
  queues: Queues
  queueFrom: 'studio' | 'team'
}

function QueueGroup({
  role,
  rows,
  projectId,
  employeeId,
  queueFrom,
}: {
  role: 'owner' | 'reviewer'
  rows: ReturnType<typeof queueRows>
  projectId: string
  employeeId: string
  queueFrom: Props['queueFrom']
}) {
  const owned = role === 'owner'
  const Icon = owned ? ListChecks : Eye
  const ready = rows.filter((item) => (owned ? item.canStart : item.canReview)).length
  return (
    <section data-queue-group={role}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4>
          <Icon aria-hidden="true" /> {owned ? 'Assigned' : 'Reviews'} · {rows.length}
        </h4>
        {!!rows.length && (
          <span className="profile-note text-xs">
            {ready} ready to {owned ? 'start' : 'review'}
          </span>
        )}
      </div>
      {!rows.length && (
        <p className="profile-note text-sm">
          {owned ? 'No open assignments.' : 'No reviews assigned.'}
        </p>
      )}
      {rows.map(({ task, unmet }) => (
        <Link
          key={task.id}
          className="group flex items-center gap-3 rounded-lg border border-border bg-background p-3 hover:border-primary focus-visible:outline-2 focus-visible:outline-primary"
          to={projectURL(projectId) + '/tasks?task=' + encodeURIComponent(task.id)}
          state={{ queueEmployee: employeeId, queueFrom }}
          data-queue-task={task.id}
          data-queue-role={role}
        >
          <div className="grid min-w-0 flex-1 gap-1">
            <div className="flex flex-wrap items-center gap-x-2 text-xs">
              <strong className="text-primary">{taskNumber(task.number)}</strong>
              <span>{task.status}</span>
              {task.locked && <strong className="text-amber-200">Approved scope · Locked</strong>}
              {task.hold && <strong className="text-amber-200">{task.hold.kind}</strong>}
              {unmet > 0 && (
                <span className="text-amber-200">
                  {unmet} unmet {unmet === 1 ? 'dependency' : 'dependencies'}
                </span>
              )}
            </div>
            <strong className="font-semibold group-hover:text-primary">{task.title}</strong>
            <div className="profile-note flex flex-wrap gap-x-3 text-xs">
              <span>{task.priority} priority</span>
              {task.dueDate && <time dateTime={task.dueDate}>Due {task.dueDate}</time>}
              {owned ? (
                <span>
                  {task.effortMinutes === null
                    ? 'No estimate'
                    : task.effortMinutes.toLocaleString() + ' min'}
                </span>
              ) : (
                <span>Owner · {task.assignment?.ownerName}</span>
              )}
            </div>
          </div>
          <ChevronRight className="shrink-0 text-muted-foreground" size={16} aria-hidden="true" />
        </Link>
      ))}
    </section>
  )
}

export function ProfileQueue({ name, member, queues, queueFrom }: Props) {
  const { board, error, refresh } = queues
  const { employeeId } = member
  const queue = board?.byEmployee.get(employeeId)
  const warnings = queueSize(queue) ? capacityWarnings(member) : []
  const effort = queue && ownerEffort(queue)
  return (
    <div data-employee-queue={employeeId}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">{name}</h3>
        <Button
          variant="outline"
          size="sm"
          disabled={!board && !error}
          data-refresh-queue
          aria-label="Refresh task queue"
          title="Refresh task queue"
          onClick={refresh}
        >
          <RefreshCw aria-hidden="true" />
        </Button>
      </div>
      <div className="profile-note mt-2 flex flex-wrap items-center gap-2 text-xs">
        {member.status ? (
          <StatusBadge status={member.status} />
        ) : (
          <span>Manual status · Unset</span>
        )}
        <span data-observed>Assignments show planned work. See Activity for reports.</span>
      </div>
      <p className="profile-note mt-3 text-sm">
        Planned work in this game · {member.allocation}% allocated
      </p>
      {effort && queue.owner.length > 0 && (
        <p className="mt-1 text-sm" data-queue-effort>
          {effort.minutes === null
            ? 'No effort estimates'
            : effort.minutes.toLocaleString() + ' min estimated for assigned work'}
          {effort.unknown > 0 && effort.minutes !== null && ' · ' + effort.unknown + ' unestimated'}
        </p>
      )}
      {warnings.length > 0 && (
        <p className="mt-2 flex items-center gap-2 text-xs text-amber-200" data-queue-warning>
          <TriangleAlert className="shrink-0" size={15} aria-hidden="true" />
          {warnings.join(' · ')}
        </p>
      )}
      {error && (
        <p className="mt-4 text-destructive" role="alert">
          {error}
        </p>
      )}
      {!board && !error && (
        <p className="profile-note mt-4" role="status">
          Reading queue…
        </p>
      )}
      {board &&
        (['owner', 'reviewer'] as const).map((role) => (
          <QueueGroup
            key={role}
            role={role}
            rows={queueRows(queue?.[role] ?? [], board.tasks, role)}
            projectId={board.projectId}
            employeeId={employeeId}
            queueFrom={queueFrom}
          />
        ))}
    </div>
  )
}
