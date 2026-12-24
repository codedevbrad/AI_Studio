import { parentPhase } from '../../../../shared/phase-groups'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { phaseStates, type GamePhase, type GamePhaseDraft } from '../../../../shared/game-roadmap'
import { fields, type Draft } from './useGamePlans'

interface EditorProps {
  draft: Draft
  phases: GamePhase[]
  revision: string
  branches: string[]
  busy: boolean
  change: (next?: Draft) => void
  save: () => void
}

function ConflictView({ draft, phases, revision, change }: EditorProps) {
  const other = phases.find((p) => p.id === draft.id)
  const latest = other ? fields(other) : null
  const keys = (Object.keys(draft.phase) as (keyof GamePhaseDraft)[]).filter(
    (key) => JSON.stringify(latest?.[key]) !== JSON.stringify(draft.original?.[key]),
  )
  const merged = { ...draft.phase }
  if (latest)
    for (const key of keys) {
      if (JSON.stringify(draft.phase[key]) === JSON.stringify(draft.original?.[key])) {
        Object.assign(merged, { [key]: latest[key] })
      }
    }
  return (
    <section className="phase-conflict" role="alert">
      <strong>The roadmap changed on disk. Your draft is still here.</strong>
      {draft.id && !latest ? (
        <p>The original phase was removed. Save this draft as a new phase or discard it.</p>
      ) : keys.length ? (
        <p>
          Review the changes below. Continuing brings in disk changes for fields you left untouched.
          Your edited fields take precedence. Save separately to confirm.
        </p>
      ) : (
        <p>The changes are outside your edited fields. Review the latest roadmap before saving.</p>
      )}
      {keys.map((key) => (
        <details key={key}>
          <summary>{key} · compare versions</summary>
          <p>On disk</p>
          <pre>{JSON.stringify(latest?.[key], null, 2) ?? 'Removed'}</pre>
          <p>Draft</p>
          <pre>{JSON.stringify(draft.phase[key], null, 2)}</pre>
        </details>
      ))}
      <div className="phase-actions">
        <Button
          type="button"
          size="sm"
          onClick={() =>
            change({ id: other?.id ?? null, revision, phase: merged, original: latest })
          }
        >
          {draft.id && !other ? 'Keep as new draft' : 'Continue with draft'}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => change()}>
          Discard draft and reload
        </Button>
      </div>
    </section>
  )
}

