import type { Category } from './game-build'
import { effectiveSkills, type SkillSnapshot } from './skills.ts'
import { isClosed } from './task-workflow.ts'
import type { Task } from './tasks'
import type { Department, Membership, TeamSnapshot } from './team'

export interface OwnerMatch {
  employeeId: string
  departmentId: string
  reasons: string[]
  warnings: string[]
  assigned: number
  effortMinutes: number
  reviewing: number
}

// Match declared roles, specialisms and skill labels. Never interpret instructions or
// treat a match as evidence that an employee is running or has completed similar work.
const disciplines: Record<Category, RegExp> = {
  Gameplay: /\b(gameplay|game design\w*|mechanics?|core loops?|player input|progression)\b/i,
  Programming:
    /\b(programm\w*|code|software|unreal engineer|blueprint|replication|build engineering)\b|c\+\+/i,
  'World Design': /\b(world\w*|environment\w*|landscapes?|terrain|set dressing)\b/i,
  'Level Design':
    /\b(level design\w*|level blockout|game design\w*|encounters?|greybox|blockout)\b/i,
  'Art & Assets':
    /\b(art|artists?|assets?|blender|modell?ing|animat\w*|vfx|niagara|materials?|textures?)\b/i,
  'Artificial Intelligence':
    /\b(ai|artificial intelligence|behaviou?r trees?|npcs?|path planning)\b/i,
  Audio: /\b(audio|sound\w*|foley|mixing)\b/i,
  'UI & UX': /\b(ui|ux|hud|interfaces?|menus?|user experience)\b/i,
  Optimisation: /\b(optimi[sz]\w*|performance|profiling|scalability|technical artist)\b/i,
  'Testing & Bugs': /\b(qa|test\w*|playtest\w*|bugs?|quality assurance|defects?|regression)\b/i,
}

function roster(team: TeamSnapshot) {
  const employees = new Map(team.employees.map((e) => [e.id, e]))
  const departments = new Map(team.departments.map((d) => [d.id, d]))
  return team.members.flatMap((member) => {
    const employee = employees.get(member.employeeId)
    const department = member.departmentId ? departments.get(member.departmentId) : undefined
    return employee && !employee.archived ? [{ employee, member, department }] : []
  })
}

function unavailable({ status }: Membership) {
  return status === 'offline' || status === 'blocked' || status === 'error'
}

export function capacityWarnings(member: Membership): string[] {
  const warnings: string[] = []
  if (unavailable(member)) warnings.push(`Marked ${member.status}`)
  if (member.allocation + member.otherAllocation > 100) warnings.push('Over-allocated across games')
  if (!member.allocation) warnings.push('No allocation for this game')
  return warnings
}

// All inputs come from the current game's snapshots. Keep unestimated tasks in the
// count, but total only the known minutes. Reviews never inherit the owner's estimate.
function workload(task: Task, tasks: Task[]) {
  const counts = new Map<string, { assigned: number; effortMinutes: number; reviewing: number }>()
  function forMember(id: string) {
    const count = counts.get(id) ?? { assigned: 0, effortMinutes: 0, reviewing: 0 }
    counts.set(id, count)
    return count
  }
  for (const item of tasks) {
    if (item.id === task.id || !item.assignment || isClosed(item)) continue
    const owner = forMember(item.assignment.ownerId)
    owner.assigned++
    owner.effortMinutes += item.effortMinutes ?? 0
    forMember(item.assignment.reviewerId).reviewing++
  }
  return forMember
}

export function recommendOwners(
  task: Task,
  tasks: Task[],
  team: TeamSnapshot,
  skills: SkillSnapshot,
  requiredIds: string[] = [],
): OwnerMatch[] {
  const required = new Set(requiredIds)
  const relevant = disciplines[task.category]
  const counts = workload(task, tasks)
  const candidates = roster(team).flatMap(({ member, employee, department }) => {
    if (!department) return []
    const { employeeId, status, allocation } = member
    const reasons: string[] = []
    const warnings = capacityWarnings(member)
    const capacityRisk = Number(warnings.length > 0)
    const workflows = effectiveSkills(skills, employeeId)
    const selected = workflows.filter(({ skill }) => required.has(skill.id)).length
    const role = [member.role, employee.role, employee.specialisation].find((label) =>
      relevant.test(label),
    )
    const skill = workflows.find(
      ({ version }) =>
        relevant.test(version.name.replaceAll('-', ' ')) || version.discipline === task.category,
    )
    if (required.size) {
      reasons.push(`${selected}/${required.size} selected skills`)
      if (selected < required.size) warnings.push('Missing selected skills')
    }
    if (role) reasons.push(role)
    if (skill) reasons.push(`${skill.source} skill · ${skill.version.name}`)
    reasons.push(`${allocation}% allocated · ${status ?? 'no status'}`)

    const load = counts(employeeId)
    const match: OwnerMatch = {
      employeeId,
      departmentId: department.id,
      reasons,
      warnings,
      ...load,
    }
    return [
      {
        match,
        selected,
        allocation,
        capacityRisk,
        unavailable: Number(unavailable(member)),
        fit: Number(Boolean(role)) + Number(Boolean(skill)),
        availability: status === 'available' ? 2 : status === null ? 1 : 0,
        pending: load.assigned + load.reviewing,
      },
    ]
  })
  // Explicit selections take precedence over guesses. Capacity is advisory.
  candidates.sort(
    (a, b) =>
      b.selected - a.selected ||
      a.unavailable - b.unavailable ||
      b.fit - a.fit ||
      a.capacityRisk - b.capacityRisk ||
      b.availability - a.availability ||
      a.pending - b.pending ||
      a.match.effortMinutes - b.match.effortMinutes ||
      b.allocation - a.allocation ||
      a.match.employeeId.localeCompare(b.match.employeeId),
  )
  return candidates.map(({ match }) => match)
}

export function suggestReviewer(ownerId: string, team: TeamSnapshot): string | null {
  const members = roster(team)
  const owner = members.find(({ employee }) => employee.id === ownerId)
  if (!owner?.department) return null
  const reviewers = new Map(
    members.filter(({ employee }) => employee.id !== ownerId).map((row) => [row.employee.id, row]),
  )
  const departmentLead = ({ id, leadId }: Department) =>
    leadId && reviewers.get(leadId)?.department?.id === id ? leadId : null
  // The project lead can review even when they have no department of their own.
  return (
    departmentLead(owner.department) ??
    (team.leadId && reviewers.has(team.leadId) ? team.leadId : null) ??
    team.departments.map(departmentLead).find(Boolean) ??
    null
  )
}
