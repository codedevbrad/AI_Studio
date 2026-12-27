import type { DatabaseSync } from 'node:sqlite'
import type { RunDelivery, RunRecord } from '../../shared/runs'
import { isBriefPath } from './compose.ts'

export const deliverySchema = `
CREATE INDEX IF NOT EXISTS previous_attempt ON agent_runs(project_id,task_id);
CREATE TRIGGER IF NOT EXISTS fixed_session BEFORE UPDATE OF session_id,turn_id ON agent_runs
WHEN OLD.session_id IS NOT NULL AND (NEW.session_id IS NOT OLD.session_id OR NEW.turn_id IS NOT OLD.turn_id)
BEGIN SELECT RAISE(ABORT,'Test session identity cannot change'); END;
CREATE TABLE IF NOT EXISTS run_deliveries(
 run_id TEXT PRIMARY KEY REFERENCES agent_runs(id) ON DELETE CASCADE,
 evidence TEXT NOT NULL CHECK(json_valid(evidence) AND length(evidence)<=131072)
) STRICT;
CREATE TRIGGER IF NOT EXISTS immutable_delivery BEFORE UPDATE ON run_deliveries
BEGIN SELECT RAISE(ABORT,'Delivery evidence is immutable'); END;
`

export const observed = {
  adapter: 'Approved local session and resource ownership',
  scope: 'Approved staging scope verified',
  original: 'Original files unchanged',
  empty: 'No game files in scope',
  recovered: 'Local test session ended before a result was confirmed',
}
export const unverified = {
  trial: 'Live provider execution',
  play: 'Unreal playtest',
  tools: 'External tool execution, including Blender',
  stage: 'Workspace inspection incomplete',
  result: 'Completed rehearsal',
  output: 'One or more declared outputs missing',
}

type Scope = Pick<RunRecord, 'inputs' | 'outputs' | 'state'>
// Validate imported backup records before they can cross the desktop boundary.
export function readDelivery(value: unknown, run: Scope): RunDelivery {
  const data = JSON.parse(String(value)) as RunDelivery
  const valid = (entries: string[], allowed: string[], path = false) =>
    Array.isArray(entries) &&
    entries.length <= 64 &&
    new Set(entries).size === entries.length &&
    entries.every((v) => allowed.includes(v) && (!path || isBriefPath(v)))
  if (
    !data ||
    Object.keys(data).sort().join(',') !== 'artifacts,at,checks,conflicts,missing,partial' ||
    typeof data.at !== 'string' ||
    new Date(data.at).toISOString() !== data.at ||
    !['delivered', 'failed', 'timed-out', 'cancelled'].includes(run.state) ||
    data.partial !== (run.state !== 'delivered') ||
    !valid(data.artifacts, run.outputs, true) ||
    !valid(data.conflicts, [...run.inputs, ...run.outputs], true) ||
    !valid(data.checks, Object.values(observed)) ||
    !valid(data.missing, Object.values(unverified)) ||
    !data.missing.includes(unverified.play) ||
    !data.missing.includes(unverified.trial) ||
    (!data.partial &&
      (data.conflicts.length ||
        data.artifacts.length !== run.outputs.length ||
        !data.checks.includes(observed.adapter)))
  )
    throw Error('Invalid rehearsal evidence.')
  return data
}
export function checkDeliverySchema(db: DatabaseSync) {
  const rows = db.prepare(
    'SELECT d.evidence,a.snapshot,a.state FROM run_deliveries d LEFT JOIN agent_runs a ON a.id=d.run_id',
  )
  for (const row of rows.iterate())
    readDelivery(row.evidence, { ...JSON.parse(String(row.snapshot)), state: row.state })
}
