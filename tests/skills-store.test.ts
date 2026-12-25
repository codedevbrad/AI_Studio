import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished } from 'vitest'
import { ProjectDatabase } from '../src/main/projects/database'
import { skillTemplates } from '../src/shared/skill-templates'
import { SkillError } from '../src/shared/skill-validation'
import {
  effectiveSkills,
  skillBrief,
  type SkillDraft,
  type SkillMutation,
} from '../src/shared/skills'
import { fixture, profile } from './team-fixture'
import { dropSkillSchema } from './skill-schema-fixture'

const draft: SkillDraft = {
  name: 'terrain-pass',
  discipline: 'Art',
  description: 'Review the skyline.',
  instructions: 'Start from the spawn point.',
  tools: ['unreal-editor'],
  files: [{ path: 'references/guide.md', content: 'Check scale before detail.' }],
}

function sessions() {
  const folder = mkdtempSync(join(tmpdir(), 'studio-skills-'))
  const file = join(folder, 'library.sqlite')
  const openSessions: ReturnType<typeof fixture>[] = []
  onTestFinished(async () => {
    for (const s of openSessions) await s.service.close()
    rmSync(folder, { recursive: true, force: true, maxRetries: 3 })
  })
  function open(path = file) {
    const f = fixture(path)
    openSessions.push(f)
    const snapshot = () => f.db.skills(f.db.active()!, { type: 'read' })
    const save = (action: SkillMutation) =>
      f.db.skills(f.db.active()!, { ...action, revision: snapshot().revision })
    const hire = (name: string) =>
      f.write({ type: 'create', join: true, profile: { ...profile, name } }).members.at(-1)!
        .employeeId
    return { ...f, snapshot, save, hire }
  }
  function exec(sql: string) {
    const db = new DatabaseSync(file)
    try {
      db.exec(sql)
    } finally {
      db.close()
    }
  }
  return { open, file, folder, exec }
}

it('migrates a v7 team once, restores its original backup and keeps two employee assignments independent', async () => {
  const { open, folder, exec } = sessions()
  const previous = open()
  await previous.createGame('Rain')
  const maya = previous.hire('Maya'),
    eli = previous.hire('Eli')
  const roster = previous.read()
  await previous.service.close()
  exec(dropSkillSchema + ' PRAGMA user_version=7')
  const upgraded = open()
  expect(upgraded.read()).toEqual(roster)
  const { skills, identities } = upgraded.snapshot()
  expect(skills.map((s) => s.versions[0]!.name)).toEqual(skillTemplates.map((s) => s.name))
  expect(skills.every((s) => s.employees.length === 0)).toBe(true)
  expect(identities).toHaveLength(roster.employees.length)
  expect(new Set(identities.map((i) => i.agentId)).size).toBe(identities.length)
  const backup = readdirSync(folder).find((f) => f.startsWith('library.sqlite.before-v8-'))!
  const recovered = join(folder, 'before.sqlite')
  ProjectDatabase.restoreBackup(join(folder, backup), recovered)
  expect(open(recovered).read()).toEqual(roster)

  const skillId = skills.find((s) => s.versions[0]!.name === 'environment-art')!.id
  const assign = { type: 'assign', assigned: true, skillId } as const
  upgraded.save({ ...assign, employeeId: maya })
  const both = upgraded.save({ ...assign, employeeId: eli })
  expect(upgraded.read().revision).toBe(roster.revision)
  await upgraded.service.close()
  const again = open()
  expect(again.snapshot()).toEqual(both)
  expect(effectiveSkills(again.snapshot(), maya)[0]!.source).toBe('Employee')
  const single = again.save({ ...assign, employeeId: maya, assigned: false })
  expect(single.skills.find((s) => s.id === skillId)?.employees).toEqual([eli])
  expect(effectiveSkills(single, maya)).toEqual([])
  expect(effectiveSkills(single, eli)).toHaveLength(1)
})

