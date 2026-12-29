import type { ReactNode } from 'react'
import { NavLink, Outlet } from 'react-router'
import { Lightbulb, Waypoints } from 'lucide-react'
import { routes } from '@/app/routes'

export function DevLayout() {
  return (
    <div className="mx-auto flex h-full min-h-0 max-w-[1680px] flex-col gap-4 bg-background p-5 text-sm">
      <Outlet />
    </div>
  )
}

export function DevHeader({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-b pb-3">
      <h1 className="border-r pr-5 text-3xl font-bold tracking-tight">Dev</h1>
      <nav aria-label="Dev" className="h-11">
        <NavLink to={routes.ideas}><Lightbulb /> Ideas</NavLink>
        <NavLink to={routes.roadmap}><Waypoints /> Roadmap</NavLink>
      </nav>
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </div>
  )
}
