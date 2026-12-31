import {
  categories,
  statuses,
  workTypes,
  type BuildAction,
  type FileNote,
  type FileScene,
  type RevisionInput,
} from '../../shared/game-build.ts'
import { safeText } from '../../shared/skill-validation.ts'
import { supportedGamePath } from './catalog.ts'

export class BuildError extends Error {}

export function ensureBuild(ok: unknown, message: string): asserts ok {
  if (!ok) throw new BuildError(message)
}

type Data = Record<string, unknown>

function record(value: unknown): asserts value is Data {
  ensureBuild(
    value && typeof value === 'object' && !Array.isArray(value),
    'Expected Game Build details.',
  )
}

function fields(value: unknown, ...keys: string[]): asserts value is Data {
  record(value)
  ensureBuild(
    Object.keys(value).length === keys.length && keys.every((k) => Object.hasOwn(value, k)),
    'Unexpected Game Build fields.',
  )
}

function id(value: unknown): string {
  ensureBuild(
    typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value),
    'Invalid record ID.',
  )
  return value
}

function optionalId(value: unknown) {
  return value === null ? null : id(value)
}

function pick<T extends string>(value: unknown, choices: readonly T[]): T {
  const match = choices.find((item) => item === value)
  ensureBuild(match, 'Choose a valid Game Build option.')
  return match
}

function text(value: unknown, label: string) {
  const title = label === 'title'
  const limit = title ? 120 : 4000
  const required = title || label === 'reason'
  ensureBuild(
    typeof value === 'string' &&
      value.length <= limit &&
      (!required || value.trim()) &&
      !/[\p{Cc}\p{Cs}]/u.test(title ? value : value.replace(/[\r\n\t]/g, '')),
    'Check the ' + label + ' (up to ' + limit + ' characters).',
  )
  return value.trim()
}