it('isolates project instructions, falls back to shared assignments and removes overrides on departure', async () => {
  const { open } = sessions()
  const f = open()
  const first = await f.createGame('Survival')
  const maya = f.hire('Maya')
  const skillId = f.snapshot().skills[0]!.id
  const assign = { type: 'assign', assigned: true, skillId } as const
  const override = { type: 'override', employeeId: maya, skillId } as const
  f.save({ ...assign, employeeId: null })
  f.save({ ...assign, employeeId: maya })
  const shared = f.snapshot().skills
  f.save({ ...override, instructions: 'Photographic materials' })
  const second = await f.createGame('Keep')
  expect(() => f.save({ ...override, instructions: 'Painted textures' })).toThrow(SkillError)
  expect(() => f.db.skills(first, { type: 'read' })).toThrow(SkillError)
  f.write({ type: 'recruit', employeeId: maya })
  const kept = f.save({ ...override, instructions: 'Painted textures' })
  expect(JSON.stringify(kept)).not.toContain('Photographic materials')
  expect(kept.skills).toEqual(shared)
  expect(skillBrief(kept, f.read(), maya)).toContain('Painted textures')
  expect(effectiveSkills(kept, maya)[0]!.source).toBe('Project')
  await f.service.close()

  const next = open()
  expect(next.snapshot()).toEqual(kept)
  next.db.select(first)
  const survival = next.snapshot()
  expect(skillBrief(survival, next.read(), maya)).toContain('Photographic materials')
  expect(JSON.stringify(survival)).not.toContain('Painted textures')
  const cleared = next.save({ ...override, instructions: '' })
  expect(effectiveSkills(cleared, maya)[0]!.source).toBe('Employee')
  const inherited = next.save({ ...assign, employeeId: maya, assigned: false })
  expect(effectiveSkills(inherited, maya)[0]!.source).toBe('Studio')
  next.db.select(second)
  expect(next.snapshot().overrides).toEqual(kept.overrides)
  next.write({ type: 'remove', employeeId: maya })
  next.write({ type: 'recruit', employeeId: maya })
  expect(next.snapshot().overrides).toEqual([])
})

it('appends revisions, restores without rewriting history and keeps archived skill assignments in backups', async () => {
  const { open, folder } = sessions()
  const f = open()
  await f.createGame('Rain')
  const maya = f.hire('Maya')
  const initial = f.save({ type: 'save', skillId: null, draft }).skills.at(-1)!
  const skillId = initial.id
  f.save({ type: 'assign', skillId, employeeId: maya, assigned: true })
  const edit = { ...draft, instructions: 'Start at the summit.' }
  f.save({ type: 'save', skillId, draft: edit })
  const restored = f.save({ type: 'restore', skillId, version: 1 })
  expect(restored.skills.at(-1)!.versions).toMatchObject([
    { ...draft, version: 3 },
    { ...edit, version: 2 },
    { ...draft, version: 1 },
  ])
  const archived = f.save({ type: 'archive', skillId, archived: true })
  expect(effectiveSkills(archived, maya)).toEqual([])
  expect(archived.skills.at(-1)!.employees).toEqual([maya])
  expect(() => f.save({ type: 'save', skillId, draft })).toThrow(SkillError)
  expect(() => f.save({ type: 'save', skillId: null, draft })).toThrow(SkillError)
  const backup = join(folder, 'after.sqlite'),
    restoredFile = join(folder, 'copy.sqlite')
  f.db.backup(backup)
  ProjectDatabase.restoreBackup(backup, restoredFile)
  const copy = open(restoredFile)
  expect(copy.snapshot()).toEqual(archived)
  const active = copy.save({ type: 'archive', skillId, archived: false })
  expect(active.skills).toEqual(restored.skills)
  expect(effectiveSkills(active, maya)[0]!.version.version).toBe(3)
})

it('reserves editable agent IDs across renames, namesakes, archive and restart', async () => {
  const { open } = sessions()
  const f = open()
  await f.createGame('Rain')
  const first = f.hire('Rin')
  const identity = {
    employeeId: first,
    agentId: 'dev-maya',
    instructions: 'Check scale.',
    conventions: 'Use cm.',
  }
  f.save({ type: 'identity', identity })
  f.write({ type: 'edit', employeeId: first, profile: { ...profile, name: 'Lee' } })
  f.write({ type: 'archive', employeeId: first })
  const next = f.hire('Maya')
  const sibling = f.hire('Maya')
  const before = f.snapshot()
  expect(new Set(before.identities.map((i) => i.agentId)).size).toBe(before.identities.length)
  expect(before.identities.find((i) => i.employeeId === first)).toEqual(identity)
  expect(before.identities.find((i) => i.employeeId === sibling)).toBeDefined()
  expect(() => f.save({ type: 'identity', identity: { ...identity, employeeId: next } })).toThrow(
    SkillError,
  )
  await f.service.close()
  const again = open()
  expect(again.snapshot()).toEqual(before)
  again.write({ type: 'restore', employeeId: first })
  expect(again.snapshot().identities).toEqual(before.identities)
})

