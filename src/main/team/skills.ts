import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type {
  AgentIdentity,
  Skill,
  SkillDraft,
  SkillOverride,
  SkillSnapshot,
} from '../../shared/skills'
import { skillTemplates } from '../../shared/skill-templates.ts'
import {
  SkillError,
  checkSkillPath,
  requireSkill,
  safeText,
  skillName,
  validateDraft,
  validateIdentity,
} from '../../shared/skill-validation.ts'

// Migration 8. Studio and employee assignments outlive a project. A game's
// private overrides end with the membership, even if the employee is rehired.
export const skillSchema = `
  CREATE TABLE skill_state (
    singleton INTEGER PRIMARY KEY CHECK(singleton=1),
    revision INTEGER NOT NULL CHECK(revision>=0)
  ) STRICT;
  INSERT INTO skill_state VALUES(1,0);

  CREATE TABLE agent_identities (
    employee_id TEXT PRIMARY KEY REFERENCES employees(id) ON DELETE CASCADE,
    agent_id TEXT NOT NULL COLLATE NOCASE UNIQUE,
    instructions TEXT NOT NULL,
    conventions TEXT NOT NULL
  ) STRICT;

  CREATE TABLE skills (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE,
    archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1)),
    studio INTEGER NOT NULL DEFAULT 0 CHECK(studio IN (0,1))
  ) STRICT;

  CREATE TABLE skill_versions (
    skill_id TEXT NOT NULL REFERENCES skills(id),
    version INTEGER NOT NULL CHECK(version>0),
    at TEXT NOT NULL,
    draft TEXT NOT NULL CHECK(json_valid(draft)),
    PRIMARY KEY(skill_id,version)
  ) STRICT;

  CREATE TABLE employee_skills (
    skill_id TEXT NOT NULL REFERENCES skills(id),
    employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    PRIMARY KEY(skill_id,employee_id)
  ) STRICT;

  CREATE TABLE skill_overrides (
    project_id TEXT NOT NULL,
    employee_id TEXT NOT NULL,
    skill_id TEXT NOT NULL REFERENCES skills(id),
    instructions TEXT NOT NULL,
    PRIMARY KEY(project_id,employee_id,skill_id),
    FOREIGN KEY(project_id,employee_id) REFERENCES memberships(project_id,employee_id) ON DELETE CASCADE
  ) STRICT;

  CREATE TABLE skill_receipts (
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    path TEXT NOT NULL COLLATE NOCASE,
    sha256 TEXT NOT NULL CHECK(length(sha256)=64),
    PRIMARY KEY(project_id,path)
  ) STRICT;`

function bump(db: DatabaseSync) {
  db.exec('UPDATE skill_state SET revision=revision+1 WHERE singleton=1')
}

// Membership changes must invalidate pending exports. Editing a skill should
// leave an unrelated Team form usable.
function revision(db: DatabaseSync): number {
  const value = db
    .prepare(
      `SELECT s.revision+t.revision AS total
    FROM skill_state s JOIN team_state t USING(singleton) WHERE s.singleton=1`,
    )
    .get()?.total
  requireSkill(
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0,
    'Invalid library revision.',
  )
  return value
}

function activeGame(db: DatabaseSync, projectId: string) {
  requireSkill(
    typeof projectId === 'string' &&
      db
        .prepare(
          `SELECT 1 FROM selection s JOIN projects p ON p.id=s.project_id
           WHERE s.singleton=1 AND p.archived=0 AND p.id=?`,
        )
        .get(projectId),
    'Open this game first.',
  )
}

function addVersion(db: DatabaseSync, skillId: string, draft: SkillDraft) {
  db.prepare(
    `INSERT INTO skill_versions(skill_id,version,at,draft)
    SELECT ?,coalesce(max(version),0)+1,?,? FROM skill_versions WHERE skill_id=?`,
  ).run(skillId, new Date().toISOString(), JSON.stringify(draft), skillId)
}

function createSkill(db: DatabaseSync, draft: SkillDraft) {
  requireSkill(
    !db.prepare('SELECT 1 FROM skills WHERE name=?').get(draft.name),
    'This skill name is already in use, possibly by an archived skill.',
  )
  const skillId = randomUUID()
  db.prepare('INSERT INTO skills(id,name) VALUES(?,?)').run(skillId, draft.name)
  addVersion(db, skillId, draft)
}

