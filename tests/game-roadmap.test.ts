import { mkdtemp, mkdir, writeFile, readFile, rm, symlink, link } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { gameRoadmap } from '../src/main/game-roadmap/service'
import { seedRoadmap } from '../src/main/game-roadmap/templates'
import type { GamePhase, GameRoadmapAction } from '../src/shared/game-roadmap'
import type { Project } from '../src/shared/projects'

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'studio-phase-'))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  const id = 'a-game'
  await mkdir(join(root, '.ai-studio'))
  await writeFile(join(root, '.ai-studio/project.json'), JSON.stringify({ id }))
  const project: Project = {
    root,
    id,
    kind: 'workspace',
    name: '東京',
    description: '',
    artwork: null,
    engine: null,
    paths: {},
    archived: false,
    descriptor: null,
    createdAt: '',
    updatedAt: '',
    lastOpenedAt: null,
    gitIssue: null,
  }
  const folder = join(root, 'Documentation', 'Roadmap')
  const run = (action: unknown) => gameRoadmap(project, action)
  const ok = async (action: GameRoadmapAction) => {
    const result = await run(action)
    if (!result.ok) throw new Error(result.error)
    return result
  }
  return { root, folder, run, ok, project }
}

function edit(phase: GamePhase) {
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
  } = phase
  return {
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
  }
}

const init = { type: 'init', mode: 'unreal' } as const
const read = { type: 'read' } as const

it.each(['empty', 'codex', 'unreal'] as const)(
  'seeds a portable deterministic %s roadmap and respects previous work',
  async (mode) => {
    const { ok, folder } = await fixture()
    expect((await ok(read)).initialized).toBe(false)
    const files = seedRoadmap(mode, '東京')
    expect(files).toEqual(seedRoadmap(mode, '東京'))
    expect(Object.keys(files).every((path) => path.startsWith('Documentation/Roadmap/'))).toBe(true)
    const data = await ok({ type: 'init', mode })
    expect(data.initialized).toBe(true)
    expect(data.phases).toHaveLength(mode === 'unreal' ? 12 : 0)
    if (mode === 'codex')
      expect(await readFile(join(folder, 'Planning.md'), 'utf8')).toContain('Planning brief')
    if (mode === 'unreal') {
      expect(data.phases[0]?.branch).toBe('phase-one')
      expect(data.phases[11]?.branch).toBe('phase-twelve')
      expect(
        data.phases.every((p) => p.status === 'Planned' && p.checks.every((c) => !c.done)),
      ).toBe(true)
      const seeded = Object.values(seedRoadmap(mode, 'Project', null, 'phase-two')).join('\n')
      expect(seeded.match(/^branch: phase-two$/gm)).toHaveLength(1)
    }
    expect(await ok(init)).toEqual(data)
  },
)

it('keeps phase IDs, dependencies, order and Git assignment independent from completion', async () => {
  const { ok, run } = await fixture()
  const initial = await ok(init)
  const first = initial.phases[0]!
  const edited = {
    ...edit(first),
    title: '日本語',
    goal: 'New goal',
    checks: [{ done: true, text: 'Ready?' }],
  }
  const save = async (revision: string, phase: ReturnType<typeof edit>) =>
    ok({ type: 'save', id: first.id, phase, revision })
  const all = await save(initial.revision, edited)
  expect(all.phases[0]).toMatchObject({
    id: first.id,
    status: 'Planned',
    branch: first.branch,
    completed: null,
  })
  const completed = await save(all.revision, {
    ...edited,
    status: 'Complete',
    verification: 'Checked in Unreal.',
  })
  expect(completed.phases[0]?.completed).toBeTruthy()
  const reopened = await save(completed.revision, { ...edited, status: 'In progress' })
  expect(reopened.phases[0]?.completed).toBeNull()
  const archived = await save(reopened.revision, { ...edited, status: 'Archived' })
  const moved = await ok({ type: 'move', revision: archived.revision, id: first.id, direction: 1 })
  expect(moved.phases[0]?.dependsOn).toEqual([first.id])
  expect(moved.phases[1]).toMatchObject({ id: first.id, status: 'Archived' })
  expect((await ok(read)).phases).toEqual(moved.phases)
  expect(
    await run({
      type: 'save',
      id: first.id,
      revision: moved.revision,
      phase: { ...edited, dependsOn: ['phase-02'] },
    }),
  ).toMatchObject({ ok: false, error: expect.stringMatching(/cycle/) })
  expect(
    await run({ type: 'delete', id: first.id, revision: moved.revision, confirm: true }),
  ).toMatchObject({ ok: false, error: expect.stringMatching(/prerequisite/) })
  const add = await ok({
    type: 'create',
    revision: moved.revision,
    phase: { ...edited, number: '04.5', branch: 'feature/studio' },
  })
  const created = add.phases.find((p) => p.number === '04.5')!
  expect(created).toBeDefined()
  expect((await run({ type: 'delete', id: created.id, revision: add.revision })).ok).toBe(false)
  const result = await ok({ type: 'delete', id: created.id, revision: add.revision, confirm: true })
  expect(result.phases).toEqual(moved.phases)
})

