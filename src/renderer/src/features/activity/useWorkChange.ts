import { useEffect, useEffectEvent } from 'react'
import type { WorkChange, WorkKind } from '../../../../shared/work-change'

// Fan out a single preload subscription even with many expanded task rows.
const listeners = new Set<(notice: WorkChange) => void>()
let stop: (() => void) | undefined

export function useWorkChange(
  projectId: string | null | undefined, kind: WorkKind, refresh: () => void,
) {
  const update = useEffectEvent(refresh)
  useEffect(() => {
    if (!projectId) return
    const listener = (notice: WorkChange) => {
      if (notice.projectId === projectId && notice[kind]) update()
    }
    listeners.add(listener)
    stop ??= window.studio.onWorkChanged(notice => {
      for (const dispatch of listeners) dispatch(notice)
    })
    return () => {
      listeners.delete(listener)
      if (!listeners.size) {
        stop?.()
        stop = undefined
      }
    }
  }, [projectId, kind])
}
