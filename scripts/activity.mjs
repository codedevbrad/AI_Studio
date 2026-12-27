import { Buffer } from 'node:buffer'
import { randomUUID } from 'node:crypto'
import { lstat, realpath } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { TextDecoder } from 'node:util'
import {
  openActivityLog,
  openReportDestination,
  workspaceId,
} from '../src/main/activity/location.ts'
import { cli, git } from '../src/main/repositories/runner.ts'
import { maxActivityBytes, parseActivity } from '../src/shared/activity.ts'

const usage = [
  'npm run activity -- context "<absolute game folder>"',
  'npm run activity -- report "<absolute game folder>" <project-id>',
  'Pipe one UTF-8 JSON report into report. Use a short summary and game-relative paths.',
  '{"type":"work.progress","payload":{"summary":"Checked door collisions","progress":40}}',
  'For retries, supply the same eventId and timestamp together. See docs/activity.md.',
].join('\n')

class ReportError extends Error {}

async function readReport(projectId) {
  if (process.stdin.isTTY) throw new ReportError('Pipe a JSON report into this command.')
  const chunks = []
  let length = 0
  for await (const chunk of process.stdin) {
    length += chunk.length
    if (length > maxActivityBytes + 2) throw new ReportError('Keep reports under 16 KiB.')
    chunks.push(chunk)
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))
    const data = JSON.parse(text)
    if (
      !data ||
      typeof data !== 'object' ||
      Array.isArray(data) ||
      'schemaVersion' in data ||
      'projectId' in data ||
      'eventId' in data !== 'timestamp' in data ||
      Buffer.byteLength(text.replace(/\r?\n$/, '')) > maxActivityBytes
    )
      throw new Error()
    return parseActivity(
      {
        schemaVersion: 1,
        projectId,
        eventId: randomUUID(),
        timestamp: new Date().toISOString(),
        source: 'codex',
        ...data,
      },
      projectId,
    )
  } catch {
    throw new ReportError('Check the JSON report, fields, relative paths and 16 KiB limit.')
  }
}

async function inspect(path) {
  return lstat(path).catch((error) => {
    if (error.code === 'ENOENT') return null
    throw error
  })
}

// The local Git runner disables hooks, filters, monitoring, network access and
// optional writes. Check the managed repository before Git reads its config.
async function requireIgnored(root) {
  const dir = join(root, '.git')
  const config = join(dir, 'config')
  const file = '.ai-studio/local/activity.jsonl'
  try {
    if (!(await lstat(dir)).isDirectory() || relative(dir, await realpath(dir))) throw new Error()
    for (const path of ['commondir', 'config.worktree']) {
      if (await inspect(join(dir, path))) throw new Error()
    }
    const infoDir = await inspect(join(dir, 'info'))
    if (infoDir && !infoDir.isDirectory()) throw new Error()
    for (const path of ['HEAD', 'index', 'info/exclude']) {
      const item = await inspect(join(dir, path))
      if (item && (!item.isFile() || item.nlink !== 1)) throw new Error()
    }
    const info = await lstat(config)
    if (!info.isFile() || info.nlink !== 1 || info.size > 128 * 1024) throw new Error()
    const keys = await cli('git', [
      'config',
      '--file',
      config,
      '--no-includes',
      '--name-only',
      '--null',
      '--list',
    ])
    if (
      keys
        .split('\0')
        .some((key) => /^(?:include(?:if)?\.|core\.worktree$|extensions\.)/i.test(key))
    )
      throw new Error()
    const result = await git(root, [
      '--git-dir=' + dir,
      '--work-tree=' + root,
      '-c',
      'core.excludesFile=/dev/null',
      'check-ignore',
      '--',
      file,
    ])
    // check-ignore also fails when a previously ignored file has been force-added.
    if (result !== file) throw new Error()
  } catch {
    throw new ReportError(
      'Check the local game repository. The activity file must be ignored and untracked.',
    )
  }
}

async function report(root, projectId) {
  const event = await readReport(projectId)
  // Check redirects before even asking Git about the destination. Revalidate
  // the workspace and its log on the actual append handle below.
  const current = await openActivityLog(root, projectId)
  await current?.close()
  await requireIgnored(root)
  const file = await openReportDestination(root, projectId)
  try {
    const { size } = await file.stat()
    const last = Buffer.alloc(1)
    if (size && (await file.read(last, 0, 1, size - 1)).bytesRead !== 1) throw new Error()
    // Isolate an interrupted final line without rewriting earlier reports.
    const separator = size && last[0] !== 10 ? '\n' : ''
    const line = Buffer.from(separator + JSON.stringify(event) + '\n')
    if ((await file.write(line)).bytesWritten !== line.length) throw new Error()
    await file.sync()
  } finally {
    await file.close()
  }
  return { eventId: event.eventId, timestamp: event.timestamp }
}

try {
  // Keep executable lookup outside the game even when run from its folder.
  process.chdir(fileURLToPath(new URL('..', import.meta.url)))
  const args = process.argv.slice(2)
  const [command, root, projectId] = args
  if (!args.length || (command === '--help' && args.length === 1)) console.log(usage)
  else if (command === 'context' && args.length === 2)
    console.log(JSON.stringify({ projectId: await workspaceId(root) }))
  else if (command === 'report' && args.length === 3)
    console.log(JSON.stringify(await report(root, projectId)))
  else throw new ReportError(usage)
} catch (error) {
  // Never echo paths, Git output, input text or JSON parse errors.
  console.error(
    error instanceof ReportError
      ? error.message
      : 'Check the original managed game folder, its project ID and local activity file.',
  )
  process.exitCode = 1
}