it('refuses stale revisions and retains custom sections, comments and metadata on save', async () => {
  const { ok, run, folder } = await fixture()
  const initial = await ok(init)
  const file = join(folder, 'phase-01.md')
  const previous = await readFile(file, 'utf8')
  const custom = previous
    .replace('---\n', '---\n# Notes\nowner: Designer\n')
    .replace('## Exit checks', '## Extra notes\n\nDo not remove this.\n\n## Exit checks')
    .replaceAll('\n', '\r\n')
  await writeFile(file, custom)
  const phase = {
    ...edit(initial.phases[0]!),
    status: 'Review',
    title: 'Review plan',
    goal: 'Recheck scope.',
  } as const
  const action = { type: 'save', id: 'phase-01', phase, revision: initial.revision } as const
  expect(await run(action)).toMatchObject({ ok: false, conflict: true })
  expect(await readFile(file, 'utf8')).toEqual(custom)
  const fresh = await ok(read)
  const saved = await ok({ ...action, revision: fresh.revision })
  expect(saved.phases[0]).toMatchObject(phase)
  const next = await readFile(file, 'utf8')
  expect(next).toContain('## Extra notes\r\n\r\nDo not remove this.')
  expect(next).toContain('# Notes\r\nowner: Designer')
})

it('rejects paths, malformed inputs, cross-game revisions and manifest mismatch', async () => {
  const a = await fixture(),
    b = await fixture()
  const { revision, phases } = await a.ok(init)
  await b.ok(init)
  const action = { type: 'save', id: 'phase-01', revision, phase: edit(phases[0]!) }
  expect(await b.run(action)).toMatchObject({ ok: false, conflict: true })
  for (const invalid of [
    { ...action, id: '../other' },
    { ...action, path: 'C:/foo' },
    { ...action, phase: { ...action.phase, branch: 'bad..ref' } },
    { ...action, phase: { ...action.phase, checks: [{ done: 'no', text: 'test' }] } },
  ]) {
    expect((await a.run(invalid)).ok).toBe(false)
  }
  await writeFile(join(a.root, '.ai-studio/project.json'), '{"id":"different"}')
  expect((await a.run(action)).ok).toBe(false)
})

it('rejects oversized, redirected or malformed content without changing any user data', async () => {
  const { ok, run, folder, root } = await fixture()
  await ok(init)
  const file = join(folder, 'phase-01.md')
  const outside = join(root, 'Original.md')
  await writeFile(outside, 'Unrelated')
  await rm(file)
  await link(outside, file)
  expect((await run(read)).ok).toBe(false)
  await rm(file)
  for (const value of ['Malformed header', 'x'.repeat(70000)]) {
    await writeFile(file, value)
    expect((await run(read)).ok).toBe(false)
    expect(await readFile(file, 'utf8')).toBe(value)
  }
  expect(await readFile(outside, 'utf8')).toBe('Unrelated')
})

it('will not initialize a roadmap through a junction', async () => {
  const a = await fixture(),
    b = await fixture()
  await symlink(b.root, join(a.root, 'Documentation'), 'junction')
  expect((await a.run(init)).ok).toBe(false)
  await expect(readFile(join(b.root, 'Roadmap/README.md'))).rejects.toMatchObject({
    code: 'ENOENT',
  })
})

it('does not leave partial scaffolding when an existing Codex brief would collide', async () => {
  const { run, folder } = await fixture()
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, 'Planning.md'), 'Original brief')
  expect(await run({ type: 'init', mode: 'codex' })).toMatchObject({ ok: false })
  expect(await readFile(join(folder, 'Planning.md'), 'utf8')).toBe('Original brief')
  await expect(readFile(join(folder, 'README.md'))).rejects.toMatchObject({ code: 'ENOENT' })
})

it('keeps imports beside their descriptor and rejects writes after it is lost', async () => {
  const { project, root, folder, ok, run } = await fixture()
  project.kind = 'import'
  project.descriptor = join(root, 'MyGame.uproject')
  await writeFile(project.descriptor, '{"FileVersion":3}')
  const data = await ok(init)
  const file = join(folder, 'phase-01.md')
  const original = await readFile(file, 'utf8')
  await rm(project.descriptor)
  expect(
    await run({
      type: 'save',
      id: 'phase-01',
      revision: data.revision,
      phase: edit(data.phases[0]!),
    }),
  ).toMatchObject({ ok: false })
  expect(await readFile(file, 'utf8')).toBe(original)
})

it('persists dependencies, edits and checklist order while rejecting duplicate numbers and oversized drafts', async () => {
  const { ok, run, folder } = await fixture()
  const data = await ok(init)
  const old = data.phases[2]!
  const phase = {
    ...edit(old),
    checks: [...old.checks].reverse(),
    dependsOn: ['phase-01', 'phase-02'],
    description: '第一行\n第二行',
    verification: 'Evidence',
    branch: 'game/new-test',
  }
  const result = await ok({ type: 'save', revision: data.revision, id: old.id, phase })
  expect(result.phases[2]).toMatchObject(phase)
  const file = join(folder, old.id + '.md')
  const original = await readFile(file, 'utf8')
  for (const update of [{ number: '2' }, { deliverables: Array(99).fill('x'.repeat(980)) }]) {
    expect(
      await run({
        type: 'save',
        id: old.id,
        phase: { ...phase, ...update },
        revision: result.revision,
      }),
    ).toMatchObject({ ok: false })
    expect(await readFile(file, 'utf8')).toBe(original)
  }
})
