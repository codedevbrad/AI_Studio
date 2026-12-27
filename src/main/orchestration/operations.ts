import { dirname } from 'node:path'
import { closeRehearsal, incomplete } from './recovery'
import { resources, stageWorkspace } from './workspace'
import type { ProjectDatabase } from '../projects/database'
import type { RunAction, RunRecord, RunSnapshot } from '../../shared/runs'
import { requireRun } from './ledger'
import { reviewedScope, simulationStep } from './rehearsal'
import { candidate, schedule, studioLimit, type Candidate } from './schedule'
import { prepareHandoff } from './brief'

const id = (s: unknown) =>
  typeof s === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s)
export function runAction(value: unknown): RunAction {
  requireRun(
    value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype,
  )
  const action = value as RunAction
  const shape = (...fields: string[]) =>
    Object.hasOwn(action, 'type') &&
    Object.keys(value).length === fields.length + 1 &&
    fields.every((k) => Object.hasOwn(value, k))
  switch (action.type) {
    case 'read':
      requireRun(shape() || (shape('focusId') && id(action.focusId)))
      break
    case 'advance':
      requireRun(shape())
      break
    case 'approve':
      requireRun(
        shape('ids') &&
          Array.isArray(action.ids) &&
          action.ids.length >= 1 &&
          action.ids.length <= 16 &&
          new Set(action.ids).size === action.ids.length &&
          Array.from(action.ids).every(id),
        'Select up to 16 different proposals.',
      )
      break
    case 'reconcile':
    case 'cancel':
    case 'decline':
      requireRun(shape('id') && id(action.id))
      break
    case 'pause':
      requireRun(shape('paused') && typeof action.paused === 'boolean')
      break
    case 'propose':
      requireRun(
        shape('taskId', 'inputs', 'outputs', 'revision') &&
          id(action.taskId) &&
          typeof action.revision === 'string',
      )
      break
    default:
      requireRun(false, 'Unsupported run action.')
  }
  return action
}

function checkCandidate(db: ProjectDatabase, game: string, run: RunRecord): Candidate {
  const { id, employeeId, taskId, inputs, outputs } = run
  const current = db.briefContext(game, taskId)
  if (current) {
    const brief = prepareHandoff(
      db,
      game,
      { type: 'preview', taskId, inputs, outputs },
      () => {},
      current,
    )
    const revision = brief.ok && !brief.brief.blockers.length ? brief.brief.revision : ''
    return {
      ...candidate(run, current.team, current.tasks, revision),
      resources: resources(game, inputs, outputs, run.tools),
    }
  }
  return {
    id,
    projectId: game,
    employeeId,
    resources: [],
    blocker: 'The task needs a new assignment.',
  }
}

function plan(db: ProjectDatabase, game: string) {
  const runs = db.runs.list(game)
  const paused = db.getSetting('runs:pause:' + game) === '1'
  const active = db.runs
    .active()
    .map((slot) => ({ ...slot, resources: db.runs.reservations(slot.id) }))
  const queue = runs
    .filter((run) => run.state === 'queued')
    .reverse()
    .map((run) => {
      try {
        return checkCandidate(db, game, run)
      } catch {
        return {
          id: run.id,
          projectId: game,
          employeeId: run.employeeId,
          resources: [],
          blocker: 'Refresh the assignment and current team.',
        }
      }
    })
  const { starts, waiting } = schedule({ paused, limit: studioLimit, active, queue })
  for (const row of runs) {
    if (row.state !== 'proposed') continue
    try {
      reviewedScope(db, game, { ...row, type: 'propose' })
    } catch {
      waiting[row.id] = 'Scope changed. Decline this proposal and review a new brief.'
    }
  }
  const snapshot: RunSnapshot = {
    projectId: game,
    paused,
    limit: studioLimit,
    runs,
    waiting,
    otherActive: active.filter((r) => r.projectId !== game).length,
  }
  return { starts, snapshot }
}

