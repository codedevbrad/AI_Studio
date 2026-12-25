import { useState } from 'react'
import { Copy, FileCode2, Fingerprint, Library } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  effectiveSkills,
  skillBrief,
  type AgentIdentity,
  type SkillSnapshot,
} from '../../../../shared/skills'
import { validateIdentity } from '../../../../shared/skill-validation'
import type { TeamSnapshot } from '../../../../shared/team'
import { useSkills, type SkillsState } from './useSkills'
import { SkillNotice } from './SkillNotice'
import { PackageFiles } from './SkillEditor'
import { Portrait } from './Portrait'

function Identity({ value, state }: { value: AgentIdentity; state: SkillsState }) {
  const [draft, setDraft] = useState(value)
  const dirty =
    draft.agentId !== value.agentId ||
    draft.instructions !== value.instructions ||
    draft.conventions !== value.conventions
  let issue = ''
  try {
    validateIdentity(draft)
  } catch (error) {
    issue = error instanceof Error ? error.message : 'Check this configuration.'
  }
  return (
    <section className="skill-stack">
      <h4>
        <Fingerprint />
        Agent identity
      </h4>
      <p className="skill-muted">
        Shared across games. Saving validates this configuration. No runtime is connected.
      </p>
      <label>
        Agent ID
        <input
          id="agent-id"
          maxLength={64}
          required
          value={draft.agentId}
          onChange={(event) => setDraft({ ...draft, agentId: event.currentTarget.value })}
        />
        <small>Stable across renames. Changing this ID changes the export path.</small>
      </label>
      <label>
        Operating instructions
        <textarea
          id="agent-instructions"
          rows={3}
          maxLength={8000}
          value={draft.instructions}
          onChange={(event) => setDraft({ ...draft, instructions: event.currentTarget.value })}
        />
      </label>
      <label>
        Conventions
        <textarea
          id="agent-conventions"
          rows={2}
          maxLength={4000}
          value={draft.conventions}
          onChange={(event) => setDraft({ ...draft, conventions: event.currentTarget.value })}
        />
      </label>
      <div className="skill-summary">
        <span role="status" className={issue ? 'skill-warning' : 'skill-muted'}>
          {issue || (dirty ? 'Unsaved changes' : 'Valid configuration')}
        </span>
        <Button
          size="sm"
          data-save-agent
          disabled={state.busy || !!issue || !dirty}
          onClick={() =>
            void state.change({ type: 'identity', identity: draft }, 'Agent identity saved.')
          }
        >
          Save identity
        </Button>
      </div>
    </section>
  )
}

