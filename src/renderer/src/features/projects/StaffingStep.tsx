import { useState } from 'react'
import { ChevronDown, Crown, Minus, Plus, Users, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { availableFor, type StaffingPlan } from '../../../../shared/staffing'
import type { Employee } from '../../../../shared/team'
import { presets } from '../../../../shared/workforce'
import { DepartmentIcon } from '../team/DepartmentDialog'
import { Portrait } from '../team/Portrait'
import './staffing.css'

interface StaffingProps {
  plan: StaffingPlan
  employees: Employee[]
  onChange: (plan: StaffingPlan) => void
}

function Person({ employee }: { employee: Employee }) {
  return (
    <span className="staff-person">
      <Portrait id={employee.id} appearance={employee.appearance} name={employee.name} colour={employee.colour} />
      <span>
        <strong title={employee.name}>{employee.name}</strong>
        <small title={employee.role}>{employee.role}</small>
      </span>
    </span>
  )
}

function choices(employees: Employee[]) {
  return employees.map(({ id, name, role }) => (
    <option value={id} key={id}>
      {name} · {role}
    </option>
  ))
}

export function StaffingStep({ plan, employees, onChange }: StaffingProps) {
  const [expanded, setExpanded] = useState('')
  const active = employees.filter((person) => !person.archived)
  const directory = new Map(active.map((person) => [person.id, person]))
  const taken = new Set(
    plan.groups.flatMap((group) => group.employeeIds).filter((id) => directory.has(id)),
  )
  const vacancies = plan.groups.filter(
    (group) => !group.employeeIds.some((id) => directory.has(id)),
  ).length
  const free = active.length - taken.size
  const shortage = vacancies > free

  function change(department: string, employeeIds: string[]) {
    onChange({
      ...plan,
      groups: plan.groups.map((group) =>
        group.department === department ? { ...group, employeeIds } : group,
      ),
    })
  }

  return (
    <section className="staffing" aria-label="Project staffing">
      <div className="staff-heading">
        <h2>Your studio</h2>
        <span role="status">
          <Users size={15} aria-hidden="true" />
          <b data-staff-count>{taken.size}</b> {taken.size === 1 ? 'employee' : 'employees'}
        </span>
      </div>
      <p className="setup-note">
        Each department starts with a lead and a specialist when available. Production leads the
        project. Technical Art &amp; VFX includes a dedicated effects artist.
      </p>
      {shortage ? (
        <p className="staff-warning" role="alert">
          {active.length < plan.groups.length
            ? 'You need at least ' +
              plan.groups.length +
              ' active employees. Create or restore employees in the directory to fill every department.'
            : 'Remove extra members from staffed departments to fill the remaining lead positions.'}
        </p>
      ) : (
        free <= vacancies && (
          <p className="setup-note" role="status">
            {vacancies
              ? 'Remaining employees are reserved for open lead positions.'
              : taken.size === plan.groups.length
                ? 'Everyone is a department lead. Create or restore employees in the directory to expand your team.'
                : 'Everyone is assigned. Remove an extra member to make them available elsewhere.'}
          </p>
        )
      )}
      <div className="staff-list">
        <div className="staff-row staff-columns" aria-hidden="true">
          <span>Department</span>
          <span>Lead</span>
          <span>Team size</span>
        </div>
        {plan.groups.map(({ department, employeeIds }) => {
          const preset = presets.find((item) => item.name === department)
          const members = employeeIds
            .map((id) => directory.get(id))
            .filter((person) => person !== undefined)
          const ids = members.map((person) => person.id)
          const [lead, ...extras] = members
          const candidates = availableFor(department, active, taken)
          const next = !lead || free > vacancies ? candidates[0] : undefined
          const open = expanded === department

          function recruit(id: string) {
            if (next && candidates.some((person) => person.id === id))
              change(department, [...ids, id])
          }

          function setLead(id: string) {
            if (!id || id === lead?.id) return
            // Promoting a teammate keeps the previous lead in this department.
            if (lead && ids.includes(id)) {
              change(
                department,
                ids.map((current) =>
                  current === lead.id ? id : current === id ? lead.id : current,
                ),
              )
            } else if (candidates.some((person) => person.id === id)) {
              change(department, [id, ...ids.slice(1)])
            }
          }

          return (
            <div className="staff-group" key={department} role="group" aria-label={department}>
              <div className="staff-row">
                <div className="staff-department">
                  {preset && <DepartmentIcon dept={preset} />}
                  <strong>{department}</strong>
                  {department === 'Production' && (
                    <Crown size={15} color="#f7cc68" aria-label="Project lead" role="img" />
                  )}
                </div>
                {lead ? (
                  <Person employee={lead} />
                ) : (
                  <span className="staff-warning">Lead needed</span>
                )}
                <div className="staff-size">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    data-staff-remove={department}
                    aria-label={'Remove last member from ' + department}
                    disabled={!extras.length}
                    onClick={() => change(department, ids.slice(0, -1))}
                  >
                    <Minus />
                  </Button>
                  <span>{members.length}</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    data-staff-add={department}
                    aria-label={'Add employee to ' + department}
                    title={next && 'Add ' + next.name}
                    disabled={!next}
                    onClick={() => next && recruit(next.id)}
                  >
                    <Plus />
                  </Button>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="staff-manage"
                  data-staff-manage={department}
                  aria-label={'Manage ' + department}
                  aria-expanded={open}
                  onClick={() => setExpanded(open ? '' : department)}
                >
                  Manage <ChevronDown aria-hidden="true" />
                </Button>
              </div>
              {extras.length > 0 && (
                <div className="staff-extras">
                  {extras.map((person) => (
                    <div key={person.id}>
                      <Person employee={person} />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        aria-label={'Remove ' + person.name + ' from ' + department}
                        onClick={() =>
                          change(
                            department,
                            ids.filter((id) => id !== person.id),
                          )
                        }
                      >
                        <X />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              {open && (
                <div className="staff-options">
                  <label>
                    Department lead
                    <select
                      data-staff-lead={department}
                      disabled={!extras.length && !candidates.length}
                      value={lead?.id ?? ''}
                      onChange={(event) => setLead(event.target.value)}
                    >
                      {!lead && (
                        <option value="" disabled>
                          Choose a lead
                        </option>
                      )}
                      {members.length > 0 && (
                        <optgroup label="Current team">{choices(members)}</optgroup>
                      )}
                      {candidates.length > 0 && (
                        <optgroup label="Available employees">{choices(candidates)}</optgroup>
                      )}
                    </select>
                  </label>
                  <label>
                    Recruit employee
                    <select
                      data-staff-recruit={department}
                      value=""
                      disabled={!next || !lead}
                      onChange={(event) => recruit(event.target.value)}
                    >
                      <option value="" disabled>
                        {!lead
                          ? 'Choose a lead first'
                          : next
                            ? 'Choose an employee'
                            : 'No available employees'}
                      </option>
                      {next && lead && choices(candidates)}
                    </select>
                  </label>
                  <p>
                    {!candidates.length
                      ? extras.length
                        ? 'Promote a teammate to keep both employees.'
                        : 'No other employees are available to lead this department.'
                      : !lead
                        ? 'Choose an available employee to lead this department.'
                        : 'Promote a teammate to keep both employees. Choosing a lead from outside the team releases the current lead.'}
                  </p>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
