import { useActiveWorkers } from './ActiveWorkers'
import './studio.css'
import { Loft } from './loft/Loft'
import { ActivityFeed } from '@/features/activity/ActivityFeed'
import { Health } from '@/features/projects/common'
import { useLibrary } from '@/features/projects/store'
import { Activity, ClipboardCheck, ListChecks, PanelRight, ChevronUp, Users } from 'lucide-react'
import { usePreferences } from '@/app/preferences'
import { Button } from '@/components/ui/button'

export function Studio() {
  const { workers, feed, checklist, width, height, update } = usePreferences()
  const active = useLibrary((state) => state.projects.find((p) => p.id === state.activeId))
  const work = useActiveWorkers(active?.id)
  const count = work.loading || work.error ? '–' : work.active
  const sidebar = workers || feed
  return (
    <div className="workspace">
      <div className="toolbar">
        <h1 className="min-w-0 truncate text-xl font-semibold">{active?.name ?? 'Studio'}</h1>
        {active && <Health status={active.status} />}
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
          <Loft key={active?.id ?? "preview"} project={active?.id} />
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
            <div className="studio-workers">{work.sessions.map(item => <p key={item.id}>{item.employee}</p>)}</div>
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
