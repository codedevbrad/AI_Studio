import { createHash } from 'node:crypto'
import type { BriefAction, BriefReply } from '../../shared/execution-brief'
import type { ProjectDatabase } from '../projects/database'
import { composeBrief, isBriefPath, maxBriefFiles } from './compose.ts'

function valid(action: unknown): action is BriefAction {
  if (!action || typeof action !== 'object' || Object.getPrototypeOf(action) !== Object.prototype)
    return false
  const { type, taskId, inputs, outputs, revision } = action as Record<string, unknown>
  if (type !== 'copy' && type !== 'preview') return false
  const keys = ['type', 'taskId', 'inputs', 'outputs']
  if (type === 'copy') {
    if (typeof revision !== 'string' || !/^[a-f0-9]{64}$/.test(revision)) return false
    keys.push('revision')
  }
  if (
    Reflect.ownKeys(action).length !== keys.length ||
    !keys.every((k) => Object.hasOwn(action, k))
  )
    return false
  return (
    typeof taskId === 'string' &&
    /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(taskId) &&
    [inputs, outputs].every(
      (list) => Array.isArray(list) && list.length <= maxBriefFiles && list.every(isBriefPath),
    )
  )
}

export function prepareHandoff(
  db: ProjectDatabase,
  game: string,
  action: unknown,
  copy: (text: string) => void,
  context?: ReturnType<ProjectDatabase['briefContext']>,
  mode: 'conversation' | 'disabled' | 'manual' | 'codex' = 'conversation',
): BriefReply {
  if (!valid(action))
    return { ok: false, error: 'Choose a task and up to 32 safe relative paths in each list.' }
  const { taskId, inputs, outputs } = action
  const current = context ?? db.briefContext(game, taskId)
  if (!current)
    return { ok: false, error: 'Choose an assigned task in this game with an owner and reviewer.' }
  const brief = compileBrief(game, taskId, inputs, outputs, current, mode)
  const { revision, text, blockers } = brief
  if (action.type === 'copy') {
    if (action.revision !== revision)
      return {
        ok: false,
        error: 'The assignment or its context changed. Refresh and review the new brief.',
      }
    if (!text || blockers.length)
      return { ok: false, error: 'Resolve the handoff blockers and refresh before copying.' }
    try {
      copy(text)
    } catch {
      return { ok: false, error: 'Clipboard unavailable. Review and try again.' }
    }
  }
  return { ok: true, brief, copied: action.type === 'copy' }
}

export function compileBrief(
  game: string, taskId: string, inputs: string[], outputs: string[],
  current: NonNullable<ReturnType<ProjectDatabase['briefContext']>>,
  mode: 'conversation' | 'disabled' | 'manual' | 'codex',
) {
  if (game !== current.project.id || game !== current.tasks.projectId || game !== current.build.projectId)
    return {
      text: '', revision: '', references: [], warnings: [],
      blockers: ['Reopen the selected game and review the assignment again.'],
    }
  const { sections, blockers, warnings } = composeBrief({
    ...current,
    mode,
    taskId,
    inputs,
    outputs,
  })
  const feature = current.tasks.tasks.find((item) => item.id === taskId)?.featureId
  const references = current.build.links
    .filter((link) => link.featureId === feature && isBriefPath(link.path))
    .map((link) => link.path)
  const text = sections.map(({ title, text }) => '## ' + title + '\n' + text).join('\n\n')
  const revision = createHash('sha256')
    .update(
      JSON.stringify([
        game,
        current.project.updatedAt,
        taskId,
        current.tasks.version,
        current.team.revision,
        current.skills.revision,
        current.runtime.revision,
        current.runtime.employeeId,
        mode,
        inputs,
        outputs,
        text,
        blockers,
        warnings,
      ]),
    )
    .digest('hex')
  return { text, blockers, warnings, references, revision }
}
