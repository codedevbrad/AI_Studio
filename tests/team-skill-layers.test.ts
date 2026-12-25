import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished } from 'vitest'
import { manageLibrary } from '../src/main/projects/cleanup'
import { ProjectDatabase } from '../src/main/projects/database'
import {
  coreProfiles,
  legacyAssignments,
  professionTemplates,
  specialistTemplates,
} from '../src/shared/core-skills'
import { effectiveSkills, type SkillMutation } from '../src/shared/skills'
import { SkillError } from '../src/shared/skill-validation'
import { fixture, profile } from './team-fixture'

const [owner, other] = [...coreProfiles.keys()] as [string, string]
const core = coreProfiles.get(owner)!.skills[0]!
const optional = legacyAssignments.get(owner)![1]!
const shared = legacyAssignments.get(owner)![0]!

async function library() {
  const folder = mkdtempSync(join(tmpdir(), 'studio-layers-'))
  const file = join(folder, 'studio.sqlite')
  const instances: ReturnType<typeof fixture>[] = []
  onTestFinished(async () => {
    for (const f of instances) await f.service.close()
    rmSync(folder, { recursive: true, force: true, maxRetries: 3 })
  })
  function open() {
    const f = fixture(file)
    instances.push(f)
    const read = () => f.db.skills(f.db.active()!, { type: 'read' })
    function save(action: SkillMutation) {
      return f.db.skills(f.db.active()!, { ...action, revision: read().revision })
    }
    const get = (name: string) => read().skills.find((s) => s.versions[0]!.name === name)!
    return { ...f, library: read, save, get }
  }
  function inspect<T>(perform: (sql: DatabaseSync) => T, path = file) {
    const sql = new DatabaseSync(path)
    try {
      return perform(sql)
    } finally {
      sql.close()
    }
  }
  const initial = open()
  await initial.createGame('Rain')
  initial.write({ type: 'recruit', employeeId: owner })
  async function legacy() {
    await initial.service.close()
    inspect((sql) => {
      sql.exec(`DELETE FROM skill_versions WHERE skill_id LIKE 'core-%';
        DELETE FROM skills WHERE id LIKE 'core-%'; PRAGMA user_version=9`)
      const link = sql.prepare(`INSERT OR IGNORE INTO employee_skills(skill_id,employee_id)
        SELECT id,? FROM skills WHERE name=?`)
      for (const [employeeId, names] of legacyAssignments) {
        for (const name of names) link.run(employeeId, name)
      }
    })
  }
  const backups = () => readdirSync(folder).filter((n) => n.startsWith('studio.sqlite.before-v10-'))
  return { initial, legacy, inspect, open, backups, folder, file }
}

it('resolves core skills by stable identity and keeps optional assignments independent', async () => {
  const { initial: f, file, open } = await library()
  const skillId = f.get(core).id
  const assign = { type: 'assign', skillId, assigned: true } as const
  expect(skillId).toBe('core-' + core)
  expect(f.library().skills.every((s) => !s.studio && !s.employees.length)).toBe(true)
  f.write({ type: 'edit', employeeId: owner, profile: { ...profile, name: 'Renamed' } })
  expect(f.get(core).coreEmployees).toContain(owner)
  expect(effectiveSkills(f.library(), owner).every((s) => s.source === 'Core')).toBe(true)
  expect(() => f.save({ ...assign, employeeId: owner, assigned: false })).toThrow(SkillError)
  expect(() => f.save({ ...assign, employeeId: owner })).toThrow(SkillError)
  expect(() => f.save({ ...assign, employeeId: null })).toThrow(SkillError)
  expect(() => f.save({ type: 'archive', skillId, archived: true })).toThrow(SkillError)
  const specialist = f.get(optional).id
  expect(() => f.save({ ...assign, employeeId: null, skillId: specialist })).toThrow(SkillError)
  f.save({ ...assign, employeeId: other })
  f.save({ ...assign, employeeId: owner, skillId: specialist })
  f.save({ ...assign, employeeId: null, skillId: f.get(shared).id })
  f.save({ type: 'override', employeeId: owner, skillId, instructions: 'Winter' })
  expect(f.get(core).employees).toEqual([other])
  expect(f.get(optional).employees).toEqual([owner])
  expect(f.get(shared).studio).toBe(true)
  await f.service.close()
  manageLibrary(file, ['assignments', '--apply'])
  const after = open()
  expect(after.library().overrides).toEqual([])
  expect(after.library().skills.every((s) => !s.studio && !s.employees.length)).toBe(true)
  const inherited = effectiveSkills(after.library(), owner)
  expect(inherited.map((s) => s.version.name).sort()).toEqual(
    [...coreProfiles.get(owner)!.skills].sort(),
  )
})

