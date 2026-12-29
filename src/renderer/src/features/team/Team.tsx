import { SeatingDialog } from '../studio/loft/SeatingDialog'
import { Departments } from './Departments'
import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { projectURL } from '@/features/projects/common'
import { confirmLeave } from '@/app/drafts'
import { ProfileDrawer } from './ProfileDrawer'
import { Archive, Network, BookUser, Library, RefreshCw, Users } from 'lucide-react'
import { useEmployeeActivity } from '@/features/activity/useEmployeeActivity'
import { useTeam } from './useTeam'
import { useEmployeeQueues } from './useEmployeeQueues'
import type { ProjectView } from '../../../../shared/projects'
import { Button } from '@/components/ui/button'
import { SkillsLibrary } from './SkillsLibrary'
import { Directory } from './Directory'
import './team.css'

const tabs = [
  ['team', 'Project team', Users],
  ['departments', 'Departments', Network],
  ['directory', 'Employee directory', BookUser],
  ['skills', 'Skills Library', Library],
  ['archived', 'Archived', Archive],
] as const

type View = (typeof tabs)[number][0]

export function Team({ project }: { project: ProjectView }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [seating, setSeating] = useState(false)
  const [profile, setProfile] = useState<{ employeeId: string; queue: boolean }>()
  const queues = useEmployeeQueues(project.id)
  const [libraryKey, setLibraryKey] = useState(0)
  const [params, setParams] = useSearchParams()
  const selected = params.get('tab')
  const tab = selected === 'recruit' ? selected : tabs.find(([key]) => key === selected)?.[0] ?? 'team'
  const view = tab === 'recruit' ? 'directory' : tab
  const { team, busy, error, run, refresh, clearError } = useTeam(project.id)
  const activity = useEmployeeActivity(project.id, team)
  useEffect(() => {
    const employeeId = location.state?.queueEmployee
    if (!team || typeof employeeId !== 'string') return
    if (team.members.some((member) => member.employeeId === employeeId)) {
      const opener = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-open-profile]'))
        .find((button) => button.dataset.openProfile === employeeId)
      opener?.focus({ preventScroll: true })
      setProfile({ employeeId, queue: true })
    }
    void navigate(location.pathname, { replace: true, state: null })
  }, [location, navigate, team])
  function openTab(next: View | 'recruit') {
    clearError()
    setParams(next === 'team' ? {} : { tab: next })
  }
  const counts = {
    team: team?.members.length,
    departments: team?.departments.length,
    directory: team?.employees.filter((e) => !e.archived).length,
    archived: team?.employees.filter((e) => e.archived).length,
  }
  return (
    <div className="team-page" data-team-page={view} aria-busy={busy}>
      <div className="team-title">
        <div className="min-w-0">
          <span className="block truncate text-xs font-bold uppercase tracking-widest text-primary">
            {project.name}
          </span>
          <h1>Team management</h1>
        </div>
        {view === 'team' && team && (
          <Button className="ml-auto" variant="outline" size="sm" data-open-seating
            disabled={busy} onClick={() => setSeating(true)}>Manage seating</Button>
        )}
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          aria-label="Refresh team"
          title="Refresh team"
          onClick={() => {
            if (view === 'skills') {
              if (!confirmLeave()) return
              setLibraryKey((key) => key + 1)
            }
            queues.refresh()
            refresh()
          }}
        >
          <RefreshCw />
        </Button>
      </div>
      <div className="team-tabs" role="group" aria-label="Team views">
        {tabs.map(([key, label, Icon]) => (
          <button
            key={key}
            aria-pressed={view === key}
            data-team-view={key}
            disabled={busy}
            onClick={() => openTab(key)}
          >
            <Icon />
            {label}
            {key !== 'skills' && <span>{counts[key] ?? '–'}</span>}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="my-4 text-sm text-amber-200">
          {error}
        </p>
      )}
      {!team && busy && (
        <p role="status" className="py-6">
          Opening directory…
        </p>
      )}
      {team && view === 'departments' && (
        <Departments team={team} projectName={project.name} busy={busy} error={error} run={run} />
      )}
      {team && view === 'skills' && (
        <SkillsLibrary key={libraryKey} projectId={project.id} team={team} />
      )}
      {team && view !== 'departments' && view !== 'skills' && (
        <Directory
          activity={activity}
          key={tab}
          recruiting={tab === 'recruit'}
          openRecruitment={() => openTab('recruit')}
          openProfile={(employeeId, queue = false) => setProfile({ employeeId, queue })}
          queues={queues}
          team={team}
          view={view}
          projectName={project.name}
          busy={busy}
          error={error}
          run={run}
        />
      )}
      {team && seating && (
        <SeatingDialog team={team} busy={busy} error={error} refresh={refresh} run={run}
          close={() => setSeating(false)}
          focusDesk={desk => {
            const member = team.members.find(item => item.desk === desk)
            if (member) void navigate(projectURL(project.id) + '/studio', { state: { locate: member.employeeId } })
          }}
        />
      )}
      {team && profile && (
        <ProfileDrawer
          activity={activity.get(profile.employeeId)}
          team={team}
          employeeId={profile.employeeId}
          openQueue={profile.queue}
          queues={queues}
          queueFrom="team"
          run={run}
          busy={busy}
          error={error}
          close={() => setProfile(undefined)}
          locate={() =>
            navigate(projectURL(project.id) + '/studio', { state: { locate: profile.employeeId } })
          }
        />
      )}
    </div>
  )
}
