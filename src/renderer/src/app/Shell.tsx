import { useEffect, useRef } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { Folder, LayoutDashboard, Milestone, Settings2, X } from 'lucide-react'
import { routes } from './routes'
import { usePreferences } from './preferences'
import { observeLibrary, useLibrary } from '@/features/projects/store'
import { projectURL } from '@/features/projects/common'

export function Shell() {
  const { pathname } = useLocation()
  const main = useRef<HTMLElement>(null)
  const motion = usePreferences((state) => state.motion)
  const { projects, activeId, busy, loaded, error, run, warning } = useLibrary()
  const active = projects.find((p) => p.id === activeId)
  const isStudio = pathname === routes.studio || pathname.endsWith('/studio')
  useEffect(observeLibrary, [])
  useEffect(() => {
    main.current?.focus()
    main.current?.scrollTo(0, 0)
  }, [pathname])
  useEffect(() => {
    if (pathname === routes.roadmap) {
      document.title = 'Development roadmap · AI Studio'
      return
    }
    const section = pathname.split('/')[3]
    const title =
      section === 'team'
        ? 'Team'
        : isStudio
          ? 'Studio'
          : pathname === routes.settings
            ? 'Settings'
            : section === 'operations' ? 'Operations'
            : section === 'activity' ? 'Activity'
            : section === 'tasks' ? 'Tasks'
            : section === 'game-files' ? 'Game Files'
            : section === 'game-build'
              ? 'Game Build'
              : section === 'source-control'
                ? 'Source Control'
                : section === 'settings'
                  ? 'Project Settings'
                  : 'Projects'
    document.title = (active ? active.name + ' · ' : '') + title + ' · AI Studio'
  }, [pathname, isStudio, active])
  return (
    <div className="shell" data-reduced={motion}>
      <header>
        <strong className="flex items-center gap-3 text-xl tracking-tight">
          <svg
            width="30"
            height="25"
            viewBox="0 0 12 10"
            className="fill-primary"
            aria-hidden="true"
          >
            <path
              fillRule="evenodd"
              d="M2 0h1v1H2zM9 0h1v1H9zM3 1h1v1H3zM8 1h1v1H8zM2 2h8v1h1v2h1v4h-2V7H2v2H0V5h1V3h1zM3 4v1h2V4zM7 4v1h2V4zM3 8h2v1H3zM7 8h2v1H7z"
            />
          </svg>
          AI STUDIO
        </strong>
        <nav aria-label="Workspace">
          <NavLink
            to={routes.studio}
            className={({ isActive }) => (isActive || isStudio ? 'active' : '')}
          >
            <LayoutDashboard />
            Studio
          </NavLink>
          <NavLink
            to={routes.projects}
            className={() =>
              pathname === routes.projects ||
              pathname === routes.newProject ||
              (pathname.startsWith('/projects/') && pathname.split('/').length === 3)
                ? 'active'
                : ''
            }
          >
            <Folder />
            Projects
          </NavLink>
          <NavLink to={routes.roadmap}>
            <Milestone />
            Dev Roadmap
          </NavLink>
          <NavLink to={routes.settings}>
            <Settings2 />
            Settings
          </NavLink>
        </nav>
        <div className="project-switcher">
          <Link
            to={active ? projectURL(active.id) : routes.projects}
            className="truncate hover:text-primary"
            title={active ? active.name + ' · ' + active.status : 'Open project library'}
          >
            {active?.name ??
              (loaded ? 'No project open' : error ? 'Library unavailable' : 'Loading…')}
          </Link>
          {active && (
            <button
              type="button"
              aria-label="Close active project"
              title="Close active project"
              disabled={busy}
              onClick={() => void run({ type: 'close' })}
            >
              <X className="size-4" />
            </button>
          )}
        </div>
      </header>
      <main ref={main} tabIndex={-1}>
        {warning && (
          <p role="status" className="p-3 text-amber-200">
            {warning}
          </p>
        )}
        {isStudio && error && (
          <Link className="block p-3 text-destructive" to={routes.projects}>
            {error} Open library
          </Link>
        )}
        <Outlet />
      </main>
    </div>
  )
}