it('backs up v9 before converting only the original auto-assignment pairs, then accepts deliberate reassignments', async () => {
  const { initial: f, legacy, inspect, open, backups, folder } = await library()
  const skillId = f.get(optional).id
  const draft = specialistTemplates.find((s) => s.name === optional)!
  f.save({ type: 'save', skillId, draft: { ...draft, instructions: 'Keep this edit.' } })
  f.save({ type: 'assign', skillId, employeeId: other, assigned: true })
  f.save({ type: 'assign', skillId: f.get(shared).id, employeeId: null, assigned: true })
  f.save({ type: 'override', skillId, employeeId: owner, instructions: 'Game-specific details' })
  const old = f.library()
  await legacy()
  inspect((sql) => sql.prepare('UPDATE skills SET studio=1 WHERE id=?').run(skillId))
  const next = open()
  expect(backups()).toHaveLength(1)
  inspect(
    (sql) => {
      expect(sql.prepare('PRAGMA user_version').get()?.user_version).toBe(9)
      expect(
        sql
          .prepare('SELECT 1 FROM employee_skills WHERE employee_id=? AND skill_id=?')
          .get(owner, skillId),
      ).toBeTruthy()
      expect(sql.prepare('SELECT studio FROM skills WHERE id=?').get(skillId)?.studio).toBe(1)
    },
    join(folder, backups()[0]!),
  )
  const updated = next.library()
  expect(updated.revision).toBeGreaterThan(old.revision)
  expect(updated.overrides).toEqual(old.overrides)
  expect(updated.identities).toEqual(old.identities)
  expect(next.get(shared).studio).toBe(true)
  expect(next.get(optional)).toMatchObject({ id: skillId, studio: false, employees: [other] })
  expect(next.get(optional).versions).toEqual(old.skills.find((s) => s.id === skillId)!.versions)
  expect(updated.skills.flatMap((s) => s.employees)).toEqual([other])
  const selected = next.save({ type: 'assign', employeeId: owner, skillId, assigned: true })
  await next.service.close()
  expect(open().library()).toEqual(selected)
  expect(backups()).toHaveLength(1)
})

it('rolls back v10 when a link cannot be removed and retries cleanly from v9', async () => {
  const { legacy, inspect, file, open } = await library()
  await legacy()
  const before = inspect((sql) => {
    const count = Number(sql.prepare('SELECT count(*) AS n FROM employee_skills').get()?.n)
    sql.exec(`CREATE TRIGGER stop_change BEFORE DELETE ON employee_skills
      WHEN (SELECT count(*) FROM employee_skills)<${count} BEGIN SELECT RAISE(ABORT,'interrupted'); END;`)
    return count
  })
  expect(() => new ProjectDatabase(file)).toThrow(/interrupted/)
  inspect((sql) => {
    expect(sql.prepare('PRAGMA user_version').get()?.user_version).toBe(9)
    expect(sql.prepare('SELECT count(*) AS n FROM employee_skills').get()?.n).toBe(before)
    sql.exec('DROP TRIGGER stop_change')
  })
  expect(open().get(core).coreEmployees).toContain(owner)
})

it('respects an emptied v9 catalogue until defaults are explicitly restored', async () => {
  const { legacy, inspect, file, open } = await library()
  await legacy()
  inspect((sql) =>
    sql.exec(`INSERT INTO settings SELECT 'removed:skill:' || name,'1' FROM skills;
    DELETE FROM employee_skills; DELETE FROM skill_versions; DELETE FROM skills`),
  )
  const empty = open()
  expect(empty.library().skills).toEqual([])
  await empty.service.close()
  manageLibrary(file, ['defaults', '--apply'])
  const restored = open()
  expect(restored.get(core).coreEmployees).toContain(owner)
  expect(restored.get(optional).employees).toEqual([])
})

it('preserves custom same-name definitions without promoting them to factory core or clearing their links', async () => {
  const { legacy, inspect, open } = await library()
  await legacy()
  inspect((sql) => {
    const inserted = sql.prepare("INSERT INTO skills(id,name) VALUES('custom',?)").run(core)
    expect(inserted.changes).toBe(1)
    const source = professionTemplates.find((d) => d.name === core)!
    sql
      .prepare("INSERT INTO skill_versions(skill_id,version,at,draft) VALUES('custom',1,?,?)")
      .run(new Date().toISOString(), JSON.stringify({ ...source, instructions: 'Custom package' }))
    sql
      .prepare(
        `UPDATE skill_versions SET draft=json_set(draft,'$.instructions','Imported variant')
      WHERE skill_id=(SELECT id FROM skills WHERE name=?) AND version=1`,
      )
      .run(optional)
  })
  const next = open()
  expect(next.get(core).id).toBe('custom')
  expect(next.get(core).coreEmployees).toEqual([])
  expect(next.get(optional)).toMatchObject({ specialist: false, employees: [owner] })
  next.save({ type: 'archive', skillId: 'custom', archived: true })
  expect(next.get(core).archived).toBe(true)
})
