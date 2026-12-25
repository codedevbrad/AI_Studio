import {
  Ban,
  CalendarClock,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  Clock,
  Eye,
  Keyboard,
  Unplug,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react'
import type { ManualStatus, Membership } from '../../../../shared/team'
import './status.css'

const states = {
  available: { icon: CircleCheck, colour: '#adf18c' },
  planning: { icon: CalendarClock, colour: '#bfa6ff' },
  working: { icon: Keyboard, colour: '#78c6ff' },
  waiting: { icon: Clock, colour: '#f9cc72' },
  reviewing: { icon: Eye, colour: '#7ce6db' },
  blocked: { icon: Ban, colour: '#ff9d71' },
  error: { icon: CircleAlert, colour: '#ff878f' },
  offline: { icon: Unplug, colour: '#b9b7c3' },
} satisfies Record<ManualStatus, { icon: LucideIcon; colour: string }>

export function statusName(status: ManualStatus | null) {
  return status ? status.charAt(0).toUpperCase() + status.slice(1) : 'Unknown'
}

export function StatusBadge({
  status,
  compact = false,
}: {
  status: ManualStatus | null
  compact?: boolean
}) {
  const { icon: Icon, colour } = status
    ? states[status]
    : { icon: CircleHelp, colour: 'var(--muted-foreground)' }
  return (
    <span className="team-status" data-status={status ?? 'unknown'} style={{ color: colour }}>
      <Icon aria-hidden="true" />
      {status && !compact ? 'Manual · ' : ''}
      {statusName(status)}
    </span>
  )
}

export function CapacitySummary({
  allocation,
  otherAllocation,
}: Pick<Membership, 'allocation' | 'otherAllocation'>) {
  const remaining = 100 - allocation - otherAllocation
  return (
    <span
      className="team-capacity"
      data-overloaded={remaining < 0}
      title={allocation + '% this game · ' + otherAllocation + '% other games'}
    >
      {remaining < 0 && <TriangleAlert aria-hidden="true" />}
      {remaining < 0 ? -remaining + '% over capacity' : remaining + '% free'}
    </span>
  )
}
