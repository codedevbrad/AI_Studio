import { randomUUID } from 'node:crypto'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { dropSkillSchema } from './skill-schema-fixture'
import { expect, it, onTestFinished } from 'vitest'
import { libraryVersion, ProjectDatabase } from '../src/main/projects/database'
import type { Project } from '../src/shared/projects'
import type { TeamReply } from '../src/shared/team'
import { workforce } from '../src/shared/workforce'

const art = 'data:image/png;base64,AAAA'
const camera = JSON.stringify({ count: 24, row: 1, team: 1, desk: 4, x: 0.3, y: 0.5, zoom: 2 })
const page = { collapsed: true, page: 'roadmap/phase-03' }
const profile = {
  name: 'Maya',
  role: 'Artist',
  specialisation: 'Terrain',
  seniority: 'Senior',
  responsibilities: 'Materials',
  personality: '',
  colour: '#a1e733',
}
const create = { type: 'create', revision: 1, profile, join: true }

function checked(reply: TeamReply) {
  if (!reply.ok) throw new Error(reply.error)
  return reply.team
}

function inspect<T>(file: string, run: (db: DatabaseSync) => T) {
  const db = new DatabaseSync(file)
  try {
    return run(db)
  } finally {
    db.close()
  }
}

function legacy() {
  const folder = mkdtempSync(join(tmpdir(), 'ai-studio-v3-'))
  const file = join(folder, 'studio.sqlite')
  const instances: ProjectDatabase[] = []
  onTestFinished(() => {
    for (const db of instances) db.close()
    rmSync(folder, { recursive: true, force: true })
  })
  function open(path = file) {
    const db = new ProjectDatabase(path)
    instances.push(db)
    return db
  }
  const db = open()
  const id = randomUUID()
  const key = 'loft:' + id
  const project: Project = {
    id,
    kind: 'workspace',
    name: 'Rain',
    description: 'Game',
    artwork: art,
    root: 'D:/Games/Rain',
    descriptor: null,
    engine: null,
    paths: { assets: 'D:/Games/Rain/Assets', documentation: 'D:/Games/Rain/Documentation' },
    archived: false,
    createdAt: '2026-12-01',
    updatedAt: '2026-12-01',
    lastOpenedAt: null,
    gitIssue: null,
  }
  db.insert(project)
  db.select(id)
  db.setSetting(key, camera)
  db.preferences(id, page)
  const saved = db.get(id)
  db.close()
  inspect(file, (sql) =>
    sql.exec(`${dropSkillSchema}
  DROP TABLE game_overviews;
  DROP TABLE team_history;
  DROP TABLE desk_assignments;
  DROP TABLE department_leads;
  DROP TABLE project_leads;
  DROP TABLE reporting_lines;
  DROP TABLE memberships;
  DROP TABLE departments;
  DROP TABLE employees;
  DROP TABLE team_state;
    PRAGMA user_version=3;`),
  )
  function backup() {
    const matches = readdirSync(folder).filter((name) =>
      name.startsWith('studio.sqlite.before-v4-'),
    )
    expect(matches).toHaveLength(1)
    return join(folder, matches[0]!)
  }
  function check(db: ProjectDatabase) {
    expect(db.active()).toBe(id)
    expect(db.get(id)).toEqual(saved)
    expect(db.getSetting(key)).toEqual(camera)
    expect(db.preferences(id, null)).toEqual({ ...page, page: 'studio' })
  }
  return { file, folder, id, open, backup, check }
}