it('rejects untrusted fields and stale revisions, and rolls a failed version insertion back', async () => {
  const { open, exec } = sessions()
  const f = open()
  const game = await f.createGame('Rain')
  const employeeId = f.hire('Maya')
  const before = f.snapshot()
  const { revision } = before
  const skillId = before.skills[0]!.id
  const save = { type: 'save', skillId: null, revision, draft }
  for (const action of [
    null,
    { type: 'read', revision },
    { type: 'export', revision },
    { ...save, unexpected: 0 },
    { ...save, skillId },
    { ...save, draft: { ...draft, name: '../escape' } },
    { ...save, draft: { ...draft, files: [{ path: 'scripts/../bad.py', content: 'sample' }] } },
    { ...save, draft: { ...draft, instructions: 'secret=sample' } },
    { type: 'assign', employeeId, skillId, revision, assigned: 1 },
    { type: 'override', employeeId, skillId, revision, instructions: 'x'.repeat(4001) },
    { type: 'restore', skillId, revision, version: 99 },
    { type: 'identity', revision, identity: { ...before.identities[0], agentId: 'nul' } },
  ])
    expect(() => f.db.skills(game, action)).toThrow(SkillError)
  exec(
    "CREATE TRIGGER fail_version BEFORE INSERT ON skill_versions BEGIN SELECT RAISE(ABORT, 'stop'); END;",
  )
  expect(() => f.db.skills(game, save)).toThrow(SkillError)
  expect(f.snapshot()).toEqual(before)
  exec('DROP TRIGGER fail_version')
  f.write({ type: 'remove', employeeId })
  expect(() => f.db.skills(game, save)).toThrow(/changed/)
  const fresh = { ...save, revision: f.snapshot().revision }
  f.db.skills(game, fresh)
  expect(() => f.db.skills(game, fresh)).toThrow(/changed/)
})

it('uses only the selected game’s export receipts, records changes atomically and forgets them after relinking', async () => {
  const { open } = sessions()
  const f = open()
  const game = await f.createGame('Rain')
  const a = '.agents/skills/terrain-pass/SKILL.md'
  const b = '.codex/agents/dev-maya.toml'
  const c = '.agents/skills/terrain-pass/references/guide.md'
  const first = 'a'.repeat(64),
    second = 'b'.repeat(64)
  f.db.recordSkillFiles(game, { [a]: first, [b]: first })
  f.db.recordSkillFiles(game, { [b]: second, [c]: second })
  const expected = { [a]: first, [b]: second, [c]: second }
  expect(f.db.skillReceipts(game)).toEqual(expected)
  for (const invalid of [
    { '../bad': first },
    { '.agents/skills/terrain-pass/references/nul.md': first },
    { [b]: 'invalid' },
  ]) {
    expect(() => f.db.recordSkillFiles(game, { [a]: second, ...invalid })).toThrow(SkillError)
  }
  expect(f.db.skillReceipts(game)).toEqual(expected)
  const other = await f.createGame('Keep')
  expect(f.db.skillReceipts(other)).toEqual({})
  expect(() => f.db.skillReceipts(game)).toThrow(SkillError)
  expect(() => f.db.recordSkillFiles(game, { [a]: second })).toThrow(SkillError)
  await f.service.close()
  const again = open()
  again.db.select(game)
  expect(again.db.skillReceipts(game)).toEqual(expected)
  again.db.update({ ...again.db.get(game), root: 'D:/Other' })
  expect(again.db.skillReceipts(game)).toEqual({})
})

it('upgrades a near-full v9 library and rejects an oversized revision without losing history', async () => {
  const { open, file } = sessions()
  const f = open()
  const game = await f.createGame('Rain')
  const large = {
    ...draft,
    files: Array.from({ length: 3 }, (_, index) => ({
      path: 'references/guide-' + index + '.md',
      content: 'a'.repeat(62000),
    })),
  }
  const state = f.save({ type: 'save', skillId: null, draft: large })
  const skillId = state.skills.at(-1)!.id
  await f.service.close()
  // Reconstruct a v9 catalogue without the fixed profession packages. Fill it
  // directly to avoid repeatedly loading every version through the renderer.
  const sql = new DatabaseSync(file)
  try {
    sql.exec(`DELETE FROM skill_versions WHERE skill_id GLOB 'core-*';
      DELETE FROM skills WHERE id GLOB 'core-*'; PRAGMA user_version=9`)
    sql
      .prepare(
        `WITH RECURSIVE copies(i) AS (
      VALUES (2) UNION ALL SELECT i + 1 FROM copies WHERE i < 44
    )
    INSERT INTO skill_versions(skill_id,version,at,draft)
    SELECT skill_id,i,at,draft FROM skill_versions,copies WHERE skill_id=? AND version=1`,
      )
      .run(skillId)
  } finally {
    sql.close()
  }
  const upgraded = open()
  const before = upgraded.snapshot()
  expect(before.skills.some((s) => s.id.startsWith('core-'))).toBe(true)
  const action = { type: 'save', skillId, revision: before.revision, draft: large }
  expect(() => upgraded.db.skills(game, action)).toThrow(/8 MB/)
  const after = upgraded.snapshot()
  expect(after.revision).toEqual(before.revision)
  expect(after.skills.find((s) => s.id === skillId)!.versions).toHaveLength(44)
})
