import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import {
  appendFile,
  cp,
  link,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { activityPath, openActivityLog } from '../src/main/activity/location'
import { createWorkspace } from '../src/main/projects/workspace'
import { maxActivityBytes, parseActivity } from '../src/shared/activity'

const id = '944d2461-11e6-46ab-9949-7370af43630d'
const progress = {
  type: 'work.progress',
  payload: { summary: 'Checked the café doors 🗝', progress: 40 },
}
let temp: string
let seed: string
let root: string
let log: string

beforeAll(async () => {
  temp = await mkdtemp(join(tmpdir(), 'studio-activity-cli-'))
  vi.stubEnv('HOME', temp)
  vi.stubEnv('XDG_CONFIG_HOME', join(temp, '.config'))
  await writeFile(join(temp, '.gitconfig'), '[user]\nname=Fixture\nemail=fixture@example.invalid\n')
  const game = await createWorkspace(temp, 'Quiet Coast', id)
  expect(game.gitIssue).toBeNull()
  seed = game.root
}, 15000)

beforeEach(async () => {
  root = join(await mkdtemp(join(temp, 'local-')), 'Quiet Coast')
  await cp(seed, root, { recursive: true })
  log = activityPath(root)
})

afterAll(async () => {
  vi.unstubAllEnvs()
  if (
    temp &&
    dirname(temp) === resolve(tmpdir()) &&
    basename(temp).startsWith('studio-activity-cli-')
  )
    await rm(temp, { recursive: true, force: true, maxRetries: 3 })
})

function run(args: string[], input: string | Buffer = '') {
  const result = spawnSync(process.execPath, [resolve('scripts/activity.mjs'), ...args], {
    input,
    encoding: 'utf8',
    timeout: 10000,
    windowsHide: true,
    env: {
      ...process.env,
      GIT_DIR: join(temp, 'wrong'),
      GIT_INDEX_FILE: join(temp, 'wrong-index'),
    },
  })
  if (result.error) throw result.error
  return result
}

function git(...args: string[]) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k)))
  return execFileSync('git', ['-C', root, '-c', 'core.hooksPath=/dev/null', ...args], {
    env: { ...env, GIT_ALLOW_PROTOCOL: '' },
    encoding: 'utf8',
    windowsHide: true,
  }).trim()
}

function report(fields: object = progress) {
  return run(['report', root, id], JSON.stringify(fields))
}

it('reads a scoped ID, then appends canonical, replayable reports outside the game history', async () => {
  const context = run(['context', root])
  expect(context.status, context.stderr).toBe(0)
  expect(JSON.parse(context.stdout)).toEqual({ projectId: id })
  expect(await openActivityLog(root, id)).toBeNull()
  expect(existsSync(dirname(log))).toBe(false)
  const initial = git('rev-parse', 'HEAD')
  const input = {
    ...progress,
    payload: {
      ...progress.payload,
      files: ['Source/Door.cpp'],
      previews: ['Assets/Door.png'],
      skills: [{ id: 'gameplay', version: 2 }],
    },
    employeeId: 'engineer',
    taskId: 'door',
    sessionId: 'planning',
    runId: 'first',
  }
  const first = report(input)
  expect(first.status, first.stderr).toBe(0)
  const receipt = JSON.parse(first.stdout)
  expect(Object.keys(receipt).sort()).toEqual(['eventId', 'timestamp'])
  expect(report({ ...input, ...receipt }).status).toBe(0)
  const expected = parseActivity(
    { ...receipt, ...input, schemaVersion: 1, projectId: id, source: 'codex' },
    id,
  )
  const handle = await openActivityLog(root, id)
  try {
    expect(await handle?.readFile('utf8')).toBe((JSON.stringify(expected) + '\n').repeat(2))
  } finally {
    await handle?.close()
  }
  expect(git('status', '--porcelain', '-uall')).toBe('')
  expect(git('ls-files', '--', '.ai-studio/local/')).toBe('')
  expect(git('rev-parse', 'HEAD')).toBe(initial)
}, 20000)

