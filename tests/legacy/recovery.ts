import { dirname } from 'node:path'
import type { ProjectDatabase } from '../../src/main/projects/database'
import type { RunDelivery, RunRecord } from '../../src/shared/runs'
import { observed, unverified } from '../../src/main/orchestration/evidence'
import { requireRun } from '../../src/main/orchestration/ledger'
import { resources, verifyWorkspace } from '../../src/main/orchestration/workspace'

export function incomplete(): RunDelivery {
  return {
    partial: true,
    at: new Date().toISOString(),
    artifacts: [],
    conflicts: [],
    checks: [],
    missing: [
      unverified.trial,
      unverified.play,
      unverified.tools,
      unverified.result,
      unverified.stage,
    ],
  }
}

const session = /^test-[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/
const turn = /^step-[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/
const uncertain =
  'Cannot verify this test session and its reservations. Keep the slot held and check the original workspace.'
function verifyOwnership(db: ProjectDatabase, run: RunRecord) {
  const keys = resources(run.projectId, run.inputs, run.outputs, run.tools)
  const held = new Set(db.runs.reservations(run.id))
  requireRun(
    run.source === 'simulation' &&
      run.approvedAt &&
      run.startedAt &&
      session.test(run.sessionId ?? '') &&
      turn.test(run.turnId ?? '') &&
      held.size === keys.length &&
      keys.every((key) => held.has(key)),
    uncertain,
  )
}

// Only the local adapter has no external process to query after a restart.
// A future provider must positively confirm its own terminal state first.
export async function closeRehearsal(
  db: ProjectDatabase,
  run: RunRecord,
  outcome: 'cancelled' | 'failed' | 'timed-out' | 'delivered',
) {
  const { id, projectId } = run
  const recovering = run.state === 'interrupted'
  verifyOwnership(db, run)
  const manifest = db.runs.workspace(projectId, id)
  const evidence = incomplete()
  evidence.checks.push(observed.adapter)
  if (recovering) evidence.checks.push(observed.recovered)
  let issue: 'conflict' | undefined
  let state = outcome
  try {
    const { artifacts, conflicts } = await verifyWorkspace(
      dirname(db.file),
      db.get(projectId),
      manifest,
    )
    evidence.artifacts = artifacts
    evidence.conflicts = conflicts
    evidence.missing = evidence.missing.filter((m) => m !== unverified.stage)
    if (!manifest.files.length) evidence.checks.push(observed.empty)
    else {
      evidence.checks.push(observed.scope)
      if (!conflicts.length) evidence.checks.push(observed.original)
    }
    if (artifacts.length !== run.outputs.length) evidence.missing.push(unverified.output)
    if (outcome === 'delivered' && (conflicts.length || artifacts.length !== run.outputs.length)) {
      state = 'failed'
      if (conflicts.length) issue = 'conflict'
    }
  } catch {
    requireRun(
      !recovering,
      'Cannot inspect the interrupted workspace. Restore access before reconciling.',
    )
    if (outcome === 'delivered') {
      state = 'failed'
      issue = 'conflict'
    }
  }
  if (state === 'delivered') {
    evidence.partial = false
    evidence.missing = evidence.missing.filter((m) => m !== unverified.result)
  }
  db.runs.atomic(() => {
    verifyOwnership(db, run)
    db.runs.finish(run, state, evidence, issue)
  })
}
