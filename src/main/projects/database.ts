import { IdeaStore } from '../studio/ideas.ts'
import { integrationStatus } from '../studio/integration.ts'
import { workCursor, type WorkCursor } from '../studio/work-monitor.ts'
import { controlSchema, controlSession } from '../studio/session-control.ts'
import { workView } from '../studio/work-view.ts'
import { sessionSchema, checkSessionSchema } from '../studio/session-schema.ts'
import { commandSchema, checkCommandSchema } from '../studio/schema.ts'
import { LiveStore, checkLiveSchema, liveSchema } from '../orchestration/live-store.ts'
import { checkDeliverySchema, deliverySchema } from '../orchestration/evidence.ts'
import { RunLedger, checkRunSchema, runSchema, workspaceSchema, checkWorkspaceSchema } from '../orchestration/ledger.ts'
import { applyRuntimeAction, runtimeSchema, checkRuntimeSchema } from '../orchestration/runtime.ts'
import { parseOverview } from '../../shared/overview.ts'
import { randomUUID } from 'node:crypto'
import { closeSync, mkdirSync, openSync } from 'node:fs'
import { dirname, win32 } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { readSignals } from '../activity/signals.ts'
import { attentionSequence, searchActivity } from '../activity/search.ts'
import type { ActivityPage } from '../../shared/activity'
import { activitySchema } from '../activity/schema.ts'
import {
  appendActivity,
  checkActivitySchema,
  readActivityCursor,
  readActivityPage,
  type ActivityCursor,
  type ActivityInput,
} from '../activity/store.ts'
import type { BuildReply } from '../../shared/game-build'
import { buildSchema, gameFileSchema } from '../game-build/schema.ts'
import { checkFileRecordSchema } from '../game-build/file-records.ts'
import { applyBuildAction, checkBuildSchema, seedPlanning, upgradePlanning } from '../game-build/store.ts'
import { BuildError } from '../game-build/validation.ts'
import type { TaskReply } from '../../shared/tasks'
import { addTaskOrder, addTaskReviews, taskSchema, workflowSchema } from '../tasks/schema.ts'
import { applyTaskAction, checkTaskSchema } from '../tasks/store.ts'
import { TaskError } from '../tasks/validation.ts'
import { prepareDelivery, type CheckedDelivery } from '../tasks/delivery.ts'
import type { StaffingPlan } from '../../shared/staffing'
import type { TeamReply } from '../../shared/team'
import type { SkillSnapshot } from '../../shared/skills'
import { SkillError } from '../../shared/skill-validation.ts'
import {
  applySkillAction,
  checkSkillSchema,
  readReceipts,
  saveReceipts,
  seedAgents,
  seedSkills,
  skillSchema,
  upgradeSkillLayers,
} from '../team/skills.ts'
import { teamSchema } from '../team/schema.ts'
import {
  applyTeamAction,
  bumpTeamRevision,
  backfillSeating,
  TeamError,
  checkTeamSchema,
  upgradeCoreTeams,
  seedWorkforce,
  readWorkforce,
  validateStaffing,
  staffGame,
} from '../team/store.ts'
import type { Project, ProjectView, WorkspacePreferences } from '../../shared/projects'

