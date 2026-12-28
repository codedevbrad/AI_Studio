import type { StudioBridge } from '../../../../shared/studio'
import type { DeskSignal } from '../../../../shared/activity-state'

type Source = Pick<StudioBridge, 'activitySignals' | 'onActivityChanged'>

// Collapse notifications that arrive while SQLite is already being read.
export function followSignals(
  id: string,
  source: Source,
  receive: (signals: DeskSignal[] | null) => void,
) {
  let active = true
  let pending = false
  let busy = false
  async function refresh() {
    if (!active) return
    if (busy) {
      pending = true
      return
    }
    busy = true
    do {
      pending = false
      const reply = await source.activitySignals(id).catch(() => null)
      if (active) receive(reply?.ok ? reply.signals : null)
    } while (active && pending)
    busy = false
  }
  const stop = source.onActivityChanged((game) => {
    if (game === id) void refresh()
  })
  void refresh()
  return {
    refresh,
    dispose() {
      active = false
      stop()
    },
  }
}
