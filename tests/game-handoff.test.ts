import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { exportHandoff, verifyCommit } from '../src/main/game-build/handoff'
import { git } from '../src/main/repositories/runner'
import type { BuildSnapshot } from '../src/shared/game-build'
import type { Project } from '../src/shared/projects'

async function game() {
  const parent = await realpath(await mkdtemp(join(tmpdir(), 'studio-handoff-')))
  onTestFinished(() => rm(parent, { recursive: true, force: true, maxRetries: 3 }))
  const root = join(parent, 'Game')
  const other = join(parent, 'Other')
  await mkdir(root)
  await mkdir(other)
  const descriptor = join(root, 'Cloud.uproject')
  await writeFile(descriptor, '{"FileVersion":3}')
  const project: Project = {
    id: 'private-project-id',
    name: 'Cloud',
    kind: 'import',
    root,
    descriptor,
    paths: { documentation: other },
    description: 'Climb the ridge.',
    archived: false,
    artwork: null,
    engine: null,
    gitIssue: null,
    createdAt: '',
    updatedAt: '',
    lastOpenedAt: null,
  }
  return { project, root, other }
}

function sample(project: Project): BuildSnapshot {
  const feature = {
    id: 'private-card-id',
    milestoneId: 'private-milestone-id',
    foundation: null,
    title: 'Traversal',
    description: 'Reach the peak.',
    kind: 'Major feature',
    status: 'In review',
    category: 'Gameplay',
  } as const
  return {
    projectId: project.id,
    version: 8,
    milestones: [
      {
        id: feature.milestoneId,
        title: 'First playable',
        description: 'Find the trail.',
        foundation: false,
      },
    ],
    features: [feature, { ...feature, id: 'second', title: 'Compass', milestoneId: null }],
    revisions: [
      {
        title: 'Tune jump height',
        kind: 'Fix',
        independent: false,
        createdAt: '2026-01-01T00:00:00.000Z',
        number: 1,
        featureId: feature.id,
        featureTitle: 'Early movement',
        milestoneTitle: 'Prototype',
        employeeId: 'private-staff-id',
        employeeName: 'Maya',
        reason: 'Avoid missed ledges.',
        verification: 'Checked ten jumps.',
        paths: ['Source/Old.cpp'],
        commit: 'a'.repeat(40),
      },
    ],
    links: [{ featureId: feature.id, path: 'Source/Player_Run.cpp' }],
  }
}

it('only accepts full hashes in the same ten local commits shown by Source Control', async () => {
  const { project, root, other } = await game()
  const commit = (folder: string, subject: string) =>
    git(folder, [
      '-c',
      'user.name=Test',
      '-c',
      'user.email=local@example.invalid',
      'commit',
      '--allow-empty',
      '-m',
      subject,
    ])
  await git(root, ['init', '-b', 'local'])
  await git(other, ['init', '-b', 'local'])
  await commit(other, 'Unrelated')
  for (let i = 0; i < 11; i++) await commit(root, 'Work ' + i)
  const ids = (await git(root, ['log', '-11', '--format=%H'])).split(/\r?\n/)
  expect(ids).toHaveLength(11)
  expect(await verifyCommit(project, ids[0]!)).toBe(true)
  expect(await verifyCommit(project, ids[9]!)).toBe(true)
  for (const id of [
    ids[10]!,
    ids[0]!.slice(0, 8),
    'HEAD',
    '--all',
    await git(other, ['rev-parse', 'HEAD']),
  ])
    expect(await verifyCommit(project, id)).toBe(false)
  expect(await verifyCommit({ ...project, archived: true }, ids[0]!)).toBe(false)
  expect(await git(root, ['rev-parse', 'HEAD'])).toBe(ids[0])
}, 30000)

it('exports the selected game as readable Markdown and preserves every earlier handoff', async () => {
  const { project, root, other } = await game()
  const snapshot = sample(project)
  snapshot.milestones[0]!.templateKey = 'prototype'
  snapshot.milestones.push({
    id: 'release',
    title: 'Release',
    foundation: false,
    description: '',
    approvedAt: '2026-05-10T12:00:00.000Z',
  })
  snapshot.features.push({
    ...snapshot.features[0]!,
    id: 'launch',
    milestoneId: 'release',
    title: 'Launch',
    status: 'Done',
  })
  const path = await exportHandoff(project, snapshot)
  expect(path).toMatch(/^Documentation\/Game-Build-[\w.-]+\.md$/)
  const text = await readFile(join(root, path), 'utf8')
  for (const item of [
    'Cloud',
    'Climb the ridge.',
    'First playable',
    'Find the trail.',
    '**Completion criteria** · A player can complete the loop',
    '**Approval** · Pending',
    '**Approval** · Approved 2026-05-10T12:00:00.000Z',
    'Traversal',
    'Reach the peak.',
    'Gameplay',
    'In review',
    'Independent features',
    'Compass',
    'Tune jump height',
    'Early movement',
    'Prototype',
    'Maya',
    'Avoid missed ledges.',
    'Checked ten jumps.',
    'Source/Player_Run.cpp',
    'Source/Old.cpp',
    'a'.repeat(40),
  ])
    expect(text).toContain(item)
  expect(text).not.toContain(root)
  expect(text).not.toContain('private-')
  await writeFile(join(root, path), 'External changes')
  const next = await exportHandoff(project, snapshot)
  expect(next).not.toBe(path)
  expect(await readFile(join(root, path), 'utf8')).toBe('External changes')
  expect(await readdir(other)).toEqual([])
  expect(await readdir(join(root, 'Documentation'))).toHaveLength(2)
})

it('keeps markup and links inert and rejects unrelated games and escaping file references', async () => {
  const { project, root, other } = await game()
  const data = sample(project)
  await expect(exportHandoff({ ...project, id: 'different' }, data)).rejects.toThrow()
  await expect(exportHandoff({ ...project, kind: 'plan', root: null }, data)).rejects.toThrow()
  await expect(exportHandoff({ ...project, archived: true }, data)).rejects.toThrow()
  for (const path of [
    '../Other/secret',
    'C:/secret',
    '/secret',
    'Source/../other',
    '.git/config',
  ]) {
    const build = { ...data, links: [{ featureId: data.features[0]!.id, path }] }
    await expect(exportHandoff(project, build)).rejects.toThrow()
  }
  expect(await readdir(root)).toEqual(['Cloud.uproject'])
  data.features[0]!.description =
    'Look\n# Forged heading\n<script>alert(1)</script> ![x](https://example.invalid)'
  data.revisions[0]!.verification = '[open](javascript:alert(1)) \x60\x60\x60'
  const path = await exportHandoff(project, data)
  const text = await readFile(join(root, path), 'utf8')
  expect(text).not.toMatch(/<script>|!\[x\]\(|\n# Forged|\[open\]\(|\x60\x60\x60|https:\/\//)
  expect(await readdir(other)).toEqual([])
})

it('rejects redirected project roots and Documentation folders without touching their targets', async () => {
  const { project, root, other } = await game()
  const link = join(root, 'Documentation')
  await symlink(other, link, process.platform === 'win32' ? 'junction' : 'dir')
  const data = sample(project)
  await expect(exportHandoff(project, data)).rejects.toThrow()
  await expect(exportHandoff({ ...project, root: link }, data)).rejects.toThrow()
  expect(await readdir(other)).toEqual([])
})
