import { phaseStates, type GamePhaseDraft, type GameRoadmapAction } from '../../shared/game-roadmap'

export class RoadmapError extends Error {}
export class Conflict extends RoadmapError {
  constructor() {
    super('This roadmap changed on disk. Review the latest version before saving.')
  }
}

export function requirePlan(condition: unknown, message: string): asserts condition {
  if (!condition) throw new RoadmapError(message)
}

export const validId = (id: unknown): id is string =>
  typeof id === 'string' && /^phase-[a-z0-9][a-z0-9-]{0,48}$/.test(id)

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function exact(row: Record<string, unknown>, ...keys: string[]) {
  requirePlan(
    Object.keys(row).length === keys.length && keys.every((key) => Object.hasOwn(row, key)),
    'Unexpected roadmap fields.',
  )
}

function text(value: unknown, max: number, multiline = false): value is string {
  return (
    typeof value === 'string' &&
    value.length <= max &&
    !value.includes('\0') &&
    (multiline ? !/^#{1,2}\s/m.test(value) : !/[\r\n]/.test(value))
  )
}

export function validateDraft(value: unknown): asserts value is GamePhaseDraft {
  requirePlan(object(value), 'Expected a phase.')
  exact(
    value,
    'number',
    'title',
    'description',
    'status',
    'branch',
    'dependsOn',
    'goal',
    'deliverables',
    'checks',
    'verification',
  )
  const {
    number,
    title,
    description,
    status,
    branch,
    dependsOn,
    goal,
    deliverables,
    checks,
    verification,
  } = value
  requirePlan(
    text(number, 7) && /^\d{1,3}(?:\.\d{1,3})?$/.test(number),
    'Use a phase number such as 01 or 04.5.',
  )
  requirePlan(text(title, 120) && title.trim(), 'Enter a short phase title.')
  requirePlan(
    text(goal, 4000, true) && text(verification, 8000, true) && text(description, 2000, true),
    'Shorten the phase notes and keep Markdown headings separate.',
  )
  requirePlan(
    phaseStates.some((item) => item === status),
    'Unknown phase status.',
  )
  requirePlan(
    text(branch, 160) &&
      (!branch ||
        (/^[a-zA-Z0-9_][a-zA-Z0-9_./-]*$/.test(branch) &&
          branch !== 'HEAD' &&
          !branch.includes('..') &&
          branch
            .split('/')
            .every(
              (part) =>
                part && !part.startsWith('.') && !part.endsWith('.') && !part.endsWith('.lock'),
            ))),
    'Choose a valid Git branch name, or leave it blank.',
  )
  requirePlan(
    Array.isArray(dependsOn) &&
      dependsOn.length <= 100 &&
      dependsOn.every(validId) &&
      new Set(dependsOn).size === dependsOn.length,
    'Invalid prerequisite phase IDs.',
  )
  requirePlan(
    Array.isArray(deliverables) &&
      deliverables.length <= 100 &&
      deliverables.every((item) => text(item, 1000) && item.trim()),
    'Use up to 100 nonempty, single-line deliverables.',
  )
  requirePlan(
    Array.isArray(checks) &&
      checks.length <= 100 &&
      checks.every((item) => {
        if (!object(item)) return false
        exact(item, 'done', 'text')
        return typeof item.done === 'boolean' && text(item.text, 1000) && item.text.trim()
      }),
    'Use up to 100 nonempty, single-line checks.',
  )
}

export function validateAction(value: unknown): asserts value is GameRoadmapAction {
  requirePlan(object(value), 'Invalid roadmap action.')
  const { type, mode, revision, id, direction, phase, confirm } = value
  if (type === 'read') return exact(value, 'type')
  if (type === 'init') {
    requirePlan(mode === 'empty' || mode === 'unreal' || mode === 'codex', 'Choose a roadmap type.')
    return exact(value, 'type', 'mode')
  }
  requirePlan(
    typeof revision === 'string' && /^[0-9a-f]{64}$/.test(revision),
    'Reload the roadmap first.',
  )
  if (type !== 'create') requirePlan(validId(id), 'Invalid phase ID.')
  if (type === 'create' || type === 'save') {
    validateDraft(phase)
    return exact(value, 'type', 'revision', 'phase', ...(type === 'save' ? ['id'] : []))
  }
  if (type === 'move' && (direction === 1 || direction === -1))
    return exact(value, 'type', 'revision', 'id', 'direction')
  if (type === 'delete' && confirm === true)
    return exact(value, 'type', 'revision', 'id', 'confirm')
  throw new RoadmapError('Invalid roadmap action.')
}

export function validateGraph(phases: (GamePhaseDraft & { id: string })[]) {
  requirePlan(phases.length <= 100, 'A roadmap can contain up to 100 phases.')
  const byId = new Map(phases.map((phase) => [phase.id, phase]))
  requirePlan(byId.size === phases.length, 'Duplicate phase ID.')
  const numbers = phases.map((p) => p.number.split('.').map(Number).join('.'))
  requirePlan(new Set(numbers).size === phases.length, 'Phase numbers must be unique.')
  const finished = new Set<string>()
  const path = new Set<string>()
  function visit(id: string) {
    if (finished.has(id)) return
    requirePlan(!path.has(id), 'This would create a dependency cycle.')
    const phase = byId.get(id)
    requirePlan(phase, 'A prerequisite is missing. Remove dependent links before deleting a phase.')
    path.add(id)
    for (const dependency of phase.dependsOn) visit(dependency)
    path.delete(id)
    finished.add(id)
  }
  for (const phase of phases) visit(phase.id)
}
