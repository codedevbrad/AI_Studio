import { expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { setup } from './orchestration-fixture'
import { runSchema, checkRunSchema } from '../src/main/orchestration/ledger'
import { reviewedScope, simulationStep } from '../src/main/orchestration/rehearsal'

async function rehearsal() {
  const f = await setup()
  await f.enable()
  const scope = reviewedScope(f.db, f.game, {
    ...f.scope,
    type: 'propose',
    revision: (await f.preview()).revision,
  })
  const ledger = f.db.runs
  const run = ledger.propose(scope)
  return { ...f, scope, ledger, run }
}
it('pins the reviewed scope, deduplicates requests, records only one simulated start and expires on the time limit', async () => {
  const { ledger, game, run, scope, tasks } = await rehearsal()
  const prior = tasks()
  expect(run.state).toBe('proposed')
  expect(ledger.propose(scope)).toEqual(run)
  expect(JSON.stringify(run)).not.toContain('morning concept')
  expect(() => ledger.move(game, run.id, 'running')).toThrow()
  ledger.move(game, run.id, 'queued')
  const started = ledger.move(game, run.id, 'running')
  expect(ledger.move(game, run.id, 'running')).toEqual(started)
  expect(started.events.map((e) => e.sequence)).toEqual([1, 2, 3])
  expect(started.sessionId).toMatch(/^test-/)
  expect(ledger.active()).toHaveLength(1)
  const waiting = ledger.move(game, run.id, 'waiting')
  expect(simulationStep(waiting)).toBe('running')
  expect(ledger.move(game, run.id, 'running').turnId).toBe(started.turnId)
  const state = simulationStep(started, Date.parse(started.startedAt!) + started.minutes * 60000)
  expect(state).toBe('timed-out')
  ledger.move(game, run.id, state)
  expect(ledger.active()).toHaveLength(0)
  expect(() => ledger.move(game, run.id, 'running')).toThrow()
  expect(tasks()).toEqual(prior)
})
it('rolls back failed batches and retains ownership through interruption or stop until confirmation', async () => {
  const { ledger, game, run, scope } = await rehearsal()
  expect(() =>
    ledger.atomic(() => {
      ledger.move(game, run.id, 'queued')
      ledger.move(game, run.id, 'delivered')
    }),
  ).toThrow()
  expect(ledger.get(game, run.id)).toEqual(run)
  for (const state of ['interrupted', 'stopping'] as const) {
    const { id } = ledger.propose(scope)
    ledger.move(game, id, 'queued')
    ledger.move(game, id, 'running')
    const pending = ledger.move(game, id, state)
    expect(ledger.active()).toHaveLength(1)
    ledger.move(game, id, state === 'interrupted' ? 'failed' : simulationStep(pending))
  }
  const latest = ledger.propose(scope)
  expect(ledger.move(game, latest.id, 'declined').approvedAt).toBeNull()
  expect(ledger.list(game).map((r) => r.state)).toEqual(['declined', 'cancelled', 'failed'])
})
it('rejects disabled handoff, changed proposals and cross-game reads', async () => {
  const f = await rehearsal()
  expect(() => f.ledger.propose({ ...f.scope, revision: 'changed' })).toThrow()
  await f.service.provider({ type: 'set', mode: 'disabled' })
  expect(() => reviewedScope(f.db, f.game, { ...f.scope, type: 'propose' })).toThrow()
  const game = await f.createGame('Other')
  expect(() => f.ledger.get(f.game, f.run.id)).toThrow()
  expect(f.ledger.list(game)).toEqual([])
})
it('can replay migration safely and refuses missing event history', () => {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec('CREATE TABLE projects(id TEXT PRIMARY KEY);' + runSchema + runSchema)
    checkRunSchema(db)
    db.exec('DROP TABLE run_events')
    expect(() => checkRunSchema(db)).toThrow()
  } finally {
    db.close()
  }
})
