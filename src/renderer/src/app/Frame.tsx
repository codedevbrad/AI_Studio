import { createContext, useContext, useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { Archive, Folder, FolderPlus } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import { useLibrary } from '@/features/projects/store'
import { projectURL } from '@/features/projects/common'
import { routes } from './routes'

export const Trail = createContext<ReactNode>(null)

function narrow() {
  return window.matchMedia('(max-width: 940px)')
}
function subscribe(listener: () => void) {
  const media = narrow()
  media.addEventListener('change', listener)
  return () => media.removeEventListener('change', listener)
}

export function Frame({ children, sidebar, collapsed = false, game }: {
  children: ReactNode
  sidebar?: ReactNode
  collapsed?: boolean
  game?: string
}) {
  const trail = useContext(Trail)
  const content = useRef<HTMLDivElement>(null)
  const { pathname } = useLocation()
  const compact = useSyncExternalStore(subscribe, () => narrow().matches)
  useEffect(() => {
    content.current?.scrollTo(0, 0)
  }, [pathname])
  return (
    <div className="game-workspace" data-game={game} data-collapsed={collapsed && !compact}>
      {sidebar && (
        <div className="game-sidebar" role="navigation" aria-label={game ? 'Game workspace' : 'Section navigation'}
          id="sidebar" popover={compact ? 'auto' : undefined}
          onClick={e => {
            if (compact && e.currentTarget.matches(':popover-open') && (e.target as Element).closest('a, button')) {
              e.currentTarget.hidePopover()
            }
          }}>
          {sidebar}
        </div>
      )}
      <div className="surface">
        {trail}
        <div className={game ? 'game-content' : 'global-content'} ref={content}>{children}</div>
      </div>
    </div>
  )
}

export function ProjectsRail() {
  const { pathname, search } = useLocation()
  const projects = useLibrary(state => state.projects)
  const archived = new URLSearchParams(search).has('archived')
  const recent = projects.filter(p => !p.archived && p.lastOpenedAt)
    .sort((a, b) => b.lastOpenedAt!.localeCompare(a.lastOpenedAt!)).slice(0, 5)
  return <>
    <h2>Projects</h2>
    <div className="game-pages">
      <Link className={pathname === routes.projects && !archived ? 'active' : ''} to={routes.projects}><Folder /> All projects</Link>
      <Link className={pathname === routes.newProject ? 'active' : ''} to={routes.newProject}><FolderPlus /> New project</Link>
      <Link className={archived ? 'active' : ''} to={routes.projects + '?archived'}><Archive /> Archived</Link>
    </div>
    {!!recent.length && <>
      <h3>Recent</h3>
      <div className="game-pages">
        {recent.map(p => <Link key={p.id} className={pathname === projectURL(p.id) ? 'active' : ''} to={projectURL(p.id)}>
          <span className="game-mark">{Array.from(p.name)[0]?.toUpperCase()}</span>
          <span className="truncate">{p.name}</span>
        </Link>)}
      </div>
    </>}
  </>
}
