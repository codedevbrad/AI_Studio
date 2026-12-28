import { expect, it } from 'vitest'
import { compileBrief, prepareHandoff } from '../src/main/orchestration/brief'
import type { Skill, SkillMutation } from '../src/shared/skills'
import { setup } from './orchestration-fixture'

async function fixture() {
  const f = await setup()
  const { db, game, reviewer, scope, tasks, skill } = f
  const id = scope.taskId
  const read = () => db.skills(game, { type: 'read' })
  const save = (action: SkillMutation) => db.skills(game, { ...action, revision: read().revision })
  const reviewSkill = read().skills.find(s => s.coreEmployees?.includes(reviewer))!
  const override = (employeeId: string, skillId: string, instructions: string) =>
    save({ type: 'override', employeeId, skillId, instructions })
  const revise = (item: Skill, instructions: string) => {
    const { name, description, discipline, tools, files } = item.versions[0]!
    save({ type: 'save', skillId: item.id, draft: { name, description, discipline, tools, files, instructions } })
  }
  function submit() {
    tasks({ type: 'transition', id, version: tasks().version, to: 'In progress', reason: '' })
    const { featureId, title, category, description, priority, dueDate, effortMinutes,
      tokenEstimate, criteria, subtasks } = tasks().tasks[0]!
    tasks({
      type: 'save', id, featureId, version: tasks().version, reason: 'Checked the trail.',
      value: { title, category, description, priority, dueDate, effortMinutes,
        tokenEstimate, subtasks, criteria: criteria.map(item => ({ ...item, done: true })) },
    })
    tasks({ type: 'transition', id, version: tasks().version, to: 'Internal review', reason: 'Review the trail.' })
  }
  const context = () => db.briefContext(game, id)!
  const brief = (value = context(), project = game) => compileBrief(project, id, [], [], value, 'conversation')
  const copy = (revision: string) =>
    prepareHandoff(db, game, { type: 'copy', taskId: id, inputs: [], outputs: [], revision }, f.clipboard)
  return { ...f, context, brief, copy, submit, save, override, revise, reviewSkill, skill }
}

it('identifies both members but gives each stage only its own employee instructions and skills', async () => {
  const f = await fixture()
  const { owner, reviewer, skill, reviewSkill } = f
  f.save({ type: 'identity', identity: {
    employeeId: owner, agentId: 'palette-owner', instructions: 'Plan the palette.', conventions: 'Owner convention.',
  } })
  f.save({ type: 'identity', identity: {
    employeeId: reviewer, agentId: 'palette-reviewer', instructions: 'Check contrast.', conventions: 'Reviewer convention.',
  } })
  f.override(owner, skill.id, 'Owner guidance in Pines.')
  f.override(reviewer, reviewSkill.id, 'Reviewer guidance in Pines.')
  f.revise(skill, 'New owner workflow for future assignments.')
  const production = f.brief()
  expect(production.blockers).toEqual([])
  expect(production.text).toContain('Owner handoff')
  expect(production.text).toContain('Employee ID · ' + owner)
  expect(production.text).toContain('Plan the palette.')
  expect(production.text).toContain('Owner convention.')
  expect(production.text).toContain('Owner guidance in Pines.')
  expect(production.text.replace(/^> /gm, '')).toContain(skill.versions[0]!.instructions)
  expect(production.text).not.toContain('New owner workflow')
  expect(production.text).not.toMatch(/Reviewer guidance|Reviewer convention|Check contrast\./)
  expect(production.text).not.toContain(reviewSkill.id)
  f.submit()
  const review = f.brief()
  expect(review.blockers).toEqual([])
  const { team } = f.context()
  for (const { text } of [production, review]) {
    expect(text).toContain('Use the morning concept.')
    for (const [employeeId, agent] of [[owner, 'palette-owner'], [reviewer, 'palette-reviewer']] as const) {
      const member = team.members.find(m => m.employeeId === employeeId)!
      const department = team.departments.find(d => d.id === member.departmentId)!
      expect(text).toContain([member.role, department.name, agent].join(' · '))
    }
  }
  expect(review.text).toContain('Reviewer handoff')
  expect(review.text).toContain('Stage · Internal review')
  expect(review.text).toContain('Employee ID · ' + reviewer)
  expect(review.text).toContain('Reviewer guidance in Pines.')
  expect(review.text).toContain('Reviewer convention.')
  expect(review.text).toContain('Check contrast.')
  expect(review.text).toContain(reviewSkill.id)
  expect(review.text).not.toMatch(/Owner guidance|Owner convention|Plan the palette\.|New owner workflow/)
  expect(review.text).not.toContain(skill.id)
  expect(f.copy(production.revision).ok).toBe(false)
  f.revise(reviewSkill, 'Check dusk contrast again.')
  expect(f.copy(review.revision).ok).toBe(false)
  expect(f.clipboard).not.toHaveBeenCalled()
  const fresh = f.brief()
  expect(fresh.text).toContain('Check dusk contrast again.')
  expect(f.copy(fresh.revision).ok).toBe(true)
  expect(f.clipboard).toHaveBeenCalledWith(fresh.text)
})

it('keeps game guidance scoped even when both sides independently have the same skill', async () => {
  const f = await fixture()
  f.override(f.owner, f.skill.id, 'Production only.')
  f.override(f.reviewer, f.skill.id, 'Check the violet palette for Pines.')
  f.submit()
  const context = f.context()
  const other = await f.service.request({ type: 'create', kind: 'plan', name: 'Other', description: '' })
  if (!other.ok) throw Error(other.error)
  const id = other.library.activeId!
  f.db.skills(id, {
    type: 'override', revision: f.db.skills(id, { type: 'read' }).revision,
    employeeId: f.reviewer, skillId: f.skill.id, instructions: 'Private direction in Other.',
  })
  expect(f.brief(context, id)).toMatchObject({ text: '', references: [], blockers: [expect.any(String)] })
  f.db.select(f.game)
  const review = f.brief()
  expect(review.blockers).toEqual([])
  expect(review.text).toContain('Check the violet palette for Pines.')
  expect(review.text).not.toMatch(/Production only|Private direction in Other/)
})

it('requires an eligible independent reviewer and still validates owner pins at review', async () => {
  const f = await fixture()
  f.submit()
  const missing = f.context()
  missing.team.members.find(m => m.employeeId === f.reviewer)!.departmentId = null
  expect(f.brief(missing).text).toContain('No department')
  expect(f.brief(missing).blockers).toEqual([])
  const changes: ((c: typeof missing) => void)[] = [
    c => { c.tasks.tasks[0]!.assignment!.reviewerId = f.owner },
    c => { c.team.employees.find(e => e.id === f.reviewer)!.archived = true },
    c => { c.team.members.find(m => m.employeeId === f.reviewer)!.departmentId = 'missing' },
    c => { c.team.members = c.team.members.filter(m => m.employeeId !== f.owner) },
    c => { c.skills.identities = c.skills.identities.filter(i => i.employeeId !== f.reviewer) },
    c => { c.skills.identities.forEach(i => { i.agentId = 'same-agent' }) },
    c => { c.tasks.tasks[0]!.assignment!.skills[0]!.version = 999 },
    c => { c.skills.skills.find(s => s.id === f.skill.id)!.archived = true },
  ]
  for (const change of changes) {
    const context = f.context()
    change(context)
    expect(f.brief(context).blockers, String(change)).not.toEqual([])
  }
})