function Assignments({
  snapshot,
  employeeId,
  member,
  state,
}: {
  snapshot: SkillSnapshot
  employeeId: string
  member: boolean
  state: SkillsState
}) {
  const [active, setActive] = useState('')
  const [text, setText] = useState('')
  const [query, setQuery] = useState('')
  const effective = effectiveSkills(snapshot, employeeId)
  const skills = snapshot.skills.filter(
    (skill) =>
      !skill.archived &&
      [skill.versions[0]!.name, skill.versions[0]!.discipline].some((s) =>
        s.toLowerCase().includes(query.trim().toLowerCase()),
      ),
  )
  async function save(skillId: string, instructions: string) {
    if (
      await state.change(
        { type: 'override', employeeId, skillId, instructions },
        instructions.trim() ? 'Project override saved.' : 'Project override removed.',
      )
    )
      setActive('')
  }
  return (
    <section className="skill-stack">
      <h4>
        <Library />
        Skills · {effective.length} effective
      </h4>
      <p className="skill-muted">
        Direct assignments follow this employee across games. Edit studio defaults in the Skills
        Library. Project instructions take priority here.
      </p>
      <input
        type="search"
        aria-label="Search skills"
        placeholder="Name or discipline"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {!skills.length && <p>No matching skills.</p>}
      {skills.map((skill) => {
        const version = skill.versions[0]!
        const applied = effective.find((item) => item.skill.id === skill.id)
        const direct = skill.employees.includes(employeeId)
        const open = active === skill.id
        return (
          <div className="skill-callout" key={skill.id}>
            <div className="skill-summary">
              <strong>{version.name}</strong>
              <span className={applied ? 'text-primary text-xs' : 'skill-muted'}>
                {applied?.source ?? 'Unassigned'} · v{version.version}
              </span>
            </div>
            <details className="skill-attachment">
              <summary>Review instructions</summary>
              <p>{version.description}</p>
              <pre>{version.instructions}</pre>
              {applied?.override && (
                <>
                  <strong>This project</strong>
                  <pre>{applied.override}</pre>
                </>
              )}
              <PackageFiles draft={version} />
            </details>
            {skill.studio && <span className="skill-muted">Inherited from the studio</span>}
            <div className="skill-summary">
              <label className="skill-line cursor-pointer">
                <input
                  type="checkbox"
                  data-skill-assign={version.name}
                  checked={direct}
                  disabled={state.busy}
                  onChange={(event) =>
                    void state.change(
                      {
                        type: 'assign',
                        skillId: skill.id,
                        employeeId,
                        assigned: event.currentTarget.checked,
                      },
                      'Direct assignment updated.',
                    )
                  }
                />
                Assign directly
              </label>
              {member && (
                <Button
                  variant="outline"
                  size="sm"
                  data-skill-override={version.name}
                  disabled={state.busy}
                  onClick={() => {
                    setText(applied?.override ?? '')
                    setActive(open ? '' : skill.id)
                  }}
                >
                  {open ? 'Cancel' : applied?.override ? 'Edit override' : 'Project override'}
                </Button>
              )}
            </div>
            {open && (
              <div className="skill-stack">
                <label>
                  Instructions for this game
                  <textarea
                    id="skill-override"
                    rows={4}
                    maxLength={4000}
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                  />
                </label>
                <div className="skill-actions">
                  {applied?.override && (
                    <Button
                      size="sm"
                      variant="outline"
                      data-remove-override
                      disabled={state.busy}
                      onClick={() => void save(skill.id, '')}
                    >
                      Remove override
                    </Button>
                  )}
                  <Button
                    size="sm"
                    data-save-override
                    disabled={state.busy || !text.trim()}
                    onClick={() => void save(skill.id, text)}
                  >
                    Save override
                  </Button>
                </div>
              </div>
            )}
          </div>
        )
      })}
    </section>
  )
}

function Handoff({ brief, preview, busy }: { brief: string; preview: () => void; busy: boolean }) {
  const [notice, setNotice] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(brief)
      setNotice('Copied')
    } catch {
      setNotice('Select and copy the text manually.')
    }
  }
  return (
    <section className="skill-stack">
      <h4>
        <FileCode2 />
        Manual handoff
      </h4>
      <p className="skill-muted">Review the saved instructions before sharing them with Codex.</p>
      <textarea rows={7} data-skill-brief aria-label="Saved handoff" readOnly value={brief} />
      <div className="skill-actions">
        <Button variant="outline" size="sm" data-copy-brief onClick={() => void copy()}>
          <Copy />
          Copy handoff
        </Button>
        <Button size="sm" data-preview-export disabled={busy} onClick={preview}>
          Preview export
        </Button>
      </div>
      {notice && <p role="status">{notice}</p>}
    </section>
  )
}

export function ProfileSkills({
  projectId,
  team,
  employeeId,
}: {
  projectId: string
  team: TeamSnapshot
  employeeId: string
}) {
  const state = useSkills(projectId)
  const { snapshot } = state
  const person = team.employees.find((e) => e.id === employeeId)
  const member = team.members.some((m) => m.employeeId === employeeId)
  const identity = snapshot?.identities.find((value) => value.employeeId === employeeId)
  const brief = snapshot ? skillBrief(snapshot, team, employeeId) : ''
  if (!person || person.archived)
    return <p>Restore this employee in the directory to manage skills.</p>
  return (
    <div className="employee-skills" aria-busy={state.busy}>
      <div className="emp-intro">
        <Portrait
          id={person.id}
          appearance={person.appearance}
          name={person.name}
          colour={person.colour}
        />
        <div>
          <h3 className="text-lg font-semibold">{person.name}</h3>
          <p className="skill-muted">{person.role}</p>
        </div>
      </div>
      <SkillNotice state={state} />
      {snapshot && (
        <>
          {identity ? (
            <Identity value={identity} state={state} />
          ) : (
            <p role="alert">No agent identity available.</p>
          )}
          <Assignments snapshot={snapshot} member={member} state={state} employeeId={employeeId} />
          {brief ? (
            <Handoff
              key={snapshot.revision}
              brief={brief}
              busy={state.busy}
              preview={() => void state.request({ type: 'preview', employeeId })}
            />
          ) : (
            <p className="skill-muted">
              Recruit this employee to set project instructions and prepare a handoff.
            </p>
          )}
        </>
      )}
    </div>
  )
}
