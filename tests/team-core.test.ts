import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { fixture } from './team-fixture'
import { effectiveSkills, skillBrief } from '../src/shared/skills'
import { validateDraft } from '../src/shared/skill-validation'
import { skillTemplates } from '../src/shared/skill-templates'
import { workforce } from '../src/shared/workforce'
import { previewSkill } from '../src/main/team/skill-files'
import { manageLibrary } from '../src/main/projects/cleanup'
import { realpathSync } from 'node:fs'

const roots: string[] = []
function folder() {
  const path = realpathSync(mkdtempSync(join(tmpdir(), 'core-team-')))
  roots.push(path)
  return path
}
afterEach(() => {
  for (const path of roots.splice(0)) rmSync(path, { recursive: true, force: true })
})

it('previews a scoped handoff for every core employee with only their permanent expertise', async () => {
  const root = folder()
  const f = fixture()
  try {
    expect(
      (await f.service.request({ type: 'create', kind: 'plan', name: 'Core', description: '' })).ok,
    ).toBe(true)
    const id = f.db.active()!
    const roster = f.read()
    const library = f.db.skills(id, { type: 'read' })
    expect(library.skills).toHaveLength(166)
    skillTemplates.forEach(validateDraft)
    const unique = new Set<string>()
    for (const dept of roster.departments) {
      const pair = roster.members.filter((m) => m.departmentId === dept.id)
      expect(pair).toHaveLength(2)
      expect(new Set(pair.map((m) => Math.floor(m.desk! / 3))).size).toBe(1)
      for (const member of pair) {
        const employee = member.employeeId
        const skills = effectiveSkills(library, employee)
        const total =
          workforce.find((person) => person.id === employee)?.profile.name === 'Theo Kim' ? 10 : 8
        expect(skills).toHaveLength(total)
        expect(skills.every(({ source }) => source === 'Core')).toBe(true)
        const own = skills.filter((s) => s.version.instructions.includes('Acceptance checks'))
        expect(own).toHaveLength(total)
        const brief = skillBrief(library, roster, employee)
        for (const { version } of own) {
          expect(version.discipline).toBe(dept.name)
          expect(brief).toContain(version.name)
          expect(version.instructions).toContain('Hand off to')
          unique.add(version.name)
        }
        const preview = await previewSkill(root, library, roster, employee, {})
        expect(preview.diffs.filter((d) => d.path.endsWith('SKILL.md'))).toHaveLength(total)
        expect(preview.diffs.filter((d) => d.path.endsWith('.toml'))).toHaveLength(1)
        expect(preview.diffs.every((d) => !d.conflict)).toBe(true)
        if (member.role === 'VFX Artist') {
          expect(dept.name).toBe('Technical Art & VFX')
          expect(brief).toContain('niagara-emitter-design')
          expect(brief).toContain('vfx-scalability')
        }
      }
    }
    expect(unique.size).toBe(130)
    expect(readdirSync(root)).toEqual([])
  } finally {
    await f.service.close()
  }
})

