import type { StaffingPlan } from '../../shared/staffing'
import { parseOverview } from '../../shared/overview'
import { parseRepo } from '../repositories/policy'
import {
  pathKeys,
  type ProjectAction,
  type SetupOptions,
  type WorkspacePreferences,
} from '../../shared/projects'

function invalid(): never {
  throw new Error('Invalid project request.')
}

export function validBranch(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(value) &&
    !value.includes('..') &&
    !/(?:\.lock|\.)$/i.test(value) &&
    value.toLowerCase() !== 'head'
  )
}

// Transport checks only. The team store rechecks identities and revision in the transaction.
function staffingPlan(input: unknown): StaffingPlan {
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid()
  const { revision, groups } = input as StaffingPlan
  if (Object.keys(input).length !== 2 || !Number.isSafeInteger(revision) ||
    !Array.isArray(groups) || groups.length > 100) invalid()
  let count = 0
  for (const group of groups) {
    if (!group || typeof group !== 'object' || Array.isArray(group) ||
      Object.keys(group).length !== 2 || typeof group.department !== 'string' ||
      group.department.length > 80 || !Array.isArray(group.employeeIds)) invalid()
    count += group.employeeIds.length
    if (count > 500 || group.employeeIds.some((id) => typeof id !== 'string' || id.length !== 36)) invalid()
  }
  return { revision, groups }
}

function options(value: unknown): SetupOptions {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid()
  const { mode, remote, owner, repo, url, visibility, push, branch } = value as SetupOptions
  if (
    Object.keys(value).length !== 8 ||
    !['empty', 'unreal', 'codex'].includes(mode) ||
    !['later', 'create', 'connect'].includes(remote) ||
    !['private', 'public'].includes(visibility) ||
    !validBranch(branch) ||
    typeof push !== 'boolean' ||
    typeof owner !== 'string' ||
    typeof repo !== 'string' ||
    typeof url !== 'string'
  )
    invalid()
  const slug = owner + '/' + repo
  if (remote === 'create' && (parseRepo(slug) !== slug || /^\.+$/.test(repo))) invalid()
  if (remote === 'connect' && !parseRepo(url))
    throw new Error('Enter a GitHub repository URL without credentials or query parameters.')
  return {
    mode,
    remote,
    owner: remote === 'create' ? owner : '',
    repo: remote === 'create' ? repo : '',
    url: remote === 'connect' ? url : '',
    visibility,
    push: remote !== 'later' && push,
    branch,
  }
}

export function isPreference(value: unknown): value is WorkspacePreferences {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const { collapsed, page } = value as WorkspacePreferences
  return (
    Object.keys(value).length === 2 &&
    typeof collapsed === 'boolean' &&
    typeof page === 'string' &&
    /^(studio|team|source-control|settings|inspiration|roadmap(?:\/[a-zA-Z0-9_-]{1,120})?)$/.test(page)
  )
}

// No path or SQL string crosses from the renderer. Every file selection is native.
export function parseAction(value: unknown): ProjectAction {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid()
  const fields = value as Record<string, unknown>
  const { type, id, name, description, kind, key } = fields
  const exact = (...keys: string[]) => {
    if (Object.keys(value).some((field) => field !== 'type' && !keys.includes(field))) invalid()
  }
  if (
    type === 'refresh' ||
    type === 'close' ||
    type === 'pickRoot' ||
    type === 'resetRoot' ||
    type === 'backup'
  ) {
    exact()
    return { type }
  }
  if (type === 'create' || type === 'edit') {
    if (
      typeof name !== 'string' ||
      name.length > 80 ||
      [...name].some((c) => c.charCodeAt(0) < 32)
    ) {
      throw new Error('Use a project name of up to 80 characters on one line.')
    }
    if (
      typeof description !== 'string' ||
      description.length > 2000 ||
      description.includes('\0')
    ) {
      throw new Error('Use a description of up to 2,000 characters.')
    }
    if (!name.trim() && !(type === 'create' && kind === 'import'))
      throw new Error('Enter a project name.')
    if (type === 'create') {
      exact('kind', 'name', 'description', 'setup', 'overview', 'staffing')
      if (kind !== 'plan' && kind !== 'workspace' && kind !== 'import') invalid()
      return {
        type,
        kind,
        name: name.trim(),
        description: description.trim(),
        ...(fields.overview === undefined ? {} : { overview: parseOverview(fields.overview) }),
        ...(fields.staffing === undefined ? {} : { staffing: staffingPlan(fields.staffing) }),
        ...(fields.setup === undefined ? {} : { setup: options(fields.setup) }),
      }
    }
  }
  if (typeof id !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) invalid()
  if (type === 'setupStep') {
    exact('id', 'step')
    const step = fields.step
    if (step !== 'roadmap' && step !== 'remote' && step !== 'push' && step !== 'done') invalid()
    return { type, id, step }
  }
  if (type === 'edit') {
    exact('id', 'name', 'description', 'overview')
    return { type, id, name: (name as string).trim(), description: (description as string).trim(),
      ...(fields.overview === undefined ? {} : { overview: parseOverview(fields.overview) }) }
  }
  if (type === 'map') {
    exact('id', 'key')
    const path = pathKeys.find((item) => item === key)
    if (!path) invalid()
    return { type, id, key: path }
  }
  exact('id')
  switch (type) {
    case 'provision':
    case 'select':
    case 'archive':
    case 'restore':
    case 'remove':
    case 'link':
    case 'relinkRoot':
    case 'git':
    case 'artwork':
    case 'clearArtwork':
      return { type, id }
    default:
      return invalid()
  }
}
