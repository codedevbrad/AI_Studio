import type { DatabaseSync } from 'node:sqlite'
import type { ActivityEvent, ActivityRecord } from '../../shared/activity'
import {
  activityAttentionTypes,
  activityPageSize,
  parseActivitySearch,
  type ActivityReferences,
  type ActivityGroup,
  type ActivityOption,
  type ActivitySearchQuery,
  type ActivitySearchResult,
} from '../../shared/activity-search.ts'
import { safeText } from '../../shared/skill-validation.ts'
import { active, decode, eventQuery, type Stored } from './store.ts'

export function attentionSequence(db: DatabaseSync, id: string, count: number) {
  active(db, id)
  if (!Number.isInteger(count) || count < 1 || count > 512) return 0
  const row = db
    .prepare(
      `SELECT max(sequence) AS latest FROM (
  SELECT sequence,event FROM activity_events WHERE project_id=? ORDER BY sequence DESC LIMIT ?
 ) WHERE json_extract(event,'$.type') IN (SELECT value FROM json_each(?))`,
    )
    .get(id, count, JSON.stringify(activityAttentionTypes))
  return Number(row?.latest ?? 0)
}

// Only these fixed event kinds become SQL. All search terms, dates, cursors,
// project IDs and reference filters are bound parameters.
const groups = {
  attention: activityAttentionTypes,
  tests: ['test.passed', 'test.failed'],
  blockers: ['work.blocked'],
  failures: ['work.failed', 'test.failed'],
  deliveries: ['delivery.reported'],
  files: ['files.changed', 'file.created', 'file.modified', 'file.deleted', 'preview.added'],
} satisfies Record<Exclude<ActivityGroup, 'all'>, readonly ActivityEvent['type'][]>

function inGroup(group: Exclude<ActivityGroup, 'all'>) {
  return "json_extract(a.event,'$.type') IN ('" + groups[group].join("','") + "')"
}

const totals = Object.keys(groups)
  .map((key) => 'count(*) FILTER (WHERE ' + inGroup(key as keyof typeof groups) + ') AS ' + key)
  .join(', ')

const employee = "json_extract(a.event,'$.employeeId')"
const task = "json_extract(a.event,'$.taskId')"
// Never look up an employee's current name in the global directory alone.
// A person who has left the game may still work on a different one.
const membership = `FROM memberships m
  JOIN employees e ON e.id=m.employee_id AND e.archived=0
  LEFT JOIN departments d ON d.project_id=m.project_id AND d.id=m.department_id
  WHERE m.project_id=a.project_id AND m.employee_id=${employee}`
const department = `(SELECT d.id ${membership})`
const taskMatch = `FROM tasks t WHERE t.project_id=a.project_id AND t.id=${task}`
const taskNumber = `(SELECT printf('T-%03d',t.number) ${taskMatch})`
const names = {
  departments: `(SELECT d.name ${membership})`,
  employees: `(SELECT e.name ${membership})`,
  milestones:
    '(SELECT title FROM build_milestones WHERE project_id=a.project_id AND id=a.milestone_id)',
  features: '(SELECT title FROM build_features WHERE project_id=a.project_id AND id=a.feature_id)',
  tasks: `(SELECT title ${taskMatch})`,
}

function contains(column: string, term = ':text') {
  return `instr(lower(${column}),lower(${term}))>0`
}

function pathMatch(term: string) {
  return ['files', 'previews']
    .map(
      (field) => `EXISTS (SELECT 1 FROM json_each(a.event,'$.payload.${field}') p
      WHERE ${contains('p.value', term)})`,
    )
    .join(' OR ')
}

const textMatch = [
  ...[
    "json_extract(a.event,'$.payload.summary')",
    'a.employee_name',
    'a.task_title',
    'a.event_id',
    "json_extract(a.event,'$.type')",
    "json_extract(a.event,'$.source')",
    "json_extract(a.event,'$.sessionId')",
    "json_extract(a.event,'$.runId')",
    employee,
    task,
    'a.milestone_id',
    'a.feature_id',
    taskNumber,
    ...Object.values(names),
  ].map((column) => contains(column)),
  pathMatch(':text'),
  `EXISTS (SELECT 1 FROM json_each(a.event,'$.payload.skills') s
    WHERE ${contains("json_extract(s.value,'$.id')")})`,
].join(' OR ')

function filters(query: ActivitySearchQuery, project: string, asOf: number) {
  const parameters: Record<string, number | string> = { project, asOf }
  const clauses = ['a.project_id=:project', 'a.sequence<=:asOf']
  const fields = {
    from: 'a.received_at>=:from',
    until: 'a.received_at<:until',
    source: "json_extract(a.event,'$.source')=:source",
    departmentId: department + '=:departmentId',
    employeeId: employee + '=:employeeId',
    milestoneId: 'a.milestone_id=:milestoneId',
    featureId: 'a.feature_id=:featureId',
    taskId: task + '=:taskId',
    eventId: 'a.event_id=:eventId',
    file: '(' + pathMatch(':file') + ')',
    text: '(' + textMatch + ')',
  }
  for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
    const value = query[key]
    if (value === undefined || (key === 'source' && value === 'all')) continue
    parameters[key] = value
    clauses.push(fields[key])
  }
  return { parameters, where: ' WHERE ' + clauses.join(' AND ') }
}

