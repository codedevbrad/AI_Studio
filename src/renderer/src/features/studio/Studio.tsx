import { useRef } from 'react'
import type { ProjectView } from '../../../../shared/projects'
import { useTeam } from '../team/useTeam'
import { ActiveWorkers, useActiveWorkers } from './ActiveWorkers'
import './studio.css'
import { Loft, type LoftControls } from './loft/Loft'
import { ActivityFeed } from '@/features/activity/ActivityFeed'
import { Health } from '@/features/projects/common'
import { useLibrary } from '@/features/projects/store'
import { Activity, ClipboardCheck, ListChecks, PanelRight, ChevronUp, Users } from 'lucide-react'
import { usePreferences } from '@/app/preferences'
import { Button } from '@/components/ui/button'

export function Studio() {
  const active = useLibrary((state) => state.projects.find((p) => p.id === state.activeId))
  return <Workspace key={active?.id ?? 'preview'} active={active} />
}

function Workspace({ active }: { active: ProjectView | undefined }) {
  const { workers, feed, checklist, width, height, update } = usePreferences()
  const roster = useTeam(active?.id)
  const camera = useRef<LoftControls>(null)
  const work = useActiveWorkers(active?.id)
  const count = work.loading || work.error ? '–' : work.active
  const sidebar = workers || feed
  return (
    <div className="workspace">
      <div className="toolbar">
        <h1 className="min-w-0 truncate text-xl font-semibold">{active?.name ?? 'Studio'}</h1>
        {active ? <Health status={active.status} /> :
          <span className="rounded-lg bg-card px-2 py-1 text-xs font-semibold">Demo</span>}
        <span className="mr-auto" />
        <Button
          size="sm"
          variant="outline"
          aria-pressed={checklist}
          onClick={() => update({ checklist: !checklist })}
        >
          <ListChecks />
          Checklist
        </Button>
        {!workers && <Button size="sm" variant="outline" aria-label="Expand active workers"
          aria-expanded={false} onClick={() => update({ workers: true })}><Users /> Workers · {count}</Button>}
        {!feed && <Button size="sm" variant="outline" aria-label="Expand studio feed"
          aria-expanded={false} onClick={() => update({ feed: true })}><PanelRight /> Feed</Button>}
      </div>
      <div
        className="panes"
        style={{ gridTemplateColumns: sidebar ? 'minmax(0,1fr) max(275px, ' + width + '%)' : 'minmax(0,1fr)' }}
      >
        <div
          className="center"
          style={{
            gridTemplateRows: checklist ? 'minmax(220px,1fr) max(144px, ' + height + '%)' : '1fr',
          }}
        >
          <Loft ref={camera} project={active?.id} roster={roster}
            active={new Set(work.sessions.slice(0, work.active).map(s => s.employeeId))} />
          {checklist && (
            <section className="panel pane">
              <div className="bar">
                <ClipboardCheck />
                <h2>Playtest checklist</h2>
                <input
                  type="range"
                  title="Checklist height"
                  aria-label="Checklist height"
                  min={23}
                  max={42}
                  value={height}
                  onChange={(event) => update({ height: event.target.valueAsNumber })}
                />
              </div>
              <div className="empty">
                <strong>No playtest items</strong>
                <p>Manual Unreal checks will appear here.</p>
              </div>
            </section>
          )}
        </div>
        {sidebar && <div className="studio-side" data-both={workers && feed} data-idle={!work.sessions.length}>
          {workers && (
            <section className="panel pane" aria-label="Active workers">
              <div className="bar">
                <button aria-label="Collapse active workers" aria-expanded onClick={() => update({ workers: false })}>
                  <Users /> Active workers <strong>{count}</strong> <ChevronUp />
                </button>
              </div>
              <ActiveWorkers work={work} team={roster.team}
                focus={id => camera.current?.focus(id)}
                profile={id => camera.current?.profile(id)} />
            </section>
          )}
          {feed && (
            <aside className="panel pane" aria-label="Studio feed">
              <div className="bar">
                <button aria-label="Collapse studio feed" aria-expanded onClick={() => update({ feed: false })}>
                  <Activity /> Studio feed <ChevronUp />
                </button>
                <input
                  type="range"
                  title="Feed width"
                  aria-label="Feed width"
                  min={28}
                  max={42}
                  value={width}
                  onChange={(event) => update({ width: event.target.valueAsNumber })}
                />
              </div>
              {active ? (
                <ActivityFeed key={active.id} project={active} />
              ) : (
                <div className="empty">
                  <Activity className="mb-4 size-9 text-muted-foreground" />
                  <strong>No activity yet</strong>
                  <p>Project updates and build results will appear here.</p>
                </div>
              )}
            </aside>
          )}
        </div>}
      </div>
    </div>
  )
}