function ready(
  db: ProjectDatabase,
  game: string,
  snapshot: Pick<RunRecord, 'inputs' | 'outputs' | 'scope' | 'tools'>,
) {
  const { inputs, outputs, scope, tools } = snapshot
  resources(game, inputs, outputs, tools)
  requireRun(
    scope === 'staged' || !outputs.length,
    'Choose isolated staging in the employee profile or remove the output paths.',
  )
  requireRun(
    (!inputs.length && !outputs.length) || db.get(game).kind !== 'plan',
    'File staging requires a connected game. Remove these paths or connect the project.',
  )
}
async function apply(db: ProjectDatabase, game: string, action: RunAction) {
  const ledger = db.runs
  switch (action.type) {
    case 'propose': {
      const snapshot = reviewedScope(db, game, action)
      ready(db, game, snapshot)
      ledger.propose(snapshot)
      break
    }
    case 'pause':
      db.setSetting('runs:pause:' + game, action.paused ? '1' : '0')
      break
    case 'approve': {
      const proposals = action.ids.map((id) => ledger.get(game, id))
      for (const row of proposals) {
        requireRun(row.state === 'proposed', 'Choose only pending proposals.')
        ready(db, game, reviewedScope(db, game, { ...row, type: 'propose' }))
      }
      ledger.atomic(() => {
        for (const row of proposals) ledger.move(game, row.id, 'queued')
      })
      break
    }
    case 'decline':
      ledger.move(game, action.id, 'declined')
      break
    case 'cancel': {
      const run = ledger.get(game, action.id)
      requireRun(run.state !== 'interrupted', 'Reconcile the previous attempt first.')
      ledger.move(game, run.id, run.startedAt ? 'stopping' : 'cancelled')
      break
    }
    case 'reconcile': {
      const run = ledger.get(game, action.id)
      requireRun(run.state === 'interrupted', 'Only interrupted rehearsals can be reconciled.')
      await closeRehearsal(db, run, 'failed')
      break
    }
    case 'advance': {
      for (const run of ledger.list(game)) {
        if (!['running', 'waiting', 'stopping'].includes(run.state)) continue
        const next = simulationStep(run)
        if (next === 'running') ledger.move(game, run.id, next)
        else if (next === 'cancelled' || next === 'delivered' || next === 'timed-out')
          await closeRehearsal(db, run, next)
        else requireRun(false, 'Unknown test adapter result.')
      }
      break
    }
  }
}
export async function operations(
  db: ProjectDatabase,
  game: string,
  input: unknown,
): Promise<RunSnapshot> {
  const action = runAction(input)
  await apply(db, game, action)
  const planned = plan(db, game)
  if (action.type === 'read') {
    const { focusId } = action
    if (focusId && !planned.snapshot.runs.some((run) => run.id === focusId))
      planned.snapshot.runs.push(db.runs.get(game, focusId))
    return planned.snapshot
  }
  if (
    action.type === 'reconcile' ||
    action.type === 'propose' ||
    action.type === 'decline' ||
    !planned.starts.length
  )
    return planned.snapshot
  for (const id of planned.starts) {
    const current = db.runs.get(game, id)
    requireRun(current.state === 'queued')
    try {
      ready(db, game, current)
      const manifest = await stageWorkspace(
        dirname(db.file),
        db.get(game),
        id,
        current.inputs,
        current.outputs,
        current.scope,
      )
      const context = db.briefContext(game, current.taskId)
      requireRun(context && !checkCandidate(db, game, current).blocker)
      db.runs.atomic(() => {
        db.runs.reserve(
          game,
          id,
          manifest,
          resources(game, current.inputs, current.outputs, current.tools),
          studioLimit,
        )
        if (context.runtime.preferences.approval === 'per-action') db.runs.move(game, id, 'waiting')
      })
    } catch {
      if (db.runs.get(game, id).state === 'queued')
        db.runs.finish(current, 'failed', incomplete(), 'staging')
    }
  }
  return plan(db, game).snapshot
}
