import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ProjectDatabase } from '../src/main/projects/database'
import { readPlans } from '../src/main/roadmap/plans'
import { captureIdea, readIdeas } from '../src/main/studio/ideas'
import type { IdeasCommand } from '../src/shared/ideas'

let root: string
let desktop: ProjectDatabase
let cli: DatabaseSync
const plans = () => readPlans(process.cwd())
const source = { title: 'Local chat', date: '2026-12-29', threadId: randomUUID() }

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'dev-ideas-'))
  desktop = new ProjectDatabase(join(root, 'studio.sqlite'))
  cli = new DatabaseSync(desktop.file)
})

afterEach(() => {
  cli.close()
  desktop.close()
  rmSync(root, { recursive: true, force: true, maxRetries: 3 })
})

async function run(command: IdeasCommand) {
  const reply = await desktop.ideas.request(command, plans)
  if (!reply.ok) throw new Error(reply.error)
  return reply.snapshot
}

it('persists title-only capture and category ranks through edits, undo, game changes and restart', async () => {
  expect(await run({ type: 'list' })).toEqual({ revision: 0, ideas: [], categories: ['General'] })
  const [first] = (await run({ type: 'add', revision: 0, title: '  First  ' })).ideas
  expect(first).toMatchObject({ title: 'First', category: 'General', source: null, status: 'inbox', phase: null })
  await run({ type: 'category', revision: 1, name: 'Tools' })
  await run({ type: 'add', revision: 2, title: 'Other', category: 'Tools' })
  const { ideas } = await run({ type: 'add', revision: 3, title: 'Last' })
  const id = ideas[2]!.id
  await run({ type: 'edit', id, revision: 4, summary: 'Draft', status: 'next' })
  const ranked = await run({ type: 'rank', id, targetId: first!.id, revision: 5, position: 'before', status: 'progress' })
  expect(ranked.ideas[0]).toMatchObject({ id, summary: 'Draft', status: 'progress' })
  await run({ type: 'delete', id, revision: 6 })
  expect(desktop.getSetting('studio:ideas:v1')).not.toContain(id)
  const restored = await run({ type: 'undo', id, revision: 7 })
  expect(restored.ideas).toEqual(ranked.ideas)
  for (const game of ['A', 'B']) {
    const gameId = randomUUID()
    desktop.insert({
      id: gameId, name: game, description: '', artwork: null, kind: 'plan', paths: {},
      root: null, descriptor: null, engine: null, archived: false, gitIssue: null,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), lastOpenedAt: null,
    })
    desktop.select(gameId)
    expect(desktop.active()).toBe(gameId)
    expect(await run({ type: 'list' })).toEqual(restored)
  }
  desktop.close()
  desktop = new ProjectDatabase(desktop.file)
  expect(await run({ type: 'list' })).toEqual(restored)
  expect((await run({ type: 'rank', id, targetId: first!.id, revision: 8, position: 'after' }))
    .ideas.filter(item => item.category === 'General').map(item => item.title)).toEqual(['First', 'Last'])
})

it('links only real phases without changing any plan or progress', async () => {
  const before = await plans()
  const phase = before[0]!.number
  const linked = await run({ type: 'add', title: 'Linked', phase, revision: 0 })
  expect(linked.ideas[0]?.phase).toBe(phase)
  const id = linked.ideas[0]!.id
  await expect(run({ type: 'edit', id, revision: 1, phase: '99.99' })).rejects.toThrow(/phase/)
  await run({ type: 'edit', id, revision: 1, status: 'done' })
  await run({ type: 'edit', id, revision: 2, phase: null })
  expect(await plans()).toEqual(before)
})

it('retains concurrent CLI saves and resolves only stored Codex thread IDs', async () => {
  const manual = await run({ type: 'add', revision: 0, title: 'Manual' })
  const captured = captureIdea(cli, { title: 'New idea', source })
  await expect(run({ type: 'add', revision: manual.revision, title: 'Stale' })).rejects.toThrow(/Refresh/)
  expect(readIdeas(cli).ideas).toEqual([...manual.ideas, captured])
  const open = vi.fn(async () => {})
  for (const id of [manual.ideas[0]!.id, source.threadId, 'https://example.invalid']) {
    expect((await desktop.ideas.openSource(id, open)).ok).toBe(false)
  }
  expect(open).not.toHaveBeenCalled()
  expect(await desktop.ideas.openSource(captured.id, open)).toEqual({ ok: true })
  expect(open).toHaveBeenCalledWith('codex://threads/' + source.threadId)
  open.mockRejectedValueOnce(new Error('private failure'))
  expect(await desktop.ideas.openSource(captured.id, open)).toEqual({ ok: false, error: expect.stringMatching(/title and date/) })
})

it('rejects malformed commands, unknown fields, cross-category ranking and invalid storage atomically', async () => {
  await run({ type: 'category', revision: 0, name: 'Tools' })
  await run({ type: 'add', revision: 1, title: 'A', category: 'Tools' })
  const snapshot = await run({ type: 'add', revision: 2, title: 'B' })
  const id = snapshot.ideas[0]!.id
  for (const command of [
    { type: 'category', name: ' tools ' },
    { type: 'add', title: ' ' },
    { type: 'add', title: 'x'.repeat(161) },
    { type: 'add', title: 'A', category: 'Unknown' },
    { type: 'edit', id, source },
    { type: 'edit', id, status: 'closed' },
    { type: 'rank', id, targetId: snapshot.ideas[1]!.id, position: 'before' },
    { type: 'undo', id },
    { type: 'delete', id, projectId: 'x' },
  ]) {
    expect((await desktop.ideas.request({ ...command, revision: 3 }, plans)).ok).toBe(false)
  }
  expect(() => captureIdea(cli, { title: 'A', source: { ...source, date: '2026-02-30' } })).toThrow()
  expect(readIdeas(cli)).toEqual(snapshot)
  desktop.setSetting('studio:ideas:v1', 'bad JSON')
  await expect(run({ type: 'add', title: 'A', revision: 0 })).rejects.toThrow(/backup/)
  expect(desktop.getSetting('studio:ideas:v1')).toBe('bad JSON')
})
