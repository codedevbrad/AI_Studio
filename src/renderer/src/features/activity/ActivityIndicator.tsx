import { Activity, CircleAlert, Clock3, FlaskConical } from 'lucide-react'
import type { EmployeeState } from '../../../../shared/activity-state'

export function ActivityIndicator({ state }: { state: EmployeeState | undefined }) {
  if (!state) return null
  const attention = state.mode === 'attention'
  const rehearsal = state.origin === 'simulation'
  const Icon = attention ? CircleAlert : rehearsal ? FlaskConical : state.mode === 'waiting' ? Clock3 : Activity
  const color = attention ? 'text-amber-300' : rehearsal ? 'text-sky-300'
    : state.origin === 'report' || state.origin==='live' ? 'text-primary' : 'text-muted-foreground'
  return (
    <span
      className={'inline-flex items-center gap-1 text-xs ' + color}
      data-employee-state={state.origin}
      data-mode={state.mode ?? undefined}
      data-run-id={state.runId}
      data-run-state={state.runState}
    >
      <Icon aria-hidden="true" size={14} />
      {state.label}
      {state.sessions > 1 && ' · ' + state.sessions + ' sessions'}
    </span>
  )
}