// Only generate an ID once. Include archived employees and custom IDs when
// checking collisions so an exported identity stays stable through renames.
export function seedAgents(db: DatabaseSync) {
  const missing = db
    .prepare(
      `SELECT e.id,e.name FROM employees e
    LEFT JOIN agent_identities a ON a.employee_id=e.id
    WHERE a.employee_id IS NULL ORDER BY e.rowid`,
    )
    .all()
  if (!missing.length) return
  const used = new Set(
    db
      .prepare('SELECT agent_id FROM agent_identities')
      .all()
      .map((row) => String(row.agent_id).toLowerCase()),
  )
  const insert =
    db.prepare(`INSERT INTO agent_identities(employee_id,agent_id,instructions,conventions)
    VALUES(?,?,'','')`)
  for (const person of missing) {
    const base = String(person.name)
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 30)
      .replace(/^-|-$/g, '')
    const stem = base ? 'dev-' + base : 'dev'
    let agentId = stem
    for (let n = 2; used.has(agentId); n++) agentId = stem + '-' + n
    validateIdentity({ employeeId: person.id, agentId, instructions: '', conventions: '' })
    insert.run(String(person.id), agentId)
    used.add(agentId)
  }
  bump(db)
}

export function seedSkills(db: DatabaseSync) {
  seedAgents(db)
  const existing = db.prepare('SELECT 1 FROM skills WHERE name=?')
  for (const draft of skillTemplates) {
    validateDraft(draft)
    if (existing.get(draft.name)) continue
    createSkill(db, draft)
    bump(db)
  }
}

// Bound the shared data plus all games' overrides together. Include headroom
// for metadata and all 500 employee IDs so hiring never locks out the library.
function checkSize(db: DatabaseSync) {
  const bytes = db
    .prepare(
      `SELECT
    (SELECT count(*)*160 FROM skills) +
    (SELECT ifnull(sum(length(CAST(draft AS BLOB))+96),0) FROM skill_versions) +
    (SELECT count(*)*48 FROM employee_skills) +
    500*180 +
    (SELECT ifnull(sum(length(CAST(json_quote(instructions) AS BLOB))+
      length(CAST(json_quote(conventions) AS BLOB))),0) FROM agent_identities) +
    (SELECT ifnull(sum(length(CAST(json_quote(instructions) AS BLOB))+144),0) FROM skill_overrides) AS bytes`,
    )
    .get()?.bytes
  requireSkill(
    typeof bytes === 'number' && bytes <= 8 * 1024 * 1024,
    'The Skills Library can store up to 8 MB. Reduce the size of this change.',
  )
}

function library(db: DatabaseSync) {
  const skills = new Map<string, Skill>()
  for (const row of db
    .prepare('SELECT id,name,archived,studio FROM skills ORDER BY rowid')
    .iterate()) {
    const id = String(row.id)
    skillName(row.name)
    skills.set(id, {
      id,
      archived: row.archived === 1,
      studio: row.studio === 1,
      employees: [],
      versions: [],
    })
  }
  for (const row of db
    .prepare('SELECT skill_id,employee_id FROM employee_skills ORDER BY rowid')
    .iterate()) {
    const skill = skills.get(String(row.skill_id))
    requireSkill(skill, 'Missing assigned skill.')
    skill.employees.push(String(row.employee_id))
  }
  const versions = db.prepare(
    `SELECT v.skill_id,v.version,v.at,v.draft,s.name FROM skill_versions v
    JOIN skills s ON s.id=v.skill_id ORDER BY v.skill_id,v.version DESC`,
  )
  for (const row of versions.iterate()) {
    const skill = skills.get(String(row.skill_id))
    const draft: unknown = JSON.parse(String(row.draft))
    validateDraft(draft)
    requireSkill(skill && row.name === draft.name, 'A saved version does not match its skill.')
    skill.versions.push({ ...draft, version: Number(row.version), at: String(row.at) })
  }
  for (const skill of skills.values()) {
    requireSkill(
      skill.versions.length && skill.versions[0]?.version === skill.versions.length,
      'A saved skill version is missing.',
    )
  }
  return [...skills.values()]
}

function identities(db: DatabaseSync): AgentIdentity[] {
  const rows =
    db.prepare(`SELECT employee_id AS employeeId,agent_id AS agentId,instructions,conventions
    FROM agent_identities ORDER BY rowid`)
  return rows.all().map((row) => {
    const identity: unknown = row
    validateIdentity(identity)
    return identity
  })
}

