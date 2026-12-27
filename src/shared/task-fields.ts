import { categories } from './game-build.ts'
import { priorities, type TaskCheck, type TaskFields } from './tasks.ts'
export class TaskError extends Error {}

export function ensureTask(ok: unknown, message: string): asserts ok {
  if (!ok) throw new TaskError(message)
}

export type Fields = Record<string, unknown>

export function fields(data: unknown, ...keys: string[]): asserts data is Fields {
  ensureTask(
    data &&
      typeof data === 'object' &&
      !Array.isArray(data) &&
      Object.keys(data).length === keys.length &&
      keys.every((k) => Object.hasOwn(data, k)),
    'Unexpected task fields.',
  )
}

export function text(
  value: unknown,
  label: string,
  limit: number,
  required = false,
  multiline = false,
) {
  ensureTask(
    typeof value === 'string' &&
      value.length <= limit &&
      (!required || value.trim().length > 0) &&
      !/[\p{Cc}\p{Cs}]/u.test(multiline ? value.replace(/[\r\n\t]/g, '') : value),
    'Check the ' + label + ' (up to ' + limit + ' characters).',
  )
  return value.trim()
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

export function details(value: unknown): TaskFields {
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

export function parsePlanEntries(entries: unknown): TaskFields[] {
  ensureTask(
    Array.isArray(entries) && entries.length > 0 && entries.length <= 25,
    'Choose between 1 and 25 tasks.',
  )
  const titles = new Set<string>()
  return Array.from(entries, (entry, index) => {
    try {
      const item = details(entry)
      ensureTask(
        ![...item.criteria, ...item.subtasks].some((c) => c.done),
        'Proposed checks must start unchecked.',
      )
      const key = item.title.replace(/\s+/g, ' ').toLowerCase()
      ensureTask(!titles.has(key), 'Choose a distinct title for each task in this plan.')
      titles.add(key)
      return item
    } catch (error) {
      if (error instanceof TaskError)
        throw new TaskError('Task ' + (index + 1) + ' — ' + error.message)
      throw error
    }
  })
}
