import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import {
  link,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  symlink,
  unlink,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { importSkill, previewSkill, writeSkill } from '../src/main/team/skill-files'
import type { SkillSnapshot, SkillVersion } from '../src/shared/skills'
import type { TeamSnapshot } from '../src/shared/team'
import { SkillError } from '../src/shared/skill-validation'
import { workforce } from '../src/shared/workforce'

let temporary: string
let root: string
let source: string
let file: string
const agent = '.codex/agents/maya-art.toml'
const skill = '.agents/skills/lighting/SKILL.md'
const script = '.agents/skills/lighting/scripts/inspect.js'

beforeEach(async () => {
  temporary = await realpath(await mkdtemp(join(tmpdir(), 'studio-skills-')))
  source = join(temporary, 'package')
  root = join(temporary, 'game')
  file = join(source, 'SKILL.md')
  await mkdir(root)
  await mkdir(source)
  vi.stubEnv('PATH', temporary)
})

afterEach(async () => {
  vi.unstubAllEnvs()
  await rm(temporary, { recursive: true, force: true })
})

function fixture() {
  const employee = { ...workforce[0]!.profile, id: 'maya', archived: false }
  const team: TeamSnapshot = {
    employees: [employee],
    members: [
      {
        id: 'member',
        employeeId: employee.id,
        role: 'Artist',
        managerId: null,
        departmentId: null,
        allocation: 40,
        otherAllocation: 0,
        status: null,
        desk: null,
      },
    ],
    departments: [],
    history: [],
    revision: 1,
    leadId: null,
  }
  const version: SkillVersion = {
    version: 1,
    at: '2026-01-01',
    name: 'lighting',
    discipline: 'Art',
    description: 'Lighting: "ambient"',
    instructions: 'Review the skylight.',
    tools: ['studio-inspect', 'studio-missing'],
    files: [
      { path: 'scripts/inspect.js', content: 'throw new Error("preview must never execute this")' },
    ],
  }
  const snapshot: SkillSnapshot = {
    revision: 1,
    skills: [
      { id: 'first', archived: false, versions: [version], studio: false, employees: ['maya'] },
      {
        id: 'other',
        archived: false,
        versions: [{ ...version, name: 'other-specialism' }],
        studio: false,
        employees: ['alex'],
      },
    ],
    identities: [
      {
        employeeId: 'maya',
        agentId: 'maya-art',
        instructions: 'Use "A" and \\\\.\n[permissions]',
        conventions: 'Follow local guidance.',
      },
    ],
    overrides: [
      { employeeId: 'maya', skillId: 'first', instructions: 'Hollow Keep lighting' },
      { employeeId: 'alex', skillId: 'first', instructions: 'Private Alex directions' },
    ],
  }
  const preview = (receipts: Record<string, string> = {}) =>
    previewSkill(root, snapshot, team, 'maya', receipts)
  return { snapshot, team, version, preview }
}

const markdown =
  '---\r\nname: lighting\r\ndescription: >-\r\n  Studio lighting\r\ntools: [node]\r\n---\r\nCheck lights.'

it('imports YAML and bounded reference and script text only, without executing it', async () => {
  await writeFile(file, '\uFEFF' + markdown)
  await writeFile(join(source, '.env'), 'unrelated')
  await mkdir(join(source, 'references'))
  await mkdir(join(source, 'scripts'))
  const code = 'throw new Error("never execute an imported script")'
  await writeFile(join(source, 'scripts', 'inspect.js'), code)
  await writeFile(join(source, 'references', 'notes.md'), 'Exposure')
  expect(await importSkill(file)).toEqual({
    name: 'lighting',
    description: 'Studio lighting',
    tools: ['node'],
    discipline: 'General',
    instructions: 'Check lights.',
    files: [
      { path: 'references/notes.md', content: 'Exposure' },
      { path: 'scripts/inspect.js', content: code },
    ],
  })
})

it.each([
  'missing front matter',
  '---\nname: known\nname: duplicate\ndescription: Bad\n---\nBody',
  '---\nname: ../escape\ndescription: Bad\n---\nBody',
  '---\nname: &id known\ndescription: *id\n---\nBody',
  '---\nname: known\ndescription: Bad\nallowed-tools: exec\n---\nBody',
  markdown + '\npassword = example-only',
  markdown + '\u0000',
  markdown + 'x'.repeat(32001),
])('rejects malformed, unsafe or unsupported packages %#', async (body) => {
  await writeFile(file, body)
  await expect(importSkill(file)).rejects.toBeInstanceOf(SkillError)
})

it('rejects invalid UTF-8, hard links, nested folders, excessive files and oversized content', async () => {
  await writeFile(file, Buffer.from([255]))
  await expect(importSkill(file)).rejects.toThrow(/UTF-8/)
  await writeFile(file, markdown)
  const folder = join(source, 'scripts')
  const tool = join(folder, 'inspect.js')
  await mkdir(folder)
  await link(file, tool)
  await expect(importSkill(file)).rejects.toThrow(/links/)
  await unlink(tool)
  await mkdir(tool)
  await expect(importSkill(file)).rejects.toThrow(/ordinary/)
  await rm(tool, { recursive: true })
  await writeFile(tool, 'é'.repeat(32769))
  await expect(importSkill(file)).rejects.toThrow(/oversized/)
  await unlink(tool)
  for (let i = 0; i < 17; i++) await writeFile(join(folder, i + '.txt'), 'file')
  await expect(importSkill(file)).rejects.toThrow(/16/)
})

it('reports missing commands without running a PATH match, previews without writes and scopes overrides to the agent', async () => {
  const { preview, version } = fixture()
  const program = process.platform === 'win32' ? 'studio-inspect.cmd' : 'studio-inspect'
  const command =
    process.platform === 'win32'
      ? '@echo off\r\necho executed > "' + join(temporary, 'ran') + '"'
      : '#!/bin/sh\ntouch "' + join(temporary, 'ran') + '"'
  await writeFile(join(temporary, program), command, { mode: 0o700 })
  const plan = await preview()
  expect(await preview()).toEqual(plan)
  expect(plan.diffs.map((d) => d.path)).toEqual([skill, script, agent])
  expect(plan.diffs.every((d) => !d.conflict && d.before === null)).toBe(true)
  expect(plan.missing).toEqual(['studio-missing'])
  expect(await readdir(root)).toEqual([])
  expect(JSON.stringify(plan)).not.toContain('Private Alex')
  const receipts = await writeSkill(root, plan)
  expect(await readdir(temporary)).not.toContain('ran')
  for (const diff of plan.diffs) {
    const content = await readFile(join(root, diff.path), 'utf8')
    expect(content).toBe(diff.after)
    expect(receipts[diff.path]).toEqual(createHash('sha256').update(content).digest('hex'))
  }
  const toml = await readFile(join(root, agent), 'utf8')
  const lines = toml.trim().split('\n')
  expect(lines).toHaveLength(3)
  expect(lines.slice(0, 2)).toEqual(['name = "maya-art"', 'description = "Amelia Carter · Artist"'])
  const instructions = JSON.parse(lines[2]!.split(' = ')[1]!)
  expect(instructions).toContain('Hollow Keep lighting')
  expect(instructions).toContain('\n[permissions]')
  const imported = await importSkill(join(root, skill))
  expect(imported.instructions).toBe(version.instructions)
  expect(imported.description).toBe(version.description)
  expect(imported.files).toEqual(version.files)
  expect((await preview(receipts)).diffs.every((d) => d.before === d.after && !d.conflict)).toBe(
    true,
  )
})

it('updates only reviewed files, protects unrelated files and refuses stale previews before writing', async () => {
  const { version, preview } = fixture()
  const first = await writeSkill(root, await preview())
  const original = await readFile(join(root, skill), 'utf8')
  await writeFile(join(root, 'README.md'), 'My game')
  version.instructions = 'New instructions'
  const second = await preview(first)
  expect(second.diffs[0]?.before).toBe(original)
  const receipts = await writeSkill(root, second)
  expect(await readFile(join(root, skill), 'utf8')).toContain('New instructions')
  expect(await readFile(join(root, 'README.md'), 'utf8')).toBe('My game')
  version.instructions = 'Do not apply this'
  const pending = await preview(receipts)
  await writeFile(join(root, agent), 'external editing in progress')
  await expect(writeSkill(root, pending)).rejects.toThrow(/changed/)
  expect(await readFile(join(root, skill), 'utf8')).toContain('New instructions')
  const blocked = await preview(receipts)
  expect(blocked.diffs.at(-1)).toMatchObject({ conflict: true, before: null })
  expect(JSON.stringify(blocked)).not.toContain('external editing')
  await expect(writeSkill(root, blocked)).rejects.toThrow(/changed/)
  await writeFile(join(root, agent), Buffer.from([255]))
  expect((await preview(receipts)).diffs.at(-1)).toMatchObject({ conflict: true, before: null })
  await unlink(join(root, agent))
  expect((await preview(receipts)).diffs.at(-1)?.conflict).toBe(true)
})

it('rejects stale, tampered or wrong-game approval and never exposes unrelated destination contents', async () => {
  const { preview } = fixture()
  const pending = await preview()
  await expect(writeSkill(source, pending)).rejects.toThrow(/changed/)
  pending.diffs[0]!.path = '../other'
  await expect(writeSkill(root, pending)).rejects.toThrow(/changed/)
  await mkdir(dirname(join(root, agent)), { recursive: true })
  await writeFile(join(root, agent), 'private contents')
  const blocked = await preview()
  expect(JSON.stringify(blocked)).not.toContain('private contents')
  expect(blocked.diffs.at(-1)?.conflict).toBe(true)
  await expect(writeSkill(root, blocked)).rejects.toThrow()
  expect(await readdir(root)).toEqual(['.codex'])
})

it('refuses redirects in imports, previews and approved writes', async () => {
  const { preview } = fixture()
  await writeFile(file, markdown)
  await symlink(root, join(source, 'scripts'), 'junction')
  await expect(importSkill(file)).rejects.toThrow(/redirects/)
  const approved = await preview()
  await symlink(source, join(root, '.codex'), 'junction')
  await expect(preview()).rejects.toThrow(/redirects/)
  await expect(writeSkill(root, approved)).rejects.toThrow(/redirects/)
  expect(await readdir(root)).toEqual(['.codex'])
  expect(await readdir(source)).not.toContain('agents')
})

it('validates member eligibility, filenames, agent identifiers and possible credentials before export', async () => {
  const { snapshot, team, preview, version } = fixture()
  team.employees[0]!.archived = true
  await expect(preview()).rejects.toThrow(/active member/)
  team.employees[0]!.archived = false
  snapshot.identities[0]!.agentId = '../other'
  await expect(preview()).rejects.toThrow(/identifier/)
  snapshot.identities[0]!.agentId = 'artist'
  version.files[0]!.path = 'scripts/../../readme.md'
  await expect(preview()).rejects.toThrow(/filename/)
  version.files = []
  snapshot.overrides[0]!.instructions = 'password = test-only'
  await expect(preview()).rejects.toThrow(/credentials/)
  expect(await readdir(root)).toEqual([])
})
