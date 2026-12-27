import { useRef, useState, type DragEvent } from 'react'
import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  LockKeyhole,
  UserRound,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { taskStatuses, type TaskStatus } from '../../../../shared/tasks'
import { afterItem, laneItems, type Move, type TaskItem } from './task-board'

interface Props {
  items: TaskItem[]
  visible: TaskItem[]
  pending: boolean
  open: (id: string) => void
  move: (change: Move, confirm: boolean) => void
  board: boolean
}

function Flags({ item }: { item: TaskItem }) {
  const { task, locked, unmet } = item
  return (
    <span className="tasks-flags">
      <span data-level={task.priority}>{task.priority}</span>
      {task.hold && (
        <span className="tasks-risk" title={task.hold.reason}>
          {task.hold.kind}
        </span>
      )}
      {!!unmet && <span className="tasks-risk">{unmet} unmet</span>}
      {locked && (
        <span title="Reopen the approved milestone to move this task">
          <LockKeyhole size={12} aria-hidden="true" /> Locked
        </span>
      )}
    </span>
  )
}

function TaskLink({ item, open, board }: { item: TaskItem; open: Props['open']; board: boolean }) {
  const { task, number, feature, milestone } = item
  const owner = task.assignment?.ownerName
  return (
    <button className="tasks-link" data-open-task={task.id} onClick={() => open(task.id)}>
      <span className="tasks-card-lead">
        <span className="tasks-number">{number}</span>
        <Flags item={item} />
        {board && !item.locked && <GripVertical size={15} className="ml-auto" aria-hidden="true" />}
      </span>
      <span className="tasks-subject">
        <strong>{task.title}</strong>
        <span title={milestone + ' / ' + feature.title}>{feature.title}</span>
      </span>
      {!board && (
        <span className="tasks-label" data-stage={task.status}>
          {task.status}
        </span>
      )}
      <span className="tasks-owner">
        <span>
          <UserRound size={14} aria-hidden="true" />
          {owner ?? 'No owner'}
        </span>
        {task.dueDate && (
          <time dateTime={task.dueDate} title="Due date">
            {task.dueDate}
          </time>
        )}
      </span>
    </button>
  )
}

function MoveButtons({
  item,
  items,
  column,
  index,
  pending,
  move,
}: Pick<Props, 'items' | 'pending' | 'move'> & {
  item: TaskItem
  column: TaskItem[]
  index: number
}) {
  const { task, locked, number } = item
  const previous = column[index - 1]
  const next = column[index + 1]
  const disabled = locked || pending
  return (
    <div className="tasks-move-buttons" aria-label={'Move ' + number} role="group">
      <button
        data-tasks-up={task.id}
        aria-label={'Move ' + number + ' up'}
        title="Move up"
        disabled={disabled || !previous}
        onClick={() =>
          previous && move({ item, to: task.status, beforeId: previous.task.id }, false)
        }
      >
        <ArrowUp aria-hidden="true" size={15} />
      </button>
      <button
        data-tasks-down={task.id}
        aria-label={'Move ' + number + ' down'}
        title="Move down"
        disabled={disabled || !next}
        onClick={() =>
          next && move({ item, to: task.status, beforeId: afterItem(items, next) }, false)
        }
      >
        <ArrowDown aria-hidden="true" size={15} />
      </button>
      <button
        data-task-move={task.id}
        aria-label={'Move ' + number}
        disabled={disabled}
        onClick={() => move({ item, to: task.status, beforeId: afterItem(items, item) }, true)}
      >
        <ArrowRightLeft aria-hidden="true" size={14} /> Move
      </button>
    </div>
  )
}

export function TaskBoard({ items, visible, pending, open, move, board }: Props) {
  const scroll = useRef<HTMLDivElement>(null)
  const dragging = useRef<TaskItem | null>(null)
  const [target, setTarget] = useState<Pick<Move, 'beforeId' | 'to'> | null>(null)

  function dropTarget(event: DragEvent<HTMLElement>, to: TaskStatus) {
    const card =
      event.target instanceof Element ? event.target.closest<HTMLElement>('[data-task-card]') : null
    const hovered = card && visible.find(({ task }) => task.id === card.dataset.taskCard)
    if (!card || !hovered) return { to, beforeId: null }
    const bounds = card.getBoundingClientRect()
    const after = event.clientY >= bounds.top + bounds.height / 2
    return { to, beforeId: after ? afterItem(items, hovered) : hovered.task.id }
  }

  function clear() {
    dragging.current = null
    setTarget(null)
  }

  function lane(status: TaskStatus) {
    const column = laneItems(visible, status)
    if (!column.length && !board) return null
    return (
      <section
        className={board ? 'tasks-lane' : 'tasks-group'}
        key={status}
        data-task-lane={status}
        data-stage={status}
        data-target={target?.to === status}
        onDragOver={(event) => {
          if (!dragging.current || pending || !board) return
          event.preventDefault()
          event.dataTransfer.dropEffect = 'move'
          const next = dropTarget(event, status)
          if (target?.to !== next.to || target.beforeId !== next.beforeId) setTarget(next)
        }}
        onDrop={(event) => {
          event.preventDefault()
          const item = dragging.current
          clear()
          if (item && board && !pending) move({ item, ...dropTarget(event, status) }, false)
        }}
      >
        <h3>
          <span>{status}</span>
          <span>{column.length}</span>
        </h3>
        {column.map((item, index) => {
          const { task } = item
          const disabled = item.locked || pending
          return (
            <article
              key={task.id}
              data-task-card={board ? task.id : undefined}
              data-task-list-row={board ? undefined : task.id}
              data-insert={target?.beforeId === task.id}
              draggable={board && !disabled}
              onDragStart={(event) => {
                if (!board || disabled) return event.preventDefault()
                dragging.current = item
                event.dataTransfer.effectAllowed = 'move'
                event.dataTransfer.setData('application/x-studio-task', task.id)
              }}
              onDragEnd={clear}
            >
              <TaskLink item={item} open={open} board={board} />
              <MoveButtons
                item={item}
                column={column}
                index={index}
                items={items}
                pending={pending}
                move={move}
              />
            </article>
          )
        })}
        {board && (
          <div className="tasks-drop-end" data-insert={target?.to === status && !target.beforeId}>
            {target?.to === status && !target.beforeId
              ? 'Drop at end'
              : !column.length && 'No tasks'}
          </div>
        )}
      </section>
    )
  }

  if (!board)
    return (
      <div className="tasks-list panel" data-tasks-list>
        {taskStatuses.map(lane)}
      </div>
    )
  return (
    <div className="tasks-board" data-tasks-board>
      <div className="gb-between">
        <p>Drag cards or use Move to change status and order.</p>
        <div className="flex gap-1">
          <Button
            size="sm"
            variant="outline"
            aria-label="Scroll board left"
            onClick={() => scroll.current?.scrollBy({ left: -266 })}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            aria-label="Scroll board right"
            onClick={() => scroll.current?.scrollBy({ left: 266 })}
          >
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      </div>
      <div
        ref={scroll}
        role="region"
        aria-label="Task columns"
        tabIndex={0}
        className="tasks-columns"
      >
        {taskStatuses.map(lane)}
      </div>
    </div>
  )
}