it('converts the old department layout once, seats unassigned VFX and preserves team and skill edits', async () => {
  const root = folder()
  const file = join(root, 'studio.sqlite')
  const f = fixture(file)
  const game = await f.createGame('Old game')
  const old = [
    'Production',
    'Game Design',
    'Engineering',
    'AI',
    'World Art',
    'Character Art',
    'Animation',
    'Audio',
    'UI/UX',
    'QA',
    'Technical Art',
    'Narrative',
  ]
  const leadIndexes = [0, 1, 2, 9, 3, 4, 12, 5, 13, 6, 7, 8]
  for (const [i, name] of old.entries()) {
    const dept = f
      .write({
        type: 'addDepartment',
        fields: { name, icon: 'Box', colour: '#334455', description: '' },
      })
      .departments.at(-1)!
    const employeeId = workforce[leadIndexes[i]!]!.id
    f.write({ type: 'recruitToDepartment', departmentId: dept.id, employeeId })
    f.write({ type: 'lead', employeeId, departmentId: dept.id })
  }
  const felix = workforce[15]!.id
  f.write({ type: 'recruit', employeeId: felix })
  f.write({ type: 'status', employeeId: felix, status: 'reviewing' })
  const initial = f.db.skills(game, { type: 'read' })
  const identity = {
    ...initial.identities.find((i) => i.employeeId === felix)!,
    instructions: 'Keep this direction',
  }
  f.db.skills(game, { type: 'identity', identity, revision: initial.revision })
  await f.service.close()
  const sql = new DatabaseSync(file)
  sql.exec('DELETE FROM employee_skills; PRAGMA user_version=8')
  sql.close()
  const upgraded = fixture(file)
  try {
    const team = upgraded.read()
    expect(team.departments).toHaveLength(8)
    expect(team.members).toHaveLength(16)
    expect(team.members.find((m) => m.employeeId === felix)).toMatchObject({
      departmentId: team.departments.find((d) => d.name === 'Technical Art & VFX')!.id,
      status: 'reviewing',
      desk: expect.any(Number),
    })
    const library = upgraded.db.skills(game, { type: 'read' })
    expect(library.identities).toContainEqual(identity)
    expect(effectiveSkills(library, felix)).toHaveLength(8)
    expect(readdirSync(root).some((name) => name.includes('.before-v9-'))).toBe(true)
    await upgraded.service.close()
    const reopened = fixture(file)
    try {
      expect(reopened.read()).toEqual(team)
      expect(effectiveSkills(reopened.db.skills(game, { type: 'read' }), felix)).toHaveLength(8)
    } finally {
      await reopened.service.close()
    }
  } finally {
    upgraded.db.close()
  }
})

it('restores missing templates and their core links only on request', async () => {
  const file = join(folder(), 'studio.sqlite')
  const f = fixture(file)
  const game = await f.createGame('Restored')
  const felix = workforce[15]!.id
  await f.service.close()
  manageLibrary(file, ['skills', 'all', '--apply'])
  manageLibrary(file, ['defaults', '--apply'])
  const restored = fixture(file)
  try {
    expect(effectiveSkills(restored.db.skills(game, { type: 'read' }), felix)).toHaveLength(8)
  } finally {
    await restored.service.close()
  }
})

it('limits a specialist to one game and exports its brief only to the local agent', async () => {
  const f = fixture()
  const root = folder()
  const employeeId = workforce.find((person) => person.profile.name === 'Theo Kim')!.id
  const note = 'Use a windswept silhouette for the coastal grove.'
  const name = 'blender-tree-modelling'
  try {
    const first = await f.createGame('Coast')
    f.write({ type: 'recruit', employeeId })
    const before = f.db.skills(first, { type: 'read' })
    const skillId = before.skills.find((s) => s.versions[0]!.name === name)!.id
    const local = { type: 'override', employeeId, skillId }
    const applied = f.db.skills(first, { ...local, instructions: note, revision: before.revision })
    expect(applied.skills).toEqual(before.skills)
    const preview = await previewSkill(root, applied, f.read(), employeeId, {})
    expect(preview.diffs.filter((d) => d.after.includes(note)).map((d) => d.path)).toEqual([
      expect.stringMatching(/\.toml$/),
    ])
    expect(preview.diffs.some((d) => d.path.endsWith(name + '/SKILL.md'))).toBe(true)
    const second = await f.createGame('City')
    f.write({ type: 'recruit', employeeId })
    const city = f.db.skills(second, { type: 'read' })
    const brief = skillBrief(city, f.read(), employeeId)
    expect(brief).toContain('asset-validation')
    expect(brief).not.toContain(name)
    expect(brief).not.toContain(note)
    f.db.select(first)
    const current = f.db.skills(first, { type: 'read' })
    expect(skillBrief(current, f.read(), employeeId)).toContain(note)
    const cleared = f.db.skills(first, { ...local, instructions: '', revision: current.revision })
    expect(effectiveSkills(cleared, employeeId)).toEqual(effectiveSkills(before, employeeId))
  } finally {
    await f.service.close()
  }
})
