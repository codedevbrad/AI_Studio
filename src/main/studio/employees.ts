import type { readAssignment } from '../projects/database.ts'
import type { Task } from '../../shared/tasks'
import { effectiveSkills } from '../../shared/skills.ts'
import { fingerprint } from './input.ts'

type Context = NonNullable<ReturnType<typeof readAssignment>>

// Resolve the two identities within this game. Only the generated brief carries
// instructions. Session history stores credit and version references.
export function employees(current: Context, task: Task, plan: NonNullable<Task['assignment']>) {
  const { team, skills } = current
  const reviewing = task.status === 'Internal review'
  const activeRole = reviewing ? 'Reviewer'
    : task.status === 'Assigned' || task.status === 'In progress' ? 'Owner' : null
  const reviewerSkills = effectiveSkills(skills, plan.reviewerId)
  function person(employeeId: string, name: string) {
    const member = team.members.find(m => m.employeeId === employeeId)
    const department = team.departments.find(d => d.id === member?.departmentId)
    const identity = skills.identities.find(i => i.employeeId === employeeId)
    const profile = team.employees.find(e => e.id === employeeId && !e.archived)
    return {
      employeeId, name: profile?.name ?? name, role: member?.role ?? null,
      agentId: identity?.agentId ?? null, departmentId: department?.id ?? null,
      department: department?.name ?? null,
      skills: employeeId === plan.ownerId ? plan.skills : reviewerSkills.map(({ skill, version }) => ({
        id: skill.id, name: version.name, version: version.version,
      })),
    }
  }
  const owner = person(plan.ownerId, plan.ownerName)
  const reviewer = person(plan.reviewerId, plan.reviewerName)
  const handoff = { owner, reviewer, activeRole }
  const active = reviewing ? reviewer : owner
  const feature = current.build.features.find(f => f.id === task.featureId)
  const milestone = current.build.milestones.find(m => m.id === feature?.milestoneId)
  // Ignore routine status and checklist progress. Changes to the actual
  // instructions require a new attempt even after a fresh context read.
  const scopeKey = fingerprint([
    plan, task.featureId, task.title, task.description, task.dependencies,
    task.criteria.map(c => c.text), task.subtasks.map(c => c.text),
    current.project.overview, current.project.description, current.project.root,
    feature?.title, feature?.description, feature?.milestoneId, milestone?.title, milestone?.description,
    owner, reviewing ? reviewer : { ...reviewer, skills: [] },
    team.employees.find(e => e.id === active.employeeId)?.responsibilities,
    skills.identities.filter(i => i.employeeId === plan.ownerId || i.employeeId === plan.reviewerId),
    skills.overrides.filter(o => o.employeeId === active.employeeId && active.skills.some(s => s.id === o.skillId)),
  ])
  return { handoff, scopeKey }
}
