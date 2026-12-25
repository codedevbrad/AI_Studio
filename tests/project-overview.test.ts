import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { dropSkillSchema } from './skill-schema-fixture'
import { expect, it, onTestFinished } from 'vitest'
import { gameBrief, emptyOverview } from '../src/shared/overview'
import { parseAction } from '../src/main/projects/validation'
import { fixture } from './team-fixture'

const overview = { ...emptyOverview, genre: 'Puzzle RPG', platform: 'Handheld', worldType: 'Tidal islands' }
const create = { type: 'create', kind: 'plan', name: 'Low Tide', description: 'Explore.\nBuild.', overview }

function sessions() {
  const folder = mkdtempSync(join(tmpdir(), 'studio-overview-'))
  const file = join(folder, 'studio.sqlite')
  const instances: ReturnType<typeof fixture>[] = []
  onTestFinished(async () => {
    for (const session of instances) await session.service.close()
    rmSync(folder, { recursive: true, force: true })
  })
  function open() {
    const instance = fixture(file)
    instances.push(instance)
    return instance
  }
  return { folder, file, open }
}

it('persists custom values and description, survives legacy edits and isolates game overviews', async () => {
  const { open } = sessions()
  const original = open()
  const response = await original.service.request(create)
  expect(response.ok).toBe(true)
  const id = original.db.active()!
  const other = await original.createGame('Other')
  await original.service.close()
  const { db, service } = open()
  expect(db.get(id).overview).toEqual(overview)
  expect(db.get(other).overview).toBeUndefined()
  const edit = { type: 'edit', id, name: 'High Tide', description: create.description }
  expect((await service.request(edit)).ok).toBe(true)
  expect(db.get(id).overview).toEqual(overview)
  const changed = { ...overview, genre: '  Diving sim  ' }
  expect((await service.request({ ...edit, overview: changed })).ok).toBe(true)
  const brief = gameBrief(db.get(id))
  expect(brief).toContain('Game genre — Diving sim')
  expect(brief).toContain('> Explore.\n> Build.')
  expect(brief).not.toContain('Art style')
  expect(brief).not.toContain('Puzzle RPG')
  db.remove(id)
  db.insert({ ...db.get(other), id })
  expect(db.get(id).overview).toBeUndefined()
})

it('rejects malformed and oversized overview fields on create and edit', () => {
  for (const invalid of [null, [], { genre: 'Incomplete' }, { ...overview, path: 'C:/' },
    { ...overview, artStyle: 'x'.repeat(101) }, { ...overview, platform: 2 }, { ...overview, perspective: 'a\nb' }]) {
    expect(() => parseAction({ ...create, overview: invalid })).toThrow()
    expect(() => parseAction({ type: 'edit', id: '8fe2e02a-9ae8-41ce-a184-b2f3c09b2118', name: 'Beta',
      description: '', overview: invalid })).toThrow()
  }
})

it('upgrades a v4 studio with its existing game, profile edits and memberships intact', async () => {
  const { folder, file, open } = sessions()
  const original = open()
  const id = await original.createGame('Legacy')
  const person = original.read().employees[0]!
  if (!original.read().members.some((m) => m.employeeId === person.id))
    original.write({ type: 'recruit', employeeId: person.id })
  const { id: employeeId, archived, ...fields } = person
  expect(archived).toBe(false)
  const before = original.write({ type: 'edit', employeeId, profile: { ...fields, name: 'Renamed' } })
  const project = original.db.get(id)
  await original.service.close()
  const old = new DatabaseSync(file)
  old.exec(`${dropSkillSchema}
    ALTER TABLE memberships DROP COLUMN manual_status;
    ALTER TABLE employees DROP COLUMN appearance; DROP TABLE game_overviews; PRAGMA user_version=4`)
  old.close()
  const upgraded = open()
  expect(upgraded.db.get(id)).toEqual(project)
  expect(upgraded.read()).toEqual(before)
  expect(readdirSync(folder).filter((name) => name.includes('.before-v5-'))).toHaveLength(1)
})
