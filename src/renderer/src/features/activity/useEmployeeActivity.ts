import { useEffect, useMemo, useState } from 'react'
import { useLibrary } from '@/features/projects/store'
import type { TeamSnapshot } from '../../../../shared/team'
import {
  reconcileEmployee,
  type Signal,
  type EmployeeState,
} from '../../../../shared/activity-state'
import { activityScope } from './preview-reference'
import { followSignals } from './follow-signals'

interface Snapshot {
  project: string
  scope: string | null
  signals: Signal[] | null
}

// One listener for the entire roster, independent of the feed's pause button.
// A hidden window can miss timers. Reconcile against wall time on return.
export function useEmployeeActivity(
  project: string | undefined,
  team?: TeamSnapshot,
) {
  const scope = useLibrary((state) => project ? activityScope(state, project) : undefined)
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [tick, setTick] = useState(0)
  useEffect(() => {
    setSnapshot(undefined)
    if (!project || scope === undefined) return
    const { refresh, dispose } = followSignals(project, window.studio, (signals) =>
      setSnapshot({ project, scope, signals }),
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
  }, [project, scope])
  const current =
    snapshot && snapshot.project === project && snapshot.scope === scope
      ? snapshot.signals
      : undefined
  const states = useMemo(() => {
    const now = Math.max(tick, Date.now())
    const map = new Map<string, EmployeeState>()
    for (const member of team?.members ?? []) {
      const state = reconcileEmployee(
        member.employeeId,
        member.status,
        !!current,
        current ?? [],
        now,
      )
      if (scope !== undefined && current === undefined && state.origin === 'unavailable')
        state.label = 'Checking activity…'
      map.set(member.employeeId, state)
    }
    return map
  }, [current, scope, team, tick])
  useEffect(() => {
    let next = Infinity
    for (const state of states.values()) next = Math.min(next, state.expiresAt ?? Infinity)
    if (!Number.isFinite(next)) return
    const timer = window.setTimeout(() => setTick(Date.now()), Math.max(1, next - Date.now()))
    return () => window.clearTimeout(timer)
  }, [states])
  return states
}
