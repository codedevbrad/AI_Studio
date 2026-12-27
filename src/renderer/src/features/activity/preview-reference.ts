import { parseActivity, type ActivityEvent } from '../../../../shared/activity'
import type { GamePreview } from '../../../../shared/game-preview'
import type { Library } from '../../../../shared/projects'
import type { StudioBridge } from '../../../../shared/studio'

// Only preview references in this report are candidates. A path in a summary
// or the list of changed files is never a request to read a file.
export function previewReferences(event: ActivityEvent) {
  try {
    return parseActivity(event, event.projectId).payload.previews ?? []
  } catch {
    return []
  }
}

type Selection = Pick<Library, 'projects' | 'activeId'>

export function selectedRoot(library: Selection, id: string) {
  if (library.activeId !== id) return null
  const project = library.projects.find((p) => p.id === id)
  if (!project || project.kind === 'plan' || project.archived || project.status === 'Disconnected')
    return null
  return project.root
}

export async function loadActivityPreview(
  event: ActivityEvent,
  path: string,
  current: () => Selection,
  bridge: Pick<StudioBridge, 'gameFiles'>,
): Promise<GamePreview | null> {
  const root = selectedRoot(current(), event.projectId)
  if (!root || !previewReferences(event).includes(path)) return null
  try {
    // Game Files resolves the current project, checks containment, type and
    // size, and validates the media. Never hand a reported path to a viewer.
    const reply = await bridge.gameFiles(event.projectId, { type: 'preview', path })
    if (reply.ok && reply.type === 'preview' && selectedRoot(current(), event.projectId) === root)
      return reply.preview
  } catch {
    // Keep local paths and native errors out of the activity display.
  }
  return null
}