it('upgrades the 4.5 library without losing camera, workspace, paths, selection or cover', () => {
  const { open, backup, id, check, file } = legacy()
  const db = open()
  check(db)
  expect(checked(db.team(id, { type: 'read' }))).toEqual({
    employees: workforce.map(({ id, profile }) => ({ id, ...profile, archived: false })),
    members: [],
    departments: [],
    leadId: null,
    revision: 1,
    history: [],
  })
  const state = checked(db.team(id, create))
  const created = state.employees.find((e) => e.id === state.members[0]?.employeeId)
  expect(created).toMatchObject({ ...profile, archived: false })
  expect(state.members[0]).toMatchObject({
    employeeId: created?.id,
    role: profile.role,
    desk: expect.any(Number),
    allocation: 0,
  })
  expect(state.history).toHaveLength(1)
  expect(state.revision).toBe(2)
  db.close()
  inspect(file, (sql) => {
    expect(sql.prepare('PRAGMA user_version').get()?.user_version).toBe(libraryVersion)
    expect(sql.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  })
  inspect(backup(), (sql) => expect(sql.prepare('PRAGMA user_version').get()?.user_version).toBe(3))
  const reopened = open()
  check(reopened)
  expect(checked(reopened.team(id, { type: 'read' }))).toEqual(state)
  backup()
})

it('rolls back a failed upgrade and recovers a fresh copy using its untouched pre-upgrade backup', () => {
  const { file, folder, open, backup, check } = legacy()
  inspect(file, (sql) =>
    sql.exec(
      "CREATE TABLE desk_assignments(note TEXT); INSERT INTO desk_assignments VALUES('preserve')",
    ),
  )
  expect(() => open()).toThrow(/desk_assignments already exists/)
  inspect(file, (sql) => {
    expect(sql.prepare('PRAGMA user_version').get()?.user_version).toBe(3)
    expect(sql.prepare("SELECT 1 FROM sqlite_schema WHERE name='employees'").get()).toBeUndefined()
  })
  const recovered = join(folder, 'recovered.sqlite')
  ProjectDatabase.restoreBackup(backup(), recovered)
  inspect(recovered, (sql) => sql.exec('ALTER TABLE desk_assignments RENAME TO previous_notes'))
  check(open(recovered))
  inspect(recovered, (sql) =>
    expect(sql.prepare('SELECT note FROM previous_notes').get()?.note).toBe('preserve'),
  )
  for (const path of [file, backup()])
    inspect(path, (sql) => {
      expect(sql.prepare('PRAGMA user_version').get()?.user_version).toBe(3)
      expect(sql.prepare('SELECT note FROM desk_assignments').get()?.note).toBe('preserve')
    })
})

it('rejects invalid/stale requests, rolls back a history failure and keeps the shared directory on project removal', () => {
  const { file, open, id } = legacy()
  const db = open()
  const before = checked(db.team(id, { type: 'read' }))
  for (const invalid of [
    null,
    { type: 'read', path: 'unsafe' },
    { ...create, join: 1 },
    { ...create, revision: -1 },
    { ...create, profile: { ...profile, role: ' ' } },
    { ...create, profile: { ...profile, colour: '#abcd' } },
    { ...create, profile: { ...profile, id: randomUUID() } },
    { ...create, profile: { ...profile, name: 'a'.repeat(81) } },
  ]) {
    expect(db.team(id, invalid).ok).toBe(false)
  }
  expect(db.team('bad', { type: 'read' }).ok).toBe(false)
  expect(db.team(randomUUID(), create).ok).toBe(false)
  inspect(file, (sql) =>
    sql.exec(`CREATE TRIGGER fail_history BEFORE INSERT ON team_history
    BEGIN SELECT RAISE(ABORT, 'private database detail'); END`),
  )
  const failure = db.team(id, create)
  expect(failure.ok).toBe(false)
  expect(JSON.stringify(failure)).not.toContain('private database detail')
  expect(checked(db.team(id, { type: 'read' }))).toEqual(before)
  inspect(file, (sql) => sql.exec('DROP TRIGGER fail_history'))
  const created = checked(db.team(id, create))
  expect(db.team(id, create).ok).toBe(false)
  const selected = db.get(id)
  db.remove(id)
  db.insert(selected)
  db.select(id)
  const after = checked(db.team(id, { type: 'read' }))
  expect(after.employees).toEqual(created.employees)
  expect(after.history).toEqual([])
  expect(after.members).toEqual([])
  expect(after.revision).toBeGreaterThan(created.revision)
})

it('rejects a v4 backup missing a required team table', () => {
  const { file, folder, open } = legacy()
  open().close()
  inspect(file, (sql) => sql.exec('DROP TABLE reporting_lines'))
  expect(() => ProjectDatabase.restoreBackup(file, join(folder, 'bad.sqlite'))).toThrow()
})
