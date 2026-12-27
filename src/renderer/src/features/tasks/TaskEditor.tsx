import { useState } from 'react'
import { categories, type Feature } from '../../../../shared/game-build'
import { priorities, type Priority, type Task, type TaskCheck } from '../../../../shared/tasks'
import { Checklist } from './Checklist'
import { TaskDialog, taskNumber, type SaveTask } from './TaskDialog'

export function TaskEditor({
  feature,
  task,
  save,
  onClose,
}: {
  feature: Feature
  task: Task | null
  save: SaveTask
  onClose: () => void
}) {
  const [title, setTitle] = useState(task?.title ?? '')
  const [description, setDescription] = useState(task?.description ?? '')
  const [priority, setPriority] = useState<Priority>(task?.priority ?? 'Medium')
  const [category, setCategory] = useState(task?.category ?? feature.category)
  const [due, setDue] = useState(task?.dueDate ?? '')
  const [effort, setEffort] = useState(task?.effortMinutes?.toString() ?? '')
  const [tokens, setTokens] = useState(task?.tokenEstimate?.toString() ?? '')
  const [subtasks, setSubtasks] = useState<TaskCheck[]>(task?.subtasks ?? [])
  const [criteria, setCriteria] = useState<TaskCheck[]>(task?.criteria ?? [])
  const [reason, setReason] = useState('')
  const assigned = !!task?.assignment
  const blank = [...subtasks, ...criteria].some((row) => !row.text.trim())
  const trim = (row: TaskCheck) => ({ ...row, text: row.text.trim() })
  return (
    <TaskDialog
      title={task ? 'Edit ' + taskNumber(task.number) : 'New task'}
      context={feature.title}
      submit={task ? 'Save changes' : 'Create task'}
      disabled={!title.trim() || blank || (assigned && !description.trim())}
      onClose={onClose}
      onSubmit={() =>
        save({
          type: 'save',
          id: task?.id ?? null,
          featureId: feature.id,
          reason: reason.trim(),
          value: {
            title: title.trim(),
            description: description.trim(),
            priority,
            category,
            dueDate: due || null,
            effortMinutes: effort ? Number(effort) : null,
            tokenEstimate: tokens ? Number(tokens) : null,
            subtasks: subtasks.map(trim),
            criteria: criteria.map(trim),
          },
        })
      }
    >
      <label>
        Title
        <input
          id="task-title"
          data-initial-focus
          type="text"
          value={title}
          required
          maxLength={120}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label>
        Brief{!assigned && ' (optional)'}
        <textarea
          id="task-brief"
          rows={3}
          required={assigned}
          maxLength={4000}
          value={description}
          placeholder="Explain the goal and how to approach it."
          onChange={(e) => setDescription(e.target.value)}
        />
        <small>
          {assigned
            ? 'Assigned tasks need a brief.'
            : 'Leave blank for Backlog. A brief moves the task to Planning.'}
        </small>
      </label>
      <div className="task-pair">
        <label>
          Priority
          <select
            id="task-priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value as Priority)}
          >
            {priorities.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </label>
        <label>
          Category
          <select
            id="task-category"
            value={category}
            onChange={(e) => setCategory(e.target.value as Feature['category'])}
          >
            {categories.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </label>
      </div>
      <section className="grid min-w-0 gap-2" aria-label="Optional planning">
        <div className="task-estimates">
          <label>
            Due date
            <input
              type="date"
              id="task-due"
              value={due}
              min="0001-01-01"
              max="9999-12-31"
              onChange={(e) => setDue(e.target.value)}
            />
          </label>
          <label>
            Effort (minutes)
            <input
              type="number"
              id="task-effort"
              value={effort}
              min={1}
              max={600000}
              step={1}
              onChange={(e) => setEffort(e.target.value)}
            />
          </label>
          <label>
            Token estimate
            <input
              type="number"
              id="task-tokens"
              value={tokens}
              min={1}
              max={1000000000}
              step={1}
              onChange={(e) => setTokens(e.target.value)}
            />
          </label>
        </div>
        <small>Leave the date and estimates blank if unknown.</small>
      </section>
      <Checklist name="subtasks" checks={subtasks} onChange={setSubtasks} />
      <Checklist name="criteria" checks={criteria} onChange={setCriteria} />
      {(subtasks.length > 0 || criteria.length > 0) && (
        <small>
          {blank
            ? 'Fill in or remove empty rows before saving.'
            : 'Checking an item records progress. It does not complete or approve this task.'}
        </small>
      )}
      <label>
        {task ? 'Reason for change (optional)' : 'Reason for adding this task (optional)'}
        <input
          type="text"
          id="task-reason"
          value={reason}
          maxLength={500}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
    </TaskDialog>
  )
}