// Append migrations. PRAGMA user_version is the number applied successfully.
const migrations = [
  `CREATE TABLE projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    description TEXT NOT NULL,
    artwork TEXT,
    kind TEXT NOT NULL CHECK (kind IN ('plan', 'workspace', 'import')),
    root TEXT,
    root_key TEXT UNIQUE,
    descriptor TEXT,
    descriptor_key TEXT UNIQUE,
    engine TEXT,
    archived INTEGER NOT NULL CHECK (archived IN (0, 1)),
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL,
    lastOpenedAt TEXT,
    gitIssue TEXT
  ) STRICT;`,
  `CREATE TABLE project_paths (
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('unreal','assets','builds','documentation','references','reports')),
    location TEXT NOT NULL,
    PRIMARY KEY (project_id, role)
  ) STRICT;
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
  CREATE TABLE selection (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    project_id TEXT REFERENCES projects(id) ON DELETE SET NULL
  ) STRICT;
  INSERT INTO selection VALUES (1, NULL);`,
  `CREATE TABLE project_setup_operations (
    project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
    options TEXT NOT NULL CHECK (json_valid(options)),
    step TEXT NOT NULL CHECK (step IN ('roadmap','remote','push','done'))
  ) STRICT;
  CREATE TABLE project_preferences (
    project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
    collapsed INTEGER NOT NULL CHECK(collapsed IN (0,1)),
    page TEXT NOT NULL
  ) STRICT;`,
  teamSchema,
  `CREATE TABLE game_overviews (
    project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
    details TEXT NOT NULL CHECK(json_valid(details))
  ) STRICT;`,
  `ALTER TABLE employees ADD COLUMN appearance TEXT
    CHECK (appearance IS NULL OR (length(appearance) <= 2048 AND json_valid(appearance)
      AND json_type(appearance) = 'object'))`,
  `ALTER TABLE memberships ADD COLUMN manual_status TEXT
    CHECK (manual_status IN ('available','planning','working','waiting','reviewing','blocked','error','offline'))`,
  skillSchema,
  `INSERT OR REPLACE INTO settings(key,value) VALUES ('team:upgrade-core','1')`,
  upgradeSkillLayers,
  // Retire project planning preferences without touching any files in the game.
  `UPDATE project_preferences SET page='studio' WHERE page='roadmap' OR page LIKE 'roadmap/%';
  UPDATE project_setup_operations SET
    options=json_remove(options, '$.mode'),
    step=CASE WHEN step<>'roadmap' THEN step
              WHEN json_extract(options, '$.remote') IN ('connect','create') THEN 'remote'
              ELSE 'done' END;`,
  buildSchema,
  upgradePlanning,
  taskSchema,
  workflowSchema,
  addTaskOrder,
  addTaskReviews,
  activitySchema,
  runtimeSchema,
  runSchema,
  workspaceSchema,
  deliverySchema,
  liveSchema,
  commandSchema,
  sessionSchema,
  controlSchema,
  gameFileSchema,
]

export const libraryVersion = migrations.length

const projectColumns = `id, name, description, artwork, kind, root, descriptor, engine, archived,
  createdAt, updatedAt, lastOpenedAt, gitIssue,
  (SELECT json_group_object(role, location) FROM project_paths WHERE project_id = projects.id) AS paths`
const priorQuery = `SELECT ${projectColumns} FROM projects`
const setupQuery = `SELECT ${projectColumns},
  (SELECT options FROM project_setup_operations WHERE project_id=projects.id) AS options,
  (SELECT step FROM project_setup_operations WHERE project_id=projects.id) AS step
  FROM projects`

const query = `SELECT p.*, g.details AS overview FROM (${setupQuery}) p
  LEFT JOIN game_overviews g ON g.project_id=p.id`

type StoredRow = Omit<Project, 'archived' | 'paths'> & { archived: number; paths: string }

function decode(row: Record<string, unknown>): Project {
  const { archived, paths, options, step, overview, ...fields } = row as Omit<
    StoredRow,
    'overview'
  > & {
    overview: string | null
    options: string | null
    step: NonNullable<Project['setupStep']>
  }
  return {
    ...fields,
    archived: archived === 1,
    paths: JSON.parse(paths),
    ...(overview ? { overview: parseOverview(JSON.parse(overview)) } : {}),
    ...(options ? { setup: JSON.parse(options), setupStep: step } : {}),
  }
}

// NOCASE only folds ASCII. Preserve the actual path separately for display and I/O.
function pathKey(path: string | null) {
  return path === null ? null : win32.normalize(path).replace(/\\+$/, '').toLowerCase()
}

function schemaVersion(db: DatabaseSync) {
  return Number(db.prepare('PRAGMA user_version').get()?.user_version)
}

function transaction<T>(db: DatabaseSync, write: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = write()
    db.exec('COMMIT')
    return result
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw error
  }
}

