import { parentPhase, phaseParts } from '../../shared/phase-groups'
import { lstat, open, realpath } from 'node:fs/promises'
import { join } from 'node:path'
import type { PhasePlan } from '../../shared/roadmap'

export class PlanError extends Error {}

const maxBytes = 64 * 1024
const indexName = 'README.md'
const branchCell = /^`((?:phase-|feature\/)[a-z]+(?:-[a-z]+)*)`$/

async function readDocument(folder: string, file: string): Promise<string[]> {
  const path = join(folder, file)
  try {
    const info = await lstat(path)
    if (!info.isFile() || info.nlink !== 1 || (await realpath(path)) !== path) {
      throw new Error('Unexpected file location')
    }
    const handle = await open(path, 'r')
    try {
      const current = await handle.stat()
      if (current.dev !== info.dev || current.ino !== info.ino || current.size > maxBytes) {
        throw new Error('File changed or too large')
      }
      // Read at most one byte beyond the observed size, even if a writer appends more.
      const buffer = Buffer.alloc(current.size + 1)
      let total = 0
      while (total < buffer.length) {
        const { bytesRead } = await handle.read(buffer, total, buffer.length - total, total)
        if (!bytesRead) break
        total += bytesRead
      }
      if (total !== current.size) throw new Error('File changed while reading')
      const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, total))
      if (text.includes('\0')) throw new Error('Invalid Markdown')
      return text.split(/\r?\n/).map((line) => line.trim())
    } finally {
      await handle.close()
    }
  } catch (cause) {
    throw new PlanError('Check docs/roadmap/' + file + '. Expected a local UTF-8 file at most 64 KiB.', {
      cause,
    })
  }
}

function cells(line: string): string[] {
  return line.startsWith('|') && line.endsWith('|')
    ? line
        .slice(1, -1)
        .split('|')
        .map((value) => value.trim())
    : []
}

type Entry = Omit<PhasePlan, 'goal' | 'deliverables' | 'checks'>

function nextPhase(previous: string | undefined, next: string) {
  const prior = previous ? phaseParts(previous) : { phase: 0, child: 0 }
  const current = phaseParts(next)
  if (!prior || !current) return false
  if (current.child === 0) return current.phase === prior.phase + 1
  return current.phase === prior.phase && current.child > prior.child
}

function parseIndex(lines: string[]): Entry[] {
  const header = lines.findIndex(
    (line) => cells(line).join('|') === 'Phase|Outcome|Depends on|Status|Branch',
  )
  const separator = cells(lines[header + 1] ?? '')
  if (header < 0 || separator.length !== 5 || !separator.every((value) => /^:?-{3,}:?$/.test(value))) {
    throw new PlanError('Check the roadmap table header and Branch column in README.md.')
  }
  const entries: Entry[] = []
  const branches = new Set<string>()
  for (const [i, line] of lines.entries()) {
    if (i <= header + 1 || !line) continue
    if (/^#{1,2}\s/.test(line)) break
    const row = cells(line)
    const [phase, outcome, dependsOn, status, ref] = row
    const [, number, title, file] =
      /^\[([\d.]+)\s*·\s*(\S[^\]]*)\]\((\1-[a-z0-9-]+\.md)\)$/.exec(phase ?? '') ?? []
    if (
      row.length !== 5 ||
      !title ||
      !number ||
      !file ||
      file.length > 100 ||
      !nextPhase(entries.at(-1)?.number, number) ||
      !outcome ||
      !dependsOn ||
      (status !== 'Current' && status !== 'Complete' && status !== 'Planned')
    ) {
      throw new PlanError(
        'Check roadmap row ' + (i + 1) + ' in README.md for phase order, link or status.',
      )
    }
    const parent = parentPhase(entries, number)
    const branch = ref === '' || ref === 'Inherit' ? parent?.branch : branchCell.exec(ref ?? '')?.[1]
    if (!branch || branch.length > 64 || (branches.has(branch) && branch !== parent?.branch)) {
      throw new PlanError('Phase ' + number + ' needs its own branch or its parent’s branch in README.md.')
    }
    branches.add(branch)
    entries.push({ number, title: title.trim(), file, branch, outcome, dependsOn, status })
  }
  if (!entries.length) throw new PlanError('No phases found in the README.md roadmap table.')
  return entries
}

function section(lines: string[], heading: string, file: string): string[] {
  const start = lines.indexOf(heading)
  const content: string[] = []
  if (start !== -1 && start === lines.lastIndexOf(heading)) {
    for (const line of lines.slice(start + 1)) {
      if (/^#{1,2}\s/.test(line)) break
      if (line) content.push(line)
    }
  }
  if (!content.length)
    throw new PlanError('Expected one nonempty ' + heading + ' section in ' + file + '.')
  return content
}

function parseBrief(entry: Entry, lines: string[]): PhasePlan {
  const { file, number } = entry
  const goals = lines.filter((line) => line.startsWith('**Goal**'))
  const goal = /^\*\*Goal\*\*\s*[—–-]\s*(\S.*)$/.exec(goals[0] ?? '')?.[1]
  const heading = lines.find((line) => line.startsWith('# '))
  if (!heading?.startsWith('# ' + number + ' · ') || goals.length !== 1 || !goal) {
    throw new PlanError('Check the phase number and Goal in ' + file + '.')
  }
  const deliverables = section(lines, '## Deliverables', file).map((line, index) => {
    const item = /^(\d+)\.\s+(.+)$/.exec(line)
    if (!item?.[2] || Number(item[1]) !== index + 1)
      throw new PlanError('Check numbered deliverables in ' + file + '.')
    return item[2]
  })
  const checks = section(lines, '## Exit checks', file).map((line) => {
    const item = /^-\s+\[([xX ])\]\s+(.+)$/.exec(line)
    if (!item?.[2]) throw new PlanError('Invalid exit checkbox in ' + file + '.')
    return { done: item[1] !== ' ', text: item[2] }
  })
  return { ...entry, goal, deliverables, checks }
}

export async function readPlans(root: string): Promise<PhasePlan[]> {
  const base = await realpath(root).catch(() => null)
  if (!base) throw new PlanError('Could not open the AI Studio checkout.')
  const folder = join(base, 'docs', 'roadmap')
  for (const path of [join(base, 'docs'), folder]) {
    const info = await lstat(path).catch(() => null)
    if (!info?.isDirectory() || (await realpath(path).catch(() => null)) !== path) {
      throw new PlanError('Expected docs/roadmap inside the AI Studio checkout, without redirects.')
    }
  }
  const entries = parseIndex(await readDocument(folder, indexName))
  const plans: PhasePlan[] = []
  // Read one bounded file at a time in the verified index order.
  for (const entry of entries) plans.push(parseBrief(entry, await readDocument(folder, entry.file)))
  return plans
}
