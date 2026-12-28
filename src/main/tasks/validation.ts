import { maxDeliveryReports, taskStatuses, type Assignment, type SubmissionLinks, type TaskAction } from '../../shared/tasks.ts'
import {
  details,
  ensureTask,
  fields,
  parsePlanEntries,
  TaskError,
  text,
  type Fields,
} from '../../shared/task-fields.ts'
export { ensureTask, TaskError }

function id(value: unknown) {
  ensureTask(
    typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value),
    'Choose a valid record.',
  )
  return value
}

export function deliveryReportIds(value: unknown) {
  ensureTask(
    Array.isArray(value) && value.length > 0 && value.length <= maxDeliveryReports,
    'Attach up to ' + maxDeliveryReports + ' reports or leave the selection empty.',
  )
  const ids = Array.from(value, id)
  ensureTask(new Set(ids).size === ids.length, 'Attach each report only once.')
  return ids
}

export function submissionLinks(value: object): SubmissionLinks {
  const data = value as Fields
  const links: SubmissionLinks = {}
  if (Object.hasOwn(data, 'reportIds')) links.reportIds = deliveryReportIds(data.reportIds)
  if (Object.hasOwn(data, 'rehearsalRunId')) links.rehearsalRunId = id(data.rehearsalRunId)
  return links
}

function delivery(action: Fields) {
  const links = submissionLinks(action)
  const keys = Object.keys(links)
  ensureTask(!keys.length || action.to === 'Internal review', 'Attach evidence only on submission.')
  fields(action, 'type', 'id', 'version', 'to', 'reason',
    ...(action.type === 'move' ? ['beforeId'] : []), ...keys)
  return links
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
      return {
        type: 'move',
        ...delivery(action),
        id: id(action.id),
        to: status(action.to),
        beforeId: action.beforeId === null ? null : id(action.beforeId),
        version: version(action.version),
        reason: text(action.reason, 'reason', 500, false, true),
      }
    case 'transition':
      return {
        type: 'transition',
        ...delivery(action),
        id: id(action.id),
        version: version(action.version),
        to: status(action.to),
        reason: text(action.reason, 'reason', 500, false, true),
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
    case 'plan':
      fields(action, 'type', 'featureId', 'entries', 'version')
      return {
        type: 'plan',
        featureId: id(action.featureId),
        entries: parsePlanEntries(action.entries),
        version: version(action.version),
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
