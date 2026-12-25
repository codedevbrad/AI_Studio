import { useState } from 'react'
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Crown,
  History,
  Pencil,
  Plus,
  UserRound,
  UserRoundMinus,
  UserRoundPlus,
  UsersRound,
  Users,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Department, Membership, TeamMutation, TeamSnapshot } from '../../../../shared/team'
import { availableFor } from '../../../../shared/staffing'
import { DepartmentDialog, DepartmentIcon, type Editor, missingPresets } from './DepartmentDialog'
import { Portrait } from './Portrait'
import './departments.css'

interface DepartmentsProps {
  team: TeamSnapshot
  projectName: string
  busy: boolean
  run: (action: TeamMutation) => Promise<boolean>
  error: string | null
}

function RecruitMember({
  team,
  department,
  busy,
  run,
}: Pick<DepartmentsProps, 'team' | 'busy' | 'run'> & { department: Department }) {
  const [candidate, setCandidate] = useState('')
  const taken = new Set(team.members.map((m) => m.employeeId))
  const candidates = availableFor(department.name, team.employees, taken)
  const employeeId = candidates.some((person) => person.id === candidate) ? candidate : ''
  return (
    <div className="dept-line dept-recruit">
      <label className="dept-lead">
        <span className="dept-line">
          <UserRoundPlus className="text-primary" />
          Recruit from directory
        </span>
        <select
          data-dept-recruit
          value={employeeId}
          disabled={busy || !candidates.length}
          onChange={(e) => setCandidate(e.target.value)}
        >
          <option value="">
            {candidates.length ? 'Select employee…' : 'No available employees'}
          </option>
          {candidates.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name} · {person.role}
            </option>
          ))}
        </select>
      </label>
      <Button
        data-dept-add
        size="sm"
        disabled={!employeeId || busy}
        onClick={async () => {
          if (await run({ type: 'recruitToDepartment', departmentId: department.id, employeeId })) {
            setCandidate('')
          }
        }}
      >
        <Plus />
        Recruit
      </Button>
    </div>
  )
}

