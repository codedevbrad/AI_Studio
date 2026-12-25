import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { dropSkillSchema } from './skill-schema-fixture'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ProjectDatabase } from '../src/main/projects/database'
import type { Project } from '../src/shared/projects'

const removeTeamSchema = `${dropSkillSchema}
  DROP TABLE game_overviews;
  DROP TABLE team_history;
  DROP TABLE desk_assignments;
  DROP TABLE department_leads;
  DROP TABLE project_leads;
  DROP TABLE reporting_lines;
  DROP TABLE memberships;
  DROP TABLE departments;
  DROP TABLE employees;
  DROP TABLE team_state;`

function project(id: string, fields: Partial<Project> = {}): Project {
  return {
    id,
    name: 'The Island',
    description: '',
    kind: 'plan',
    artwork: null,
    root: null,
    descriptor: null,
    engine: null,
    paths: {},
    gitIssue: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    archived: false,
    lastOpenedAt: null,
    ...fields,
  }
}

describe('SQLite project library', () => {
  let folder: string
  let file: string
  let db: ProjectDatabase

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'ai-studio-library-'))
    file = join(folder, 'studio.sqlite')
    db = new ProjectDatabase(file)
  })

  afterEach(() => {
    db.close()
    rmSync(folder, { recursive: true, force: true })
  })

  it('upgrades v2 in place, keeps its backup and cascades workspace preferences', () => {
    db.insert(project('legacy', { paths: { assets: 'D:/Art' } }))
    db.select('legacy')
    const saved = db.get('legacy')
    db.close()
    const old = new DatabaseSync(file)
    old.exec(removeTeamSchema)
    old.exec(
      'DROP TABLE project_preferences; DROP TABLE project_setup_operations; PRAGMA user_version=2',
    )
    old.close()
    db = new ProjectDatabase(file)
    expect(db.get('legacy')).toEqual(saved)
    expect(db.active()).toBe('legacy')
    expect(readdirSync(folder).filter((path) => path.includes('.before-v3-'))).toHaveLength(1)
    db.preferences('legacy', { collapsed: true, page: 'settings' })
    db.remove('legacy')
    db.insert(saved)
    expect(db.preferences('legacy', null)).toEqual({ collapsed: false, page: 'studio' })
  })

  it('keeps same-named projects, artwork, mappings and selection isolated across restart', () => {
    const planning = project('plan')
    const island = project('game', {
      kind: 'import',
      root: 'D:/Games/Île du Nord',
      descriptor: 'D:/Games/Île du Nord/Island.uproject',
      engine: '{custom-identifier}',
      paths: { assets: 'E:/Texturas/島', unreal: 'D:/Games/Île du Nord' },
      artwork: 'data:image/png;base64,AAAA',
    })
    db.insert(planning)
    db.insert(island)
    db.setSetting('gamesRoot', 'C:/Games')
    db.setSetting('gamesRoot', 'D:/Games')
    db.select(island.id)
    const opened = db.get(island.id)
    expect(opened.lastOpenedAt).toMatch(/^\d{4}-\d\d-\d\dT/)
    const edited = { ...opened, description: "Artist's notes'); DROP TABLE projects;--" }
    db.update(edited)
    db.close()

    db = new ProjectDatabase(file)
    expect(db.active()).toBe(island.id)
    expect(db.getSetting('gamesRoot')).toBe('D:/Games')
    expect(db.getSetting('unknown')).toBeNull()
    expect(db.list()).toHaveLength(2)
    expect(db.get(island.id)).toEqual(edited)
    expect(db.get(planning.id)).toEqual(planning)
    db.select(null)
    expect(db.active()).toBeNull()
  })

  it('rejects duplicate Windows paths and descriptor aliases while accepting unlinked plans', () => {
    const a = project('a', { root: 'C:/Games/Île', descriptor: 'C:/Games/Île/Île.uproject' })
    db.insert(a)
    db.insert(project('b'))
    db.insert(project('c'))
    expect(() => db.insert(project('d', { root: 'c:\\games\\ÎLE\\' }))).toThrow(
      /already registered/,
    )
    expect(() =>
      db.update(
        project('b', {
          descriptor: 'c:/GAMES/./île/sub/../ÎLE.UPROJECT',
        }),
      ),
    ).toThrow(/already registered/)
    expect(db.get('b')).toEqual(project('b'))
    expect(db.list()).toHaveLength(3)
  })

  it('clears active selection on archive or removal, preserving unrelated records', () => {
    db.insert(project('a', { paths: { builds: 'D:/Builds' } }))
    db.insert(project('b'))
    db.select('b')
    db.update({ ...db.get('a'), archived: true })
    expect(db.active()).toBe('b')
    expect(() => db.select('a')).toThrow(/archived/)
    expect(() => db.select('unknown')).toThrow(/missing/)
    expect(db.active()).toBe('b')
    db.update({ ...db.get('b'), archived: true })
    expect(db.active()).toBeNull()
    db.update({ ...db.get('a'), archived: false })
    db.select('a')
    db.remove('a')
    expect(db.active()).toBeNull()
    expect(() => db.get('a')).toThrow(/not found/)
    expect(() => db.update(project('a'))).toThrow(/not found/)
    expect(() => db.remove('a')).toThrow(/not found/)
    expect(db.get('b').archived).toBe(true)
    db.insert(project('a'))
    expect(db.get('a').paths).toEqual({})
  })

  it('rolls back project metadata if replacing the path mappings fails', () => {
    const original = project('a', { paths: { assets: 'C:/Art' } })
    db.insert(original)
    const paths = { builds: 'C:/New', invalid: 'C:/Oops' }
    expect(() => db.update({ ...original, name: 'Changed', paths })).toThrow()
    expect(db.get('a')).toEqual(original)
  })

  it('recovers a consistent snapshot without overwriting a database', () => {
    const backup = join(folder, 'my backup.sqlite')
    const restored = join(folder, 'restored.sqlite')
    db.insert(project('a', { paths: { builds: 'D:/Builds' } }))
    db.select('a')
    const saved = db.get('a')
    db.backup(backup)
    db.remove('a')
    expect(() => db.backup(backup)).toThrow()
    expect(() => ProjectDatabase.restoreBackup(backup, file)).toThrow()
    ProjectDatabase.restoreBackup(backup, restored)
    const recovered = new ProjectDatabase(restored)
    try {
      expect(recovered.get('a')).toEqual(saved)
      expect(recovered.active()).toBe('a')
      expect(db.list()).toEqual([])
    } finally {
      recovered.close()
    }
  })

  it('reverses a partial migration, backs up before upgrading and permits a retry', () => {
    db.insert(project('a'))
    db.close()
    // Recreate the first schema with an unexpected table that conflicts midway through v2.
    const fixture = new DatabaseSync(file)
    fixture.exec(removeTeamSchema)
    fixture.exec(
      'DROP TABLE project_setup_operations; DROP TABLE project_preferences; DROP TABLE project_paths; DROP TABLE selection; PRAGMA user_version = 1',
    )
    fixture.close()
    expect(() => new ProjectDatabase(file)).toThrow(/settings already exists/)
    const inspection = new DatabaseSync(file)
    try {
      expect(inspection.prepare('PRAGMA user_version').get()?.user_version).toBe(1)
      expect(
        inspection.prepare("SELECT name FROM sqlite_schema WHERE name='project_paths'").get(),
      ).toBeUndefined()
      expect(inspection.prepare('SELECT id FROM projects').get()?.id).toBe('a')
      inspection.exec('DROP TABLE settings')
    } finally {
      inspection.close()
    }
    expect(readdirSync(folder).filter((name) => name.includes('.before-v2-'))).toHaveLength(1)
    db = new ProjectDatabase(file)
    expect(db.get('a')).toEqual(project('a'))
    expect(db.active()).toBeNull()
  })

  it('runs the recovery command against a real snapshot without replacing the source', () => {
    const copy = join(folder, 'for command.sqlite')
    const recovered = join(folder, 'verified.sqlite')
    db.insert(project('sample'))
    db.backup(copy)
    const result = execFileSync(process.execPath, ['scripts/recover.mjs', copy, recovered], {
      encoding: 'utf8',
      windowsHide: true,
    })
    expect(result).toContain('Recovered 1 projects')
    const opened = new ProjectDatabase(recovered)
    try {
      expect(opened.get('sample').id).toBe('sample')
    } finally {
      opened.close()
    }
    expect(db.get('sample').id).toBe('sample')
  })

  it('refuses newer schema versions for startup or recovery', () => {
    db.close()
    const future = new DatabaseSync(file)
    future.exec('PRAGMA user_version = 9999')
    future.close()
    expect(() => new ProjectDatabase(file)).toThrow(/Unsupported/)
    expect(() => ProjectDatabase.restoreBackup(file, join(folder, 'copy.sqlite'))).toThrow(
      /incompatible/,
    )
  })
})
