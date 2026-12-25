import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { TeamSnapshot } from '../../shared/team'
import { seatPlan, deskLimit } from '../../shared/seating.ts'
import { ensure, exact, id, type Row } from './staffing.ts'

// Desk uniqueness is immediate in SQLite. Release changed assignments before
// putting them back to allow swaps, preserving each existing assignment's ID.
// The caller holds the same transaction for seating, history and revision.
function apply(db: DatabaseSync, projectId: string, moves: Map<string, number | null>) {
  if (!moves.size) return false
  const remove = db.prepare(
    'DELETE FROM desk_assignments WHERE project_id=? AND employee_id=? RETURNING id',
  )
  const insert = db.prepare(
    'INSERT INTO desk_assignments(id,project_id,employee_id,desk) VALUES(?,?,?,?)',
  )
  const existing = new Map<string, string>()
  for (const employeeId of moves.keys()) {
    const previous = remove.get(projectId, employeeId)
    if (previous) existing.set(employeeId, String(previous.id))
  }
  for (const [employeeId, desk] of moves) {
    if (desk !== null)
      insert.run(existing.get(employeeId) ?? randomUUID(), projectId, employeeId, desk)
  }
  return true
}

export function arrangeDesks(
  db: DatabaseSync,
  projectId: string,
  team: TeamSnapshot,
  preserve: boolean,
) {
  const plan = seatPlan(team, preserve)
  const moves = new Map<string, number | null>()
  for (const member of team.members) {
    const target = plan.get(member.employeeId) ?? null
    if (target === member.desk) continue
    ensure(!preserve || member.desk === null, 'Cannot move existing assignments when adding seats.')
    moves.set(member.employeeId, target)
  }
  return apply(db, projectId, moves)
}

export function seatEmployee(db: DatabaseSync, projectId: string, team: TeamSnapshot, action: Row) {
  exact(action, 'type', 'revision', 'employeeId', 'desk')
  const employeeId = id(action.employeeId)
  const desk = action.desk
  ensure(
    desk === null ||
      (typeof desk === 'number' && Number.isInteger(desk) && desk >= 0 && desk < deskLimit),
    'Choose a valid desk or unseat the employee.',
  )
  const member = team.members.find((m) => m.employeeId === employeeId)
  ensure(member, 'Choose a member of this game.')
  if (member.desk === desk) return null
  ensure(
    desk === null || !team.members.some((m) => m.desk === desk),
    'That desk is occupied. Choose an empty desk.',
  )
  apply(db, projectId, new Map([[employeeId, desk]]))
  return { employeeId, desk }
}
