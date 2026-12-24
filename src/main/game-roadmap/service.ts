import { siblings } from '../../shared/phase-groups'
import { randomUUID } from 'node:crypto'
import type { GamePhase, GameRoadmapAction, GameRoadmapReply } from '../../shared/game-roadmap'
import type { Project } from '../../shared/projects'
import { deleteDocument, documents, roadmapFolder, writeDocument } from './files'
import { parsePhase, renderPhase } from './markdown'
import { seedRoadmap } from './templates'
import {
  Conflict,
  requirePlan,
  RoadmapError,
  validId,
  validateAction,
  validateGraph,
} from './validation'

const orderLine = /^<!-- studio-order: (.*) -->$/m
const readme = 'README.md'

async function snapshot(project: Project) {
  const folder = await roadmapFolder(project)
  const { files, revision, capacity } = await documents(folder, project.id)
  const guide = files.get(readme)
  const preferred =
    orderLine
      .exec(guide ?? '')?.[1]
      ?.split(' ')
      .filter(Boolean) ?? []
  requirePlan(
    preferred.every(validId) && new Set(preferred).size === preferred.length,
    'Check the phase order in README.md.',
  )
  const entries = [...files].flatMap(([file, text]) =>
    file.startsWith('phase-') ? [parsePhase(text, file)] : [],
  )
  const rank = (id: string) => (preferred.includes(id) ? preferred.indexOf(id) : preferred.length)
  entries.sort(
    ({ phase: a }, { phase: b }) =>
      rank(a.id) - rank(b.id) ||
      (a.created ?? '').localeCompare(b.created ?? '') ||
      a.id.localeCompare(b.id),
  )
  const phases = entries.map((item) => item.phase)
  validateGraph(phases)
  return {
    data: {
      revision,
      phases,
      brief: files.has('Planning.md'),
      initialized: !!guide || entries.length > 0,
    },
    folder,
    entries,
    files,
    guide,
    capacity,
  }
}

async function apply(project: Project, action: GameRoadmapAction) {
  const { folder, data, entries, files, guide, capacity } = await snapshot(project)
  const { phases } = data
  if (action.type === 'read') return data
  const now = new Date().toISOString()
  if (action.type === 'init') {
    if (data.initialized) return data
    const destination = await roadmapFolder(project, true)
    requirePlan(destination, 'Could not create the roadmap directory.')
    const portable = seedRoadmap(action.mode, project.name, now, project.setup?.branch)
    const seeds = new Map(
      Object.entries(portable).map(([name, content]) => [
        name.slice('Documentation/Roadmap/'.length),
        content,
      ]),
    )
    capacity(seeds)
    for (const name of seeds.keys()) {
      requirePlan(
        !files.has(name),
        'A roadmap file with this name already exists. Review the folder before continuing.',
      )
    }
    const created = new Map<string, string>()
    try {
      for (const [name, content] of seeds) {
        await writeDocument(destination, name, content)
        created.set(name, content)
      }
    } catch (error) {
      // Revert only this attempt’s unchanged new files. Preserve concurrent user changes.
      for (const [name, content] of created)
        await deleteDocument(destination, name, content).catch(() => {})
      throw error
    }
    return (await snapshot(project)).data
  }
  if (!folder || !data.initialized || data.revision !== action.revision) throw new Conflict()
  const index = action.type === 'create' ? -1 : phases.findIndex((phase) => phase.id === action.id)
  const entry = entries[index]
  const existing = entry?.phase
  if (action.type !== 'create' && !existing) throw new Conflict()
  if (action.type === 'move') {
    if (!existing) throw new Conflict()
    const level = siblings(phases, existing)
    const neighbor = level[level.indexOf(existing) + action.direction]
    requirePlan(neighbor, 'Cannot move the phase any further.')
    phases[phases.indexOf(neighbor)] = existing
    phases[index] = neighbor
    const marker = '<!-- studio-order: ' + phases.map((p) => p.id).join(' ') + ' -->'
    const text =
      guide && orderLine.test(guide)
        ? guide.replace(orderLine, marker)
        : (guide ?? '') + '\n\n' + marker + '\n'
    capacity(new Map([[readme, text]]))
    await writeDocument(folder, readme, text, guide)
  } else if (action.type === 'delete') {
    validateGraph(phases.filter((p) => p.id !== action.id))
    const file = action.id + '.md'
    const source = files.get(file)
    if (!source) throw new Conflict()
    await deleteDocument(folder, file, source)
  } else {
    const phase: GamePhase = {
      ...action.phase,
      id: existing?.id ?? 'phase-' + randomUUID(),
      created: existing?.created ?? now,
      updated: now,
      completed: action.phase.status === 'Complete' ? (existing?.completed ?? now) : null,
    }
    validateGraph([...phases.filter((p) => p.id !== phase.id), phase])
    const file = phase.id + '.md'
    const text = entry ? entry.replace(phase) : renderPhase(phase)
    parsePhase(text, file)
    capacity(new Map([[file, text]]))
    await writeDocument(folder, file, text, files.get(file))
  }
  return (await snapshot(project)).data
}

const pending = new Set<string>()

export async function gameRoadmap(project: Project, action: unknown): Promise<GameRoadmapReply> {
  if (pending.has(project.id)) return { ok: false, error: 'Roadmap busy. Try again.' }
  pending.add(project.id)
  try {
    validateAction(action)
    return { ok: true, ...(await apply(project, action)) }
  } catch (error) {
    if (error instanceof Conflict) return { ok: false, error: error.message, conflict: true }
    if (error instanceof RoadmapError) return { ok: false, error: error.message }
    return {
      ok: false,
      error:
        'Cannot access Documentation/Roadmap. Check the project link, file sizes and permissions.',
    }
  } finally {
    pending.delete(project.id)
  }
}