function snapshot(db: DatabaseSync, destination: string) {
  // SQLite would otherwise accept an existing empty file. Reserve this path exclusively.
  closeSync(openSync(destination, 'wx'))
  db.prepare('VACUUM INTO ?').run(destination)
}

function migrate(db: DatabaseSync, file: string) {
  const version = schemaVersion(db)
  if (version === migrations.length) return
  if (!Number.isInteger(version) || version < 0 || version > migrations.length) {
    throw new Error(
      'Unsupported studio database version. Check the installed version of AI Studio.',
    )
  }
  if (version > 0 && file !== ':memory:') {
    snapshot(db, file + '.before-v' + (version + 1) + '-' + randomUUID() + '.sqlite')
  }
  transaction(db, () => {
    for (const step of migrations.slice(version)) {
      if (typeof step === 'string') db.exec(step)
      else step(db, version)
    }
    checkBuildSchema(db)
    checkFileRecordSchema(db)
    checkTaskSchema(db,migrations.length)
    checkActivitySchema(db)
    checkRuntimeSchema(db)
    checkRunSchema(db)
    checkWorkspaceSchema(db)
    checkDeliverySchema(db)
    checkLiveSchema(db)
    checkCommandSchema(db)
    checkSessionSchema(db)
    db.exec('PRAGMA user_version = ' + migrations.length)
  })
}

export function readProject(db: DatabaseSync, id: string): Project {
  const row = db.prepare(query + ' WHERE id = ?').get(id)
  if (!row) throw new Error('Project not found.')
  return decode(row)
}

export function readAssignment(db: DatabaseSync, projectId: string, taskId: string) {
  const read = { type: 'read' }
  const tasks = applyTaskAction(db, projectId, read)
  const task = tasks.tasks.find((item) => item.id === taskId)
  if (!task?.assignment) return null
  const employeeId = task.assignment.ownerId
  return {
    project: readProject(db, projectId),
    tasks,
    build: applyBuildAction(db, projectId, read),
    team: applyTeamAction(db, projectId, read),
    skills: applySkillAction(db, projectId, read),
    runtime: applyRuntimeAction(db, projectId, { type: 'read', employeeId }),
  }
}

export class ProjectDatabase {
  private readonly db: DatabaseSync

  readonly live: LiveStore
  readonly ideas: IdeaStore
  readonly runs: RunLedger
  readonly file: string

  constructor(file: string) {
    this.file = file
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
    this.db = new DatabaseSync(file, { enableForeignKeyConstraints: true, timeout: 3000 })
    this.live = new LiveStore(this.db)
    this.ideas = new IdeaStore(this.db)
    this.runs = new RunLedger(this.db)
    try {
      migrate(this.db, file)
      transaction(this.db, () => {
        seedWorkforce(this.db)
        const upgrade = this.getSetting('team:upgrade-core') === '1'
        seedSkills(this.db, upgrade)
        if (upgrade) {
          upgradeCoreTeams(this.db)
          this.db.exec("DELETE FROM settings WHERE key='team:upgrade-core'")
        }
        backfillSeating(this.db)
      })
    } catch (error) {
      this.db.close()
      throw error
    }
  }

  close() {
    if (this.db.isOpen) this.db.close()
  }

  backup(destination: string) {
    snapshot(this.db, destination)
  }

