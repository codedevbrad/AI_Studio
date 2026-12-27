import { RunLinks } from '@/features/operations/RunTimeline'
import { ActivityIndicator } from '@/features/activity/ActivityIndicator'
import type { EmployeeState } from '../../../../shared/activity-state'
import { useLayoutEffect, useRef, useState } from 'react'
import { useParams } from 'react-router'
import { createPortal } from 'react-dom'
import {
  Armchair,
  BriefcaseBusiness,
  Crown,
  Gauge,
  History,
  LocateFixed,
  Network,
  Unplug,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { deskLabel } from '../../../../shared/seating'
import {
  manualStatuses,
  type Membership,
  type TeamMutation,
  type TeamSnapshot,
} from '../../../../shared/team'
import { CapacitySummary, StatusBadge, statusName } from './StatusBadge'
import { LinkedActivity } from '@/features/activity/LinkedActivity'
import { ProfileQueue } from './ProfileQueue'
import { queueSize } from './task-queues'
import type { Queues } from './useEmployeeQueues'
import { ProfileSkills } from './ProfileSkills'
import { Portrait } from './Portrait'
import './profile.css'

interface DrawerProps {
  activity?: EmployeeState | undefined
  team: TeamSnapshot
  employeeId: string
  run: (mutation: TeamMutation) => Promise<boolean>
  busy: boolean
  error: string | null
  close: () => void
  locate: () => void
  queues: Queues
  queueFrom: 'team' | 'studio'
  openQueue: boolean
}

function Capacity({ member }: { member: Membership }) {
  const { allocation, otherAllocation } = member
  return (
    <section>
      <div className="profile-capacity">
        <h4>
          <Gauge />
          Planned workload
        </h4>
        <strong data-capacity>
          <CapacitySummary allocation={allocation} otherAllocation={otherAllocation} />
        </strong>
      </div>
      <div className="profile-load" aria-hidden="true">
        <span style={{ width: allocation + '%' }} />
        <span style={{ width: Math.min(otherAllocation, 100 - allocation) + '%' }} />
      </div>
      <div className="profile-key">
        <span>
          This game <strong>{allocation}%</strong>
        </span>
        <span>
          Other games <strong>{otherAllocation}%</strong>
        </span>
      </div>
    </section>
  )
}

function ProfileDetails({
  activity,
  team,
  employeeId,
  locate,
  run,
  busy,
  error,
}: Omit<DrawerProps, 'close' | 'queues' | 'queueFrom' | 'openQueue'>) {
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
          <Button size="sm" disabled={busy} data-locate-profile onClick={locate}>
            <LocateFixed />
            {member.desk === null ? 'Assign a desk' : 'Locate in Studio'}
          </Button>
        </div>
      )}
      {member && <Capacity member={member} />}
      <section>
        <div className="profile-activity">
          <h4>
            <Unplug />
            Activity
          </h4>
          <span className="profile-note" data-observed>
            Agent runtime · Not connected
          </span>
        </div>
        {member ? (
          <>
            <div role="status">
              <ActivityIndicator state={activity} />
            </div>
            <div className="profile-status">
              <label htmlFor="profile-status">Manual status</label>
              <select
                id="profile-status"
                data-manual-status
                value={member.status ?? ''}
                aria-disabled={busy}
                aria-describedby="profile-status-note"
                onChange={(event) => {
                  if (busy) return
                  const status =
                    manualStatuses.find((value) => value === event.currentTarget.value) ?? null
                  if (status !== member.status) void run({ type: 'status', employeeId, status })
                }}
              >
                <option value="">Unset</option>
                {manualStatuses.map((status) => (
                  <option key={status} value={status}>
                    {statusName(status)}
                  </option>
                ))}
              </select>
              <span role="status">
                <StatusBadge compact status={member.status} />
              </span>
            </div>
            <p className="profile-note text-xs" id="profile-status-note">
              Manual status overrides reports. Active rehearsals stay visible until confirmed
              stopped. Choose Unset to follow reports.
            </p>
            {error && (
              <p className="text-destructive" role="alert">
                {error}
              </p>
            )}
          </>
        ) : (
          <p className="profile-note">No project status.</p>
        )}
      </section>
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
          Duties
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

export function ProfileDrawer({ close, ...props }: DrawerProps) {
  const { employeeId, busy, team, queues, queueFrom, openQueue } = props
  const { projectId } = useParams()
  const employee = team.employees.find((e) => e.id === employeeId && !e.archived)
  const member = employee && team.members.find((m) => m.employeeId === employeeId)
  const count = queueSize(queues.board?.byEmployee.get(employeeId))
  const [view, setView] = useState<'overview' | 'queue' | 'skills' | 'activity' | 'runs'>(
    openQueue ? 'queue' : 'overview',
  )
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
        if (!busy) close()
      }}
    >
      <div className="profile-heading">
        <h2 id="employee-profile-title">Employee profile</h2>
        <Button
          variant="outline"
          size="sm"
          aria-label="Close profile"
          disabled={busy}
          data-close-profile
          onClick={close}
        >
          <X />
        </Button>
      </div>
      <div className="profile-tabs" role="group" aria-label="Employee profile views">
        <button
          type="button"
          aria-pressed={view === 'overview'}
          data-profile-overview
          onClick={() => setView('overview')}
        >
          Overview
        </button>
        {member && (
          <button
            type="button"
            aria-pressed={view === 'queue'}
            data-profile-queue
            disabled={busy}
            onClick={() => setView('queue')}
          >
            Queue{count > 0 && ' · ' + count}
          </button>
        )}
        <button
          type="button"
          aria-pressed={view === 'skills'}
          data-profile-skills
          onClick={() => setView('skills')}
        >
          Skills &amp; agent
        </button>
        {projectId && (
          <button
            type="button"
            data-profile-runs
            aria-pressed={view === 'runs'}
            disabled={busy}
            onClick={() => setView('runs')}
          >
            Runs
          </button>
        )}
        {projectId && (
          <button
            type="button"
            data-profile-activity
            aria-pressed={view === 'activity'}
            disabled={busy}
            onClick={() => setView('activity')}
          >
            Activity
          </button>
        )}
      </div>
      <div
        className="profile-scroll"
        key={employeeId + view}
        tabIndex={0}
        role="region"
        aria-label="Profile details"
      >
        {view === 'runs' ? (
          <RunLinks employeeId={employeeId} />
        ) : view === 'activity' ? (
          <LinkedActivity key={employeeId} employeeId={employeeId} />
        ) : view === 'queue' && employee && member ? (
          <ProfileQueue
            name={employee.name}
            member={member}
            queues={queues}
            queueFrom={queueFrom}
          />
        ) : view === 'skills' ? (
          projectId ? (
            <ProfileSkills projectId={projectId} team={props.team} employeeId={employeeId} />
          ) : (
            <p role="alert">Open a game to review skills.</p>
          )
        ) : (
          <ProfileDetails {...props} />
        )}
      </div>
    </dialog>,
    document.body,
  )
}
