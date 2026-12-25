import { useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import {
  Armchair,
  BriefcaseBusiness,
  Crown,
  History,
  LocateFixed,
  Network,
  Unplug,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { deskLabel } from '../../../../shared/seating'
import type { TeamSnapshot } from '../../../../shared/team'
import { Portrait } from './Portrait'
import './profile.css'

interface DrawerProps {
  team: TeamSnapshot
  employeeId: string
  close: () => void
  locate: () => void
}

function ProfileDetails({ team, employeeId, locate }: Omit<DrawerProps, 'close'>) {
  const employee = team.employees.find((person) => person.id === employeeId)
  if (!employee)
    return (
      <p className="profile-note" role="status">
        This employee is no longer in the directory.
      </p>
    )
  const member = employee.archived
    ? undefined
    : team.members.find((m) => m.employeeId === employeeId)
  const department = team.departments.find((d) => d.id === member?.departmentId)
  const lead = department?.leadId === employeeId
  const projectLead = team.leadId === employeeId
  const history = team.history.filter((event) => event.employeeId === employeeId)
  const person = (id: string | null) =>
    team.employees.find((p) => p.id === id)?.name ?? 'Unassigned'

  return (
    <>
      <div className="profile-identity">
        <Portrait
          id={employee.id}
          name={employee.name}
          colour={employee.colour}
          appearance={employee.appearance}
        />
        <div>
          <h3>{employee.name}</h3>
          <p>{[employee.seniority, employee.role].filter(Boolean).join(' · ')}</p>
          <div className="profile-badges">
            {member && projectLead && (
              <span>
                <Crown /> Project lead
              </span>
            )}
            {member && lead && (
              <span>
                <Crown /> Department lead
              </span>
            )}
            {(!member || (!projectLead && !lead)) && (
              <span>
                {employee.archived ? 'Archived' : member ? 'Project member' : 'Directory only'}
              </span>
            )}
          </div>
        </div>
      </div>
      {member && (
        <div className="profile-location">
          <div>
            <Armchair aria-hidden="true" size={17} />
            {member.desk === null ? 'Unseated' : deskLabel(member.desk)}
          </div>
          <Button size="sm" data-locate-profile onClick={locate}>
            <LocateFixed />
            {member.desk === null ? 'Assign a desk' : 'Locate in Studio'}
          </Button>
        </div>
      )}
      <section>
        <h4>
          <Network />
          This project
        </h4>
        {member ? (
          <dl>
            <dt>Role</dt>
            <dd>{member.role}</dd>
            <dt>Department</dt>
            <dd>{department?.name ?? 'Unassigned'}</dd>
            {department && (
              <>
                <dt>Department lead</dt>
                <dd>{person(department.leadId)}</dd>
              </>
            )}
            <dt>Project lead</dt>
            <dd>{person(team.leadId)}</dd>
            <dt>Reports to</dt>
            <dd>{person(member.managerId)}</dd>
            <dt>Allocation</dt>
            <dd className="profile-allocation">
              <meter min={0} max={100} value={member.allocation} aria-label="Project allocation" />
              {member.allocation}%
            </dd>
          </dl>
        ) : (
          <p className="profile-note">
            {employee.archived
              ? 'This employee is archived. Restore the profile before recruiting them.'
              : 'This employee has not joined the current project.'}
          </p>
        )}
      </section>
      <section>
        <h4>
          <BriefcaseBusiness />
          Duties and skills
        </h4>
        {employee.specialisation && (
          <strong className="profile-specialty">{employee.specialisation}</strong>
        )}
        <p className={employee.responsibilities ? 'profile-copy' : 'profile-note'}>
          {employee.responsibilities || 'No responsibilities recorded.'}
        </p>
        {employee.personality && (
          <details>
            <summary>Personality</summary>
            <p className="profile-copy">{employee.personality}</p>
          </details>
        )}
        <dl>
          <dt>Skills</dt>
          <dd className="profile-note">No skills assigned</dd>
          <dt>Assignments</dt>
          <dd className="profile-note">No tasks assigned</dd>
        </dl>
      </section>
      <section>
        <h4>
          <Unplug />
          Activity
        </h4>
        <dl>
          <dt>Status</dt>
          <dd>Unknown</dd>
          <dt>Runtime</dt>
          <dd className="profile-note">Not connected</dd>
        </dl>
      </section>
      <section>
        <h4>
          <History />
          Recent project history
        </h4>
        {!history.length ? (
          <p className="profile-note">No recent entries for this employee.</p>
        ) : (
          <ol className="profile-history">
            {history.map((event) => (
              <li key={event.id}>
                <p>{event.message}</p>
                <time dateTime={event.at}>{new Date(event.at).toLocaleString()}</time>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  )
}

export function ProfileDrawer({ team, employeeId, close, locate }: DrawerProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = dialog.current!
    const opener = document.activeElement
    el.showModal()
    return () => {
      el.close()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [employeeId])

  return createPortal(
    <dialog
      className="profile-drawer"
      ref={dialog}
      data-profile={employeeId}
      aria-labelledby="employee-profile-title"
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault()
        event.stopPropagation()
        close()
      }}
    >
      <div className="profile-heading">
        <h2 id="employee-profile-title">Employee profile</h2>
        <Button
          variant="outline"
          size="sm"
          aria-label="Close profile"
          data-close-profile
          onClick={close}
        >
          <X />
        </Button>
      </div>
      <div
        className="profile-scroll"
        key={employeeId}
        tabIndex={0}
        role="region"
        aria-label="Profile details"
      >
        <ProfileDetails team={team} employeeId={employeeId} locate={locate} />
      </div>
    </dialog>,
    document.body,
  )
}
