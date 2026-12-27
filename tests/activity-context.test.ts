import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { reportingContext } from '../src/renderer/src/features/tasks/reporting-context'

const project = {
  id: randomUUID(), kind: 'workspace' as const, archived: false, root: 'C:/games/Private',
  name: 'Private title', description: 'Sensitive project brief',
}
const task = { id: randomUUID(), assignment: null, title: 'Private task', description: 'Internal notes' }
const ownerId = randomUUID()
const custom = randomUUID()
const assignment = {
  ownerId, ownerName: 'Private owner', reviewerId: randomUUID(), reviewerName: 'Private reviewer',
  departmentId: randomUUID(), departmentName: 'Internal department', instructions: 'Private instructions',
  skillIds: ['core-level-design', custom],
  skills: [
    { id: 'core-level-design', name: 'Private skill', version: 3 },
    { id: custom, name: 'Private tool', version: 2 },
  ],
}
const base = ['AI Studio reporting context', 'projectId = ' + project.id, 'taskId = ' + task.id]

it('copies only IDs for an unassigned task in a managed game', () => {
  expect(reportingContext(project, task)).toBe(base.join('\n'))
  expect(reportingContext({ ...project, kind: 'import' }, task)).toBeNull()
  expect(reportingContext({ ...project, kind: 'plan' }, task)).toBeNull()
  expect(reportingContext({ ...project, root: null }, task)).toBeNull()
  expect(reportingContext({ ...project, archived: true }, task)).toBeNull()
})

it('labels skill versions as assignment options and omits all free text and reviewer details', () => {
  const assigned = [...base, 'Assigned owner employeeId = ' + ownerId]
  expect(reportingContext(project, { ...task, assignment })).toBe([
    ...assigned, 'Assigned skill options (usage unconfirmed)', 'core-level-design v3', custom + ' v2',
  ].join('\n'))
  expect(reportingContext(project, {
    ...task, assignment: { ...assignment, skillIds: [], skills: [] },
  })).toBe(assigned.join('\n'))
})

it('never copies malformed IDs or unsupported skill versions', () => {
  expect(reportingContext(project, { ...task, id: 'a\nrun something' })).toBeNull()
  for (const skill of [
    { id: 'C:/game/secret', version: 1 }, { id: custom, version: -1 },
  ]) {
    expect(reportingContext(project, {
      ...task, assignment: { ...assignment, skills: [{ ...skill, name: 'Internal' }] },
    })).toBeNull()
  }
})
