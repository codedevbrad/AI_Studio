import type { ProjectDatabase } from '../../src/main/projects/database'
import type { RunRecord, RunProposal, RunState } from '../../src/shared/runs'
import { prepareHandoff } from './brief'
import { requireRun, type Snapshot } from '../../src/main/orchestration/ledger'

// Only studio-owned state supplies the owner, constraints and instructions.
export function reviewedScope(db: ProjectDatabase, game: string, proposal: RunProposal): Snapshot {
  const { taskId, inputs, outputs, revision } = proposal
  const reply = prepareHandoff(db, game, { type: 'preview', taskId, inputs, outputs }, () => {})
  requireRun(reply.ok && reply.brief.revision === revision, 'Refresh and review the current brief.')
  requireRun(reply.brief.text && !reply.brief.blockers.length, 'Resolve the brief blockers first.')
  const context = db.briefContext(game, taskId)
  const task = context?.tasks.tasks.find((t) => t.id === taskId)
  requireRun(context && task?.assignment)
  const { team, runtime } = context
  const { ownerId, reviewerId, departmentId } = task.assignment
  const leadId = team.departments.find((d) => d.id === departmentId)?.leadId ?? team.leadId
  const name = (id: string) => team.employees.find((e) => e.id === id)?.name ?? ''
  const { tools, scope, minutes } = runtime.preferences
  return {
    projectId: game,
    taskId,
    employeeId: ownerId,
    reviewerId,
    departmentId,
    leadId,
    lead: leadId ? name(leadId) : null,
    owner: name(ownerId),
    reviewer: name(reviewerId),
    title: task.title,
    number: task.number,
    revision,
    brief: reply.brief.text,
    inputs,
    outputs,
    tools,
    scope,
    minutes,
  }
}

// Deterministic test adapter. No provider request, file operation or task transition.
export function simulationStep(run: RunRecord, now = Date.now()): RunState {
  if (run.state === 'stopping') return 'cancelled'
  requireRun(run.state === 'waiting' || run.state === 'running')
  requireRun(
    run.source === 'simulation' && run.approvedAt && run.startedAt && run.sessionId && run.turnId,
  )
  if (now - Date.parse(run.startedAt) >= run.minutes * 60_000) return 'timed-out'
  return run.state === 'waiting' ? 'running' : 'delivered'
}
