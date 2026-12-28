import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import type { TaskChange } from '../../../../shared/tasks'

export const TaskConflict = createContext(false)

export type SaveTask = (change: TaskChange) => Promise<string | null>

interface DialogProps {
  title: string
  context: string
  submit: string
  disabled: boolean
  children: ReactNode
  onSubmit: () => Promise<string | null>
  onClose: () => void
  workflow?: boolean
  assignment?: boolean
}

export function TaskDialog({
  title,
  context,
  submit,
  disabled,
  children,
  onSubmit,
  onClose,
  workflow = false,
  assignment = false,
}: DialogProps) {
  const stale = useContext(TaskConflict)
  const dialog = useRef<HTMLDialogElement>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    element.querySelector<HTMLElement>('[data-initial-focus]')?.focus()
    return () => element.close()
  }, [])

  async function submitForm() {
    if (pending || stale || disabled) return
    setPending(true)
    setError('')
    try {
      const problem = await onSubmit()
      if (problem) setError(problem)
      else onClose()
    } catch {
      setError('Could not confirm this change. Cancel and refresh the tasks before trying again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      className="panel task-dialog"
      data-task-editor={(!assignment && !workflow) || undefined}
      data-workflow-editor={workflow || undefined}
      data-assignment-editor={assignment || undefined}
      aria-labelledby="task-heading"
      onCancel={(event) => {
        event.preventDefault()
        if (!pending) onClose()
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void submitForm()
        }}
      >
        <div className="task-heading">
          <small className="gb-tag">{context}</small>
          <h2 id="task-heading">{title}</h2>
          {stale && !pending && (
            <p data-task-conflict role="alert" className="text-sm text-amber-200">
              The task board changed. Copy your draft, then cancel and reopen the task to review the new version.
            </p>
          )}
        </div>
        <div className="task-scroll">
          <fieldset disabled={pending} className="gb-stack min-w-0">
            {children}
          </fieldset>
        </div>
        <div className="task-footer">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={pending || stale || disabled}
              data-save-task={(!assignment && !workflow) || undefined}
              data-save-workflow={workflow || undefined}
              data-save-assignment={assignment || undefined}
            >
              {pending ? 'Saving…' : submit}
            </Button>
          </div>
        </div>
      </form>
    </dialog>
  )
}

export function taskNumber(number: number) {
  return 'T-' + String(number).padStart(3, '0')
}
