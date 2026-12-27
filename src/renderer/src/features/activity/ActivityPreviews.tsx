import { useState } from 'react'
import { Box, ChevronDown, FileAudio, Image } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AssetPreview } from '@/features/game-build/AssetPreview'
import { useLibrary } from '@/features/projects/store'
import type { ActivityEvent, ActivityRecord } from '../../../../shared/activity'
import type { GamePreview } from '../../../../shared/game-preview'
import { loadActivityPreview, previewReferences, selectedRoot } from './preview-reference'
import './preview.css'

export function ActivityPreviews({ record }: { record: ActivityRecord }) {
  const { event } = record
  const root = useLibrary((state) => selectedRoot(state, event.projectId))
  if (!event.payload.previews?.length) return null
  const paths = previewReferences(event)
  if (!root || !paths.length) {
    return (
      <p data-activity-preview-error role="status">
        Previews unavailable for this game.
      </p>
    )
  }
  return (
    <PreviewList
      key={event.projectId + ':' + event.eventId + ':' + root}
      event={event}
      paths={paths}
    />
  )
}

type Panel = { path: string; media?: GamePreview | null }

function PreviewList({ event, paths }: { event: ActivityEvent; paths: string[] }) {
  const [panel, setPanel] = useState<Panel>()
  async function toggle(path: string) {
    if (panel?.path === path) {
      setPanel(undefined)
      return
    }
    const pending = { path }
    setPanel(pending)
    const media = await loadActivityPreview(event, path, useLibrary.getState, window.studio)
    // Ignore late reads after a close or selection change, even A → B → A.
    setPanel((current) => (current === pending ? { path, media } : current))
  }

  return (
    <section className="activity-previews" aria-label="Preview files">
      <h4>Preview files</h4>
      <small>Opens the current local file. It may have changed since this report.</small>
      {paths.map((path) => {
        const Icon = /\.wav$/i.test(path) ? FileAudio : /\.glb$/i.test(path) ? Box : Image
        const open = panel?.path === path
        return (
          <div key={path} className="activity-preview">
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-activity-preview={path}
              aria-expanded={open}
              onClick={() => void toggle(path)}
            >
              <Icon aria-hidden="true" />
              <span>{path}</span>
              <ChevronDown aria-hidden="true" />
            </Button>
            {open && (
              <div data-activity-preview-view={path}>
                {panel.media === undefined ? (
                  <p role="status">Loading preview…</p>
                ) : panel.media ? (
                  <AssetPreview preview={panel.media} />
                ) : (
                  <p data-activity-preview-error role="alert">
                    Preview unavailable. Check the file location and format. The limit is 12 MiB.
                  </p>
                )}
              </div>
            )}
          </div>
        )
      })}
    </section>
  )
}
