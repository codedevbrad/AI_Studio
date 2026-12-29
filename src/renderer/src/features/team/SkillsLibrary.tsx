import { useSearchParams } from 'react-router'
import { useSelection } from '@/app/selection'
import { useEffect, useState } from 'react'
import { Archive, ArchiveRestore, FileInput, Files, Pencil, Plus, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { TeamSnapshot } from '../../../../shared/team'
import type { Skill, SkillDraft, SkillVersion, SkillSnapshot } from '../../../../shared/skills'
import { categories, categoryOf, skillMatches, SkillKind, type Category } from './SkillCatalog'
import { Portrait } from './Portrait'
import { SkillEditor, PackageFiles, blankSkill } from './SkillEditor'
import { SkillNotice } from './SkillNotice'
import { useSkills, type SkillsState } from './useSkills'

type Editor = { skill: Skill | null; draft: SkillDraft; restore: number | null }
function affected(skill: Skill, team: TeamSnapshot, snapshot: SkillSnapshot | undefined) {
  const assigned = new Set([...skill.employees, ...(skill.coreEmployees ?? [])])
  for (const override of snapshot?.overrides ?? []) {
    if (override.skillId === skill.id) assigned.add(override.employeeId)
  }
  return team.employees.filter(
    (employee) => !employee.archived && (skill.studio || assigned.has(employee.id)),
  )
}

function SkillDetail({
  skill,
  team,
  state,
  edit,
}: {
  skill: Skill
  team: TeamSnapshot
  state: SkillsState
  edit: (editor: Editor) => void
}) {
  const [confirm, setConfirm] = useState(false)
  const [search, setSearch] = useState('')
  const { busy, change } = state
  const version = skill.versions[0]!
  const { id: skillId, archived, studio } = skill
  const assigned = affected(skill, team, state.snapshot)
  const category = categoryOf(skill)
  const core = category === 'core'
  const matching = team.employees.filter(
    (e) =>
      !e.archived &&
      [e.name, e.role].some((s) => s.toLowerCase().includes(search.trim().toLowerCase())),
  )
  function revise(v: SkillVersion, restore: number | null) {
    const { name, discipline, description, instructions, tools, files } = v
    edit({ skill, restore, draft: { name, discipline, description, instructions, tools, files } })
  }
  function assign(employeeId: string | null, value: boolean) {
    void change(
      { type: 'assign', skillId, employeeId, assigned: value },
      employeeId ? 'Employee assignment updated.' : 'Studio default updated.',
    )
  }
  return (
    <div className="skill-stack">
      <div className="skill-summary">
        <div>
          <p className="skill-line skill-muted">
            <SkillKind skill={skill} />
            {version.discipline} · v{version.version}
            {archived ? ' · Archived' : ''}
          </p>
          <h3>{version.name}</h3>
        </div>
        <div className="skill-actions">
          {!archived && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              data-skill-edit
              onClick={() => revise(version, null)}
            >
              <Pencil /> Edit
            </Button>
          )}
          {!core && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              data-skill-archive
              onClick={() => setConfirm(!confirm)}
            >
              {archived ? (
                <>
                  <ArchiveRestore /> Unarchive
                </>
              ) : (
                <>
                  <Archive /> Archive
                </>
              )}
            </Button>
          )}
        </div>
      </div>
      {confirm && (
        <div className="skill-callout">
          <strong>
            {archived
              ? 'Restore this skill to the library?'
              : 'Archive this skill across all games?'}
          </strong>
          <p>
            {assigned.length} active {assigned.length === 1 ? 'employee' : 'employees'} affected.
            Assignments and versions are retained.
          </p>
          <div className="skill-actions">
            <Button variant="outline" size="sm" disabled={busy} onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              data-skill-confirm-archive
              disabled={busy}
              onClick={() =>
                void change(
                  { type: 'archive', skillId, archived: !archived },
                  archived ? 'Skill restored.' : 'Skill archived.',
                ).then((saved) => {
                  if (saved) setConfirm(false)
                })
              }
            >
              Confirm
            </Button>
          </div>
        </div>
      )}
      <p>{version.description}</p>
      <pre>{version.instructions}</pre>
      <PackageFiles draft={version} />
      <hr />
      <h4>Version history · {skill.versions.length}</h4>
      {skill.versions.map((v) => (
        <details key={v.version} className="skill-attachment">
          <summary>
            v{v.version} · {new Date(v.at).toLocaleString()}
            {v.version === version.version ? ' · Current' : ''}
          </summary>
          <div className="skill-stack">
            <p>
              {v.discipline} · {v.description}
            </p>
            <pre>{v.instructions}</pre>
            <PackageFiles draft={v} />
            {!archived && v.version !== version.version && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                data-skill-restore={v.version}
                onClick={() => revise(v, v.version)}
              >
                <RotateCcw />
                Review restoration
              </Button>
            )}
          </div>
        </details>
      ))}
      <hr />
      <div className="skill-summary">
        <h4>
          {archived ? 'Retained assignments' : 'Assigned employees'} · {assigned.length}
        </h4>
        {category === 'shared' && (
          <label className="skill-line cursor-pointer">
            <input
              type="checkbox"
              data-skill-global
              checked={studio}
              disabled={busy || archived}
              onChange={(event) => assign(null, event.target.checked)}
            />
            Studio default
          </label>
        )}
      </div>
      <p className="skill-muted">
        {core
          ? 'Required by the employees marked below. You can also assign this skill to other employees across games.'
          : category === 'specialist'
            ? 'Assign this optional skill to individual employees. It follows them across games.'
            : 'Studio defaults apply to all active employees. Direct assignments remain when the default is removed.'}
      </p>
      {assigned.length > 0 && <p data-skill-assigned>{assigned.map((e) => e.name).join(', ')}</p>}
      <input
        type="search"
        value={search}
        aria-label="Find employees"
        placeholder="Find by name or role"
        onChange={(event) => setSearch(event.currentTarget.value)}
      />
      {!matching.length && <p className="skill-muted">No matching active employees.</p>}
      <div className="skill-people">
        {matching.map((person) => {
          const required = !!skill.coreEmployees?.includes(person.id)
          return (
            <label key={person.id} className="skill-person">
              <Portrait
                name={person.name}
                id={person.id}
                colour={person.colour}
                appearance={person.appearance}
              />
              <div className="min-w-0">
                <span title={person.name}>{person.name}</span>
                <span
                  className={required ? 'skill-requirement' : 'skill-muted'}
                  title={person.role}
                >
                  {required ? 'Required · ' : ''}
                  {person.role}
                </span>
              </div>
              <input
                aria-label={(required ? 'Required for ' : 'Assign directly to ') + person.name}
                type="checkbox"
                data-skill-person={person.id}
                checked={required || skill.employees.includes(person.id)}
                disabled={required || busy || archived}
                onChange={(event) => assign(person.id, event.target.checked)}
              />
            </label>
          )
        })}
      </div>
    </div>
  )
}