function overrides(db: DatabaseSync, game?: string): SkillOverride[] {
  const rows = db.prepare(
    `SELECT employee_id AS employeeId,skill_id AS skillId,instructions
    FROM skill_overrides ` +
      (game === undefined ? '' : 'WHERE project_id=? ') +
      'ORDER BY rowid',
  )
  return rows
    .all(...(game === undefined ? [] : [game]))
    .map(({ employeeId, skillId, instructions }) => {
      safeText(instructions, 4000)
      return { employeeId: String(employeeId), skillId: String(skillId), instructions }
    })
}

function snapshot(db: DatabaseSync, projectId: string): SkillSnapshot {
  checkSize(db)
  return {
    revision: revision(db),
    skills: library(db),
    identities: identities(db),
    overrides: overrides(db, projectId),
  }
}

function requiredSkill(db: DatabaseSync, skillId: unknown, allowArchive = false) {
  safeText(skillId, 64)
  const found = db.prepare('SELECT name,archived FROM skills WHERE id=?').get(skillId)
  requireSkill(found, 'This skill is missing. Refresh the library.')
  requireSkill(allowArchive || !found.archived, 'Restore this skill first.')
  return { id: skillId, name: found.name }
}

function requiredEmployee(db: DatabaseSync, employeeId: unknown, allowArchive = false) {
  safeText(employeeId, 64)
  const found = db.prepare('SELECT archived FROM employees WHERE id=?').get(employeeId)
  requireSkill(found, 'This employee is missing. Refresh the directory.')
  requireSkill(allowArchive || !found.archived, 'Restore this employee first.')
  return employeeId
}

function record(value: unknown): asserts value is Record<string, unknown> {
  requireSkill(
    value && typeof value === 'object' && !Array.isArray(value),
    'Invalid skill request.',
  )
}

function exact(action: Record<string, unknown>, ...fields: string[]) {
  const keys = ['type', ...(action.type === 'read' ? [] : ['revision']), ...fields]
  requireSkill(
    Object.keys(action).length === keys.length && keys.every((key) => Object.hasOwn(action, key)),
    'Unexpected skill request fields.',
  )
}

function mutate(db: DatabaseSync, game: string, action: Record<string, unknown>) {
  switch (action.type) {
    case 'save': {
      exact(action, 'skillId', 'draft')
      const { draft } = action
      validateDraft(draft)
      if (action.skillId === null) return createSkill(db, draft)
      const skill = requiredSkill(db, action.skillId)
      requireSkill(
        draft.name === skill.name,
        'A skill name cannot change. Create a separate skill.',
      )
      return addVersion(db, skill.id, draft)
    }
    case 'restore': {
      exact(action, 'skillId', 'version')
      const skill = requiredSkill(db, action.skillId)
      const { version } = action
      requireSkill(
        typeof version === 'number' && Number.isSafeInteger(version) && version > 0,
        'Choose a skill version.',
      )
      const previous = db
        .prepare('SELECT draft FROM skill_versions WHERE skill_id=? AND version=?')
        .get(skill.id, version)
      requireSkill(previous, 'This skill version is missing.')
      const draft: unknown = JSON.parse(String(previous.draft))
      validateDraft(draft)
      return addVersion(db, skill.id, draft)
    }
    case 'archive': {
      exact(action, 'skillId', 'archived')
      const skill = requiredSkill(db, action.skillId, true)
      requireSkill(typeof action.archived === 'boolean', 'Choose whether to archive this skill.')
      db.prepare('UPDATE skills SET archived=? WHERE id=?').run(Number(action.archived), skill.id)
      return
    }
    case 'identity': {
      exact(action, 'identity')
      const { identity } = action
      validateIdentity(identity)
      const employeeId = requiredEmployee(db, identity.employeeId)
      requireSkill(
        !db
          .prepare('SELECT 1 FROM agent_identities WHERE agent_id=? AND employee_id<>?')
          .get(identity.agentId, employeeId),
        'This agent ID is already in use.',
      )
      const updated = db
        .prepare(
          `UPDATE agent_identities SET agent_id=?,instructions=?,conventions=?
        WHERE employee_id=?`,
        )
        .run(identity.agentId, identity.instructions, identity.conventions, employeeId)
      requireSkill(updated.changes, 'Missing agent identity.')
      return
    }
    case 'assign': {
      exact(action, 'skillId', 'employeeId', 'assigned')
      const { assigned } = action
      requireSkill(typeof assigned === 'boolean', 'Choose whether to assign this skill.')
      const skill = requiredSkill(db, action.skillId, !assigned)
      if (action.employeeId === null) {
        db.prepare('UPDATE skills SET studio=? WHERE id=?').run(Number(assigned), skill.id)
      } else {
        const employeeId = requiredEmployee(db, action.employeeId, !assigned)
        db.prepare(
          assigned
            ? 'INSERT INTO employee_skills(skill_id,employee_id) VALUES(?,?) ON CONFLICT DO NOTHING'
            : 'DELETE FROM employee_skills WHERE skill_id=? AND employee_id=?',
        ).run(skill.id, employeeId)
      }
      return
    }
    case 'override': {
      exact(action, 'skillId', 'employeeId', 'instructions')
      const { instructions } = action
      safeText(instructions, 4000, false)
      const skill = requiredSkill(db, action.skillId, !instructions.trim())
      const employeeId = requiredEmployee(db, action.employeeId)
      requireSkill(
        db
          .prepare('SELECT 1 FROM memberships WHERE project_id=? AND employee_id=?')
          .get(game, employeeId),
        'Choose a member of this game.',
      )
      if (instructions.trim()) {
        db.prepare(
          `INSERT INTO skill_overrides(project_id,employee_id,skill_id,instructions)
          VALUES(?,?,?,?) ON CONFLICT(project_id,employee_id,skill_id)
          DO UPDATE SET instructions=excluded.instructions`,
        ).run(game, employeeId, skill.id, instructions)
      } else {
        db.prepare(
          'DELETE FROM skill_overrides WHERE project_id=? AND employee_id=? AND skill_id=?',
        ).run(game, employeeId, skill.id)
      }
      return
    }
    default:
      throw new SkillError('Unknown skill action.')
  }
}

