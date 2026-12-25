import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  AudioLines,
  Box,
  BrainCircuit,
  Clapperboard,
  ClipboardList,
  CodeXml,
  DraftingCompass,
  Layers,
  Monitor,
  Mountain,
  NotebookPen,
  PersonStanding,
  ShieldCheck,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import type {
  Department,
  DepartmentFields,
  Employee,
  Membership,
  TeamMutation,
  TeamSnapshot,
} from '../../../../shared/team'

import { CapacitySummary } from './StatusBadge'
import { presets, workforce } from '../../../../shared/workforce'

const icons = {
  Layers,
  ClipboardList,
  DraftingCompass,
  CodeXml,
  BrainCircuit,
  Mountain,
  PersonStanding,
  Clapperboard,
  AudioLines,
  Monitor,
  ShieldCheck,
  Box,
  NotebookPen,
}

const blank: DepartmentFields = { name: '', icon: 'Layers', colour: '#bafa34', description: '' }

export function DepartmentIcon({ dept }: { dept: DepartmentFields }) {
  const Icon = Object.hasOwn(icons, dept.icon) ? icons[dept.icon as keyof typeof icons] : Layers
  return (
    <span className="dept-icon" style={{ color: dept.colour }}>
      <Icon aria-hidden="true" />
    </span>
  )
}

export function missingPresets(team: TeamSnapshot) {
  return presets.flatMap((preset) => {
    const current = team.departments.find(
      (d) => d.name.trim().normalize('NFC').toLowerCase() === preset.name.toLowerCase(),
    )
    if (!current) return [{ dept: preset, action: 'Create and staff' }]
    if (!team.members.some((member) => member.departmentId === current.id)) {
      return [{ dept: current, action: 'Recruit member' }]
    }
    if (!current.leadId) return [{ dept: current, action: 'Appoint lead' }]
    const available = workforce.some(person =>
      person.department === preset.name &&
      team.employees.some(e => e.id === person.id && !e.archived) &&
      !team.members.some(m => m.employeeId === person.id))
    return available ? [{ dept: current, action: 'Recruit core staff' }] : []
  })
}

export type Editor =
  | { kind: 'fill'; missing: ReturnType<typeof missingPresets> }
  | { kind: 'release'; department: Department; member: Membership }
  | { kind: 'department'; department: Department | null }
  | { kind: 'retire'; department: Department }
  | { kind: 'assignment'; member: Membership; target: string | null }
  | { kind: 'history' }

interface EditorProps {
  editor: Editor
  team: TeamSnapshot
  employees: Map<string, Employee>
  busy: boolean
  error: string | null
  dismiss: () => void
  save: (action: TeamMutation) => Promise<void>
}

function DepartmentFieldsEditor({
  department,
  save,
}: {
  department: Department | null
  save: EditorProps['save']
}) {
  const [fields, setFields] = useState<DepartmentFields>(() => {
    if (!department) return blank
    const { name, icon, colour, description } = department
    return { name, icon, colour, description }
  })
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void save(
          department
            ? { type: 'editDepartment', departmentId: department.id, fields }
            : { type: 'addDepartment', fields },
        )
      }}
    >
      {!department && (
        <label>
          Start from a preset
          <select
            data-dept-preset
            defaultValue=""
            onChange={(e) => setFields(presets.find((p) => p.name === e.target.value) ?? blank)}
          >
            <option value="">Custom department</option>
            {presets.map((p) => (
              <option key={p.name}>{p.name}</option>
            ))}
          </select>
        </label>
      )}
      <label>
        Department name
        <input
          id="dept-name"
          required
          maxLength={80}
          value={fields.name}
          onChange={(e) => setFields({ ...fields, name: e.target.value })}
        />
      </label>
      <div className="dept-style">
        <DepartmentIcon dept={fields} />
        <label>
          Icon
          <select
            id="dept-icon"
            value={fields.icon}
            onChange={(e) => setFields({ ...fields, icon: e.target.value })}
          >
            {Object.keys(icons).map((icon) => (
              <option key={icon} value={icon}>
                {icon.replace(/([a-z])([A-Z])/g, '$1 $2')}
              </option>
            ))}
          </select>
        </label>
        <label>
          Colour
          <input
            id="dept-colour"
            type="color"
            value={fields.colour}
            onChange={(e) => setFields({ ...fields, colour: e.target.value })}
          />
        </label>
      </div>
      <label>
        Description
        <textarea
          id="dept-description"
          maxLength={1000}
          rows={3}
          value={fields.description}
          onChange={(e) => setFields({ ...fields, description: e.target.value })}
        />
      </label>
      <Button type="submit" data-save-department disabled={!fields.name.trim()}>
        {department ? 'Save changes' : 'Create department'}
      </Button>
    </form>
  )
}

