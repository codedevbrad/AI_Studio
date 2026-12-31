import { useLayoutEffect, useRef, useState } from 'react'
import { ReviewNote } from './TaskReviews'
import { Button } from '@/components/ui/button'
import type { BuildSnapshot } from '../../../../shared/game-build'
import type { SubmissionLinks, Task, TaskEvent, TaskStatus } from '../../../../shared/tasks'
import { needsReason, transitionError, transitions } from '../../../../shared/task-workflow'
import { laneItems, unchanged, type Move, type TaskItem } from './task-board'

interface Props {
  build: BuildSnapshot
  initial: Move
  items: TaskItem[]
  tasks: Task[]
  history: TaskEvent[]
  pending: boolean
  stale: boolean
  error: string
  close: () => void
  save: (move: Move, reason: string, links: SubmissionLinks) => void
}

export function TaskMoveDialog({
  build,
  initial,
  items,
  tasks,
  history,
  pending,
  stale,
  error,
  close,
  save,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [to, setTo] = useState(initial.to)
  const [beforeId, setBeforeId] = useState(initial.beforeId)
  const [reason, setReason] = useState('')
  const [links, setLinks] = useState<SubmissionLinks>({})
  const { item } = initial
  const { task } = item
  const targets = laneItems(items, to).filter((entry) => entry.task.id !== task.id)
  const changing = to !== task.status
  const required = changing && needsReason(task, to)
  const problem = changing ? transitionError(task, tasks, to, reason) : null
  const move = { item, to, beforeId }
  const disabled = pending || stale || !!problem || unchanged(items, move)
  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  return (
    <dialog
      className="task-dialog panel tasks-move"
      data-tasks-move-dialog
      ref={dialog}
      aria-labelledby="tasks-move-heading"
      onCancel={(event) => {
        event.preventDefault()
        if (!pending) close()
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (!disabled) save(move, reason.trim(), links)
        }}
      >
        <div className="task-heading">
          <small className="gb-tag">
            {item.number} · {task.status}
          </small>
          <h2 id="tasks-move-heading">Move {task.title}</h2>
          {stale && !pending && (
            <p role="alert" data-task-conflict className="text-sm text-amber-200">
              The task board changed. Copy any notes, then cancel and review the latest task before moving it.
            </p>
          )}
        </div>
        <div className="task-scroll">
          <fieldset className="gb-stack min-w-0" disabled={pending}>
            <label>
              Destination
              <select
                id="tasks-move-status"
                value={to}
                onChange={(e) => {
                  setTo(e.target.value as TaskStatus)
                  setBeforeId(null)
                  setReason('')
                  setLinks({})
                }}
              >
                {[task.status, ...transitions(task)].map((stage) => (
                  <option key={stage}>{stage}</option>
                ))}
              </select>
            </label>
            <label>
              Position in full column
              <select
                id="tasks-move-before"
                value={beforeId ?? ''}
                onChange={(e) => setBeforeId(e.target.value || null)}
              >
                {targets.map(({ task: other, number }) => (
                  <option key={other.id} value={other.id}>
                    Before {number} · {other.title}
                  </option>
                ))}
                <option value="">End of column</option>
              </select>
            </label>
            {!changing && task.status === 'Backlog' && (
              <small>To start planning, open the task and add a brief.</small>
            )}
            {!changing && task.status === 'Planning' && (
              <small>To assign work, open the task and choose an owner and reviewer.</small>
            )}
            {changing && to === 'Completed' && (
              <p>Confirm that you approve this task as complete.</p>
            )}
            {changing && (
              <ReviewNote
                build={build}
                id="tasks-move-reason"
                history={history}
                task={task}
                to={to}
                value={reason}
                change={setReason}
                required={required}
                links={links}
                setLinks={setLinks}
              />
            )}
            {problem && (
              <p role="status" className="text-amber-200">
                {problem}
              </p>
            )}
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
          </fieldset>
        </div>
        <div className="task-footer flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={close}>
            Cancel
          </Button>
          <Button type="submit" data-tasks-confirm-move disabled={disabled}>
            {pending
              ? 'Saving…'
              : changing && to === 'Completed'
                ? 'Approve completion'
                : 'Move task'}
          </Button>
        </div>
      </form>
    </dialog>
  )
}
