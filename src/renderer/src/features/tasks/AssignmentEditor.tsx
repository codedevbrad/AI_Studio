import { useEffect, useState } from 'react'
import { UserRound, UserRoundCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Task, TaskSnapshot } from '../../../../shared/tasks'
import type { TeamSnapshot } from '../../../../shared/team'
import type { SkillSnapshot } from '../../../../shared/skills'
import { TaskDialog, taskNumber, type SaveTask } from './TaskDialog'
import { AssignmentPlan } from './AssignmentPlan'
import './assignment.css'

interface Directory {
  team: TeamSnapshot
  skills: SkillSnapshot
}

export interface AssignmentProps {
  snapshot: TaskSnapshot
  task: Task
  save: SaveTask
  onClose: () => void
}

export function AssignmentSummary({ assignment }: { assignment: NonNullable<Task['assignment']> }) {
  return (
    <div className="task-assignment" data-task-assignment>
      <div className="task-pair">
        <div>
          <small>
            <UserRound size={14} aria-hidden="true" /> Owner · {assignment.departmentName}
          </small>
          <strong>{assignment.ownerName}</strong>
        </div>
        <div>
          <small>
            <UserRoundCheck size={14} aria-hidden="true" /> Reviewer
          </small>
          <strong>{assignment.reviewerName}</strong>
        </div>
      </div>
      {!!assignment.skills.length && (
        <ul className="flex flex-wrap gap-2" aria-label="Assigned skills">
          {assignment.skills.map((skill) => (
            <li key={skill.id}>
              {skill.name} · v{skill.version}
            </li>
          ))}
        </ul>
      )}
      {assignment.instructions && (
        <details>
          <summary>Task instructions</summary>
          <p className="gb-text">{assignment.instructions}</p>
        </details>
      )}
    </div>
  )
}

export function AssignmentEditor(props: AssignmentProps) {
  const {
    snapshot: { projectId },
    task,
    onClose,
  } = props
  const [directory, setDirectory] = useState<Directory>()
  const [problem, setProblem] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    setProblem('')
    void Promise.all([
      window.studio.team(projectId, { type: 'read' }),
      window.studio.skills(projectId, { type: 'read' }),
    ])
      .then(([roster, library]) => {
        if (!active) return
        if (!roster.ok) setProblem(roster.error)
        else if (!library.ok) setProblem(library.error)
        else setDirectory({ team: roster.team, skills: library.snapshot })
      })
      .catch(() => {
        if (active) setProblem('Unable to load this game’s team and skills.')
      })
    return () => {
      active = false
    }
  }, [projectId, retry])
  if (directory) return <AssignmentPlan {...props} {...directory} />
  return (
    <TaskDialog
      assignment
      title="Task assignment"
      context={taskNumber(task.number)}
      submit="Assign task"
      disabled
      onSubmit={async () => null}
      onClose={onClose}
    >
      {problem ? (
        <div className="gb-between">
          <p role="alert">{problem}</p>
          <Button type="button" variant="outline" onClick={() => setRetry((n) => n + 1)}>
            Retry
          </Button>
        </div>
      ) : (
        <p role="status">Reading employees and skills…</p>
      )}
    </TaskDialog>
  )
}
