import { ActivityIndicator } from '@/features/activity/ActivityIndicator'
import type { EmployeeState } from '../../../../shared/activity-state'
import { useState } from 'react'
import {
  Archive,
  ArchiveRestore,
  ChevronRight,
  Crown,
  LayoutGrid,
  List,
  ListChecks,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react'
import type { Employee, TeamMutation, TeamSnapshot } from '../../../../shared/team'
import { Button } from '@/components/ui/button'
import { EmployeeDialog, EmployeeEditor } from './EmployeeEditor'
import { CapacitySummary, StatusBadge } from './StatusBadge'
import { Portrait } from './Portrait'
import { filtered, initialFilters, roster, type DirectoryView } from './people'
import { queueSize } from './task-queues'
import type { Queues } from './useEmployeeQueues'
import './directory.css'

type Modal =
  | { type: 'create' }
  | { type: 'edit'; employee: Employee }
  | { type: 'remove' | 'archive'; employee: Employee }

type Props = {
  activity: ReadonlyMap<string, EmployeeState>
  team: TeamSnapshot
  view: DirectoryView
  projectName: string
  recruiting: boolean
  openRecruitment: () => void
  openProfile: (employeeId: string, queue?: boolean) => void
  queues: Queues
  busy: boolean
  run: (action: TeamMutation) => Promise<boolean>
  error: string | null
}

export function Directory({
  activity,
  team,
  view,
  busy,
  run,
  error,
  projectName,
  recruiting,
  openRecruitment,
  openProfile,
  queues,
}: Props) {
  const [layout, setLayout] = useState<'grid' | 'list'>('grid')
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState(() =>
    recruiting ? { ...initialFilters, availability: 'Not on team' } : initialFilters,
  )
  const [discipline, setDiscipline] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [modal, setModal] = useState<Modal>()
  const [notice, setNotice] = useState('')
  const rows = roster(team, view)
  const results = filtered(rows, search, filters).filter(
    (row) => !discipline || row.discipline === discipline,
  )
  const specialties = Array.from(
    new Set(rows.flatMap((row) => (row.discipline ? [row.discipline] : []))),
  ).sort()
  const emptyTeam = view === 'team' && !rows.length
  const candidates = team.employees.filter((e) => !e.archived)
  const availableOnly = filters.availability === 'Not on team'
  const allRecruited = availableOnly && rows.every((r) => r.member)
  const active = Object.values(filters).filter(Boolean).length
  const archived = view === 'archived'
  function reset() {
    setFilters(initialFilters)
    setDiscipline('')
    setSearch('')
  }
  function filter(key: keyof typeof filters, title: string, options: string[]) {
    return (
      <label className="emp-field">
        {title}
        <select
          id={'employee-filter-' + key}
          value={filters[key]}
          onChange={(e) => setFilters({ ...filters, [key]: e.target.value })}
        >
          <option value="">All</option>
          {options.map((value) => (
            <option key={value} value={value}>
              {key === 'department'
                ? (team.departments.find((d) => d.id === value)?.name ?? 'Unassigned')
                : value}
            </option>
          ))}
        </select>
      </label>
    )
  }
  async function submit(action: TeamMutation) {
    setNotice('')
    if (busy || !(await run(action))) return
    setModal(undefined)
    if (action.type === 'create') {
      reset()
      setNotice(
        action.join ? 'Employee added to this team.' : 'Profile saved in the studio directory.',
      )
    }
    if (action.type === 'restore')
      setNotice('Profile restored to the directory. Recruit them to join this team.')
    if (action.type === 'remove')
      setNotice('Membership ended. The employee remains in the studio directory.')
    if (action.type === 'archive') setNotice('Employee archived across all games.')
    if (action.type === 'recruit') {
      const name = rows.find((row) => row.employee.id === action.employeeId)?.employee.name
      setNotice((name ?? 'Employee') + ' joined ' + projectName + '.')
    }
  }
  const actions = !archived && (
    <div className="emp-add-actions">
      {view === 'team' && (
        <Button data-open-recruitment disabled={busy} onClick={openRecruitment}>
          <UserPlus /> Recruit employee
        </Button>
      )}
      <Button
        variant="outline"
        disabled={busy}
        data-new-employee
        onClick={() => setModal({ type: 'create' })}
      >
        <Plus /> Create manually
      </Button>
    </div>
  )
  return (
    <div className="emp-directory">
      {!emptyTeam && (
        <div className="emp-controls">
          <label className="emp-search">
            <Search size={17} />
            <input
              id="employee-search"
              aria-label="Search employees"
              type="search"
              value={search}
              placeholder="Search name, role or specialisation"
              onChange={(e) => {
                setSearch(e.target.value)
                setNotice('')
              }}
            />
          </label>
          <Button
            variant="outline"
            data-toggle-filters
            aria-controls="employee-filters"
            aria-expanded={showFilters}
            onClick={() => setShowFilters(!showFilters)}
          >
            <SlidersHorizontal /> Filters {active > 0 && '(' + active + ')'}
          </Button>
          <div className="emp-layout" role="group" aria-label="Employee layout">
            <button
              data-employee-layout="grid"
              aria-label="Grid"
              title="Grid"
              aria-pressed={layout === 'grid'}
              onClick={() => setLayout('grid')}
            >
              <LayoutGrid size={16} />
            </button>
            <button
              data-employee-layout="list"
              aria-label="List"
              title="List"
              aria-pressed={layout === 'list'}
              onClick={() => setLayout('list')}
            >
              <List size={17} />
            </button>
          </div>
          {actions}
        </div>
      )}
      {view === 'directory' && (
        <div className="emp-recruit-options">
          <label className="emp-only">
            <input
              data-unrecruited
              type="checkbox"
              checked={availableOnly}
              onChange={(e) =>
                setFilters({ ...filters, availability: e.target.checked ? 'Not on team' : '' })
              }
            />
            Not on this team
          </label>
          {specialties.length > 0 && (
            <label className="emp-field">
              <select
                id="employee-discipline"
                aria-label="Studio discipline"
                value={discipline}
                onChange={(e) => setDiscipline(e.target.value)}
              >
                <option value="">All disciplines</option>
                {specialties.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
      <div className="panel emp-filters" id="employee-filters" hidden={!showFilters}>
        {filter(
          'role',
          view === 'team' ? 'Project role' : 'Studio role',
          [...new Set(rows.map((r) => r.role))].sort(),
        )}
        {!archived && (
          <>
            {filter('department', 'Project department', [
              'none',
              ...team.departments.map((d) => d.id),
            ])}
            {filter('availability', 'Project allocation', [
              'Unallocated',
              'Partly allocated',
              'Fully allocated',
              ...(view === 'directory' ? ['Not on team'] : []),
            ])}
            {filter('leadership', 'Leadership', ['Project lead', 'Department lead', 'Non-lead'])}
            {filter('seating', 'Seating', ['Seated', 'Unseated'])}
            <p className="col-span-full text-xs text-muted-foreground">
              Allocation filters apply to {projectName}. Free capacity includes all active games.
            </p>
          </>
        )}
      </div>
      <div className="flex items-center flex-wrap gap-3 text-sm text-muted-foreground">
        <span role="status">
          {results.length} of {rows.length} {rows.length === 1 ? 'employee' : 'employees'}
        </span>
        {(active > 0 || search || discipline) && (
          <button className="cursor-pointer text-primary" data-reset-filters onClick={reset}>
            Reset filters
          </button>
        )}
        {notice && (
          <span role="status" className="text-primary">
            {notice}
          </span>
        )}
      </div>
      {!results.length && (
        <div className="panel emp-empty">
          {emptyTeam && candidates.length > 0 ? (
            <div className="emp-preview">
              {candidates.slice(0, 3).map((e) => (
                <Portrait
                  key={e.id}
                  id={e.id}
                  appearance={e.appearance}
                  name={e.name}
                  colour={e.colour}
                />
              ))}
            </div>
          ) : (
            <Users size={32} className="text-primary" />
          )}
          <h3>
            {rows.length
              ? allRecruited
                ? 'Everyone is on the team'
                : 'No matches'
              : archived
                ? 'No archived employees'
                : view === 'team'
                  ? 'Build your team'
                  : 'Your directory is empty'}
          </h3>
          <p>
            {rows.length
              ? allRecruited
                ? 'Clear the filter to see current team members.'
                : 'Try another search or clear the filters.'
              : archived
                ? 'Archived profiles will appear here.'
                : view === 'team'
                  ? candidates.length
                    ? 'Recruit from ' +
                      candidates.length +
                      ' existing studio ' +
                      (candidates.length === 1 ? 'profile' : 'profiles') +
                      ' or create your own.'
                    : 'Create an employee or restore a profile from Archived.'
                  : 'Add a shared employee profile to recruit into your games.'}
          </p>
          {emptyTeam && actions}
        </div>
      )}
      <div className="emp-cards" data-layout={layout}>
        {results.map(
          ({ employee: e, member, role, department, discipline, projectLead, departmentLead }) => (
            <article
              key={e.id}
              className="panel emp-card"
              data-employee-id={e.id}
              aria-label={e.name}
            >
              <div className="emp-intro profile-link">
                <Portrait id={e.id} appearance={e.appearance} name={e.name} colour={e.colour} />
                <div className="min-w-0">
                  <h3 title={e.name} className="truncate text-base font-semibold">
                    {e.name}
                  </h3>
                  <div title={role} className="truncate text-sm text-muted-foreground">
                    {role}
                  </div>
                </div>
                <button
                  type="button"
                  data-open-profile={e.id}
                  aria-label={'View profile for ' + e.name}
                  aria-haspopup="dialog"
                  title="View profile"
                  disabled={busy}
                  onClick={() => openProfile(e.id)}
                >
                  <ChevronRight aria-hidden="true" size={17} />
                </button>
              </div>
              <div className="emp-meta text-xs">
                {view === 'directory' && discipline && (
                  <span className="emp-tag" title="Studio discipline">
                    {discipline}
                  </span>
                )}
                {member && view === 'team' && (
                  <span className="emp-tag">{department?.name ?? 'No department'}</span>
                )}
                {view === 'directory' &&
                  (member ? (
                    <span className="emp-tag text-primary">On team</span>
                  ) : (
                    <span className="emp-tag">Not on team</span>
                  ))}
                {archived && <span className="emp-tag">Archived</span>}
                {member && (
                  <CapacitySummary
                    allocation={member.allocation}
                    otherAllocation={member.otherAllocation}
                  />
                )}
                {member?.status && <StatusBadge status={member.status} />}
                {member && (!member.status || activity.get(e.id)?.origin === 'simulation' || activity.get(e.id)?.origin === 'live') && (
                  <ActivityIndicator state={activity.get(e.id)} />
                )}
                {member && queues.board?.byEmployee.has(e.id) && (
                  <button
                    type="button"
                    className="emp-tag cursor-pointer text-primary hover:underline focus-visible:outline-2"
                    data-open-queue={e.id}
                    aria-haspopup="dialog"
                    aria-label={'View task queue for ' + e.name}
                    disabled={busy}
                    onClick={() => openProfile(e.id, true)}
                  >
                    <ListChecks size={14} aria-hidden="true" />
                    Queue · {queueSize(queues.board.byEmployee.get(e.id))}
                  </button>
                )}
                {projectLead && (
                  <span className="emp-tag text-primary">
                    <Crown size={12} /> Project lead
                  </span>
                )}
                {departmentLead && (
                  <span className="emp-tag text-primary">
                    <Crown size={12} /> Department lead
                  </span>
                )}
                {e.specialisation && (
                  <span title={e.specialisation} className="truncate">
                    {e.specialisation}
                  </span>
                )}
              </div>
              <div className="emp-actions">
                {archived ? (
                  <Button
                    size="sm"
                    variant="outline"
                    data-restore-employee
                    disabled={busy}
                    onClick={() => void submit({ type: 'restore', employeeId: e.id })}
                  >
                    <ArchiveRestore /> Restore
                  </Button>
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      data-edit-employee
                      onClick={() => setModal({ type: 'edit', employee: e })}
                    >
                      <Pencil /> Edit
                    </Button>
                    {member ? (
                      <Button
                        size="sm"
                        variant="outline"
                        title="Remove from this game"
                        disabled={busy}
                        data-remove-employee
                        onClick={() => setModal({ type: 'remove', employee: e })}
                      >
                        <UserMinus /> Remove
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        disabled={busy}
                        data-recruit-employee
                        onClick={() => void submit({ type: 'recruit', employeeId: e.id })}
                      >
                        <UserPlus /> Recruit
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      className="ml-auto"
                      disabled={busy}
                      data-archive-employee
                      title="Archive across all games"
                      aria-label={'Archive ' + e.name + ' across all games'}
                      onClick={() => setModal({ type: 'archive', employee: e })}
                    >
                      <Archive />
                    </Button>
                  </>
                )}
              </div>
            </article>
          ),
        )}
      </div>
      {modal &&
        (modal.type === 'create' || modal.type === 'edit' ? (
          <EmployeeEditor
            {...(modal.type === 'edit' ? { initial: modal.employee } : {})}
            busy={busy}
            projectName={projectName}
            join={view === 'team'}
            submit={(action) => void submit(action)}
            close={() => setModal(undefined)}
            error={error}
          />
        ) : (
          <EmployeeDialog
            title={modal.type === 'remove' ? 'Remove from this game?' : 'Archive across all games?'}
            busy={busy}
            close={() => setModal(undefined)}
          >
            <p>
              {modal.type === 'remove' ? (
                <>
                  <strong>{modal.employee.name}</strong> will leave {projectName}. Their studio
                  profile and other memberships will remain.
                </>
              ) : (
                <>
                  <strong>{modal.employee.name}</strong> will leave every game and leadership
                  position. Restoring the profile later returns it to the directory only.
                </>
              )}
            </p>
            {error && (
              <div role="alert" className="text-destructive">
                {error}
              </div>
            )}
            <div className="emp-dialog-actions justify-end">
              <Button disabled={busy} variant="outline" onClick={() => setModal(undefined)}>
                Cancel
              </Button>
              <Button
                disabled={busy}
                data-employee-confirm
                onClick={() => void submit({ type: modal.type, employeeId: modal.employee.id })}
              >
                {modal.type === 'remove' ? 'Remove' : 'Archive'}
              </Button>
            </div>
          </EmployeeDialog>
        ))}
    </div>
  )
}
