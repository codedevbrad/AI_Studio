import type { DatabaseSync } from 'node:sqlite'
import { isModelId } from '../../shared/orchestration.ts'
import {
  defaultRuntime,
  runtimeTools,
  type RuntimeAction,
  type RuntimePreferences,
  type RuntimeProfile,
} from '../../shared/agent-runtime.ts'

// Migration 19. Preferences belong to a studio employee. A reset clears the
// preferences but retains the revision so a stale form cannot restore them.
export const runtimeSchema = `
  CREATE TABLE IF NOT EXISTS employee_runtime (
    employee_id TEXT PRIMARY KEY REFERENCES employees(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),
    preferences TEXT CHECK(preferences IS NULL OR (
      length(CAST(preferences AS BLOB)) BETWEEN 2 AND 1024
      AND json_valid(preferences) AND json_type(preferences)='object'
    ))
  ) STRICT;
`

export class RuntimeError extends Error {}

const invalid = 'Check the employee runtime preferences.'
const damaged = 'Check the saved employee runtime profiles in this library.'
const stale = 'These runtime preferences changed. Reload before saving.'

function check(ok: unknown, message = invalid): asserts ok {
  if (!ok) throw new RuntimeError(message)
}

function record(input: unknown): asserts input is Record<string, unknown> {
  check(input && typeof input === 'object' && Object.getPrototypeOf(input) === Object.prototype)
}

function fields(input: Record<string, unknown>, ...keys: string[]) {
  check(Reflect.ownKeys(input).length === keys.length)
  for (const key of keys) {
    const property = Object.getOwnPropertyDescriptor(input, key)
    check(property?.enumerable && 'value' in property)
  }
}

function id(value: unknown) {
  check(
    typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value),
    'Choose a current employee of the selected game.',
  )
  return value
}

function option<const T extends readonly string[]>(value: unknown, options: T): T[number] {
  const match = options.find((item) => item === value)
  check(match !== undefined)
  return match
}

function preferences(value: unknown): RuntimePreferences {
  record(value)
  fields(value, 'provider', 'model', 'effort', 'minutes', 'tools', 'scope', 'approval')
  const { model, minutes, tools } = value
  check(
    model === '' || isModelId(model),
    'Use a Codex model ID or leave the model blank for the default.',
  )
  check(
    typeof minutes === 'number' && Number.isInteger(minutes) && minutes >= 1 && minutes <= 120,
    'Choose a whole number of minutes from 1 to 120.',
  )
  check(
    Array.isArray(tools) &&
      Object.getPrototypeOf(tools) === Array.prototype &&
      tools.length <= runtimeTools.length &&
      Reflect.ownKeys(tools).length === tools.length + 1,
  )
  const requested: RuntimePreferences['tools'] = []
  for (let i = 0; i < tools.length; i++) {
    const entry = Object.getOwnPropertyDescriptor(tools, i)
    check(entry?.enumerable && 'value' in entry)
    const tool = option(entry.value, runtimeTools)
    check(!requested.includes(tool), 'Request each tool only once.')
    requested.push(tool)
  }
  return {
    provider: option(value.provider, ['inherit', 'manual', 'codex', 'disabled']),
    model,
    effort: option(value.effort, ['default', 'low', 'medium', 'high', 'xhigh']),
    minutes,
    tools: requested,
    scope: option(value.scope, ['read-only', 'staged']),
    approval: option(value.approval, ['always', 'per-action']),
  }
}

export function parseRuntimeAction(input: unknown): RuntimeAction {
  record(input)
  const type: unknown = Object.getOwnPropertyDescriptor(input, 'type')?.value
  if (type === 'read') {
    fields(input, 'type', 'employeeId')
    return { type, employeeId: id(input.employeeId) }
  }
  check(type === 'save' || type === 'reset')
  fields(input, 'type', 'employeeId', 'revision', ...(type === 'save' ? ['preferences'] : []))
  const employeeId = id(input.employeeId)
  const { revision } = input
  check(typeof revision === 'number' && Number.isSafeInteger(revision) && revision >= 0, stale)
  return type === 'save'
    ? { type, employeeId, revision, preferences: preferences(input.preferences) }
    : { type, employeeId, revision }
}

