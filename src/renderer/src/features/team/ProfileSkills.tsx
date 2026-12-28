import { EmployeeRuntime } from './EmployeeRuntime'
import { useState, useRef, useEffect } from 'react'
import { Copy, FileCode2, Fingerprint, Gamepad2, Library, LockKeyhole } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  effectiveSkills,
  skillBrief,
  type AgentIdentity,
  type SkillSnapshot,
  type Skill,
} from '../../../../shared/skills'
import { validateIdentity } from '../../../../shared/skill-validation'
import type { TeamSnapshot } from '../../../../shared/team'
import { useSkills, type SkillsState } from './useSkills'
import { SkillNotice } from './SkillNotice'
import { PackageFiles } from './SkillEditor'
import { categories, categoryOf, skillMatches, skillLabel, type Category } from './SkillCatalog'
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

function ReviewSkill({ skill }: { skill: Skill }) {
  const version = skill.versions[0]!
  const [expanded, setExpanded] = useState(false)
  return (
    <details onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary>{version.name}</summary>
      {expanded && (
        <>
          <p>{version.description}</p>
          <pre>{version.instructions}</pre>
          <PackageFiles draft={version} />
        </>
      )}
    </details>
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
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<Category>('all')
  const [active, setActive] = useState('')
  const editor = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (active) editor.current?.focus()
  }, [active])
  const [text, setText] = useState('')
  const effective = effectiveSkills(snapshot, employeeId)
  const selected = new Map(effective.map((item) => [item.skill.id, item]))
  const core = effective.filter((item) => item.skill.coreEmployees?.includes(employeeId))
  const available = snapshot.skills.filter((skill) => !skill.archived)
  const optional = available.filter((skill) => !skill.coreEmployees?.includes(employeeId))
  const assigned = optional.filter((skill) => skill.employees.includes(employeeId) || skill.studio)
  const catalog = optional.filter(
    (skill) => (kind === 'all' || categoryOf(skill) === kind) && skillMatches(skill, query),
  )
  const instructions = effective.filter((item) => item.override)
  const current = available.find((skill) => skill.id === active)
  const applied = selected.get(active)
  function edit(skillId: string) {
    setActive(skillId)
    setText(selected.get(skillId)?.override ?? '')
  }
  async function save(value: string) {
    if (!current) return
    if (
      await state.change(
        { type: 'override', employeeId, skillId: current.id, instructions: value },
        value.trim() ? 'Project instructions saved.' : 'Project instructions removed.',
      )
    )
      edit('')
  }
  function toggle(skill: Skill, checked: boolean) {
    void state.change(
      { type: 'assign', employeeId, skillId: skill.id, assigned: checked },
      checked ? 'Skill assigned across games.' : 'Direct assignment removed.',
    )
  }
  return (
    <>
      <section className="skill-stack" data-profile-core>
        <h4>
          <LockKeyhole />
          Core skills · {core.length}
        </h4>
        <p className="skill-muted">
          {core.length
            ? 'Inherited from this profession in every game. These skills stay assigned.'
            : 'No profession skills are required for this profile.'}
        </p>
        {core.length > 0 && (
          <div className="skill-profile-list">
            {core.map(({ skill, version }) => (
              <div key={skill.id} data-skill-core={version.name}>
                <ReviewSkill skill={skill} />
                <small>
                  <span className="skill-requirement">Required</span> · {version.discipline} · v
                  {version.version}
                </small>
              </div>
            ))}
          </div>
        )}
      </section>
      <section className="skill-stack" data-profile-specialist>
        <h4>
          <Library />
          Specialist &amp; shared skills · {assigned.length}
        </h4>
        <p className="skill-muted">
          Direct assignments follow this employee across games. Manage studio defaults in the Skills
          Library.
        </p>
        {!!assigned.length && (
          <div className="skill-profile-list">
            {assigned.map((skill) => {
              const version = skill.versions[0]!
              const direct = skill.employees.includes(employeeId)
              return (
                <div key={skill.id}>
                  <div className="skill-summary">
                    <ReviewSkill skill={skill} />
                    <input
                      type="checkbox"
                      aria-label={'Assign ' + version.name + ' directly'}
                      data-skill-assign={version.name}
                      checked={direct}
                      disabled={state.busy}
                      onChange={(event) => toggle(skill, event.currentTarget.checked)}
                    />
                  </div>
                  <small>
                    {[
                      skillLabel(skill),
                      direct && 'Employee',
                      skill.studio && 'Studio default',
                      selected.get(skill.id)?.override && 'Project',
                      'v' + version.version,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </div>
              )
            })}
          </div>
        )}
        <details className="skill-catalog" data-specialist-catalog>
          <summary>Browse optional skills · {optional.length}</summary>
          <div className="skill-stack">
            <select
              aria-label="Optional skill category"
              value={kind}
              data-optional-category
              onChange={(event) =>
                setKind(categories.find((category) => category === event.target.value) ?? 'all')
              }
            >
              <option value="all">All optional skills</option>
              <option value="specialist">Specialist</option>
              <option value="shared">Shared</option>
              <option value="core">Core skills from other professions</option>
            </select>
            <input
              type="search"
              aria-label="Search optional skills"
              placeholder="Skill, category or discipline"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {!catalog.length && <p className="skill-muted">No matching optional skills.</p>}
            <div className="skill-profile-list">
              {catalog.map((skill) => {
                const version = skill.versions[0]!
                return (
                  <div key={skill.id}>
                    <div className="skill-summary">
                      <ReviewSkill skill={skill} />
                      <input
                        type="checkbox"
                        aria-label={'Assign ' + version.name + ' directly'}
                        data-skill-assign={
                          !skill.studio && !skill.employees.includes(employeeId)
                            ? version.name
                            : undefined
                        }
                        data-catalog-assign={version.name}
                        checked={skill.employees.includes(employeeId)}
                        disabled={state.busy}
                        onChange={(event) => toggle(skill, event.currentTarget.checked)}
                      />
                    </div>
                    <small>
                      {skillLabel(skill)} · {version.discipline} · v{version.version}
                    </small>
                  </div>
                )
              })}
            </div>
          </div>
        </details>
      </section>
      {member && (
        <section className="skill-stack" data-project-instructions>
          <h4>
            <Gamepad2 />
            Project instructions · {instructions.length}
          </h4>
          <p className="skill-muted">
            Choose any skill to use it in this game only. Your instructions take priority over
            shared guidance. Removing them restores the employee’s usual skills.
          </p>
          {effective.length > 0 && (
            <div className="skill-profile-list">
              {effective.map(({ skill, version, override }) => (
                <div key={skill.id} className="skill-game">
                  <div className="skill-summary">
                    <strong>{version.name}</strong>
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={
                        (override ? 'Edit' : 'Add') + ' project instructions for ' + version.name
                      }
                      data-skill-override={version.name}
                      disabled={state.busy}
                      onClick={() => edit(skill.id)}
                    >
                      {override ? 'Edit' : 'Add'}
                    </Button>
                  </div>
                  {override && <p>{override}</p>}
                </div>
              ))}
            </div>
          )}
          <label>
            Choose a skill
            <select
              data-override-target
              disabled={state.busy}
              value={active}
              onChange={(event) => edit(event.target.value)}
            >
              <option value="">Select for this game…</option>
              {available.map((skill) => (
                <option key={skill.id} value={skill.id}>
                  {skill.versions[0]!.name}
                </option>
              ))}
            </select>
          </label>
          {current && (
            <div className="skill-stack">
              <label>
                Instructions for this game
                <textarea
                  id="skill-override"
                  ref={editor}
                  rows={4}
                  maxLength={4000}
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                />
              </label>
              <div className="skill-actions">
                <Button size="sm" variant="outline" disabled={state.busy} onClick={() => edit('')}>
                  Cancel
                </Button>
                {applied?.override && (
                  <Button
                    data-remove-override
                    size="sm"
                    variant="outline"
                    disabled={state.busy}
                    onClick={() => void save('')}
                  >
                    Remove override
                  </Button>
                )}
                <Button
                  size="sm"
                  data-save-override
                  disabled={state.busy || !text.trim()}
                  onClick={() => void save(text)}
                >
                  Save instructions
                </Button>
              </div>
            </div>
          )}
        </section>
      )}
    </>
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
          {member && <EmployeeRuntime key={projectId + employeeId} projectId={projectId} employeeId={employeeId} />}
          <Assignments snapshot={snapshot} member={member} state={state} employeeId={employeeId} />
          {identity ? (
            <Identity value={identity} state={state} />
          ) : (
            <p role="alert">No agent identity available.</p>
          )}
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
