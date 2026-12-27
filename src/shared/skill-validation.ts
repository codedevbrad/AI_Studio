import type { AgentIdentity, SkillDraft } from './skills'

export class SkillError extends Error {}

export function requireSkill(ok: unknown, message: string): asserts ok {
  if (!ok) throw new SkillError(message)
}

// Stop at the first separator. Otherwise each additional colon makes the
// matcher scan the remaining URL again when a long input contains no '@'.
const credentialUrl = /https?:\/\/[^/:\s]*:[^/\s]*@/i

export function safeText(value: unknown, limit: number, required = true): asserts value is string {
  requireSkill(
    typeof value === 'string' && value.length <= limit && (!required || value.trim()),
    'Check required fields and text lengths.',
  )
  requireSkill(!/[\p{Cc}]/u.test(value.replace(/[\r\n\t]/g, '')), 'Remove control characters.')
  requireSkill(
    !credentialUrl.test(value) &&
      !/(?:-----BEGIN [A-Z ]*PRIVATE KEY|\b(?:gh[pousr]_|github_pat_|sk-)[\w-]{12,}|\bAKIA[A-Z0-9]{16}|(?:password|secret|token|api[_-]?key)\s*[:=]\s*\S+|authorization:\s*bearer\s+\S+)/i.test(value),
    'Remove possible credentials before continuing.',
  )
}

export function skillName(name: unknown): asserts name is string {
  requireSkill(
    typeof name === 'string' &&
      /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(name) &&
      name.length <= 64 &&
      !/^(con|prn|aux|nul|com\d|lpt\d)$/.test(name),
    'Choose a short lowercase identifier starting with a letter. Use letters, digits and single hyphens.',
  )
}

function fields(value: unknown, keys: string[]): asserts value is Record<string, unknown> {
  requireSkill(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).length === keys.length &&
      keys.every((key) => Object.hasOwn(value, key)),
    'Unexpected configuration fields.',
  )
}

export function validateIdentity(value: unknown): asserts value is AgentIdentity {
  fields(value, ['employeeId', 'agentId', 'instructions', 'conventions'])
  skillName(value.agentId)
  safeText(value.employeeId, 100)
  safeText(value.instructions, 8000, false)
  safeText(value.conventions, 4000, false)
}

export function checkSkillPath(path: unknown): asserts path is string {
  requireSkill(
    typeof path === 'string' &&
      /^(references|scripts)\/[\w-][\w.-]{0,79}\.(md|txt|json|py|js|sh|ps1)$/.test(path) &&
      !/\/(con|prn|aux|nul|com\d|lpt\d)\./i.test(path),
    'Check supporting filenames.',
  )
}

export function validateDraft(value: unknown): asserts value is SkillDraft {
  fields(value, ['name', 'description', 'discipline', 'instructions', 'tools', 'files'])
  skillName(value.name)
  safeText(value.description, 1024)
  safeText(value.discipline, 80)
  safeText(value.instructions, 32000)
  requireSkill(
    Array.isArray(value.tools) &&
      value.tools.length <= 20 &&
      Object.keys(value.tools).length === value.tools.length &&
      value.tools.every(
        (tool) => typeof tool === 'string' && /^[a-zA-Z0-9][\w+-]{0,63}$/.test(tool),
      ),
    'List up to 20 tool names without paths or options.',
  )
  requireSkill(
    Array.isArray(value.files) && value.files.length <= 16,
    'Include up to 16 supporting files.',
  )
  const seen = new Set<string>()
  let size = 0
  for (const file of value.files) {
    fields(file, ['path', 'content'])
    const path = file.path
    checkSkillPath(path)
    requireSkill(!seen.has(path.toLowerCase()), 'Remove duplicate filenames.')
    seen.add(path.toLowerCase())
    safeText(file.content, 64000)
    const bytes = new TextEncoder().encode(file.content).byteLength
    requireSkill(bytes <= 65536, 'A supporting file exceeds 64 KiB.')
    size += bytes
  }
  requireSkill(size <= 192000, 'This package is too large.')
}