function saved(employeeId: string, revision: unknown, value: unknown): RuntimeProfile {
  check(typeof revision === 'number' && Number.isSafeInteger(revision) && revision > 0, damaged)
  if (value === null)
    return { employeeId, revision, custom: false, preferences: { ...defaultRuntime, tools: [] } }
  check(typeof value === 'string' && value.length <= 1024, damaged)
  try {
    const parsed = preferences(JSON.parse(value))
    // Only our canonical encoding is persisted. Reject duplicate JSON keys
    // rather than discarding an untrusted field silently during recovery.
    check(JSON.stringify(parsed) === value, damaged)
    return { employeeId, revision, custom: true, preferences: parsed }
  } catch {
    throw new RuntimeError(damaged)
  }
}

export function checkRuntimeSchema(db: DatabaseSync) {
  const table = db.prepare("SELECT strict,ncol FROM pragma_table_list('employee_runtime')").get()
  const columns = db.prepare("PRAGMA table_info('employee_runtime')").all()
  const refs = db.prepare("PRAGMA foreign_key_list('employee_runtime')").all()
  check(
    table?.strict === 1 &&
      table.ncol === 3 &&
      columns[0]?.name === 'employee_id' &&
      columns[0].type === 'TEXT' &&
      columns[0].pk === 1 &&
      columns[1]?.name === 'revision' &&
      columns[1].type === 'INTEGER' &&
      columns[1].notnull === 1 &&
      columns[2]?.name === 'preferences' &&
      columns[2].type === 'TEXT' &&
      columns[2].notnull === 0 &&
      refs.length === 1 &&
      refs[0]?.table === 'employees' &&
      refs[0].from === 'employee_id' &&
      refs[0].to === 'id' &&
      refs[0].on_delete === 'CASCADE' &&
      !db.prepare("PRAGMA foreign_key_check('employee_runtime')").get(),
    damaged,
  )
  const rows = db.prepare('SELECT employee_id,revision,preferences FROM employee_runtime')
  for (const row of rows.iterate()) saved(id(row.employee_id), row.revision, row.preferences)
}

// ProjectDatabase keeps selection, revision comparison and mutation inside
// one immediate transaction. No provider operations or project writes occur.
export function applyRuntimeAction(
  db: DatabaseSync,
  projectId: string,
  input: unknown,
): RuntimeProfile {
  const action = parseRuntimeAction(input)
  const { employeeId } = action
  const row = db
    .prepare(
      `SELECT r.revision,r.preferences FROM selection s
    JOIN projects p ON p.id=s.project_id AND p.archived=0
    JOIN memberships m ON m.project_id=p.id
    JOIN employees e ON e.id=m.employee_id AND e.archived=0
    LEFT JOIN employee_runtime r ON r.employee_id=e.id
    WHERE s.singleton=1 AND p.id=? AND e.id=?`,
    )
    .get(id(projectId), employeeId)
  check(row, 'Choose a current employee of the selected game.')
  const current =
    row.revision === null
      ? { employeeId, revision: 0, custom: false, preferences: { ...defaultRuntime, tools: [] } }
      : saved(employeeId, row.revision, row.preferences)
  if (action.type === 'read') return current
  check(action.revision === current.revision && current.revision < Number.MAX_SAFE_INTEGER, stale)
  const value = action.type === 'reset' ? null : JSON.stringify(action.preferences)
  const result = db
    .prepare(
      `INSERT INTO employee_runtime(employee_id,revision,preferences)
    VALUES(?,?,?) ON CONFLICT(employee_id) DO UPDATE SET
      revision=excluded.revision, preferences=excluded.preferences
    WHERE employee_runtime.revision=?`,
    )
    .run(employeeId, current.revision + 1, value, current.revision)
  check(result.changes === 1, stale)
  return saved(employeeId, current.revision + 1, value)
}
