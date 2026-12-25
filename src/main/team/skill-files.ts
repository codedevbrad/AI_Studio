import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import {
  access,
  lstat,
  mkdir,
  open,
  opendir,
  realpath,
  rename,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises'
import { basename, delimiter, dirname, isAbsolute, join, parse } from 'node:path'
import { parseDocument } from 'yaml'
import {
  effectiveSkills,
  skillBrief,
  type SkillDiff,
  type SkillDraft,
  type SkillPreview,
  type SkillSnapshot,
} from '../../shared/skills.ts'
import {
  SkillError,
  checkSkillPath,
  requireSkill,
  safeText,
  skillName,
  validateDraft,
  validateIdentity,
} from '../../shared/skill-validation.ts'
import type { TeamSnapshot } from '../../shared/team'

const sha = (text: string) => createHash('sha256').update(text).digest('hex')
const conflict = 'The game files changed. Review a new preview before exporting.'
const redirect = 'Use ordinary files and directories without links or redirects.'
const supportLimit = 64 * 1024
const documentLimit = 2 * 1024 * 1024

async function metadata(path: string) {
  try {
    return await lstat(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

function local(path: string) {
  return isAbsolute(path) && (process.platform !== 'win32' || /^[A-Z]:\\/i.test(path))
}

async function directory(path: string) {
  requireSkill(
    local(path) &&
      parse(path).root !== path &&
      (await metadata(path))?.isDirectory() &&
      (await realpath(path)) === path,
    redirect,
  )
}

// A link outside the package can hide behind a perfectly valid filename.
// Check the file identity on both sides of the bounded read.
async function readText(path: string, maximum: number) {
  const info = await metadata(path)
  requireSkill(
    info && info.isFile() && info.nlink === 1 && (await realpath(path)) === path,
    redirect,
  )
  requireSkill(info.size <= maximum, 'This package contains an oversized file.')
  const raw = Buffer.alloc(info.size)
  const file = await open(
    path,
    constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0),
  )
  try {
    const current = await file.stat()
    requireSkill(
      current.isFile() &&
        current.nlink === 1 &&
        info.dev === current.dev &&
        info.ino === current.ino &&
        info.size === current.size,
      conflict,
    )
    for (let offset = 0; offset < raw.length; ) {
      const { bytesRead } = await file.read(raw, offset, raw.length - offset, offset)
      requireSkill(bytesRead, conflict)
      offset += bytesRead
    }
  } finally {
    await file.close()
  }
  const end = await lstat(path)
  requireSkill(
    end.isFile() &&
      end.nlink === 1 &&
      info.dev === end.dev &&
      info.ino === end.ino &&
      info.mtimeMs === end.mtimeMs &&
      info.size === end.size &&
      (await realpath(path)) === path,
    conflict,
  )
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(raw)
  requireSkill(!text.includes('\0'), 'Only UTF-8 text files are supported.')
  return text
}

async function supportFiles(root: string) {
  const files: SkillDraft['files'] = []
  let total = 0
  for (const folder of ['references', 'scripts']) {
    const path = join(root, folder)
    if (!(await metadata(path))) continue
    await directory(path)
    for await (const entry of await opendir(path)) {
      requireSkill(
        files.length < 16 && entry.isFile(),
        'Use up to 16 ordinary files in references and scripts.',
      )
      const name = folder + '/' + entry.name
      checkSkillPath(name)
      const content = await readText(join(path, entry.name), supportLimit)
      total += Buffer.byteLength(content)
      requireSkill(total <= 192 * 1024, 'Keep supporting files within 192 KiB in total.')
      files.push({ path: name, content })
    }
  }
  return files.sort((a, b) => a.path.localeCompare(b.path))
}

export async function importSkill(path: string): Promise<SkillDraft> {
  try {
    requireSkill(basename(path) === 'SKILL.md', 'Choose a SKILL.md file.')
    const root = dirname(path)
    await directory(root)
    const markdown = (await readText(path, 160 * 1024))
      .replace(/^\uFEFF/, '')
      .replaceAll('\r\n', '\n')
    safeText(markdown, 160 * 1024)
    const header = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*\n/.exec(markdown)
    requireSkill(
      header && header[1] && header[1].length <= 8192,
      'Provide a short YAML header with name and description.',
    )
    const doc = parseDocument(header[1], { strict: true, uniqueKeys: true })
    requireSkill(!doc.errors.length && !doc.warnings.length, 'Check the skill YAML header.')
    const meta = doc.toJS({ maxAliasCount: 0, mapAsMap: true })
    requireSkill(
      meta instanceof Map &&
        [...meta.keys()].every((key) =>
          ['name', 'description', 'discipline', 'tools', 'metadata'].includes(key),
        ),
      'Unsupported skill metadata. Use name, description and optional discipline and tools.',
    )
    const draft = {
      name: meta.get('name'),
      description: meta.get('description'),
      discipline: meta.get('discipline') ?? 'General',
      tools: meta.get('tools') ?? [],
      instructions: markdown.slice(header[0].length),
      files: [] as SkillDraft['files'],
    }
    validateDraft(draft)
    draft.files = await supportFiles(root)
    validateDraft(draft)
    return draft
  } catch (error) {
    if (error instanceof SkillError) throw error
    throw new SkillError(
      'Could not import the package. Check its YAML, UTF-8 text and file permissions.',
    )
  }
}

async function toolAvailable(tool: string) {
  requireSkill(
    /^[a-z0-9][\w+-]{0,63}$/i.test(tool),
    'Use a command name without a path or arguments.',
  )
  const extensions = process.platform === 'win32' ? ['', '.exe', '.cmd', '.bat', '.com'] : ['']
  const folders = (process.env.PATH ?? '').split(delimiter)
  // Blender's Windows installer can leave the executable off PATH.
  if (process.platform === 'win32' && tool === 'blender' && process.env.ProgramFiles) {
    const base = join(process.env.ProgramFiles, 'Blender Foundation')
    try {
      for await (const entry of await opendir(base)) {
        if (entry.isDirectory() && /^Blender \d+\.\d+$/i.test(entry.name))
          folders.push(join(base, entry.name))
      }
    } catch {
      // No system installation. The regular PATH lookup still applies.
    }
  }
  for (const folder of folders) {
    if (!local(folder)) continue
    for (const extension of extensions) {
      const candidate = join(folder, tool + extension)
      try {
        if (!(await stat(candidate)).isFile()) continue
        await access(candidate, constants.X_OK)
        return true
      } catch {
        // A missing or inaccessible executable is not an available tool.
      }
    }
  }
  return false
}

// Only declarative instructions are exported. Never copy a user's complete
// profile, runtime options, environment or another employee's overrides.
function packageFiles(snapshot: SkillSnapshot, team: TeamSnapshot, employeeId: string) {
  const employee = team.employees.find((e) => e.id === employeeId && !e.archived)
  const member = team.members.find((m) => m.employeeId === employeeId)
  const identity = snapshot.identities.find((i) => i.employeeId === employeeId)
  requireSkill(employee && member && identity, 'Choose an active member of this game.')
  validateIdentity(identity)
  const outputs = new Map<string, string>()
  const tools = new Set<string>()
  let total = 0
  function add(path: string, text: string) {
    total += Buffer.byteLength(text)
    requireSkill(total <= documentLimit, 'The export exceeds 2 MiB. Review the selected skills.')
    requireSkill(!outputs.has(path), 'Two skills would write the same file.')
    outputs.set(path, text)
  }
  for (const { version } of effectiveSkills(snapshot, employeeId)) {
    requireSkill(version, 'A selected skill has no available version.')
    const { name, description, discipline, instructions, files } = version
    validateDraft({ name, description, discipline, instructions, files, tools: version.tools })
    const folder = '.agents/skills/' + name + '/'
    add(
      folder + 'SKILL.md',
      [
        '---',
        'name: ' + JSON.stringify(name),
        'description: ' + JSON.stringify(description),
        '---',
        instructions,
      ].join('\n'),
    )
    for (const file of files) add(folder + file.path, file.content)
    for (const tool of version.tools) tools.add(tool)
  }
  const instructions = skillBrief(snapshot, team, employeeId)
  safeText(instructions, documentLimit)
  add(
    '.codex/agents/' + identity.agentId + '.toml',
    [
      'name = ' + JSON.stringify(identity.agentId),
      'description = ' + JSON.stringify(employee.name + ' · ' + member.role),
      'developer_instructions = ' + JSON.stringify(instructions),
      '',
    ].join('\n'),
  )
  return { outputs, tools }
}

// Only approved package destinations can cross the native write boundary.
// Directory creation is deferred until every reviewed file passes preflight.
function checkTarget(path: string) {
  const agent = /^\.codex\/agents\/([a-z0-9-]+)\.toml$/.exec(path)
  const skill = /^\.agents\/skills\/([a-z0-9-]+)\/(.+)$/.exec(path)
  requireSkill(agent || skill, 'Invalid skill destination.')
  if (agent) {
    skillName(agent[1])
  } else if (skill) {
    skillName(skill[1]!)
    if (skill[2] !== 'SKILL.md') checkSkillPath(skill[2])
  }
}

async function target(root: string, path: string, create = false) {
  checkTarget(path)
  await directory(root)
  const parts = path.split('/')
  const file = parts.pop()!
  let folder = root
  for (const segment of parts) {
    folder = join(folder, segment)
    if (!(await metadata(folder))) {
      if (!create) return null
      await mkdir(folder)
    }
    await directory(folder)
  }
  return join(folder, file)
}

async function existing(root: string, path: string) {
  const file = await target(root, path)
  return file ? metadata(file) : null
}

async function compare(
  root: string,
  path: string,
  after: string,
  receipt?: string,
): Promise<SkillDiff> {
  const info = await existing(root, path)
  if (!info) return { path, before: null, after, conflict: receipt !== undefined }
  requireSkill(info.isFile() && info.nlink === 1, redirect)
  // Never return local file contents for a conflict, even inside the game.
  if (receipt && info.size <= documentLimit) {
    // A file replaced with binary data is still a conflict. Do not return its bytes.
    const before = await readText(join(root, path), documentLimit).catch(() => null)
    if (before !== null && sha(before) === receipt) return { path, before, after, conflict: false }
  }
  return { path, before: null, after, conflict: true }
}

function previewToken(root: string, diffs: SkillDiff[], missing: string[]) {
  return sha(JSON.stringify([root, diffs, missing]))
}

export async function previewSkill(
  root: string,
  snapshot: SkillSnapshot,
  team: TeamSnapshot,
  employeeId: string,
  receipts: Record<string, string>,
): Promise<SkillPreview> {
  try {
    const { outputs, tools } = packageFiles(snapshot, team, employeeId)
    const diffs: SkillDiff[] = []
    const missing: string[] = []
    for (const [path, after] of outputs) {
      diffs.push(await compare(root, path, after, receipts[path]))
    }
    for (const tool of tools) if (!(await toolAvailable(tool))) missing.push(tool)
    return { token: previewToken(root, diffs, missing), diffs, missing }
  } catch (error) {
    if (error instanceof SkillError) throw error
    throw new SkillError('Could not preview the export. Check access to the game folder.')
  }
}

async function recheck(root: string, diff: SkillDiff) {
  const info = await existing(root, diff.path)
  if (diff.before === null) requireSkill(!info, conflict)
  else
    requireSkill(
      info && (await readText(join(root, diff.path), documentLimit)) === diff.before,
      conflict,
    )
}

async function writeOne(root: string, diff: SkillDiff) {
  const path = await target(root, diff.path, true)
  requireSkill(path, redirect)
  const options = { flag: 'wx', flush: true } as const
  if (diff.before === null) {
    await writeFile(path, diff.after, options)
    return
  }
  const tmp = join(dirname(path), '.studio-' + randomUUID() + '.tmp')
  await writeFile(tmp, diff.after, options)
  try {
    requireSkill((await readText(tmp, documentLimit)) === diff.after, conflict)
    await recheck(root, diff)
    await rename(tmp, path)
  } catch (error) {
    if ((await realpath(dirname(tmp)).catch(() => null)) === dirname(tmp))
      await unlink(tmp).catch(() => {})
    throw error
  }
}

// The service regenerates the approved preview in main. Recheck the entire
// batch before the first write and each replacement immediately before rename.
export async function writeSkill(
  root: string,
  preview: SkillPreview,
): Promise<Record<string, string>> {
  try {
    const { token, diffs, missing } = preview
    requireSkill(
      token === previewToken(root, diffs, missing) && !diffs.some((d) => d.conflict),
      conflict,
    )
    for (const diff of diffs) await recheck(root, diff)
    const receipts: Record<string, string> = {}
    for (const diff of diffs) {
      if (diff.before !== diff.after) await writeOne(root, diff)
      receipts[diff.path] = sha(diff.after)
    }
    return receipts
  } catch (error) {
    if (error instanceof SkillError) throw error
    throw new SkillError(
      'Export stopped. Review the game files and permissions before trying again.',
    )
  }
}