// A manager cannot be this employee or anyone reporting to them, even indirectly.
function blockedManagers(team: TeamSnapshot, employeeId: string) {
  const blocked = new Set([employeeId])
  for (const id of blocked) {
    for (const m of team.members) if (m.managerId === id) blocked.add(m.employeeId)
  }
  return blocked
}

function AssignmentEditor({
  team,
  employees,
  member,
  target,
  save,
}: Pick<EditorProps, 'team' | 'employees' | 'save'> & {
  member: Membership
  target: string | null
}) {
  const [dept, setDept] = useState(target)
  const [allocation, setAllocation] = useState<number | null>(member.allocation)
  const current = team.departments.find((d) => d.id === member.departmentId)
  const blocked = blockedManagers(team, member.employeeId)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const values = new FormData(e.currentTarget)
        void save({
          type: 'assign',
          employeeId: member.employeeId,
          departmentId: dept,
          role: String(values.get('role')).trim(),
          managerId: String(values.get('manager') ?? '') || null,
          allocation: Number(values.get('allocation')),
        })
      }}
    >
      <label>
        Department
        <select
          id="member-department"
          value={dept ?? ''}
          onChange={(e) => setDept(e.target.value || null)}
        >
          <option value="">Unassigned</option>
          {team.departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </label>
      {current && current.id !== dept && (
        <p className="text-amber-200">
          Moving from {current.name}{' '}
          {current.leadId === member.employeeId
            ? 'will leave that department without a lead.'
            : 'will keep the reporting line shown below.'}
        </p>
      )}
      <label>
        Role in this game
        <input id="member-role" name="role" defaultValue={member.role} required maxLength={80} />
      </label>
      <label>
        Reports to
        <select id="member-manager" name="manager" defaultValue={member.managerId ?? ''}>
          <option value="">No manager</option>
          {team.members
            .filter((m) => !blocked.has(m.employeeId))
            .map((m) => (
              <option key={m.id} value={m.employeeId}>
                {employees.get(m.employeeId)?.name} · {m.role}
              </option>
            ))}
        </select>
      </label>
      <label>
        Allocation to this game (%)
        <input
          id="member-allocation"
          name="allocation"
          type="number"
          min={0}
          max={100}
          step={1}
          required
          defaultValue={member.allocation}
          aria-describedby="member-capacity"
          onChange={(event) =>
            setAllocation(
              event.currentTarget.validity.valid ? event.currentTarget.valueAsNumber : null,
            )
          }
        />
      </label>
      <p className="text-sm text-muted-foreground" id="member-capacity" role="status">
        Other games {member.otherAllocation}% ·{' '}
        {allocation === null ? (
          'Enter a percentage from 0 to 100'
        ) : (
          <CapacitySummary allocation={allocation} otherAllocation={member.otherAllocation} />
        )}
      </p>
      <Button type="submit" data-save-assignment>
        Save assignment
      </Button>
    </form>
  )
}