function label(value: unknown) {
  if (typeof value !== 'string') return null
  try {
    safeText(value, 120)
    if (!/[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/u.test(value)) return value.trim()
  } catch {
    // Unsafe or missing display names never prevent browsing prior evidence.
  }
  return null
}

// Resolve links from the stored attribution only. Never accept arbitrary IDs
// from a report as a request for names or instructions in another game.
function references(db: DatabaseSync, row: ActivityRecord): ActivityReferences {
  const { event, featureId, milestoneId } = row
  const project = event.projectId
  const task =
    event.taskId &&
    db.prepare('SELECT title FROM tasks WHERE project_id=? AND id=?').get(project, event.taskId)
  const feature =
    featureId &&
    db
      .prepare('SELECT title FROM build_features WHERE project_id=? AND id=?')
      .get(project, featureId)
  const milestone =
    milestoneId &&
    db
      .prepare('SELECT title FROM build_milestones WHERE project_id=? AND id=?')
      .get(project, milestoneId)
  const skills = event.payload.skills ?? []
  const version = db.prepare(
    "SELECT json_extract(draft,'$.name') AS name FROM skill_versions WHERE skill_id=? AND version=?",
  )
  return {
    task: label(task && task.title),
    feature: label(feature && feature.title),
    milestone: label(milestone && milestone.title),
    skills: skills.map((skill) => ({
      ...skill,
      name: label(version.get(skill.id, skill.version)?.name),
    })),
  }
}

// Choose at most 500 recent IDs per menu, always retaining a selected older
// value. Use the last saved attribution if its current link no longer exists.
function options(db: DatabaseSync, project: string, asOf: number, query: ActivitySearchQuery) {
  function menu(
    kind: keyof typeof names,
    reference: string,
    present: string,
    selected?: string,
  ): ActivityOption[] {
    const rows = db
      .prepare(
        `
      WITH recent AS (
        SELECT ${reference} AS ref, max(a.sequence) AS last_seen
        FROM activity_events a
        WHERE a.project_id=:project AND a.sequence<=:asOf AND ${present} IS NOT NULL
        GROUP BY ref HAVING ref IS NOT NULL
        ORDER BY (ref=:selected) DESC, last_seen DESC LIMIT 500
      )
      SELECT ref, ${names[kind]} AS current,
        ${kind === 'employees' ? 'a.employee_name' : kind === 'tasks' ? 'a.task_title' : 'NULL'} AS original,
        ${kind === 'tasks' ? taskNumber : 'NULL'} AS number
      FROM recent JOIN activity_events a ON a.project_id=:project AND a.sequence=last_seen
    `,
      )
      .all({ project, asOf, selected: selected ?? null })
    const entries = rows.map((row) => {
      const id = String(row.ref)
      if (!/^[a-z0-9][a-z0-9._:-]{0,127}$/i.test(id))
        throw new Error('Check the saved activity references.')
      const current = label(row.current)
      const original = label(row.original)
      const number = row.number ? String(row.number) + ' · ' : ''
      const title = current ?? original ?? kind.slice(0, -1) + ' · ' + id.slice(0, 8)
      const note = !current
        ? ' (historical)'
        : original && original !== current
          ? ' (was ' + original + ')'
          : ''
      return { id, label: number + title + note }
    })
    const occurrences = new Map<string, number>()
    for (const { label } of entries) occurrences.set(label, (occurrences.get(label) ?? 0) + 1)
    for (const item of entries) {
      if (occurrences.get(item.label)! > 1) item.label += ' · ' + item.id.slice(0, 8)
    }
    return entries.sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id))
  }
  return {
    departments: menu('departments', department, 'a.employee_name', query.departmentId),
    employees: menu('employees', employee, 'a.employee_name', query.employeeId),
    milestones: menu('milestones', 'a.milestone_id', 'a.milestone_id', query.milestoneId),
    features: menu('features', 'a.feature_id', 'a.feature_id', query.featureId),
    tasks: menu('tasks', task, 'a.task_title', query.taskId),
  }
}

export function searchActivity(
  db: DatabaseSync,
  project: string,
  input: unknown,
): ActivitySearchResult {
  const query = parseActivitySearch(input)
  // Share a consistent read snapshot across selection, count, page and menu
  // lookups, even if another connection imports a batch in the meantime.
  db.exec('SAVEPOINT activity_search')
  try {
    active(db, project)
    const latest = Number(
      db
        .prepare(
          'SELECT coalesce(max(sequence),0) AS latest FROM activity_events WHERE project_id=?',
        )
        .get(project)!.latest,
    )
    const asOf = Math.min(query.asOf ?? latest, latest)
    const { where, parameters } = filters(query, project, asOf)
    const count = 'SELECT count(*) AS "all", ' + totals + ' FROM activity_events a'
    const counts = db
      .prepare(count + where)
      .get(parameters) as unknown as ActivitySearchResult['counts']
    let page = eventQuery + ' AS a' + where
    if (query.group && query.group !== 'all') page += ' AND ' + inGroup(query.group)
    if (query.before !== undefined) {
      page += ' AND a.sequence<:before'
      parameters.before = query.before
    }
    const rows =
      counts[query.group ?? 'all'] === 0
        ? []
        : (db
            .prepare(page + ' ORDER BY a.sequence DESC LIMIT ' + (activityPageSize + 1))
            .all(parameters) as unknown as Stored[])
    const records = rows.slice(0, activityPageSize).map((row) => {
      const record = decode(row)
      record.employeeName = label(record.employeeName)
      record.taskTitle = label(record.taskTitle)
      return record
    })
    return {
      records,
      ...(query.eventId && records[0] ? { references: references(db, records[0]) } : {}),
      counts: { ...counts },
      options: options(db, project, asOf, query),
      asOf,
      latest,
      hasMore: rows.length > activityPageSize,
    }
  } finally {
    db.exec('RELEASE activity_search')
  }
}
