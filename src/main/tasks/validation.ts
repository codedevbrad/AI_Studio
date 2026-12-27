import type { TaskAction } from '../../shared/tasks.ts'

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

export function parseTaskAction(action: unknown): TaskAction {
  fields(action, 'type')
  ensureTask(action.type === 'read', 'Unknown task request.')
  return { type: 'read' }
}
