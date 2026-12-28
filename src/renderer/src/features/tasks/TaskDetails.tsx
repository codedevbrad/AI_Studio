import { RunLinks } from '@/features/operations/RunTimeline'
import { TaskBrief } from './TaskBrief'
import { TaskWorkSessions } from './TaskWorkSessions'
import { CalendarDays, CheckSquare, Clock3, Coins, History, Square } from 'lucide-react'
import { TaskActivity } from '@/features/activity/LinkedActivity'
import { ReviewHistory } from './TaskReviews'
import type { Task, TaskCheck, TaskEvent } from '../../../../shared/tasks'

function Checks({ title, checks }: { title: string; checks: TaskCheck[] }) {
  if (!checks.length) return null
  return (
    <div className="task-check-list">
      <h4>
        {title} · {checks.filter((row) => row.done).length}/{checks.length}
      </h4>
      <ol>
        {checks.map(({ text, done }, i) => {
          const Icon = done ? CheckSquare : Square
          return (
            <li key={i} data-task-checked={done}>
              <Icon aria-hidden="true" size={15} />
              <span className="sr-only">{done ? 'Done' : 'To do'}</span>
              <span>{text}</span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

interface Props {
  game: string
  task: Task
  events: TaskEvent[]
  focused: boolean
  linked: boolean
}

export function TaskDetails({ task, game, events, focused, linked }: Props) {
  return (
    <>
      {task.description && <p className="gb-text">{task.description}</p>}
      {(task.dueDate || task.effortMinutes || task.tokenEstimate) && (
        <ul className="task-estimate-list">
          {task.dueDate && (
            <li>
              <CalendarDays /> Due <time dateTime={task.dueDate}>{task.dueDate}</time>
            </li>
          )}
          {task.effortMinutes && (
            <li>
              <Clock3 /> {task.effortMinutes.toLocaleString()} min estimated
            </li>
          )}
          {task.tokenEstimate && (
            <li>
              <Coins /> {task.tokenEstimate.toLocaleString()} tokens estimated
            </li>
          )}
        </ul>
      )}
      {!!(task.subtasks.length + task.criteria.length) && (
        <div className="task-pair">
          <Checks title="Subtasks" checks={task.subtasks} />
          <Checks title="Acceptance criteria" checks={task.criteria} />
        </div>
      )}
      {task.assignment && <TaskBrief key={task.id} task={task} />}
      <TaskWorkSessions
        key={[game, task.id, task.updatedAt].join('/')}
        game={game}
        taskId={task.id}
        focused={focused}
        linked={linked}
      />
      <RunLinks taskId={task.id} />
      <ReviewHistory task={task} events={events} />
      <TaskActivity taskId={task.id} />
      <details data-task-history={task.id} className="task-history">
        <summary>
          <History size={15} aria-hidden="true" />
          History · {events.length}
        </summary>
        <ol>
          {events.map((event, index) => (
            <li key={index} data-task-event>
              <small>
                {event.actor} ·{' '}
                <time dateTime={event.at}>{new Date(event.at).toLocaleString()}</time>
              </small>
              <strong>{event.message}</strong>
              {event.reason && <p>{event.reason}</p>}
              <small>
                {event.milestoneTitle ?? 'Independent work'} / {event.featureTitle}
              </small>
            </li>
          ))}
        </ol>
      </details>
    </>
  )
}
