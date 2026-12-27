import { useEffect, useMemo, useState } from 'react'
import { useLibrary } from '@/features/projects/store'
import type { TeamSnapshot } from '../../../../shared/team'
import {
  reconcileEmployee,
  type DeskSignal,
  type EmployeeState,
} from '../../../../shared/activity-state'
import { selectedRoot } from './preview-reference'
import { followSignals } from './follow-signals'

interface Snapshot {
  project: string
  root: string
  signals: DeskSignal[] | null
}

// One listener for the entire roster, independent of the feed's pause button.
// A hidden window can miss timers. Reconcile against wall time on return.
export function useEmployeeActivity(
  project: string | undefined,
  team?: TeamSnapshot,
) {
  const root = useLibrary((state) => {
    if (!project || state.activeId !== project) return null
    const game = state.projects.find((p) => p.id === project)
    // A plan may rehearse with no files. It has no local report source.
    if (game?.kind === 'plan' && !game.archived) return 'plan'
    return selectedRoot(state, project)
  })
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [tick, setTick] = useState(0)
  useEffect(() => {
    setSnapshot(undefined)
    if (!project || !root) return
    const { refresh, dispose } = followSignals(project, window.studio, (signals) =>
      setSnapshot({ project, root, signals }),
    )
    const resume = () => {
      if (!document.hidden) {
        setTick(Date.now())
        void refresh()
      }
    }
    document.addEventListener('visibilitychange', resume)
    return () => {
      document.removeEventListener('visibilitychange', resume)
      dispose()
    }
  }, [project, root])
  const current =
    snapshot && snapshot.project === project && snapshot.root === root
      ? snapshot.signals
      : undefined
  const states = useMemo(() => {
    const now = Math.max(tick, Date.now())
    const map = new Map<string, EmployeeState>()
    for (const member of team?.members ?? []) {
      const connected = root === 'plan'
        ? current?.some((s) => (s.source === 'simulation'||s.source==='live') && s.employeeId === member.employeeId)
        : !!current
      const state = reconcileEmployee(
        member.employeeId,
        member.status,
        !!connected,
        current ?? [],
        now,
      )
      if (root && current === undefined && state.origin === 'unavailable')
        state.label = 'Checking activity…'
      map.set(member.employeeId, state)
    }
    return map
  }, [current, root, team, tick])
  useEffect(() => {
    let next = Infinity
    for (const state of states.values()) next = Math.min(next, state.expiresAt ?? Infinity)
    if (!Number.isFinite(next)) return
    const timer = window.setTimeout(() => setTick(Date.now()), Math.max(1, next - Date.now()))
    return () => window.clearTimeout(timer)
  }, [states])
  return states
}
