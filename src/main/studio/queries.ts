import type { DatabaseSync } from 'node:sqlite'
import { effectiveSkills } from '../../shared/skills.ts'
import { applyTeamAction } from '../team/store.ts'
import { applySkillAction } from '../team/skills.ts'
import { applyTaskAction } from '../tasks/store.ts'
import { readAssignment } from '../projects/database.ts'
import { isBriefPath } from '../orchestration/compose.ts'
import { compileBrief } from '../orchestration/brief.ts'
import type { Project } from '../../shared/projects'
import { employees as resolveEmployees } from './employees.ts'
import { sessionQuery } from './session-read.ts'
import { fields, fingerprint, identifier, requireStudio, type Fields } from './input.ts'

const read = { type: 'read' }

export function workRevision(briefRevision: string, lastEvent: unknown) {
  return fingerprint([briefRevision, lastEvent])
}

export function assignment(db: DatabaseSync, game: string, taskId: string) {
  const current = readAssignment(db, game, taskId)
  const task = current?.tasks.tasks.find(item => item.id === taskId)
  requireStudio(current && task?.assignment, 'Choose an assigned task in this game.')
  const brief = compileBrief(game, taskId, [], [], current, 'conversation')
  const latest = db.prepare(`SELECT last_event,ended,id,stop_requested_at FROM studio_sessions
    WHERE project_id=? AND task_id=? ORDER BY rowid DESC LIMIT 1`).get(game, taskId)
  const revision = workRevision(brief.revision, latest?.last_event)
  return { current, task, plan: task.assignment, brief, revision, ...resolveEmployees(current, task, task.assignment),
    stopRequestedAt: latest?.stop_requested_at ?? null, sessionId: latest && !latest.ended ? latest.id : null }
}

export function query(db: DatabaseSync, project: Project, name: string, body: Fields) {
  const game = project.id
  if (name === 'project') {
    fields(body, [])
    const { id, name: title, description, overview, kind } = project
    return { project: { id, name: title, description, overview, kind } }
  }
  if (name === 'session') return sessionQuery(db, game, body)
  if (name === 'context') {
    fields(body, ['projectId','taskId'])
    const { task, brief, current, revision, sessionId, handoff, stopRequestedAt } = assignment(db, game, identifier(body.taskId))
    const feature = current.build.features.find(f => f.id === task.featureId)!
    const entries = current.tasks.history.filter(e => e.taskId === task.id)
    const history = entries.slice(0, 20)
    // A review always points to the latest submission for this task. Never
    // infer the evidence from an adjacent activity or another feature.
    const submitted = task.status === 'Internal review' || task.status === 'Awaiting approval'
      ? entries.find(entry => entry.review?.kind === 'Submitted') : undefined
    const report = db.prepare(`SELECT event FROM activity_events
      WHERE project_id=? AND event_id=? AND json_extract(event,'$.taskId')=?`)
    const submission = submitted ? {
      at: submitted.at, note: submitted.reason,
      reports: (submitted.review?.reportIds ?? []).map(eventId => {
        const row = report.get(game, eventId, task.id)
        const data = row && JSON.parse(String(row.event))
        return { eventId, files: data?.payload?.files?.filter(isBriefPath) ?? [] }
      }),
    } : null
    return { projectId: game, feature: { id: feature.id, title: feature.title, milestoneId: feature.milestoneId },
      task, brief, revision, sessionId, stopRequestedAt, handoff, submission, history }
  }
  if (name === 'tasks') {
    fields(body, ['projectId','offset'])
    const offset = body.offset ?? 0
    requireStudio(typeof offset === 'number' && Number.isSafeInteger(offset) && offset >= 0)
    const { tasks, version } = applyTaskAction(db, game, read)
    return { projectId: game, version, total: tasks.length,
      tasks: tasks.slice(offset, offset+100).map(t => ({
        id: t.id, number: t.number, title: t.title, featureId: t.featureId, status: t.status,
        ownerId: t.assignment?.ownerId, reviewerId: t.assignment?.reviewerId, hold: t.hold?.kind,
      })) }
  }
  const team = applyTeamAction(db, game, read)
  const employees = team.members.flatMap(member => {
    const employee = team.employees.find(e => e.id === member.employeeId && !e.archived)
    return employee ? [{ id: employee.id, name: employee.name, role: member.role,
      departmentId: member.departmentId, desk: member.desk }] : []
  })
  if (name === 'employees') {
    fields(body, ['projectId'])
    return { projectId: game, employees, departments: team.departments.map(d => ({ id: d.id, name: d.name })) }
  }
  fields(body, ['projectId','employeeId'])
  const id = identifier(body.employeeId)
  requireStudio(employees.some(e => e.id === id), 'Choose a current employee of this game.')
  const skills = effectiveSkills(applySkillAction(db, game, read), id)
    .map(({ skill, version, source, override }) => ({
      id: skill.id, name: version.name, version: version.version, source, instructions: version.instructions, override,
    }))
  return { projectId: game, employeeId: id, skills }
}