  // Restore to a fresh database, leaving the original intact for diagnosis.
  static restoreBackup(source: string, destination: string) {
    const db = new DatabaseSync(source, { readOnly: true })
    try {
      const version = schemaVersion(db)
      if (
        version < 1 ||
        version > migrations.length ||
        db.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok' ||
        db.prepare('PRAGMA foreign_key_check').get()
      ) {
        throw new Error('Invalid or incompatible studio backup.')
      }
      db.prepare('SELECT id, root_key, descriptor_key FROM projects LIMIT 0').all()
      if (version >= 2) {
        db.prepare(
          (version >= 5 ? query : version >= 3 ? setupQuery : priorQuery) + ' LIMIT 0',
        ).all()
        if (version >= 3)
          db.prepare('SELECT project_id,collapsed,page FROM project_preferences LIMIT 0').all()
        db.prepare('SELECT project_id FROM selection WHERE singleton = 1').get()
        db.prepare('SELECT key, value FROM settings LIMIT 0').all()
      }
      if (version >= 4) checkTeamSchema(db, version)
      if (version >= 8) checkSkillSchema(db)
      if (version >= 12) checkBuildSchema(db, version)
      if (version >= 14) checkTaskSchema(db, version)
      if (version >= 18) checkActivitySchema(db)
      if (version >= 19) checkRuntimeSchema(db)
      if (version >= 20) checkRunSchema(db)
      if (version >= 21) checkWorkspaceSchema(db)
      if (version >= 22) checkDeliverySchema(db)
      if (version >= 23) checkLiveSchema(db)
      if (version >= 24) checkCommandSchema(db)
      if (version >= 25) checkSessionSchema(db, version)
      if (version >= 27) checkFileRecordSchema(db)
      snapshot(db, destination)
    } finally {
      db.close()
    }
  }

  list(): Project[] {
    return this.db
      .prepare(query + ' ORDER BY archived, updatedAt DESC, id')
      .all()
      .map(decode)
  }

  get(id: string): Project {
    return readProject(this.db, id)
  }

  workforce() {
    return readWorkforce(this.db)
  }

  previewStaffing(plan?: StaffingPlan) {
    return validateStaffing(this.db, plan)
  }

  insert(project: Project, staffing?: StaffingPlan) {
    this.write(project, 'insert', staffing)
  }

  update(project: Project) {
    this.write(project, 'update')
  }

  private requireIdle(id: string) {
    // Retired attempts retain their original state as history. Only open work
    // sessions, including interrupted ones, still own the game.
    if (this.db.prepare('SELECT 1 FROM studio_sessions WHERE project_id=? AND ended IS NULL').get(id))
      throw new Error('Finish or reconcile open work sessions before archiving or removing this game.')
  }

  private write(project: Project, mode: 'insert' | 'update', staffing?: StaffingPlan) {
    transaction(this.db, () => {
      if (project.archived) this.requireIdle(project.id)
      // Archiving or restoring a game changes the capacity seen by its other teams.
      const prior = mode === 'update'
        ? this.db.prepare('SELECT archived,root_key FROM projects WHERE id=?').get(project.id)
        : undefined
      const sql =
        mode === 'insert'
          ? `INSERT INTO projects
            (id, name, description, artwork, kind, root, root_key, descriptor, descriptor_key, engine,
              archived, createdAt, updatedAt, lastOpenedAt, gitIssue)
           VALUES
            (:id, :name, :description, :artwork, :kind, :root, :rootKey, :descriptor, :descriptorKey,
              :engine, :archived, :createdAt, :updatedAt, :lastOpenedAt, :gitIssue)`
          : `UPDATE projects SET name=:name, description=:description, artwork=:artwork, kind=:kind,
            root=:root, root_key=:rootKey, descriptor=:descriptor, descriptor_key=:descriptorKey,
            engine=:engine, archived=:archived, createdAt=:createdAt, updatedAt=:updatedAt,
            lastOpenedAt=:lastOpenedAt, gitIssue=:gitIssue WHERE id=:id`
      const { paths, setup, setupStep, overview, ...fields } = project
      try {
        const result = this.db.prepare(sql).run({
          ...fields,
          rootKey: pathKey(project.root),
          descriptorKey: pathKey(project.descriptor),
          archived: Number(project.archived),
        })
        if (!result.changes) throw new Error('Project not found.')
      } catch (error) {
        if (
          error instanceof Error &&
          error.message.includes('UNIQUE constraint failed: projects.')
        ) {
          throw new Error('This project, folder or Unreal file is already registered.', {
            cause: error,
          })
        }
        throw error
      }

      this.db.prepare('DELETE FROM project_paths WHERE project_id = ?').run(project.id)
      const add = this.db.prepare(
        'INSERT INTO project_paths (project_id, role, location) VALUES (?, ?, ?)',
      )
      for (const [key, path] of Object.entries(paths)) add.run(project.id, key, path)
      if (mode === 'insert') seedPlanning(this.db, project.id)
      if (staffing) staffGame(this.db, project.id, staffing)
      if (overview) {
        this.db
          .prepare(
            `INSERT INTO game_overviews(project_id,details) VALUES(?,?)
           ON CONFLICT(project_id) DO UPDATE SET details=excluded.details`,
          )
          .run(project.id, JSON.stringify(parseOverview(overview)))
      }
      if (setup && setupStep) {
        this.db
          .prepare(
            `INSERT INTO project_setup_operations(project_id,options,step) VALUES (?,?,?)
          ON CONFLICT(project_id) DO UPDATE SET options=excluded.options,step=excluded.step`,
          )
          .run(project.id, JSON.stringify(setup), setupStep)
      }
      if (prior && prior.root_key !== pathKey(project.root)) {
        this.db.prepare('DELETE FROM skill_receipts WHERE project_id=?').run(project.id)
        this.db.prepare('DELETE FROM activity_cursors WHERE project_id=?').run(project.id)
      }
      if (prior && prior.archived !== Number(project.archived)) bumpTeamRevision(this.db)
      if (project.archived) {
        this.db
          .prepare('UPDATE selection SET project_id = NULL WHERE project_id = ?')
          .run(project.id)
      }
    })
  }

