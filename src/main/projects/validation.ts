import { pathKeys, type ProjectAction } from '../../shared/projects'

function invalid(): never {
  throw new Error('Invalid project request.')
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
    if (typeof name !== 'string' || name.length > 80 || [...name].some((c) => c.charCodeAt(0) < 32)) {
      throw new Error('Use a project name of up to 80 characters on one line.')
    }
    if (typeof description !== 'string' || description.length > 2000 || description.includes('\0')) {
      throw new Error('Use a description of up to 2,000 characters.')
    }
    if (!name.trim() && !(type === 'create' && kind === 'import'))
      throw new Error('Enter a project name.')
    if (type === 'create') {
      exact('kind', 'name', 'description')
      if (kind !== 'plan' && kind !== 'workspace' && kind !== 'import') invalid()
      return { type, kind, name: name.trim(), description: description.trim() }
    }
  }
  if (typeof id !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) invalid()
  if (type === 'edit') {
    exact('id', 'name', 'description')
    return { type, id, name: (name as string).trim(), description: (description as string).trim() }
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
