import { Health } from '@/features/projects/common'
import { useLibrary } from '@/features/projects/store'
import { useRef } from 'react'
import { Activity, ClipboardCheck, ListChecks, Maximize2, PanelRight, X } from 'lucide-react'
import { usePreferences } from '@/app/preferences'
import { Button } from '@/components/ui/button'
import attic from '../../../../../docs/design/studiofeel/attic-studio.png'

export function Studio() {
  const { feed, checklist, width, height, update } = usePreferences()
  const active = useLibrary((state) => state.projects.find((p) => p.id === state.activeId))
  const preview = useRef<HTMLDialogElement>(null)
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
        <Button size="sm" variant="outline" aria-pressed={feed} onClick={() => update({ feed: !feed })}>
          <PanelRight />
          Feed
        </Button>
      </div>
      <div
        className="panes"
        style={{ gridTemplateColumns: feed ? 'minmax(0,1fr) ' + width + '%' : '1fr' }}
      >
        <div
          className="center"
          style={{
            gridTemplateRows: checklist ? 'minmax(220px,1fr) max(144px, ' + height + '%)' : '1fr',
          }}
        >
          <section aria-label="Office concept" className="office panel">
            <img src={attic} alt="Pixel art of a rainy attic studio with four groups of desks" />
            <div className="caption">
              <div>
                <span>STUDIO CONCEPT</span>
                <h2>Rainy loft</h2>
              </div>
              <Button size="sm" variant="outline" onClick={() => preview.current?.showModal()}>
                <Maximize2 />
                View artwork
              </Button>
            </div>
          </section>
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
        {feed && (
          <aside className="panel pane">
            <div className="bar">
              <Activity />
              <h2>Studio feed</h2>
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
            <div className="empty">
              <Activity className="mb-4 size-9 text-muted-foreground" />
              <strong>No activity yet</strong>
              <p>Project updates and build results will appear here.</p>
            </div>
          </aside>
        )}
      </div>
      <dialog ref={preview} aria-label="Rainy loft artwork">
        <img src={attic} alt="Full studio design reference" />
        <form method="dialog">
          <Button aria-label="Close artwork">
            <X />
            Close
          </Button>
        </form>
      </dialog>
    </div>
  )
}