  remove(id: string) {
    transaction(this.db, () => {
      this.requireIdle(id)
      if (!this.db.prepare('DELETE FROM projects WHERE id = ?').run(id).changes)
        throw new Error('Project not found.')
      this.db.prepare('DELETE FROM settings WHERE key IN (?,?,?,?)').run('runs:pause:' + id, 'loft:' + id, 'activity:read:' + id, 'activity:alerts:' + id)
      bumpTeamRevision(this.db)
    })
  }

  select(id: string | null) {
    transaction(this.db, () => {
      if (id !== null) {
        const result = this.db
          .prepare('UPDATE projects SET lastOpenedAt = ? WHERE id = ? AND archived = 0')
          .run(new Date().toISOString(), id)
        if (!result.changes) throw new Error('Project is archived or missing.')
      }
      this.db.prepare('UPDATE selection SET project_id = ? WHERE singleton = 1').run(id)
    })
  }

  active(): string | null {
    const row = this.db.prepare('SELECT project_id FROM selection WHERE singleton = 1').get()
    return typeof row?.project_id === 'string' ? row.project_id : null
  }

  gameBuild(projectId: string, action: unknown): BuildReply {
    try {
      const build = transaction(this.db, () => applyBuildAction(this.db, projectId, action))
      return { ok: true, build }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof BuildError
          ? error.message
          : 'Unable to access Game Build. Refresh the project and try again.',
      }
    }
  }

  integrationStatus(game: ProjectView | null, diagnose: boolean) {
    return integrationStatus(this.db, game, schemaVersion(this.db), diagnose)
  }

  workCursor(previous?: WorkCursor) {
    return workCursor(this.db, previous)
  }

  hasSessions(id: string) {
    return !!this.db.prepare('SELECT 1 FROM studio_sessions WHERE project_id=? LIMIT 1').get(id)
  }

  activitySignals(id: string) {
    return readSignals(this.db, id)
  }

  activitySearch(id:string, query:unknown) {
    return searchActivity(this.db,id,query)
  }

  activityAttention(id:string, count:number){
    return attentionSequence(this.db,id,count)
  }

  activityPage(id: string, before?: number): ActivityPage {
    return readActivityPage(this.db, id, before)
  }

  // Read progress belongs to one game. An older mounted view cannot mark newer
  // events read or move the marker backwards after a delayed response.
  activityRead(id: string, through?: number): number | null {
    if (this.active() !== id) return null
    const key = 'activity:read:' + id
    const saved = Number(this.getSetting(key))
    const seen = Number.isSafeInteger(saved) && saved > 0 ? saved : 0
    if (through === undefined) return seen
    if (!Number.isSafeInteger(through) || through < 1 ||
      !this.db.prepare('SELECT 1 FROM activity_events WHERE project_id=? AND sequence=?').get(id, through))
      return null
    if (through > seen) this.setSetting(key, String(through))
    return Math.max(through, seen)
  }

  activityCursor(id: string): ActivityCursor | null {
    return readActivityCursor(this.db, id)
  }

  appendActivity(
    id: string,
    rows: ActivityInput[],
    cursor?: { expected: ActivityCursor | null; next: ActivityCursor },
  ): number {
    return transaction(this.db, () => appendActivity(this.db, id, rows, cursor))
  }

  controlSession(projectId: string, input: unknown) {
    return transaction(this.db, () => controlSession(this.db, projectId, input))
  }

  workSessions(projectId: string, query: unknown) {
    return transaction(this.db, () => workView(this.db, projectId, query))
  }

  // All records for one preview (or copy recheck) come from a single SQLite snapshot.
  briefContext(projectId: string, taskId: string) {
    return transaction(this.db, () => {
      return readAssignment(this.db, projectId, taskId)
    })
  }

  employeeRuntime(projectId: string, action: unknown) {
    return transaction(this.db, () => applyRuntimeAction(this.db, projectId, action))
  }

  prepareDelivery(project: Project, taskId: string, ids: string[]) {
    return prepareDelivery(this.db, project, taskId, ids)
  }

  tasks(projectId: string, action: unknown, delivery?: CheckedDelivery): TaskReply {
    try {
      const snapshot = transaction(this.db, () => applyTaskAction(this.db, projectId, action, undefined, delivery))
      return { ok: true, snapshot }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof TaskError
          ? error.message
          : 'Unable to access tasks. Refresh the project and try again.',
      }
    }
  }

  team(projectId: string, action: unknown): TeamReply {
    try {
      const team = transaction(this.db, () => {
        const result = applyTeamAction(this.db, projectId, action)
        if (action && typeof action === 'object' && 'type' in action && action.type === 'create')
          seedAgents(this.db)
        return result
      })
      return { ok: true, team }
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof TeamError
            ? error.message
            : 'Unable to access the team. Refresh and try again.',
      }
    }
  }

  skills(projectId: string, action: unknown): SkillSnapshot {
    try {
      return transaction(this.db, () => applySkillAction(this.db, projectId, action))
    } catch (error) {
      if (error instanceof SkillError) throw error
      throw new SkillError('Unable to access the Skills Library. Refresh and try again.')
    }
  }

  skillReceipts(projectId: string): Record<string, string> {
    return readReceipts(this.db, projectId)
  }

  recordSkillFiles(projectId: string, hashes: Record<string, string>): void {
    transaction(this.db, () => saveReceipts(this.db, projectId, hashes))
  }

  preferences(id: string, next: WorkspacePreferences | null): WorkspacePreferences {
    if (next) {
      this.db
        .prepare(
          `INSERT INTO project_preferences(project_id,collapsed,page) VALUES (?,?,?)
        ON CONFLICT(project_id) DO UPDATE SET collapsed=excluded.collapsed,page=excluded.page`,
        )
        .run(id, Number(next.collapsed), next.page)
      return next
    }
    const saved = this.db
      .prepare('SELECT collapsed,page FROM project_preferences WHERE project_id=?')
      .get(id)
    return { collapsed: saved?.collapsed === 1, page: String(saved?.page ?? 'studio') }
  }

  // Camera writes only need the highest occupied slot within this project.
  highestDesk(projectId: string) {
    const row = this.db
      .prepare('SELECT max(desk) AS desk FROM desk_assignments WHERE project_id=?')
      .get(projectId)
    return Number(row?.desk ?? -1)
  }

  getSetting(key: string): string | null {
    const row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key)
    return typeof row?.value === 'string' ? row.value : null
  }

  setSetting(key: string, value: string) {
    this.db
      .prepare(
        `INSERT INTO settings (key, value) VALUES (?, ?)
      ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
      )
      .run(key, value)
  }
}