export function applySkillAction(
  db: DatabaseSync,
  projectId: string,
  action: unknown,
): SkillSnapshot {
  activeGame(db, projectId)
  record(action)
  if (action.type === 'read') exact(action)
  else {
    requireSkill(
      action.revision === revision(db),
      'The team or library changed. Refresh before saving.',
    )
    mutate(db, projectId, action)
    bump(db)
  }
  return snapshot(db, projectId)
}

function checkReceipt(path: unknown, hash: unknown) {
  requireSkill(
    typeof path === 'string' &&
      path.length <= 200 &&
      typeof hash === 'string' &&
      /^[a-f0-9]{64}$/.test(hash),
    'Invalid export file or checksum.',
  )
  const agent = /^\.codex\/agents\/([^/]+)\.toml$/.exec(path)
  const skill = /^\.agents\/skills\/([^/]+)\/(.+)$/.exec(path)
  skillName(agent?.[1] ?? skill?.[1])
  if (skill && skill[2] !== 'SKILL.md') checkSkillPath(skill[2])
}

export function readReceipts(db: DatabaseSync, projectId: string) {
  activeGame(db, projectId)
  const rows = db
    .prepare('SELECT path,sha256 FROM skill_receipts WHERE project_id=?')
    .all(projectId)
  return Object.fromEntries(
    rows.map(({ path, sha256 }) => {
      checkReceipt(path, sha256)
      return [String(path), String(sha256)] as const
    }),
  )
}

export function saveReceipts(db: DatabaseSync, projectId: string, hashes: Record<string, string>) {
  activeGame(db, projectId)
  record(hashes)
  const upsert = db.prepare(
    'INSERT INTO skill_receipts(project_id,path,sha256) VALUES(?,?,?) ' +
      'ON CONFLICT(project_id,path) DO UPDATE SET path=excluded.path,sha256=excluded.sha256',
  )
  for (const [path, hash] of Object.entries(hashes)) {
    checkReceipt(path, hash)
    upsert.run(projectId, path, hash)
  }
}

export function checkSkillSchema(db: DatabaseSync) {
  checkSize(db)
  revision(db)
  library(db)
  identities(db)
  overrides(db)
  for (const row of db.prepare('SELECT project_id,path,sha256 FROM skill_receipts').iterate())
    checkReceipt(row.path, row.sha256)
}
