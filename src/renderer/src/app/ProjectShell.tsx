import { confirmLeave } from './drafts'
import { RunTimelineProvider } from '@/features/operations/RunTimeline'
import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, NavLink, useLocation, useNavigate, useParams } from 'react-router'
import {
  Activity,
  Check,
  ChevronDown,
  FolderOpen,
  FolderTree,
  GitBranch,
  PanelsTopLeft,
  Blocks,
  ListChecks,
  Workflow,
  PanelLeftClose,
  PanelLeftOpen,
  Settings2,
  Users,
} from 'lucide-react'
import { OperationsPage } from '@/features/operations/OperationsPage'
import { ActivityPage } from '@/features/activity/ActivityPage'
import { GameFiles } from '@/features/game-build/GameFiles'
import { GameBuild } from '@/features/game-build/GameBuild'
import { projectURL } from '@/features/projects/common'
import { ProjectDetails } from '@/features/projects/Projects'
import { useLibrary, type ProjectView } from '@/features/projects/store'
import { SourceControl } from '@/features/source-control/SourceControl'
import { TasksPage } from '@/features/tasks/TasksPage'
import { Team } from '@/features/team/Team'
import { Studio } from '@/features/studio/Studio'
import { routes } from './routes'
import './project-shell.css'

const pages = [
  ['studio', 'Studio', PanelsTopLeft],
  ['team', 'Team', Users],
  ['game-build', 'Game Build', Blocks],
  ['tasks', 'Tasks', ListChecks],
  ['operations', 'Operations', Workflow],
  ['activity', 'Activity', Activity],
  ['game-files', 'Game Files', FolderTree],
  ['source-control', 'Source Control', GitBranch],
  ['settings', 'Project Settings', Settings2],
] as const

type Page = (typeof pages)[number][0]

export function StudioEntry({ resume = false }: { resume?: boolean }) {
  const { activeId, loaded, error } = useLibrary()
  const [destination, setDestination] = useState('')
  useEffect(() => {
    if (!resume || !activeId) return
    let live = true
    void window.studio
      .workspace(activeId, null)
      .then((saved) => {
        if (live) setDestination(projectURL(activeId) + '/' + (saved?.page ?? 'studio'))
      })
      .catch(() => {
        if (live) setDestination(routes.studio)
      })
    return () => {
      live = false
    }
  }, [activeId, resume])
  if (!loaded && !error)
    return (
      <p className="p-5" role="status">
        Opening Studio…
      </p>
    )
  if (!activeId) return resume ? <Navigate replace to={routes.studio} /> : <Studio />
  if (!resume) return <Navigate replace to={projectURL(activeId) + '/studio'} />
  return destination ? <Navigate replace to={destination} /> : null
}

export function ProjectShell({ page }: { page: Page }) {
  const { projectId } = useParams()
  const { activeId, projects, loaded } = useLibrary()
  const project = projects.find((p) => p.id === activeId)
  if (!loaded) return null
  if (!project || projectId !== activeId) return <Navigate to="/" replace />
  return (
    <RunTimelineProvider key={project.id} game={project.id}>
      <Workspace project={project} page={page} />
    </RunTimelineProvider>
  )
}

function Workspace({ project, page }: { project: ProjectView; page: Page }) {
  const { id, name, status, engine } = project
  const { pathname, search } = useLocation()
  const base = projectURL(id)
  const path = pathname.slice(base.length + 1)
  const { projects, run, busy, error } = useLibrary()
  const [collapsed, setCollapsed] = useState<boolean>()
  const [warning, setWarning] = useState(false)
  const [switching, setSwitching] = useState(false)
  const chooser = useRef<HTMLDialogElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()

  useEffect(() => {
    let live = true
    void window.studio
      .workspace(id, null)
      .then((saved) => {
        if (live) setCollapsed(saved?.collapsed ?? false)
      })
      .catch(() => {
        if (live) setWarning(true)
      })
    return () => {
      live = false
    }
  }, [id])
  useEffect(() => {
    if (collapsed === undefined) return
    void window.studio
      .workspace(id, { collapsed, page: path })
      .then((saved) => setWarning(!saved))
      .catch(() => setWarning(true))
  }, [id, collapsed, path])
  useEffect(() => {
    content.current?.scrollTo(0, 0)
  }, [page])

  async function switchTo(next: string) {
    chooser.current?.close()
    if (id === next || !confirmLeave()) return
    setSwitching(true)
    if (await run({ type: 'select', id: next })) navigate('/', { replace: true })
    else setSwitching(false)
  }

  return (
    <div className="game-workspace" data-collapsed={!!collapsed} data-game={id}>
      <div className="game-sidebar" role="navigation" aria-label="Game workspace">
        <button
          className="game-identity"
          aria-label="Switch game"
          title={'Switch game · ' + name}
          onClick={() => chooser.current?.showModal()}
        >
          <span className="game-mark">{Array.from(name)[0]?.toUpperCase()}</span>
          <span className="rail-copy min-w-0">
            <strong className="block truncate">{name}</strong>
            <small className="block truncate">
              {status}
              {engine ? ' · UE ' + engine : ''}
            </small>
          </span>
          <ChevronDown className="rail-copy ml-auto" />
        </button>
        <dialog className="game-picker panel" ref={chooser} aria-label="Switch game">
          <div className="flex items-center justify-between p-3">
            <h2 className="text-lg font-semibold">Switch game</h2>
            <button onClick={() => chooser.current?.close()}>Cancel</button>
          </div>
          {projects
            .filter((p) => !p.archived)
            .map((p) => (
              <button
                key={p.id}
                className="game-option"
                disabled={busy || switching}
                onClick={() => void switchTo(p.id)}
              >
                <span className="truncate">{p.name}</span>
                {p.id === id && <Check className="text-primary" />}
              </button>
            ))}
          <Link className="game-option" to={routes.projects}>
            <FolderOpen /> Project library
          </Link>
        </dialog>
        <div className="game-pages">
          {pages.map(([key, label, Icon]) => (
            <NavLink key={key} to={base + '/' + key} aria-label={label} title={label}>
              <Icon />
              <span className="rail-copy">{label}</span>
            </NavLink>
          ))}
        </div>
        <button
          className="rail-toggle"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
          onClick={() => setCollapsed(!collapsed)}
        >
          {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          <span className="rail-copy">Collapse</span>
        </button>
      </div>
      <div ref={content} className="game-content">
        {error && page !== 'settings' && page !== 'studio' && (
          <p className="p-3 text-destructive" role="alert">
            {error}
          </p>
        )}
        {warning && (
          <p className="p-3 text-amber-200" role="alert">
            Cannot save workspace preferences.
          </p>
        )}
        {page === 'studio' && <Studio />}
        {page === 'team' && <Team key={id} project={project} />}
        {page === 'operations' && <OperationsPage key={id} id={id} />}
        {page === 'activity' && <ActivityPage key={id + search} id={id} />}
        {page === 'tasks' && <TasksPage key={id} project={project} />}
        {page === 'game-files' && <GameFiles project={project} />}
        {page === 'game-build' && <GameBuild project={project} />}
        {page === 'source-control' && <SourceControl project={project} />}
        {page === 'settings' && <ProjectDetails />}
      </div>
    </div>
  )
}
