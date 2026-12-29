import { useState } from 'react'
import { useDraft } from '@/app/drafts'
import { Button } from '@/components/ui/button'
import type { SkillDraft } from '../../../../shared/skills'

export const blankSkill: SkillDraft = {
  name: '',
  description: '',
  discipline: '',
  instructions: '',
  tools: [],
  files: [],
}

export function PackageFiles({ draft }: { draft: SkillDraft }) {
  return (
    <>
      <p className="skill-muted">
        Required tools · {draft.tools.length ? draft.tools.join(', ') : 'None listed'}
      </p>
      {draft.files.map((file) => (
        <details className="skill-attachment" key={file.path}>
          <summary>{file.path}</summary>
          <pre>{file.content}</pre>
        </details>
      ))}
    </>
  )
}

export function SkillEditor({
  initial,
  affected,
  restore,
  busy,
  save,
  cancel,
}: {
  initial: SkillDraft
  affected: string[] | null
  restore: number | null
  busy: boolean
  save: (draft: SkillDraft) => void
  cancel: () => void
}) {
  const [review, setReview] = useState(restore !== null)
  const [draft, update] = useState(initial)
  const [tools, setTools] = useState(initial.tools.join(', '))
  useDraft(
    draft.name !== initial.name ||
    draft.description !== initial.description ||
    draft.discipline !== initial.discipline ||
    draft.instructions !== initial.instructions ||
    tools !== initial.tools.join(', '),
  )
  const editing = affected !== null
  const heading =
    restore !== null ? 'Restore version ' + restore : editing ? 'Revise skill' : 'New skill'
  const prepared = { ...draft, tools: [...new Set(tools.split(/[,\s]+/).filter(Boolean))] }

  if (review)
    return (
      <div className="skill-stack">
        <h3>
          {heading} · {draft.name}
        </h3>
        <p>{draft.description}</p>
        <div className="skill-callout" data-skill-impact>
          <strong>
            {affected?.length || 0} {affected?.length === 1 ? 'employee' : 'employees'} affected
          </strong>
          <p>{affected?.join(', ') || 'No matching active assignments.'}</p>
          <p className="skill-muted">
            Includes studio defaults, employee assignments and this game’s overrides. Other games
            may also have private overrides. Previous versions stay in history.
          </p>
        </div>
        <pre>{draft.instructions}</pre>
        <PackageFiles draft={prepared} />
        <div className="skill-actions justify-end">
          <Button variant="outline" disabled={busy} onClick={cancel}>
            Cancel
          </Button>
          {restore === null && (
            <Button variant="outline" disabled={busy} onClick={() => setReview(false)}>
              Back
            </Button>
          )}
          <Button data-skill-save disabled={busy} onClick={() => save(prepared)}>
            {restore !== null ? 'Restore as new revision' : 'Save revision'}
          </Button>
        </div>
      </div>
    )

  return (
    <form
      className="skill-stack"
      onSubmit={(event) => {
        event.preventDefault()
        if (busy) return
        if (editing) setReview(true)
        else save(prepared)
      }}
    >
      <h3>{heading}</h3>
      {!editing && (
        <p className="skill-muted">
          New skills enter the Shared category. Assign them to employees or enable them as a studio
          default after saving.
        </p>
      )}
      <label>
        Skill name
        <input
          id="skill-name"
          required
          maxLength={64}
          pattern="[a-z][a-z0-9]*(-[a-z0-9]+)*"
          placeholder="environment-art"
          title="Start with a letter. Use lowercase letters, digits and single hyphens"
          readOnly={editing}
          value={draft.name}
          onChange={(e) => update({ ...draft, name: e.currentTarget.value })}
        />
        <small>
          {editing
            ? 'Names stay fixed across revisions.'
            : 'Lowercase letters, digits and hyphens. The name cannot change after creation.'}
        </small>
      </label>
      <label>
        Discipline
        <input
          id="skill-discipline"
          maxLength={80}
          required
          value={draft.discipline}
          onChange={(e) => update({ ...draft, discipline: e.currentTarget.value })}
        />
      </label>
      <label>
        Description
        <textarea
          id="skill-description"
          maxLength={1024}
          rows={2}
          required
          value={draft.description}
          onChange={(e) => update({ ...draft, description: e.currentTarget.value })}
        />
      </label>
      <label>
        Instructions
        <textarea
          id="skill-instructions"
          maxLength={32000}
          rows={7}
          required
          value={draft.instructions}
          onChange={(e) => update({ ...draft, instructions: e.currentTarget.value })}
        />
      </label>
      <label>
        Required tools
        <input
          id="skill-tools"
          placeholder="git, node"
          value={tools}
          onChange={(e) => setTools(e.currentTarget.value)}
        />
        <small>Optional command names separated by commas. No arguments or paths.</small>
      </label>
      {draft.files.length > 0 && (
        <>
          <p className="skill-muted">
            Review imported text, references and scripts. Saving does not execute them.
          </p>
          <PackageFiles draft={prepared} />
        </>
      )}
      <div className="skill-actions justify-end">
        <Button variant="outline" type="button" disabled={busy} onClick={cancel}>
          Cancel
        </Button>
        <Button
          type="submit"
          data-skill-review={editing || undefined}
          data-skill-save={!editing || undefined}
          disabled={
            busy ||
            !draft.description.trim() ||
            !draft.instructions.trim() ||
            !draft.discipline.trim()
          }
        >
          {editing ? 'Review impact' : 'Create skill'}
        </Button>
      </div>
    </form>
  )
}
