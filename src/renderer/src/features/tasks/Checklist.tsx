import { useLayoutEffect, useRef } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { TaskCheck } from '../../../../shared/tasks'

type ListName = 'subtasks' | 'criteria'

export function Checklist({
  name,
  checks,
  onChange,
}: {
  name: ListName
  checks: TaskCheck[]
  onChange: (checks: TaskCheck[]) => void
}) {
  const singular = name === 'subtasks' ? 'subtask' : 'criterion'
  const title = name === 'subtasks' ? 'Subtasks' : 'Acceptance criteria'
  const prefix = 'task-' + name + '-'
  const focus = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (!focus.current) return
    document.getElementById(focus.current)?.focus()
    focus.current = null
  }, [checks])

  function add() {
    focus.current = prefix + checks.length
    onChange([...checks, { text: '', done: false }])
  }
  function update(index: number, changes: Partial<TaskCheck>) {
    onChange(checks.map((item, i) => (i === index ? { ...item, ...changes } : item)))
  }
  function remove(index: number) {
    const next = checks.filter((_, i) => i !== index)
    focus.current = prefix + (next.length ? Math.min(index, next.length - 1) : 'add')
    onChange(next)
  }
  function move(index: number, direction: -1 | 1) {
    const next = checks.slice()
    const target = index + direction
    const item = next[index]
    if (!item || !next[target]) return
    next.splice(index, 1)
    next.splice(target, 0, item)
    focus.current = prefix + target
    onChange(next)
  }

  return (
    <section className="task-checks" aria-label={title}>
      <div className="gb-between">
        <h3>
          {title} <small>· {checks.length}/50</small>
        </h3>
        <Button
          type="button"
          size="sm"
          variant="outline"
          data-add-check={name}
          id={prefix + 'add'}
          disabled={checks.length >= 50}
          onClick={add}
        >
          <Plus aria-hidden="true" /> Add {singular}
        </Button>
      </div>
      {checks.map((check, index) => {
        const id = prefix + index
        const label = singular + ' ' + (index + 1)
        return (
          <div key={index} className="task-check-row" data-check-row={name + '-' + index}>
            <input
              id={id + '-done'}
              type="checkbox"
              aria-label={'Mark ' + label + ' done'}
              checked={check.done}
              onChange={(e) => update(index, { done: e.target.checked })}
            />
            <input
              id={id}
              type="text"
              required
              maxLength={240}
              value={check.text}
              aria-label={label}
              placeholder={name === 'subtasks' ? 'What needs doing?' : 'What must be true?'}
              onChange={(e) => update(index, { text: e.target.value })}
            />
            <div className="flex gap-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-move-check="up"
                aria-label={'Move ' + label + ' up'}
                disabled={!index}
                onClick={() => move(index, -1)}
              >
                <ArrowUp aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-move-check="down"
                aria-label={'Move ' + label + ' down'}
                disabled={index === checks.length - 1}
                onClick={() => move(index, 1)}
              >
                <ArrowDown aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-remove-check
                aria-label={'Remove ' + label}
                onClick={() => remove(index)}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </div>
          </div>
        )
      })}
    </section>
  )
}
