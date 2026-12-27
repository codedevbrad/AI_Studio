import { link, mkdir, mkdtemp, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { PlanError, readPlans } from '../src/main/roadmap/plans'

const index = `| Phase | Outcome | Depends on | Status | Branch |
| --- | --- | --- | --- | --- |
| [01 · Studio](01-shell.md) | Project shell | — | Current | \`phase-one\` |`

const brief = `# 01 · Desktop application
**Goal** — Étudier la façade · 東京
## Deliverables
1. Set up \`Electron\`.
2. Read project data.

## Other notes
1. Unrelated task.
## Exit checks
- [X] Startup
- [ ] Review
## Verification
- [x] Another section`

async function fixture(table = index, detail = brief) {
  const root = await mkdtemp(join(tmpdir(), 'ai-studio-roadmap-'))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  const folder = join(root, 'docs', 'roadmap')
  await mkdir(folder, { recursive: true })
  const file = join(folder, '01-shell.md')
  await writeFile(join(folder, 'README.md'), table)
  await writeFile(file, detail)
  return { root, folder, file }
}

it('reads the checkout and accounts for every numbered phase exactly once', async () => {
  const plans = await readPlans(process.cwd())
  const files = await readdir('docs/roadmap')
  expect(plans.map((plan) => plan.file)).toEqual(
    files.filter((file) => /^\d\d(?:\.\d)?-.*\.md$/.test(file)).sort(),
  )
  expect(plans.find(plan => plan.number === '06')).toMatchObject({
    title: 'Game Build', branch: 'phase-six', file: '06-game-build.md',
  })
  expect(plans.find(plan => plan.number === '07')).toMatchObject({
    title: 'Tasks and assignments', branch: 'phase-seven', file: '07-tasks.md',
  })
  expect(plans.filter(plan => plan.number.startsWith('06.')).map(plan => plan.branch))
    .toEqual(Array(9).fill('phase-six'))
  expect(plans.filter(plan => plan.number.startsWith('07.')).map(plan => plan.branch))
    .toEqual(Array(9).fill('phase-seven'))
  const children = plans.filter(plan => plan.number.startsWith('05.'))
  expect(children.map(plan => plan.branch)).toEqual(Array(9).fill('phase-five'))
  expect(plans.find(plan => plan.number === '04.5')?.branch).toBe('phase-four-five')
})

it('joins the index and brief using the correct sections, preserving UTF-8, code and checkbox state', async () => {
  const windows = (s: string) => '\ufeff' + s.replaceAll('\n', '\r\n')
  const { root } = await fixture(windows(index), windows(brief))
  expect(await readPlans(root)).toEqual([
    {
      number: '01',
      title: 'Studio',
      outcome: 'Project shell',
      dependsOn: '—',
      status: 'Current',
      branch: 'phase-one',
      file: '01-shell.md',
      goal: 'Étudier la façade · 東京',
      deliverables: ['Set up `Electron`.', 'Read project data.'],
      checks: [
        { done: true, text: 'Startup' },
        { done: false, text: 'Review' },
      ],
    },
  ])
})

it.each([
  index.replace('01-shell.md', '../01-shell.md'),
  index.replace('01-shell.md', '02-shell.md'),
  index.replace('phase-one', 'phase-x/hidden'),
  index.replace('Current', 'Unexpected'),
  index + '\n| [02 · Test](02-test.md) | Tests | 01 | Planned | `phase-one` |',
])('rejects invalid or duplicate phase metadata (case %#)', async (table) => {
  const { root } = await fixture(table)
  await expect(readPlans(root)).rejects.toThrow(/README\.md/)
})

it.each([
  brief.replace('# 01', '# 02'),
  brief.replace('**Goal**', 'Purpose'),
  brief.replace('2. Read', '3. Read'),
  brief.replace('## Exit checks', '## Checks'),
  brief.replace('[X]', '[?]'),
  brief.padEnd(70 * 1024),
])('fails on malformed or oversized briefs (case %#)', async (detail) => {
  const { root } = await fixture(index, detail)
  await expect(readPlans(root)).rejects.toThrow(/01-shell\.md/)
})

it('blocks a roadmap folder redirected through a junction or symlink', async () => {
  const { root, folder } = await fixture()
  const outside = join(root, 'other')
  await rename(folder, outside)
  await symlink(outside, folder, 'junction')
  await expect(readPlans(root)).rejects.toThrow(PlanError)
})

it('rejects hard-linked phases and reports missing files without leaking absolute paths', async () => {
  const { root, file } = await fixture()
  const alias = join(root, 'other.md')
  await link(file, alias)
  await expect(readPlans(root)).rejects.toThrow(PlanError)
  await rm(file)
  await expect(readPlans(root)).rejects.toMatchObject({
    message: expect.stringMatching(/^Check docs\/roadmap\/01-shell\.md\./),
  })
})

it('inserts a fractional milestone without renumbering the following phase', async () => {
  const table = index + '\n| [01.5 · Bridge](01.5-bridge.md) | Link | 01 | Planned | `phase-one-five` |' +
    '\n| [02 · Stage](02-stage.md) | Test | 01.5 | Planned | `phase-two` |'
  const {root,folder} = await fixture(table)
  await writeFile(join(folder,'01.5-bridge.md'),brief.replace('# 01 ', '# 01.5 '))
  await writeFile(join(folder,'02-stage.md'),brief.replace('# 01 ', '# 02 '))
  expect((await readPlans(root)).map(p => p.number)).toEqual(['01','01.5','02'])
})

it.each(['', 'Inherit', '`phase-one`'])('resolves a shared branch cell %s', async cell => {
  const table = index + '\n| [01.1 · Child](01.1-child.md) | Try | 01 | Planned | ' + cell + ' |'
  const { root, folder } = await fixture(table)
  await writeFile(join(folder,'01.1-child.md'),brief.replace('# 01 ', '# 01.1 '))
  expect((await readPlans(root))[1]?.branch).toBe('phase-one')
})

it.each(['bogus', '`phase-x/hidden`', '`phase-one`'])('rejects invalid or unrelated overrides %s', async cell => {
  const table = index + '\n| [02 · Other](02-other.md) | Try | 01 | Planned | `phase-two` |' +
    '\n| [02.1 · Child](02.1-child.md) | Try | 02 | Planned | ' + cell + ' |'
  const { root } = await fixture(table)
  await expect(readPlans(root)).rejects.toThrow(/README\.md/)
})