export function SkillsLibrary({ team, projectId }: { team: TeamSnapshot; projectId: string }) {
  const state = useSkills(projectId)
  const { snapshot, busy, request, change, reset } = state
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<Category>('all')
  const [discipline, setDiscipline] = useState('')
  const [params, navigate] = useSearchParams()
  const archived = params.has('archived')
  const selected = params.get('skill')
  const [savedName, setSavedName] = useState('')
  const [editor, setEditor] = useState<Editor & { revision: number }>()
  const [previousSelection, setPreviousSelection] = useState(selected)
  if (previousSelection !== selected) {
    setPreviousSelection(selected)
    setEditor(undefined)
  }
  const [target, setTarget] = useState('')
  const members = team.employees.filter(
    (person) => !person.archived && team.members.some((m) => m.employeeId === person.id),
  )
  const employeeId = members.find((e) => e.id === target)?.id ?? members[0]?.id
  const options = snapshot?.skills.filter((item) => item.archived === archived) ?? []
  const disciplines = Array.from(
    new Set(options.map((item) => item.versions[0]!.discipline)),
  ).sort()
  const filtered = options.filter(
    (item) =>
      (category === 'all' || categoryOf(item) === category) &&
      (!discipline || item.versions[0]!.discipline === discipline) &&
      skillMatches(item, search),
  )
  const skill = filtered.find((s) => s.id === selected) ?? filtered[0]
  useSelection(selected && skill?.id === selected ? skill.versions[0]?.name : undefined)
  // Wait for the saved editor to close before switching the selection.
  useEffect(() => {
    if (!savedName) return
    const saved = snapshot?.skills.find(s => s.versions[0]?.name === savedName)
    if (saved) navigate({ tab: 'skills', skill: saved.id }, { replace: true })
    setSavedName('')
  }, [savedName, snapshot, navigate])
  const disabled = busy || !!editor

  function edit(next?: Editor) {
    reset()
    setEditor(next && snapshot ? { ...next, revision: snapshot.revision } : undefined)
  }
  async function save(draft: SkillDraft) {
    if (!editor || editor.revision !== snapshot?.revision) return
    const ok = await change(
      editor.restore !== null && editor.skill
        ? { type: 'restore', skillId: editor.skill.id, version: editor.restore }
        : { type: 'save', skillId: editor.skill?.id ?? null, draft },
      'Saved ' + draft.name + '.',
    )
    if (!ok) return
    setSavedName(draft.name)
    setEditor(undefined)
    setSearch('')
    setCategory('all')
    setDiscipline('')
  }
  async function importDraft() {
    const reply = await request({ type: 'import' })
    if (reply?.draft) edit({ skill: null, draft: reply.draft, restore: null })
  }

  return (
    <section className="skill-library" aria-label="Skills Library" aria-busy={busy}>
      <div className="skill-heading">
        <div>
          <h2>Skills Library</h2>
          <p className="skill-muted">
            Core skills follow a profession. Add specialist skills to individual employees.
          </p>
        </div>
        <div className="skill-actions">
          <Button
            variant="outline"
            disabled={disabled || !snapshot}
            data-skill-import
            onClick={() => void importDraft()}
          >
            <FileInput />
            Import SKILL.md
          </Button>
          <Button
            disabled={disabled || !snapshot}
            data-skill-new
            onClick={() => edit({ skill: null, draft: blankSkill, restore: null })}
          >
            <Plus />
            New skill
          </Button>
        </div>
      </div>
      <SkillNotice state={state} />
      {snapshot && (
        <div className="skill-layout">
          <div className="skill-index panel">
            <div role="group" className="skill-categories" aria-label="Skill category">
              {categories.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={category === value}
                  disabled={disabled}
                  data-skill-category={value}
                  onClick={() => setCategory(value)}
                >
                  {value === 'all'
                    ? 'All'
                    : value === 'core'
                      ? 'Core'
                      : value === 'specialist'
                        ? 'Specialist'
                        : 'Shared'}
                </button>
              ))}
            </div>
            <input
              type="search"
              value={search}
              id="skill-search"
              aria-label="Search skills by name, category or discipline"
              disabled={disabled}
              placeholder="Search skills"
              onChange={(event) => setSearch(event.currentTarget.value)}
            />
            <select
              value={discipline}
              data-skill-discipline
              disabled={disabled}
              aria-label="Filter by discipline"
              onChange={(event) => setDiscipline(event.currentTarget.value)}
            >
              <option value="">All disciplines</option>
              {disciplines.map((value) => (
                <option value={value} key={value}>
                  {value}
                </option>
              ))}
            </select>
            <div className="skill-summary">
              <label className="skill-line cursor-pointer">
                <input
                  type="checkbox"
                  data-skill-archived
                  disabled={disabled}
                  checked={archived}
                  onChange={(event) => {
                    setDiscipline('')
                    navigate(event.target.checked ? { tab: 'skills', archived: '1' } : { tab: 'skills' })
                  }}
                />
                Archived only
              </label>
              <span role="status">
                {filtered.length} of {options.length} skills
              </span>
            </div>
            <div className="skill-nav" key={[search, category, discipline, archived].join('|')}>
              {filtered.map((item) => {
                const v = item.versions[0]!
                return (
                  <button
                    type="button"
                    key={item.id}
                    disabled={disabled}
                    data-skill-card={v.name}
                    aria-pressed={!editor && item.id === skill?.id}
                    onClick={() => {
                      reset()
                      navigate({ ...Object.fromEntries(params), skill: item.id })
                    }}
                  >
                    <strong>{v.name}</strong>
                    <div className="skill-summary">
                      <span>
                        {v.discipline} · v{v.version}
                      </span>
                      <SkillKind skill={item} />
                    </div>
                  </button>
                )
              })}
              {!filtered.length && <p className="skill-muted">No matching skills.</p>}
            </div>
            <hr />
            <strong>Game export</strong>
            {!employeeId ? (
              <p className="skill-muted">Recruit an employee to preview their game files.</p>
            ) : (
              <>
                <select
                  data-export-employee
                  aria-label="Employee to export"
                  value={employeeId}
                  disabled={disabled}
                  onChange={(event) => setTarget(event.currentTarget.value)}
                >
                  {members.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
                </select>
                <Button
                  variant="outline"
                  size="sm"
                  data-preview-export
                  disabled={disabled}
                  onClick={() => void request({ type: 'preview', employeeId })}
                >
                  <Files /> Preview export
                </Button>
              </>
            )}
          </div>
          <div className="skill-detail panel">
            {editor && snapshot.revision !== editor.revision ? (
              <div className="skill-stack">
                <p role="alert">
                  The library changed during editing. Reopen the skill to review its current
                  version.
                </p>
                <Button variant="outline" onClick={() => edit()}>
                  Return to library
                </Button>
              </div>
            ) : editor ? (
              <SkillEditor
                initial={editor.draft}
                affected={
                  editor.skill
                    ? affected(editor.skill, team, snapshot).map((person) => person.name)
                    : null
                }
                restore={editor.restore}
                busy={busy}
                save={(draft) => void save(draft)}
                cancel={() => edit()}
              />
            ) : skill ? (
              <SkillDetail key={skill.id} skill={skill} team={team} state={state} edit={edit} />
            ) : (
              <p className="skill-muted">Change your search or create a skill to get started.</p>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