export function Departments({ team, projectName, busy, run, error }: DepartmentsProps) {
  const { departments, members } = team
  const [selected, setSelected] = useState('all')
  const [editor, setEditor] = useState<Editor | null>(null)
  const employees = new Map(team.employees.map((person) => [person.id, person]))
  const department = departments.find((d) => d.id === selected)
  const active = department?.id ?? (selected === 'free' ? 'free' : 'all')
  const visible =
    active === 'all' ? members : members.filter((m) => m.departmentId === (department?.id ?? null))
  const total = visible.reduce((sum, m) => sum + m.allocation, 0)
  const missing = missingPresets(team)
  const index = department ? departments.indexOf(department) : -1

  async function save(action: TeamMutation) {
    if (await run(action)) {
      if (action.type === 'retireDepartment') setSelected('all')
      if (action.type === 'assign' && active !== 'all' && editor?.kind !== 'release')
        setSelected(action.departmentId ?? 'free')
      setEditor(null)
    }
  }

  function lead(group: Department | null, eligible: Membership[]) {
    const value = group ? group.leadId : team.leadId
    return (
      <label className="dept-lead">
        <span className="dept-line">
          <Crown className="text-primary" />
          {group ? 'Department lead' : 'Project lead'}
        </span>
        <select
          disabled={busy || !eligible.length}
          data-department-lead={group ? true : undefined}
          data-project-lead={!group ? true : undefined}
          value={value ?? ''}
          onChange={(e) =>
            void run({
              type: 'lead',
              departmentId: group?.id ?? null,
              employeeId: e.target.value || null,
            })
          }
        >
          <option value="">{eligible.length ? 'No lead assigned' : 'No eligible members'}</option>
          {eligible.map((m) => (
            <option key={m.id} value={m.employeeId}>
              {employees.get(m.employeeId)?.name} · {m.role}
            </option>
          ))}
        </select>
      </label>
    )
  }

  function memberRow(m: Membership) {
    const person = employees.get(m.employeeId)
    if (!person) return null
    const dept = departments.find((d) => d.id === m.departmentId)
    const manager = m.managerId ? employees.get(m.managerId) : null
    return (
      <li className="dept-person" key={m.id}>
        <div className="dept-avatar">
          <Portrait id={person.id} appearance={person.appearance} name={person.name} colour={person.colour} />
        </div>
        <div className="min-w-0">
          <div className="dept-line font-semibold">
            {person.name}
            {team.leadId === person.id && <span className="dept-tag">Project lead</span>}
            {dept?.leadId === person.id && <span className="dept-tag">Department lead</span>}
          </div>
          <p className="text-xs text-muted-foreground">
            {m.role}
            {active === 'all' && ' · ' + (dept?.name ?? 'Unassigned')}
          </p>
        </div>
        <span className="dept-manager text-xs text-muted-foreground">
          {manager ? 'Reports to ' + manager.name : 'No manager'}
        </span>
        <span className="text-xs font-mono" title="Allocation to this game">
          {m.allocation}%
        </span>
        <div className="dept-actions">
          <Button
            data-assign-member={person.id}
            size="sm"
            variant="outline"
            disabled={busy}
            aria-label={'Edit assignment for ' + person.name}
            onClick={() => setEditor({ kind: 'assignment', member: m, target: m.departmentId })}
          >
            Assign
          </Button>
          {department && (
            <Button
              data-dept-release={person.id}
              size="sm"
              variant="outline"
              disabled={busy}
              aria-label={'Unassign ' + person.name + ' from ' + department.name}
              title="Unassign from department"
              onClick={() => setEditor({ kind: 'release', department, member: m })}
            >
              <UserRoundMinus />
            </Button>
          )}
        </div>
      </li>
    )
  }

  return (
    <section className="dept-panel" aria-label={'Departments in ' + projectName}>
      <div className="dept-line dept-bar">
        {lead(null, members)}
        <Button
          data-team-history
          size="sm"
          variant="outline"
          onClick={() => setEditor({ kind: 'history' })}
        >
          <History />
          History
        </Button>
        <Button
          data-fill-departments
          disabled={busy || (!missing.length && !!team.leadId)}
          size="sm"
          variant="outline"
          onClick={() => setEditor({ kind: 'fill', missing })}
        >
          <UsersRound />
          Fill missing departments
        </Button>
        <Button
          data-new-department
          disabled={busy}
          size="sm"
          onClick={() => setEditor({ kind: 'department', department: null })}
        >
          <Plus />
          New department
        </Button>
      </div>

      <div className="dept-layout">
        <div className="panel dept-index">
          <h2 className="dept-heading">Departments · {departments.length}</h2>
          <div>
            <button
              type="button"
              aria-pressed={active === 'all'}
              onClick={() => setSelected('all')}
            >
              <span className="dept-icon">
                <Users />
              </span>
              All members<span>{members.length}</span>
            </button>
            <button
              type="button"
              aria-pressed={active === 'free'}
              onClick={() => setSelected('free')}
            >
              <span className="dept-icon">
                <UserRound />
              </span>
              Unassigned<span>{members.filter((m) => !m.departmentId).length}</span>
            </button>
            {departments.map((d) => (
              <button
                key={d.id}
                type="button"
                data-department={d.id}
                aria-pressed={d.id === active}
                onClick={() => setSelected(d.id)}
              >
                <DepartmentIcon dept={d} />
                {d.name}
                <span>{members.filter((m) => m.departmentId === d.id).length}</span>
              </button>
            ))}
          </div>
          {!departments.length && (
            <p className="px-4 pb-4 text-xs text-muted-foreground">
              Fill missing departments to set up the presets or create a department of your own.
            </p>
          )}
        </div>

        <section className="panel">
          <div className="dept-summary">
            <div className="dept-line">
              {department && <DepartmentIcon dept={department} />}
              <h2 className="mr-auto text-lg font-semibold">
                {department?.name ?? (active === 'free' ? 'Unassigned members' : 'Project roster')}
              </h2>
              {department && (
                <div className="dept-line">
                  <Button
                    data-dept-up
                    disabled={busy || index === 0}
                    variant="outline"
                    size="sm"
                    aria-label="Move department up"
                    title="Move up"
                    onClick={() =>
                      void run({
                        type: 'moveDepartment',
                        direction: -1,
                        departmentId: department.id,
                      })
                    }
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    data-dept-down
                    disabled={busy || index === departments.length - 1}
                    variant="outline"
                    size="sm"
                    aria-label="Move department down"
                    title="Move down"
                    onClick={() =>
                      void run({
                        type: 'moveDepartment',
                        direction: 1,
                        departmentId: department.id,
                      })
                    }
                  >
                    <ArrowDown />
                  </Button>
                  <Button
                    data-edit-department
                    disabled={busy}
                    variant="outline"
                    size="sm"
                    onClick={() => setEditor({ kind: 'department', department })}
                  >
                    <Pencil />
                    Edit
                  </Button>
                  <Button
                    data-retire-department
                    disabled={busy || !!visible.length}
                    variant="outline"
                    size="sm"
                    title={
                      visible.length
                        ? 'Transfer or unassign all members before retiring'
                        : 'Retire department'
                    }
                    onClick={() => setEditor({ kind: 'retire', department })}
                  >
                    <Archive />
                    Retire
                  </Button>
                </div>
              )}
            </div>
            {department?.description && (
              <p className="whitespace-pre-wrap text-muted-foreground">{department.description}</p>
            )}
            {department && (
              <div className="dept-line">
                {lead(department, visible)}
                <select
                  aria-label="Add or transfer member"
                  data-transfer-member
                  disabled={busy || visible.length === members.length}
                  value=""
                  onChange={(e) => {
                    const member = members.find((m) => m.employeeId === e.target.value)
                    if (member) setEditor({ kind: 'assignment', member, target: department.id })
                  }}
                >
                  <option value="" disabled>
                    Transfer from project…
                  </option>
                  {members
                    .filter((m) => m.departmentId !== department.id)
                    .map((m) => (
                      <option key={m.id} value={m.employeeId}>
                        {employees.get(m.employeeId)?.name} ·{' '}
                        {departments.find((d) => d.id === m.departmentId)?.name ?? 'Unassigned'}
                      </option>
                    ))}
                </select>
              </div>
            )}
            {department && (
              <RecruitMember
                key={department.id}
                department={department}
                team={team}
                busy={busy}
                run={run}
              />
            )}
            <div className="dept-line dept-metric">
              <span>
                {visible.length} {visible.length === 1 ? 'member' : 'members'}
              </span>
              {visible.length > 0 && (
                <>
                  <progress
                    aria-label="Allocated capacity"
                    value={total}
                    max={visible.length * 100}
                  />
                  <span>{Math.round(total / visible.length)}% of capacity allocated</span>
                </>
              )}
            </div>
          </div>
          {visible.length ? (
            <ul>{visible.map(memberRow)}</ul>
          ) : (
            <p className="p-5 text-sm text-muted-foreground">
              {department
                ? 'Recruit from the directory or transfer a project member to this department.'
                : !members.length
                  ? 'Recruit employees from the directory or fill the preset departments.'
                  : 'Every member has a department.'}
            </p>
          )}
        </section>
      </div>
      {editor && (
        <DepartmentDialog
          editor={editor}
          team={team}
          employees={employees}
          busy={busy}
          error={error}
          save={save}
          dismiss={() => setEditor(null)}
        />
      )}
    </section>
  )
}