export function PhaseEditor(props: EditorProps) {
  const { draft, phases, revision, branches, busy, change, save } = props
  const p = draft.phase
  const parent = parentPhase(
    phases.filter((item) => item.id !== draft.id),
    p.number,
  )
  const conflict = revision !== draft.revision
  const patch = (value: Partial<GamePhaseDraft>) => change({ ...draft, phase: { ...p, ...value } })
  const moveCheck = (index: number, direction: number) => {
    const checks = [...p.checks]
    const [item] = checks.splice(index, 1)
    if (item) {
      checks.splice(index + direction, 0, item)
      patch({ checks })
    }
  }
  return (
    <form
      className="road-detail phase-editor"
      onSubmit={(e) => {
        e.preventDefault()
        if (!conflict && !busy) save()
      }}
    >
      <fieldset disabled={busy}>
        <div className="phase-actions">
          <h2 className="mr-auto text-xl font-semibold">{draft.id ? 'Edit phase' : 'New phase'}</h2>
          <Button size="sm" variant="outline" type="button" onClick={() => change()}>
            Cancel
          </Button>
          <Button data-save-phase type="submit" size="sm" disabled={conflict}>
            Save phase
          </Button>
        </div>
        {conflict && <ConflictView {...props} />}
        <div className="phase-fields">
          <label>
            Number
            <input
              required
              maxLength={7}
              value={p.number}
              onChange={(e) => patch({ number: e.target.value })}
            />
          </label>
          <label>
            Title
            <input
              name="phase-title"
              required
              maxLength={120}
              autoFocus
              value={p.title}
              onChange={(e) => patch({ title: e.target.value })}
            />
          </label>
          <label>
            Status
            <select
              value={p.status}
              onChange={(e) => patch({ status: e.target.value as GamePhaseDraft['status'] })}
            >
              {phaseStates.map((state) => (
                <option key={state}>{state}</option>
              ))}
            </select>
          </label>
          <label>
            Git branch
            <input
              list="phase-branches"
              maxLength={160}
              placeholder={parent?.branch ? 'Inherit ' + parent.branch : 'Optional'}
              value={p.branch}
              onChange={(e) => patch({ branch: e.target.value })}
            />
            {parent && (
              <small className="text-muted-foreground">
                Leave blank to follow phase {parent.number}
                {parent.branch ? ' (' + parent.branch + ')' : ''}.
              </small>
            )}
          </label>
          <datalist id="phase-branches">
            {branches.map((branch) => (
              <option key={branch} value={branch} />
            ))}
          </datalist>
        </div>
        <label>
          Description
          <textarea
            rows={2}
            maxLength={2000}
            value={p.description}
            onChange={(e) => patch({ description: e.target.value })}
          />
        </label>
        <label>
          Goal
          <textarea
            rows={2}
            maxLength={4000}
            value={p.goal}
            onChange={(e) => patch({ goal: e.target.value })}
          />
        </label>
        {phases.some((item) => item.id !== draft.id) && (
          <details>
            <summary>Dependencies ({p.dependsOn.length})</summary>
            {phases
              .filter((item) => item.id !== draft.id)
              .map((other) => (
                <label className="phase-tick" key={other.id}>
                  <input
                    type="checkbox"
                    checked={p.dependsOn.includes(other.id)}
                    onChange={(e) =>
                      patch({
                        dependsOn: e.target.checked
                          ? [...p.dependsOn, other.id]
                          : p.dependsOn.filter((id) => id !== other.id),
                      })
                    }
                  />
                  {other.number} · {other.title}
                </label>
              ))}
          </details>
        )}
        <label>
          Deliverables · one per line
          <textarea
            rows={3}
            value={p.deliverables.join('\n')}
            onChange={(e) => patch({ deliverables: e.target.value.split('\n') })}
          />
        </label>
        <div>
          <div className="phase-actions">
            <h3 className="mr-auto font-semibold">Exit checks</h3>
            <Button
              size="sm"
              type="button"
              variant="outline"
              onClick={() => patch({ checks: [...p.checks, { done: false, text: '' }] })}
            >
              <Plus />
              Add check
            </Button>
          </div>
          {p.checks.map((check, i) => (
            <div className="phase-edit-check" key={i}>
              <input
                aria-label={'Complete check ' + (i + 1)}
                type="checkbox"
                checked={check.done}
                onChange={() =>
                  patch({ checks: p.checks.map((c, j) => (i === j ? { ...c, done: !c.done } : c)) })
                }
              />
              <input
                aria-label={'Check ' + (i + 1)}
                required
                maxLength={1000}
                value={check.text}
                onChange={(e) =>
                  patch({
                    checks: p.checks.map((c, j) => (i === j ? { ...c, text: e.target.value } : c)),
                  })
                }
              />
              <button
                type="button"
                disabled={!i}
                aria-label={'Move check ' + (i + 1) + ' up'}
                onClick={() => moveCheck(i, -1)}
              >
                <ArrowUp />
              </button>
              <button
                type="button"
                disabled={i === p.checks.length - 1}
                aria-label={'Move check ' + (i + 1) + ' down'}
                onClick={() => moveCheck(i, 1)}
              >
                <ArrowDown />
              </button>
              <button
                type="button"
                aria-label={'Remove check ' + (i + 1)}
                onClick={() => patch({ checks: p.checks.filter((_, j) => i !== j) })}
              >
                <Trash2 />
              </button>
            </div>
          ))}
        </div>
        <label>
          Verification
          <textarea
            rows={3}
            maxLength={8000}
            placeholder="Record what was checked and the result."
            value={p.verification}
            onChange={(e) => patch({ verification: e.target.value })}
          />
        </label>
        <div className="phase-actions">
          <span className="mr-auto text-xs text-muted-foreground">
            Unsaved draft · kept until this session closes
          </span>
          <Button disabled={conflict} type="submit" size="sm">
            Save changes
          </Button>
        </div>
      </fieldset>
    </form>
  )
}
