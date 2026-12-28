import type { RunRecord } from '../../src/shared/runs'
import type { Membership, TeamSnapshot } from '../../src/shared/team'
import type { TaskSnapshot } from '../../src/shared/tasks'
import { unmetDependencies } from '../../src/shared/task-workflow.ts'

export const studioLimit = 2
export const simulationLimit = 16

export type Slot = { id: string; projectId: string; employeeId: string; resources: string[] }
export type Candidate = Slot & { blocker: string | null }

function member(team: TeamSnapshot, id: string) {
  if (!team.employees.some((e) => e.id === id && !e.archived)) return
  return team.members.find((m) => m.employeeId === id)
}

function unavailable({ status }: Membership) {
  return status === 'offline' || status === 'blocked' || status === 'error'
}

function blocker(run: RunRecord, team: TeamSnapshot, tasks: TaskSnapshot, revision: string) {
  if (run.source !== 'simulation' || run.state !== 'queued' || !run.approvedAt)
    return 'An approved queued simulation is required.'
  if (run.startedAt || run.sessionId || run.turnId)
    return 'Reconcile the previous attempt before retrying.'
  if (!revision || revision !== run.revision || tasks.projectId !== run.projectId)
    return 'Scope changed. Review and approve a new brief.'
  const task = tasks.tasks.find((item) => item.id === run.taskId)
  if (
    !task ||
    task.locked ||
    !task.description.trim() ||
    (task.status !== 'Assigned' && task.status !== 'In progress')
  )
    return 'Task is missing, locked or no longer ready.'
  if (task.hold) return 'Release the task hold.'
  if (unmetDependencies(task, tasks.tasks).length) return 'Complete the task prerequisites.'

  const assignment = task.assignment
  if (
    !assignment ||
    assignment.ownerId !== run.employeeId ||
    assignment.reviewerId !== run.reviewerId ||
    assignment.departmentId !== run.departmentId ||
    run.employeeId === run.reviewerId
  )
    return 'Assignment changed. Review the owner, reviewer and department.'
  const department = team.departments.find((d) => d.id === run.departmentId)
  const owner = member(team, run.employeeId)
  const reviewer = member(team, run.reviewerId)
  if (!department || !owner || owner.departmentId !== department.id || !reviewer)
    return 'The assignment requires current team members.'
  if (owner.status !== null && owner.status !== 'available')
    return 'Owner has a manual status override.'
  if (owner.otherAllocation >= 100 || owner.allocation + owner.otherAllocation > 100)
    return 'Insufficient owner capacity.'
  if (unavailable(reviewer)) return 'Reviewer is unavailable.'

  // A department lead takes precedence. A game without either lead can hand
  // off directly to the reviewer. Never silently change an approved route.
  const leadId = department.leadId ?? team.leadId
  if (leadId !== run.leadId) return 'Lead changed. Review the handoff.'
  if (leadId) {
    const lead = member(team, leadId)
    if (!lead || (department.leadId && lead.departmentId !== department.id) || unavailable(lead))
      return 'The handoff lead is unavailable.'
  }
  return null
}

export function candidate(
  run: RunRecord,
  team: TeamSnapshot,
  tasks: TaskSnapshot,
  revision: string,
): Candidate {
  const { id, projectId, employeeId } = run
  return { id, projectId, employeeId, resources: [], blocker: blocker(run, team, tasks, revision) }
}

// Resource IDs are scoped by the reservation layer. Windows path aliases share
// a key. Neither those keys nor details of other games belong in wait reasons.
function resourceKey(value: string) {
  return value.replaceAll('\\', '/').toLowerCase()
}

export function schedule({
  paused,
  limit = studioLimit,
  active,
  queue,
}: {
  paused: boolean
  limit: number
  active: Slot[]
  queue: Candidate[]
}): { starts: string[]; waiting: Record<string, string> } {
  const cap = Number.isSafeInteger(limit) ? Math.min(limit, simulationLimit) : 0
  const seen = new Set(active.map((slot) => slot.id))
  const employees = new Set(active.map((slot) => slot.employeeId))
  const resources = new Set(active.flatMap((slot) => slot.resources.map(resourceKey)))
  const remaining = cap - seen.size
  const starts: string[] = []
  const waiting = new Map<string, string>()

  // Preserve queue order but let independent work pass a blocked request.
  for (const item of queue) {
    if (seen.has(item.id)) continue
    seen.add(item.id)
    const keys = item.resources.map(resourceKey)
    if (paused) waiting.set(item.id, 'Scheduling paused.')
    else if (item.blocker !== null) waiting.set(item.id, item.blocker)
    else if (employees.has(item.employeeId)) waiting.set(item.id, 'Employee is busy.')
    else if (keys.some((key) => resources.has(key)))
      waiting.set(item.id, 'Shared resource is busy.')
    else if (starts.length >= remaining) waiting.set(item.id, 'Studio concurrency limit reached.')
    else {
      starts.push(item.id)
      employees.add(item.employeeId)
      for (const key of keys) resources.add(key)
    }
  }
  return { starts, waiting: Object.fromEntries(waiting) }
}
