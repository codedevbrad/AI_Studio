import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { getRoadmap, openRoadmapLink } from '../src/main/roadmap/service'
import { readBranches } from '../src/main/roadmap/git'

vi.mock('../src/main/roadmap/git', () => ({ readBranches: vi.fn() }))
const root = process.cwd()
const repo = 'https://github.com/codedevbrad/AI_Studio'

it('opens only the fixed studio repository and a verified phase ref', async () => {
  const open = vi.fn(async () => {})
  vi.mocked(readBranches).mockResolvedValueOnce({
    available: true,
    originMatches: true,
    branches: { 'phase-one': { local: false, tracked: true } },
  })
  expect(await openRoadmapLink(root, 'repository', open)).toEqual({ ok: true })
  expect(await openRoadmapLink(root, 'phase:01', open)).toEqual({ ok: true })
  expect(open.mock.calls).toEqual([[repo], [repo + '/tree/phase-one']])
})

it('declines raw URLs, paths, objects and malformed phase IDs', async () => {
  const open = vi.fn()
  for (const target of [
    repo, 'file:///C:/', '../phase-one', 'phase:1', 'phase:01/..', 'phase:00', 'phase:09.01',
    'phase:09.10/..', 'phase:09.100', 'phase:09.1.0', 'phase:9.10', {}, null,
  ]) {
    expect((await openRoadmapLink(root, target, open)).ok).toBe(false)
  }
  expect(open).not.toHaveBeenCalled()
})

it('rejects local-only, missing and unrelated origin refs', async () => {
  const open = vi.fn()
  for (const [originMatches, tracked] of [[true, false], [false, true]] as const) {
    vi.mocked(readBranches).mockResolvedValueOnce({
      available: true,
      originMatches,
      branches: { 'phase-one': { local: true, tracked } },
    })
    expect((await openRoadmapLink(root, 'phase:01', open)).ok).toBe(false)
  }
  vi.mocked(readBranches).mockResolvedValueOnce({ available: true, originMatches: true, branches: {} })
  expect((await openRoadmapLink(root, 'phase:99', open)).ok).toBe(false)
  expect(open).not.toHaveBeenCalled()
})

it('reports missing plans and browser failure without exposing local paths', async () => {
  const missing = join(root, 'missing-checkout')
  const result = await getRoadmap(missing)
  expect(result.ok).toBe(false)
  expect(JSON.stringify(result)).not.toContain('missing-checkout')
  const open = vi.fn().mockRejectedValue(new Error('private browser path'))
  expect((await openRoadmapLink(missing, 'phase:01', open)).ok).toBe(false)
  expect(open).not.toHaveBeenCalled()
  const failure = await openRoadmapLink(missing, 'repository', open)
  expect(failure.ok).toBe(false)
  expect(JSON.stringify(failure)).not.toContain('private browser path')
})

it('reloads edited checkboxes without changing the recorded phase status, even without Git', async () => {
  const checkout = await mkdtemp(join(tmpdir(), 'studio-roadmap-refresh-'))
  try {
    const dir = join(checkout, 'docs', 'roadmap')
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'README.md'), [
      '| Phase | Outcome | Depends on | Status | Branch |',
      '| --- | --- | --- | --- | --- |',
      '| [01 · Fixture](01-fixture.md) | Check reload | — | Current | `phase-one` |',
    ].join('\n'))
    const lines = ['# 01 · Fixture', '**Goal** — Test', '## Deliverables', '1. Reload', '## Exit checks']
    for (const done of [false, true]) {
      vi.mocked(readBranches).mockResolvedValueOnce({ available: false, originMatches: false, branches: {} })
      await writeFile(join(dir, '01-fixture.md'), [...lines, done ? '- [x] Reload' : '- [ ] Reload'].join('\n'))
      const reply = await getRoadmap(checkout)
      expect(reply).toMatchObject({
        ok: true,
        plans: [{ status: 'Current', checks: [{ done, text: 'Reload' }] }],
        git: { available: false },
      })
    }
  } finally {
    await rm(checkout, { recursive: true, force: true })
  }
})

it('uses the verified shared ref for children and the independent ref for 04.5', async () => {
  const open = vi.fn()
  for (const [number, branch] of [
    ['05.1', 'phase-five'], ['05.9', 'phase-five'], ['04.5', 'phase-four-five'],
    ['09.1', 'phase-nine'], ['09.10', 'phase-nine'],
  ] as const) {
    vi.mocked(readBranches).mockResolvedValueOnce({
      available: true, originMatches: true, branches: { [branch]: { local:true, tracked:true } },
    })
    expect(await openRoadmapLink(root, 'phase:'+number, open)).toEqual({ok:true})
    expect(open).toHaveBeenLastCalledWith(repo+'/tree/'+branch)
  }
})
