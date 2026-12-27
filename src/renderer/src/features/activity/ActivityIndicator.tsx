import { Activity, CircleAlert, Clock3 } from 'lucide-react'
import type { EmployeeState } from '../../../../shared/activity-state'

export function ActivityIndicator({ state }: { state: EmployeeState | undefined }) {
  if (!state) return null
  const Icon =
    state.mode === 'attention' ? CircleAlert : state.mode === 'waiting' ? Clock3 : Activity
  const color =
    state.mode === 'attention'
      ? 'text-amber-300'
      : state.origin === 'report'
        ? 'text-primary'
        : 'text-muted-foreground'
  return (
    <span
      className={'inline-flex items-center gap-1 text-xs ' + color}
      data-employee-state={state.origin}
      data-mode={state.mode ?? undefined}
    >
      <Icon aria-hidden="true" size={14} />
      {state.label}
      {state.sessions > 1 && ' · ' + state.sessions + ' sessions'}
    </span>
  )
}
