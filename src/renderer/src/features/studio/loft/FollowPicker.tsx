import { X } from 'lucide-react'
import { useRef } from 'react'
import type { TeamSnapshot } from '../../../../../shared/team'
import type { EmployeeState } from '../../../../../shared/activity-state'

interface FollowProps {
  team: TeamSnapshot
  states: ReadonlyMap<string, EmployeeState>
  value: string
  follow: (id: string) => void
}
export function FollowPicker({ team, states, value, follow }: FollowProps) {
  const picker = useRef<HTMLSelectElement>(null)
  const profiles = new Map(team.employees.filter((p) => !p.archived).map((p) => [p.id, p.name]))
  const options = team.members
    .flatMap((m) => {
      const name = profiles.get(m.employeeId)
      return name ? [{ ...m, name }] : []
    })
    .sort((a, b) => a.name.localeCompare(b.name))
  return (
    <div className="loft-follow" data-tracking={!!value}>
      <select
        ref={picker}
        data-follow-select
        aria-label="Follow employee"
        title="Follow an employee across desks and floors"
        value={value}
        onChange={(e) => follow(e.target.value)}
      >
        <option value="">Follow employee</option>
        {options.map(({ employeeId: id, name, desk }) => (
          <option key={id} value={id}>
            {name} · {desk === null ? 'Unseated' : 'Desk ' + (desk + 1)} · {states.get(id)?.label}
          </option>
        ))}
      </select>
      {value && (
        <button
          aria-label="Stop following"
          title="Stop following"
          onClick={() => {
            follow('')
            picker.current?.focus()
          }}
        >
          <X />
        </button>
      )}
    </div>
  )
}