// These are portable references, never permission to open a file. Native file
// operations also check the selected root and canonical target in the service.
function path(value: unknown) {
  ensureBuild(
    typeof value === 'string' &&
      value.length <= 1024 &&
      !/[\\:*?"<>|\p{Cc}\p{Cs}]/u.test(value) &&
      value
        .split('/')
        .every(
          (part) =>
            part.length > 0 &&
            part.length <= 255 &&
            !/[. ]$/.test(part) &&
            !/^(?:\.git$|(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$))/i.test(part),
        ),
    'Choose a valid project-relative file.',
  )
  return value
}

function file(value: unknown) {
  ensureBuild(supportedGamePath(value), 'Choose a supported file inside the game folder.')
  return value
}

function distinct(paths: string[], source: string) {
  const keys = new Set(paths.map(p => p.toLowerCase()))
  ensureBuild(keys.size === paths.length && !keys.has(source.toLowerCase()),
    'Choose distinct files and leave out the file itself.')
}

function entries(value: unknown, label: string): asserts value is unknown[] {
  ensureBuild(Array.isArray(value) && value.length <= 100 && Object.keys(value).length === value.length,
    'Choose up to 100 ' + label + '.')
}

function note(value: unknown): FileNote {
  fields(value, 'path', 'purpose', 'reason', 'origin', 'inputs')
  const path = file(value.path)
  entries(value.inputs, 'inputs')
  const inputs = Array.from(value.inputs, file)
  distinct(inputs, path)
  const purpose = text(value.purpose, 'file purpose')
  const reason = text(value.reason, 'file reason')
  try {
    safeText(purpose, 4000, false)
    safeText(reason, 4000, false)
  } catch {
    throw new BuildError('Remove possible credentials from the file note.')
  }
  return { path, purpose, reason, origin: pick(value.origin, ['unknown', 'starter', 'modified']), inputs }
}

function coordinate(value: unknown) {
  ensureBuild(typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100,
    'Place the marker within the reference image.')
  return value
}

function scene(featureId: string, value: unknown): FileScene | null {
  if (value === null) return null
  fields(value, 'featureId', 'image', 'pins')
  ensureBuild(value.featureId === featureId, 'Choose the same feature for the scene.')
  const image = file(value.image)
  ensureBuild(/\.(?:png|jpe?g)$/i.test(image), 'Choose a linked PNG or JPEG.')
  entries(value.pins, 'scene pins')
  const pins = Array.from(value.pins, pin => {
    fields(pin, 'path', 'x', 'y')
    return { path: file(pin.path), x: coordinate(pin.x), y: coordinate(pin.y) }
  })
  distinct(pins.map(pin => pin.path), image)
  return { featureId, image, pins }
}

function revision(value: unknown): RevisionInput {
  fields(
    value,
    'featureId',
    'title',
    'kind',
    'independent',
    'reason',
    'verification',
    'employeeId',
    'commit',
    'paths',
  )
  const { independent, commit, paths } = value
  ensureBuild(
    typeof independent === 'boolean',
    'Choose whether to record this change independently.',
  )
  ensureBuild(
    commit === null ||
      (typeof commit === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(commit)),
    'Choose a full Git commit ID.',
  )
  ensureBuild(
    Array.isArray(paths) && paths.length <= 100 && Object.keys(paths).length === paths.length,
    'Choose up to 100 linked files per revision.',
  )
  const tracked = Array.from(paths, path)
  ensureBuild(
    new Set(tracked.map((p) => p.toLowerCase())).size === tracked.length,
    'Remove duplicate file references.',
  )
  return {
    featureId: id(value.featureId),
    title: text(value.title, 'title'),
    kind: pick(value.kind, workTypes),
    independent,
    reason: text(value.reason, 'reason'),
    verification: text(value.verification, 'verification'),
    employeeId: optionalId(value.employeeId),
    commit: commit?.toLowerCase() ?? null,
    paths: tracked,
  }
}

export function parseBuildAction(action: unknown): BuildAction {
  record(action)
  const { type, version, value } = action
  if (type === 'read') {
    fields(action, 'type')
    return { type }
  }
  ensureBuild(
    typeof version === 'number' && Number.isSafeInteger(version) && version >= 0,
    'Refresh Game Build before saving.',
  )
  switch (type) {
    case 'pack':
      fields(action, 'type', 'featureId', 'enabled', 'version')
      ensureBuild(typeof action.enabled === 'boolean', 'Choose whether this feature is a pack.')
      return { type, version, featureId: id(action.featureId), enabled: action.enabled }
    case 'file-note':
      fields(action, 'type', 'value', 'version')
      return { type, version, value: note(value) }
    case 'scene': {
      fields(action, 'type', 'featureId', 'value', 'version')
      const featureId = id(action.featureId)
      return { type, version, featureId, value: scene(featureId, value) }
    }
    case 'approve':
    case 'reopen':
      fields(action, 'type', 'id', 'version')
      return { type, version, id: id(action.id) }
    case 'suggest': {
      fields(action, 'type', 'id', 'key', 'version')
      const key = action.key
      ensureBuild(
        key === null || (typeof key === 'string' && /^[a-z][a-z0-9-]{0,63}$/.test(key)),
        'Choose a suggested card.',
      )
      return { type, version, id: id(action.id), key }
    }
    case 'milestone':
      fields(action, 'type', 'id', 'value', 'version')
      fields(value, 'title', 'description')
      return {
        type,
        version,
        id: optionalId(action.id),
        value: {
          title: text(value.title, 'title'),
          description: text(value.description, 'description'),
        },
      }
    case 'feature':
      fields(action, 'type', 'id', 'value', 'version')
      fields(value, 'title', 'description', 'milestoneId', 'category', 'kind', 'status')
      return {
        type,
        version,
        id: optionalId(action.id),
        value: {
          title: text(value.title, 'title'),
          description: text(value.description, 'description'),
          milestoneId: optionalId(value.milestoneId),
          category: pick(value.category, categories),
          kind: pick(value.kind, workTypes),
          status: pick(value.status, statuses),
        },
      }
    case 'move':
      fields(action, 'type', 'id', 'target', 'direction', 'version')
      ensureBuild(action.direction === 1 || action.direction === -1, 'Choose a direction.')
      ensureBuild(
        action.target === 'feature' || action.target === 'milestone',
        'Choose a card or milestone.',
      )
      return {
        type,
        version,
        id: id(action.id),
        target: action.target,
        direction: action.direction,
      }
    case 'revision':
      fields(action, 'type', 'value', 'version')
      return { type, version, value: revision(value) }
    case 'link':
    case 'unlink':
      fields(action, 'type', 'featureId', 'path', 'version')
      return { type, version, featureId: id(action.featureId), path: path(action.path) }
    default:
      throw new BuildError('Unknown Game Build action.')
  }
}