it('keeps an interrupted tail intact and starts the next valid report on a fresh line', async () => {
  await mkdir(dirname(log))
  const partial = Buffer.from('{"type":"interrupted')
  await writeFile(log, partial)
  const result = report({ type: 'test.passed', source: 'tool', payload: { summary: 'Unit tests' } })
  expect(result.status, result.stderr).toBe(0)
  const bytes = await readFile(log)
  expect(bytes.subarray(0, partial.length)).toEqual(partial)
  expect(bytes[partial.length]).toBe(10)
  expect(JSON.parse(bytes.subarray(partial.length + 1).toString())).toMatchObject({
    source: 'tool',
    type: 'test.passed',
    projectId: id,
  })
})

it('rejects malformed or privileged input, oversize bytes and mismatched attribution before creating files', () => {
  const secret = 'private-material'
  const bad = [
    '{"summary":"' + secret,
    Buffer.from([0xff, 0xfe]),
    JSON.stringify(progress) + ' '.repeat(maxActivityBytes),
    JSON.stringify({ ...progress, eventId: id }),
    JSON.stringify({ ...progress, timestamp: new Date().toISOString() }),
    JSON.stringify({ ...progress, projectId: 'different' }),
    JSON.stringify({ ...progress, source: 'filesystem', type: 'file.created' }),
    JSON.stringify({ ...progress, payload: { summary: secret, files: ['../escape'] } }),
    JSON.stringify({ ...progress, payload: { summary: 'password=' + secret } }),
  ]
  for (const input of bad) {
    const result = run(['report', root, id], input)
    expect(result.status).toBe(1)
    expect(result.stdout + result.stderr).not.toContain(secret)
  }
  expect(run(['report', root, 'other'], JSON.stringify(progress)).status).toBe(1)
  expect(run(['report', root, id, 'extra'], JSON.stringify(progress)).status).toBe(1)
  expect(existsSync(dirname(log))).toBe(false)
}, 20000)

it('refuses a redirected game, an invalid manifest and an unmanaged folder', async () => {
  const redirect = join(dirname(root), 'redirect')
  await symlink(root, redirect, 'junction')
  expect(run(['context', redirect]).status).toBe(1)
  expect(run(['context', dirname(root)]).status).toBe(1)
  expect(run(['context', '.']).status).toBe(1)
  await writeFile(
    join(root, '.ai-studio', 'project.json'),
    JSON.stringify({ schemaVersion: 2, id }),
  )
  expect(report().status).toBe(1)
  await expect(openActivityLog(root, id)).rejects.toThrow()
  expect(existsSync(log)).toBe(false)
})

it('rejects links from the local area and hard-linked files on both the read and write paths', async () => {
  const elsewhere = join(dirname(root), 'other')
  await mkdir(elsewhere)
  const existing = join(elsewhere, 'activity.jsonl')
  await writeFile(existing, 'unchanged')
  await symlink(elsewhere, dirname(log), 'junction')
  await expect(openActivityLog(root, id)).rejects.toThrow()
  expect(report().status).toBe(1)
  await rename(dirname(log), join(dirname(root), 'alias'))
  await mkdir(dirname(log))
  await link(existing, log)
  await expect(openActivityLog(root, id)).rejects.toThrow()
  expect(report().status).toBe(1)
  expect(await readFile(existing, 'utf8')).toBe('unchanged')
})

it('refuses an unignored or tracked log and a repository configured to load external settings', async () => {
  await writeFile(join(root, '.gitignore'), '')
  expect(report().status).toBe(1)
  expect(existsSync(log)).toBe(false)
  await appendFile(join(root, '.gitignore'), '/.ai-studio/local/\n')
  await mkdir(dirname(log))
  await writeFile(log, 'unchanged')
  git('add', '-f', '--', '.ai-studio/local/activity.jsonl')
  expect(report().status).toBe(1)
  expect(await readFile(log, 'utf8')).toBe('unchanged')
  git('restore', '--staged', '--', '.ai-studio/local/activity.jsonl')
  await appendFile(join(root, '.git', 'config'), '\n[include]\n path = suspicious\n')
  expect(report().status).toBe(1)
  expect(await readFile(log, 'utf8')).toBe('unchanged')
}, 15000)
