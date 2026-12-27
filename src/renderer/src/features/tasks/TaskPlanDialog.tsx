import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, TextSelect } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { lockedFeature } from '@/features/game-build/build-views'
import type { BuildSnapshot } from '../../../../shared/game-build'
import type { TaskFields } from '../../../../shared/tasks'
import { parseTaskPlan, taskPlanPrompt } from '../../../../shared/task-plan'
import './task-plan.css'

interface Props {
  build: BuildSnapshot
  initialFeatureId: string
  onClose: () => void
  onAccept: (featureId: string, entries: TaskFields[]) => Promise<string | null>
}

export function TaskPlanDialog({ build, initialFeatureId, onClose, onAccept }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const prompt = useRef<HTMLTextAreaElement>(null)
  const submitting = useRef(false)
  const [opening] = useState({ id: build.projectId, version: build.version })
  const [id, setId] = useState(
    () =>
      build.features.find((f) => f.id === initialFeatureId && !lockedFeature(build, f))?.id ?? '',
  )
  const [source, setSource] = useState('')
  const [entries, setEntries] = useState<TaskFields[] | null>(null)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const stale = opening.id !== build.projectId || opening.version !== build.version
  const feature = build.features.find((f) => f.id === id && !lockedFeature(build, f))
  const groups = new Map(build.milestones.map((m) => [m.id, m.title]))
  const group = feature?.milestoneId ? (groups.get(feature.milestoneId) ?? null) : null
  const accepted = entries?.filter((_, index) => selected.has(index)) ?? []

  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  useLayoutEffect(() => {
    const element = dialog.current
    element?.querySelector<HTMLElement>('.task-scroll')?.scrollTo(0, 0)
    element
      ?.querySelector<HTMLElement>(entries ? '[data-plan-select]' : '#task-plan-feature')
      ?.focus()
  }, [entries])

  function preview() {
    if (!feature || stale || pending) return
    try {
      const rows = parseTaskPlan(source, feature.category)
      setEntries(rows)
      setSelected(new Set(rows.keys()))
      setError('')
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Check the proposed task fields.')
    }
  }
  async function accept() {
    if (!feature || stale || !accepted.length || submitting.current) return
    submitting.current = true
    setPending(true)
    setError('')
    try {
      const problem = await onAccept(feature.id, accepted)
      if (!problem) {
        onClose()
        return
      }
      setError(problem)
      submitting.current = false
      setPending(false)
    } catch {
      setError('Could not confirm the save. Cancel and refresh Tasks to check before retrying.')
      setUncertain(true)
      setPending(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      data-task-plan-dialog
      className="task-dialog panel task-plan"
      aria-labelledby="task-plan-heading"
      onCancel={(event) => {
        event.preventDefault()
        if (!pending) onClose()
      }}
    >
      <form onSubmit={(event) => event.preventDefault()}>
        <div className="task-heading">
          <small className="gb-tag">Codex plan · {entries ? '2 of 2' : '1 of 2'}</small>
          <h2 id="task-plan-heading">{entries ? 'Review proposed tasks' : 'Plan a feature'}</h2>
        </div>
        <div className="task-scroll">
          <fieldset className="gb-stack min-w-0" disabled={pending || stale || uncertain}>
            {stale ? null : entries ? (
              <>
                <div className="gb-between">
                  <div className="grid min-w-0 gap-1">
                    <small>{group ?? 'Independent work'}</small>
                    <strong>{feature?.title}</strong>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setSelected(
                        selected.size === entries.length ? new Set() : new Set(entries.keys()),
                      )
                    }
                  >
                    {selected.size === entries.length ? 'Clear selection' : 'Select all'}
                  </Button>
                </div>
                <small>
                  Only selected tasks will be created. They start unassigned with all checklist
                  items unchecked.
                </small>
                {entries.map((entry, index) => (
                  <Preview
                    key={index}
                    entry={entry}
                    index={index}
                    checked={selected.has(index)}
                    toggle={() => {
                      const next = new Set(selected)
                      if (next.has(index)) next.delete(index)
                      else next.add(index)
                      setSelected(next)
                    }}
                  />
                ))}
              </>
            ) : (
              <>
                <p>
                  Choose a feature, copy the prompt into Codex and paste its reply below. Previewing
                  saves nothing and starts no agents.
                </p>
                <label>
                  Game Build feature
                  <select
                    id="task-plan-feature"
                    value={id}
                    onChange={(e) => {
                      setId(e.target.value)
                      setError('')
                    }}
                  >
                    <option value="">Choose a feature</option>
                    {build.features.map((f) => {
                      const locked = lockedFeature(build, f)
                      return (
                        <option key={f.id} value={f.id} disabled={locked}>
                          {f.milestoneId ? groups.get(f.milestoneId) : 'Independent work'} /{' '}
                          {f.title}
                          {locked && ' · Approved'}
                        </option>
                      )
                    })}
                  </select>
                </label>
                {feature && (
                  <>
                    <div className="grid min-w-0 gap-2">
                      <div className="gb-between">
                        <label htmlFor="task-plan-prompt">Prompt for Codex</label>
                        <Button
                          size="sm"
                          variant="outline"
                          type="button"
                          data-select-prompt
                          onClick={() => {
                            prompt.current?.focus()
                            prompt.current?.select()
                          }}
                        >
                          <TextSelect aria-hidden="true" /> Select prompt
                        </Button>
                      </div>
                      <textarea
                        readOnly
                        ref={prompt}
                        id="task-plan-prompt"
                        value={taskPlanPrompt(feature, group)}
                        rows={5}
                        spellCheck={false}
                      />
                      <small>
                        Review the feature brief before sharing. Press Ctrl+C to copy the selected
                        text.
                      </small>
                    </div>
                    <label>
                      Codex reply (JSON array)
                      <textarea
                        rows={6}
                        spellCheck={false}
                        id="task-plan-json"
                        value={source}
                        onChange={(e) => {
                          setSource(e.target.value)
                          setError('')
                        }}
                        placeholder={'[{ "title": "A specific task" }]'}
                      />
                      <small>
                        1–25 tasks · 64 KiB maximum. Omitted categories default to{' '}
                        {feature.category}.
                      </small>
                    </label>
                  </>
                )}
              </>
            )}
          </fieldset>
        </div>
        <div className="task-footer">
          {!pending && (error || stale) && (
            <p data-plan-error role="alert" className="text-sm text-destructive">
              {stale
                ? 'The game has changed. Close this plan and reopen it to review the current feature.'
                : error}
            </p>
          )}
          <div className="gb-between">
            {entries && !stale && !uncertain ? (
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                data-edit-plan
                onClick={() => {
                  setEntries(null)
                  setError('')
                }}
              >
                <ArrowLeft aria-hidden="true" /> Edit reply
              </Button>
            ) : (
              <small>Local preview</small>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={onClose}
                data-cancel-plan
              >
                Cancel
              </Button>
              {entries ? (
                <Button
                  type="button"
                  data-accept-plan
                  disabled={pending || stale || uncertain || !feature || !accepted.length}
                  onClick={() => void accept()}
                >
                  <Check aria-hidden="true" />{' '}
                  {pending
                    ? 'Adding…'
                    : 'Add ' +
                      accepted.length +
                      ' of ' +
                      entries.length +
                      (entries.length === 1 ? ' task' : ' tasks')}
                </Button>
              ) : (
                <Button
                  type="button"
                  data-preview-plan
                  disabled={!feature || stale || !source.trim()}
                  onClick={preview}
                >
                  Preview tasks <ArrowRight aria-hidden="true" />
                </Button>
              )}
            </div>
          </div>
        </div>
      </form>
    </dialog>
  )
}

function Preview({
  entry,
  index,
  checked,
  toggle,
}: {
  entry: TaskFields
  index: number
  checked: boolean
  toggle: () => void
}) {
  return (
    <article className="task-plan-entry" data-plan-entry={index}>
      <label>
        <input type="checkbox" checked={checked} onChange={toggle} data-plan-select={index} />
        <span>{entry.title}</span>
      </label>
      <small>
        {entry.description ? 'Planning' : 'Backlog'} · {entry.category} · {entry.priority} priority
      </small>
      {entry.description && <p className="gb-text">{entry.description}</p>}
      <dl>
        <div>
          <dt>Due date</dt>
          <dd>{entry.dueDate ?? 'Not set'}</dd>
        </div>
        <div>
          <dt>Estimated effort</dt>
          <dd>{entry.effortMinutes ? entry.effortMinutes.toLocaleString() + ' min' : 'Unknown'}</dd>
        </div>
        <div>
          <dt>Estimated tokens</dt>
          <dd>{entry.tokenEstimate?.toLocaleString() ?? 'Unknown'}</dd>
        </div>
      </dl>
      {(['subtasks', 'criteria'] as const).map(
        (key) =>
          entry[key].length > 0 && (
            <div key={key}>
              <strong>{key === 'criteria' ? 'Acceptance criteria' : 'Subtasks'}</strong>
              <ol>
                {entry[key].map((item, i) => (
                  <li key={i}>{item.text}</li>
                ))}
              </ol>
            </div>
          ),
      )}
    </article>
  )
}
