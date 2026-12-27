import { categories } from '../../shared/game-build.ts'
import {
  priorities,
  taskStatuses,
  type Assignment,
  type TaskAction,
  type TaskCheck,
  type TaskFields,
} from '../../shared/tasks.ts'

export class TaskError extends Error {}

export function ensureTask(ok: unknown, message: string): asserts ok {
  if (!ok) throw new TaskError(message)
}

type Fields = Record<string, unknown>

function fields(data: unknown, ...keys: string[]): asserts data is Fields {
  ensureTask(
    data &&
      typeof data === 'object' &&
      !Array.isArray(data) &&
      Object.keys(data).length === keys.length &&
      keys.every((k) => Object.hasOwn(data, k)),
    'Unexpected task fields.',
  )
}

function text(value: unknown, label: string, limit: number, required = false, multiline = false) {
  ensureTask(
    typeof value === 'string' &&
      value.length <= limit &&
      (!required || value.trim().length > 0) &&
      !/[\p{Cc}\p{Cs}]/u.test(multiline ? value.replace(/[\r\n\t]/g, '') : value),
    'Check the ' + label + ' (up to ' + limit + ' characters).',
  )
  return value.trim()
}

function id(value: unknown) {
  ensureTask(
    typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value),
    'Choose a valid record.',
  )
  return value
}

// Factory profession skills use stable names. Other skill records use UUIDs.
// Assignment resolution still checks membership in the owner's effective skills.
function skillId(value: unknown) {
  if (
    typeof value === 'string' &&
    value.length <= 69 &&
    /^core-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)
  )
    return value
  return id(value)
}

function version(value: unknown) {
  ensureTask(
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0,
    'Refresh the game and try again.',
  )
  return value
}

function estimate(value: unknown, max: number) {
  if (value === null) return null
  ensureTask(
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= max,
    'Enter a positive whole estimate within the allowed range.',
  )
  return value
}

function dueDate(value: unknown) {
  if (value === null) return null
  ensureTask(
    typeof value === 'string' && /^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value),
    'Use a date in YYYY-MM-DD format.',
  )
  const date = new Date(value + 'T00:00:00Z')
  ensureTask(
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value,
    'Choose a valid calendar date.',
  )
  return value
}

function checks(value: unknown): TaskCheck[] {
  ensureTask(Array.isArray(value) && value.length <= 50, 'Use up to 50 entries per checklist.')
  return Array.from(value, (entry: unknown) => {
    fields(entry, 'text', 'done')
    ensureTask(typeof entry.done === 'boolean', 'Use a valid checklist state.')
    return { text: text(entry.text, 'checklist entry', 240, true), done: entry.done }
  })
}

function details(value: unknown): TaskFields {
  fields(
    value,
    'title',
    'description',
    'priority',
    'category',
    'effortMinutes',
    'tokenEstimate',
    'dueDate',
    'subtasks',
    'criteria',
  )
  const priority = priorities.find((p) => p === value.priority)
  const category = categories.find((c) => c === value.category)
  ensureTask(priority && category, 'Choose a valid priority and category.')
  return {
    title: text(value.title, 'title', 120, true),
    description: text(value.description, 'brief', 4000, false, true),
    priority,
    category,
    effortMinutes: estimate(value.effortMinutes, 600000),
    tokenEstimate: estimate(value.tokenEstimate, 1000000000),
    dueDate: dueDate(value.dueDate),
    subtasks: checks(value.subtasks),
    criteria: checks(value.criteria),
  }
}

function assignment(value: unknown): Assignment | null {
  if (value === null) return null
  fields(value, 'ownerId', 'reviewerId', 'departmentId', 'skillIds', 'instructions')
  const ownerId = id(value.ownerId)
  const reviewerId = id(value.reviewerId)
  ensureTask(ownerId !== reviewerId, 'Choose a different reviewer from the owner.')
  ensureTask(
    Array.isArray(value.skillIds) && value.skillIds.length <= 20,
    'Select up to 20 task skills.',
  )
  const skillIds = Array.from(value.skillIds, skillId)
  ensureTask(new Set(skillIds).size === skillIds.length, 'Select each skill only once.')
  return {
    ownerId,
    reviewerId,
    departmentId: id(value.departmentId),
    skillIds,
    instructions: text(value.instructions, 'task instructions', 4000, false, true),
  }
}

function status(value: unknown) {
  const match = taskStatuses.find((item) => item === value)
  ensureTask(match, 'Choose a valid task stage.')
  return match
}

function record(action: unknown): asserts action is Fields {
  ensureTask(
    action && typeof action === 'object' && !Array.isArray(action),
    'Invalid task request.',
  )
}

export function parseTaskAction(action: unknown): TaskAction {
  record(action)
  switch (action.type) {
    case 'read':
      fields(action, 'type')
      return { type: 'read' }
    case 'move':
      fields(action, 'type', 'id', 'version', 'to', 'beforeId', 'reason')
      return {
        type: 'move',
        id: id(action.id),
        to: status(action.to),
        beforeId: action.beforeId === null ? null : id(action.beforeId),
        version: version(action.version),
        reason: text(action.reason, 'reason', 500, false, true),
      }
    case 'transition':
      fields(action, 'type', 'id', 'version', 'to', 'reason')
      return {
        type: 'transition',
        id: id(action.id),
        version: version(action.version),
        to: status(action.to),
        reason: text(action.reason, 'reason', 500),
      }
    case 'hold':
      fields(action, 'type', 'id', 'version', 'hold', 'reason')
      ensureTask(
        action.hold === null || action.hold === 'Blocked' || action.hold === 'Waiting',
        'Choose a valid hold.',
      )
      return {
        type: 'hold',
        id: id(action.id),
        version: version(action.version),
        hold: action.hold,
        reason: text(action.reason, 'reason', 500),
      }
    case 'dependencies':
      fields(action, 'type', 'id', 'version', 'dependencies', 'reason')
      ensureTask(
        Array.isArray(action.dependencies) && action.dependencies.length <= 100,
        'Choose up to 100 prerequisites.',
      )
      return {
        type: 'dependencies',
        id: id(action.id),
        version: version(action.version),
        dependencies: Array.from(action.dependencies, id),
        reason: text(action.reason, 'reason', 500),
      }
    case 'save':
      fields(action, 'type', 'id', 'version', 'featureId', 'value', 'reason')
      return {
        type: 'save',
        version: version(action.version),
        id: action.id === null ? null : id(action.id),
        featureId: id(action.featureId),
        value: details(action.value),
        reason: text(action.reason, 'reason', 500),
      }
    case 'assign':
      fields(action, 'type', 'id', 'version', 'value', 'reason', 'teamRevision', 'skillRevision')
      return {
        type: 'assign',
        version: version(action.version),
        id: id(action.id),
        teamRevision: version(action.teamRevision),
        skillRevision: version(action.skillRevision),
        value: assignment(action.value),
        reason: text(action.reason, 'reason', 500),
      }
    default:
      throw new TaskError('Unknown task request.')
  }
}
