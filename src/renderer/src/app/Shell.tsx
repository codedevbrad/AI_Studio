import { useEffect, useRef } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { Folder, LayoutDashboard, Settings2 } from 'lucide-react'
import { routes } from './routes'
import { usePreferences } from './preferences'

export function Shell() {
  const { pathname } = useLocation()
  const main = useRef<HTMLElement>(null)
  const motion = usePreferences((state) => state.motion)
  useEffect(() => {
    main.current?.focus()
    document.title = pathname === routes.studio ? 'Studio · AI Studio' : 'Settings · AI Studio'
  }, [pathname])
  return (
    <div className="shell" data-reduced={motion}>
      <header>
        <strong className="flex items-center gap-3 text-xl tracking-tight">
          <svg width="30" height="25" viewBox="0 0 12 10" className="fill-primary" aria-hidden="true">
            <path
              fillRule="evenodd"
              d="M2 0h1v1H2zM9 0h1v1H9zM3 1h1v1H3zM8 1h1v1H8zM2 2h8v1h1v2h1v4h-2V7H2v2H0V5h1V3h1zM3 4v1h2V4zM7 4v1h2V4zM3 8h2v1H3zM7 8h2v1H7z"
            />
          </svg>
          AI STUDIO
        </strong>
        <nav aria-label="Workspace">
          <NavLink to={routes.studio}>
            <LayoutDashboard />
            Studio
          </NavLink>
          <NavLink to={routes.settings}>
            <Settings2 />
            Settings
          </NavLink>
        </nav>
        <span className="flex min-w-0 items-center justify-end gap-2 text-sm text-muted-foreground">
          <Folder className="shrink-0" />
          <span className="truncate">No project open</span>
        </span>
      </header>
      <main ref={main} tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  )
}
