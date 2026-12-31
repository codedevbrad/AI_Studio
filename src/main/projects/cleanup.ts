import { randomUUID } from 'node:crypto'
import { lstatSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { libraryVersion, ProjectDatabase } from './database.ts'
import { seedWorkforce } from '../team/store.ts'
import { seedSkills } from '../team/skills.ts'

const scopes = {
  projects: 'Remove Studio records and all dependent project data, including export tracking.',
  employees:
    'Remove employees globally, including memberships, identities, assignments and staffing history. Keep recorded Game Build credits.',
  departments:
    'Remove departments in the chosen game. Keep employees and seats, clear department links and leads.',
  team: 'Remove project memberships, leads, seats, reporting and overrides. Keep the directory and history.',
  seats: 'Vacate desks while keeping the roster.',
  history: 'Delete staffing history.',
  workload: 'Clear allocations and manual statuses in the selected games.',
  assignments:
    'Clear direct and studio skill assignments and every project override. Keep definitions.',
  overrides: 'Remove game-specific skill instructions.',
  skills: 'Remove definitions, versions and assignments across games. Exported files remain.',
  department: 'Remove one department and ungroup its members.',
  settings: 'Reset stored game location, selection, sidebar, camera and activity preferences.',
  defaults:
    'Bring back missing starter employees and templates without replacing existing records.',
  empty: 'Clear the SQLite library and keep starter employees and skills disabled.',
  reset: 'Clear the SQLite library and recreate the original employees and skill templates.',
} as const

type Scope = keyof typeof scopes

const noTarget = ['defaults', 'reset', 'empty', 'settings', 'assignments']

export const usage = [
  'npm run data -- list',
  ...Object.entries(scopes).map(([scope, description]) => {
    const target = noTarget.includes(scope)
      ? ''
      : scope === 'department'
        ? ' <department-id>'
        : ['projects', 'employees', 'skills'].includes(scope)
          ? ' <id|all>'
          : ' <project-id|all>'
    return scope + target + '  ' + description
  }),
  'Use npm run data -- <command> [target] to preview. Close Studio and append --apply to back up and commit.',
  'Only the Studio library changes. Game folders, repositories and Unreal files stay on disk.',
].join('\n')

const counts = [
  'projects',
  'project_paths',
  'game_overviews',
  'build_state',
  'build_milestones',
  'build_features',
  'build_links',
  'feature_packs',
  'file_notes',
  'file_inputs',
  'feature_scenes',
  'scene_pins',
  'build_revisions',
  'build_revision_paths',
  'tasks',
  'task_checks',
  'task_skills',
  'task_history',
  'task_holds',
  'task_dependencies',
  'studio_receipts',
  'studio_sessions',
  'studio_events',
  'studio_reservations',
  'live_reviews',
  'run_deliveries',
  'run_workspaces',
  'run_reservations',
  'agent_runs',
  'run_events',
  'activity_events',
  'activity_cursors',
  'activity_diagnostics',
  'project_setup_operations',
  'project_preferences',
  'employees',
  'memberships',
  'departments',
  'reporting_lines',
  'project_leads',
  'department_leads',
  'desk_assignments',
  'team_history',
  'skills',
  'skill_versions',
  'employee_skills',
  'employee_runtime',
  'agent_identities',
  'skill_overrides',
  'skill_receipts',
]

function totals(db: DatabaseSync) {
  const metrics = [
    ...counts.map((table) => [table, table] as const),
    ['configured workload', 'memberships WHERE allocation<>0 OR manual_status IS NOT NULL'],
    ['department links', 'memberships WHERE department_id IS NOT NULL'],
    ['studio defaults', 'skills WHERE studio=1'],
    ['current selection', 'selection WHERE project_id IS NOT NULL'],
    ['location, cameras, provider and activity preferences', "settings WHERE key IN ('gamesRoot','orchestration:mode') OR key LIKE 'loft:%' OR key LIKE 'activity:%' OR key LIKE 'runs:%'"],
  ] as const
  return new Map(
    metrics.map(([name, query]) => [
      name,
      Number(db.prepare('SELECT count(*) AS n FROM ' + query).get()?.n),
    ]),
  )
}

function list(db: DatabaseSync) {
  const lines: string[] = []
  for (const [label, sql] of [
    ['Projects', 'SELECT id,name,archived FROM projects'],
    [
      'Departments',
      'SELECT d.id,d.name,p.name AS game,d.project_id FROM departments d JOIN projects p ON p.id=d.project_id',
    ],
    ['Employees', 'SELECT id,name,role,archived FROM employees'],
    ['Skills', 'SELECT id,name,archived FROM skills'],
  ] as const) {
    const rows = db.prepare(sql).all()
    lines.push(label + ' (' + rows.length + ')', ...rows.map((r) => JSON.stringify(r)))
  }
  return lines.join('\n')
}

function apply(db: DatabaseSync, scope: Scope, id?: string) {
  const global = id === 'all'
  const projectScope = [
    'departments',
    'team',
    'seats',
    'history',
    'overrides',
    'workload',
  ].includes(scope)
  const where = global ? '' : ' WHERE project_id=?'
  const params = id && !global ? [id] : []
  const gameDelete = (table: string) => db.prepare('DELETE FROM ' + table + where).run(...params)
  let label = scopes[scope] as string
  if (id && !global) {
    const table = projectScope ? 'projects' : scope === 'department' ? 'departments' : scope
    const row = db.prepare('SELECT name FROM ' + table + ' WHERE id=?').get(id)
    if (!row) throw Error('No matching ' + table + ' record. Use list to check the ID.')
    label += ' Target ' + JSON.stringify(row.name) + ' (' + id + ').'
  }
  if (global) label += ' Scope includes all games and archived records.'
  const removeProjects = (every: boolean) => {
    if (every) db.exec("DELETE FROM settings WHERE key LIKE 'loft:%' OR key LIKE 'activity:%' OR key LIKE 'runs:%'; DELETE FROM projects;")
    else {
      db.prepare('DELETE FROM settings WHERE key IN (?,?,?,?)').run('runs:pause:' + id, 'loft:' + id, 'activity:read:' + id, 'activity:alerts:' + id)
      db.prepare('DELETE FROM projects WHERE id=?').run(...params)
    }
  }
  function protectAssignments(filter: string, values: string[]) {
    if (db.prepare('SELECT 1 FROM tasks WHERE owner_id IS NOT NULL' + filter).get(...values))
      throw Error('Reassign or unassign affected tasks in Game Build before removing team records.')
  }
  const removeEmployees = (every: boolean) => {
    protectAssignments(every ? '' : ' AND (owner_id=? OR reviewer_id=?)', every ? [] : [...params, ...params])
    const filter = every ? '' : ' WHERE employee_id=?'
    const values = every ? [] : params
    db.prepare(
      "INSERT OR IGNORE INTO settings SELECT 'removed:employee:' || id,'1' FROM employees" +
        (every ? '' : ' WHERE id=?'),
    ).run(...values)
    for (const table of ['team_history', 'memberships'])
      db.prepare('DELETE FROM ' + table + filter).run(...values)
    db.prepare('DELETE FROM employees' + (every ? '' : ' WHERE id=?')).run(...values)
  }
  const removeSkills = (every: boolean) => {
    const values = every ? [] : params
    if (db.prepare('SELECT 1 FROM task_skills' + (every ? '' : ' WHERE skill_id=?')).get(...values))
      throw Error('Remove selected skills from task assignments before deleting their definitions.')
    const filter = every ? '' : ' WHERE id=?'
    db.prepare(
      "INSERT OR IGNORE INTO settings SELECT 'removed:skill:' || name,'1' FROM skills" + filter,
    ).run(...values)
    for (const table of ['employee_skills', 'skill_overrides', 'skill_versions'])
      db.prepare('DELETE FROM ' + table + (every ? '' : ' WHERE skill_id=?')).run(...values)
    db.prepare('DELETE FROM skills' + filter).run(...values)
  }
  function defaults() {
    db.exec(
      "DELETE FROM settings WHERE key LIKE 'removed:employee:%' OR key LIKE 'removed:skill:%'",
    )
    seedWorkforce(db)
    seedSkills(db)
  }
  function settings() {
    db.exec(
      "DELETE FROM settings WHERE key IN ('gamesRoot','orchestration:mode') OR key LIKE 'loft:%' OR key LIKE 'activity:%' OR key LIKE 'runs:%'; DELETE FROM project_preferences; UPDATE selection SET project_id=NULL;",
    )
  }
  switch (scope) {
    case 'projects':
      removeProjects(global)
      break
    case 'employees':
      removeEmployees(global)
      break
    case 'skills':
      removeSkills(global)
      break
    case 'department':
    case 'departments': {
      const filter = scope === 'department' ? ' WHERE department_id=?' : where
      protectAssignments(global ? '' : scope === 'department' ? ' AND department_id=?' : ' AND project_id=?', params)
      db.prepare('DELETE FROM department_leads' + filter).run(...params)
      db.prepare('UPDATE memberships SET department_id=NULL' + filter).run(...params)
      db.prepare('DELETE FROM departments' + (scope === 'department' ? ' WHERE id=?' : where)).run(
        ...params,
      )
      break
    }
    case 'team':
      protectAssignments(global ? '' : ' AND project_id=?', params)
      gameDelete('memberships')
      break
    case 'history':
      gameDelete('team_history')
      break
    case 'seats':
      gameDelete('desk_assignments')
      break
    case 'overrides':
      gameDelete('skill_overrides')
      break
    case 'workload':
      db.prepare('UPDATE memberships SET allocation=0, manual_status=NULL' + where).run(...params)
      break
    case 'assignments':
      db.exec(
        'DELETE FROM employee_skills; DELETE FROM skill_overrides; UPDATE skills SET studio=0;',
      )
      break
    case 'settings':
      settings()
      break
    case 'defaults':
      defaults()
      break
    case 'empty':
    case 'reset':
      removeProjects(true)
      removeEmployees(true)
      removeSkills(true)
      settings()
      if (scope === 'reset') defaults()
      break
  }
  db.exec('UPDATE team_state SET revision=revision+1; UPDATE skill_state SET revision=revision+1;')
  if (db.prepare('PRAGMA foreign_key_check').get()) throw Error('Broken links detected.')
  return label
}

function verify(db: DatabaseSync) {
  if (db.prepare('PRAGMA user_version').get()?.user_version !== libraryVersion)
    throw Error('Unsupported database version. Open Studio using this checkout first.')
  if (
    db.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok' ||
    db.prepare('PRAGMA foreign_key_check').get()
  )
    throw Error('Library integrity check failed.')
}

export function manageLibrary(file: string, args: string[]) {
  const write = args.at(-1) === '--apply'
  const words = write ? args.slice(0, -1) : args
  const [command, id] = words
  const listing = command === 'list'
  if (!command || (listing ? write : !Object.hasOwn(scopes, command))) throw Error(usage)
  const untargeted = listing || noTarget.includes(command)
  if (
    words.length !== (untargeted ? 1 : 2) ||
    (!untargeted && (!id || id.startsWith('-') || (command === 'department' && id === 'all')))
  )
    throw Error('Invalid scope. Supply the exact arguments shown below.\n' + usage)
  if (!lstatSync(file).isFile()) throw Error('Choose an existing Studio library.')
  if (listing) {
    const db = new DatabaseSync(file, { readOnly: true })
    try {
      verify(db)
      return list(db)
    } finally {
      db.close()
    }
  }
  // Run previews against a private scratch copy. Only --apply opens the real library for writes.
  const scratch = write ? undefined : mkdtempSync(join(tmpdir(), 'studio-preview-'))
  const target = scratch ? join(scratch, 'preview.sqlite') : file
  try {
    if (scratch) ProjectDatabase.restoreBackup(file, target)
    const db = new DatabaseSync(target, { enableForeignKeyConstraints: true, timeout: 2000 })
    try {
      db.exec('BEGIN IMMEDIATE')
      verify(db)
      // Check under the writer lock, before making a backup or cascading any deletes.
      if (command === 'projects' || command === 'empty' || command === 'reset') {
        const projectId = id && id !== 'all' ? id : null
        const open = db.prepare(
          'SELECT 1 FROM studio_sessions WHERE ended IS NULL AND (? IS NULL OR project_id=?)',
        ).get(projectId, projectId)
        if (open) throw Error('Finish or reconcile open work sessions before removing their projects.')
      }
      const before = totals(db)
      const backup = file + '.before-' + command + '-' + randomUUID() + '.sqlite'
      // A second, read-only connection snapshots the committed state under our writer lock.
      if (write) ProjectDatabase.restoreBackup(file, backup)
      const label = apply(db, command as Scope, id)
      const after = totals(db)
      const lines = [...before].flatMap(([name, n]) =>
        n === after.get(name) ? [] : [name + ': ' + n + ' -> ' + after.get(name)],
      )
      if (command === 'reset')
        lines.push('All original profiles and templates are replaced, even when counts match.')
      if ((after.get('employees') ?? 0) < 8)
        lines.push(
          'New projects require 8 active employees. Use defaults to repopulate the directory.',
        )
      db.exec(write ? 'COMMIT' : 'ROLLBACK')
      return [
        write ? 'Applied' : 'Preview only',
        label,
        ...lines,
        write ? 'Backup: ' + backup : 'No changes saved. Append --apply to confirm.',
      ].join('\n')
    } finally {
      db.close()
    }
  } finally {
    if (scratch) rmSync(scratch, { recursive: true, force: true })
  }
}
