import type { StudioBridge } from '../../../../shared/studio'
import type { Signal } from '../../../../shared/activity-state'

type Source = Pick<StudioBridge, 'activitySignals' | 'onActivityChanged'>

// Collapse notifications that arrive while SQLite is already being read.
export function followSignals(
  id: string,
  source: Source,
  receive: (signals: Signal[] | null) => void,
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
      // Only employee reports can update a desk, even with an older bridge.
      if (active) receive(reply?.ok
        ? reply.signals.filter((s): s is Signal => s.source === 'codex' || s.source === 'tool')
        : null)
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
