import { Departments } from './Departments'
import { useEffect, useRef, useState } from 'react'
import { Archive, Network, BookUser, RefreshCw, Users } from 'lucide-react'
import type { TeamAction, TeamMutation, TeamSnapshot } from '../../../../shared/team'
import type { ProjectView } from '../../../../shared/projects'
import { Button } from '@/components/ui/button'
import { Directory } from './Directory'
import './team.css'

const tabs = [
  ['team', 'Project team', Users],
  ['departments', 'Departments', Network],
  ['directory', 'Employee directory', BookUser],
  ['archived', 'Archived', Archive],
] as const

type View = (typeof tabs)[number][0]

export function Team({ project }: { project: ProjectView }) {
  const [tab, setTab] = useState<View | 'recruit'>('team')
  const view = tab === 'recruit' ? 'directory' : tab
  const [team, setTeam] = useState<TeamSnapshot>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const request = useRef(0)
  const saving = useRef(false)
  const id = project.id

  async function send(target: string, action: TeamAction) {
    if (saving.current) return false
    const current = ++request.current
    saving.current = action.type !== 'read'
    setBusy(true)
    setError(null)
    try {
      const reply = await window.studio.team(target, action)
      if (request.current !== current) return false
      if (!reply.ok) {
        setError(reply.error)
        return false
      }
      setTeam(reply.team)
      return true
    } catch {
      if (request.current === current)
        setError('Cannot reach the employee directory. Refresh to retry.')
      return false
    } finally {
      if (request.current === current) {
        saving.current = false
        setBusy(false)
      }
    }
  }

  useEffect(() => {
    const sequence = request
    void send(id, { type: 'read' })
    return () => {
      sequence.current++
    }
  }, [id])

  const run = async (action: TeamMutation) =>
    !!team && send(id, { ...action, revision: team.revision })
  function openTab(next: View | 'recruit') {
    setError(null)
    setTab(next)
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
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          aria-label="Refresh team"
          title="Refresh team"
          onClick={() => void send(id, { type: 'read' })}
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
            <span>{counts[key] ?? '–'}</span>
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
      {team && view !== 'departments' && (
        <Directory
          key={tab}
          recruiting={tab === 'recruit'}
          openRecruitment={() => openTab('recruit')}
          team={team}
          view={view}
          projectName={project.name}
          busy={busy}
          error={error}
          run={run}
        />
      )}
    </div>
  )
}