export function DepartmentDialog({
  editor,
  team,
  employees,
  busy,
  error,
  dismiss,
  save,
}: EditorProps) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  let heading: string
  let body: ReactNode
  switch (editor.kind) {
    case 'department':
      heading = editor.department ? 'Edit department' : 'New department'
      body = <DepartmentFieldsEditor department={editor.department} save={save} />
      break
    case 'assignment':
      heading = 'Assignment · ' + employees.get(editor.member.employeeId)?.name
      body = (
        <AssignmentEditor
          team={team}
          employees={employees}
          member={editor.member}
          target={editor.target}
          save={save}
        />
      )
      break
    case 'fill':
      heading = 'Fill missing departments?'
      body = (
        <div className="grid gap-4">
          {editor.missing.length > 0 && (
            <>
              <p>
                Available core specialists join their departments. Vacant lead roles go to current members first.
              </p>
              <ul className="dept-fill-list">
                {editor.missing.map(({ dept, action }) => (
                  <li className="dept-line" key={dept.name}>
                    <DepartmentIcon dept={dept} />
                    <span className="mr-auto font-semibold">{dept.name}</span>
                    <span className="text-xs text-muted-foreground">{action}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {!team.leadId && <p>Production will provide the project lead.</p>}
          <p className="text-muted-foreground">
            Current members keep their assignments. Existing leads and custom departments stay
            unchanged.
          </p>
          <div className="dept-line justify-end">
            <Button variant="outline" onClick={dismiss}>
              Cancel
            </Button>
            <Button data-confirm-fill onClick={() => void save({ type: 'fillDepartments' })}>
              Fill missing departments
            </Button>
          </div>
        </div>
      )
      break
    case 'release': {
      const { employeeId, role, managerId, allocation } = editor.member
      const name = employees.get(employeeId)?.name
      heading = 'Unassign ' + name + ' from ' + editor.department.name + '?'
      body = (
        <div className="grid gap-4">
          <p>
            {name} stays on the project with the same role, manager and {allocation}% allocation.
          </p>
          {editor.department.leadId === employeeId && (
            <p className="text-amber-200">
              {editor.department.name} will be left without a department lead.
            </p>
          )}
          <div className="dept-line justify-end">
            <Button variant="outline" onClick={dismiss}>
              Cancel
            </Button>
            <Button
              data-confirm-release
              onClick={() =>
                void save({
                  type: 'assign',
                  employeeId,
                  departmentId: null,
                  role,
                  managerId,
                  allocation,
                })
              }
            >
              Unassign
            </Button>
          </div>
        </div>
      )
      break
    }
    case 'retire':
      heading = 'Retire ' + editor.department.name + '?'
      body = (
        <div className="grid gap-4">
          <p>This empty department will leave the project. Its history will remain available.</p>
          <Button
            data-confirm-retire
            variant="outline"
            className="text-destructive"
            onClick={() =>
              void save({ type: 'retireDepartment', departmentId: editor.department.id })
            }
          >
            Retire department
          </Button>
        </div>
      )
      break
    case 'history':
      heading = 'Team history'
      body = team.history.length ? (
        <ol data-history-events className="divide-y">
          {team.history.map((event) => (
            <li key={event.id} className="py-3">
              <time dateTime={event.at} className="text-muted-foreground text-xs">
                {new Date(event.at).toLocaleString()}
              </time>
              <p>{event.message}</p>
            </li>
          ))}
        </ol>
      ) : (
        <p>No team changes recorded in this game.</p>
      )
  }
  return (
    <dialog
      ref={ref}
      className="dept-modal panel"
      aria-labelledby="dept-dialog-title"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) dismiss()
      }}
    >
      <div className="dept-line mb-4">
        <h2 className="mr-auto text-lg font-semibold" id="dept-dialog-title">
          {heading}
        </h2>
        <Button size="sm" variant="outline" disabled={busy} aria-label="Close" onClick={dismiss}>
          <X />
        </Button>
      </div>
      <fieldset disabled={busy}>{body}</fieldset>
      {error && (
        <p role="alert" className="mt-3 text-destructive">
          {error}
        </p>
      )}
    </dialog>
  )
}
