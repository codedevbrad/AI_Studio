import type { ReactNode } from 'react'
import { Frame } from '@/app/Frame'
import { NavLink, useLocation } from 'react-router'
import { Lightbulb, Waypoints } from 'lucide-react'
import { routes } from '@/app/routes'

export function DevLayout({ sidebar, children }: { sidebar?: ReactNode; children: ReactNode }) {
  return (
    <Frame sidebar={<>
      <h2>Dev</h2>
      <nav aria-label="Dev" className="game-pages">
        <NavLink to={routes.ideas}><Lightbulb /> Ideas</NavLink>
        <NavLink to={routes.roadmap}><Waypoints /> Roadmap</NavLink>
      </nav>
      {sidebar}
    </>}>
    <div className="mx-auto flex h-full min-h-0 max-w-[1680px] flex-col gap-4 bg-background px-4 pb-4 pt-1 text-sm">
      {children}
    </div>
    </Frame>
  )
}

export function DevHeader({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  return (
    <div className="flex flex-wrap items-center gap-3">
      <h1 className="text-2xl font-bold">{pathname === routes.ideas ? 'Ideas' : 'Roadmap'}</h1>
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </div>
  )
}
