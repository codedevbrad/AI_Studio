import { parseDocument, stringify } from 'yaml'
import type { GamePhase, GamePhaseDraft } from '../../shared/game-roadmap'
import { requirePlan, RoadmapError, validId, validateDraft } from './validation'

function metadata(p: GamePhase) {
  return {
    id: p.id,
    number: p.number,
    title: p.title,
    status: p.status,
    branch: p.branch,
    depends_on: p.dependsOn,
    created: p.created,
    updated: p.updated,
    completed: p.completed,
    description: p.description,
  }
}

function sections(p: GamePhaseDraft) {
  return {
    Goal: p.goal,
    Deliverables: p.deliverables.map((item, i) => i + 1 + '. ' + item).join('\n'),
    'Exit checks': p.checks
      .map((item) => '- [' + (item.done ? 'x' : ' ') + '] ' + item.text)
      .join('\n'),
    Verification: p.verification,
  }
}

function heading(p: GamePhase) {
  return '# ' + p.number + ' · ' + p.title
}

export function renderPhase(phase: GamePhase) {
  return (
    '---\n' +
    stringify(metadata(phase), { lineWidth: 0 }) +
    '---\n\n' +
    heading(phase) +
    '\n\n' +
    Object.entries(sections(phase))
      .map(([key, body]) => '## ' + key + '\n\n' + body)
      .join('\n\n') +
    '\n'
  )
}

function date(value: unknown) {
  if (value === null || value === undefined || value === '') return null
  requirePlan(
    typeof value === 'string' &&
      value.length <= 32 &&
      /^\d{4}-\d\d-\d\d/.test(value) &&
      Number.isFinite(Date.parse(value)),
    'Invalid date.',
  )
  return value
}

function parse(source: string, file: string) {
  const normalized = source.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
  const match = /^---\n([\s\S]*?)\n---\n/.exec(normalized)
  requirePlan(match?.[1] && match[1].length < 16384, 'Missing or oversized YAML header.')
  const doc = parseDocument(match[1], { prettyErrors: false, logLevel: 'silent' })
  requirePlan(!doc.errors.length && !doc.warnings.length, 'Invalid YAML header.')
  const values = doc.toJS({ maxAliasCount: 0 }) as Record<string, unknown>
  requirePlan(
    validId(values.id) && file === values.id + '.md',
    'File name and phase ID must match.',
  )
  const body = normalized.slice(match[0].length)
  // Edit only managed sections. User notes, headings and comments elsewhere remain intact.
  const chunks = body.split(/(?=^#{1,2} +)/m)
  function section(name: string) {
    const parts = chunks.filter((part) => part.split('\n', 1)[0]?.trim() === '## ' + name)
    requirePlan(parts.length === 1 && parts[0], 'Expected one “' + name + '” heading.')
    return parts[0].split('\n').slice(1).join('\n').trim()
  }
  const rows = (name: string) =>
    section(name)
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
  const fields = {
    number: String(values.number ?? ''),
    title: values.title,
    description: values.description ?? '',
    status: values.status,
    branch: values.branch ?? '',
    dependsOn: values.depends_on ?? [],
    goal: section('Goal'),
    verification: section('Verification'),
    deliverables: rows('Deliverables').map((line) => {
      const item = /^(?:\d+\.|[-*])\s+(.+)$/.exec(line)
      requirePlan(item?.[1], 'Invalid deliverable. Use one numbered or bulleted item per line.')
      return item[1]
    }),
    checks: rows('Exit checks').map((line) => {
      const item = /^[-*]\s+\[([ xX])\]\s+(.+)$/.exec(line)
      requirePlan(item?.[2], 'Invalid exit check. Use - [ ] or - [x].')
      return { done: item[1] !== ' ', text: item[2] }
    }),
  }
  validateDraft(fields)
  const phase: GamePhase = {
    ...fields,
    id: values.id,
    created: date(values.created),
    updated: date(values.updated),
    completed: date(values.completed),
  }
  function replace(next: GamePhase) {
    const before = metadata(phase)
    for (const [key, value] of Object.entries(metadata(next))) {
      if (JSON.stringify(before[key as keyof typeof before]) !== JSON.stringify(value))
        doc.set(key, value)
    }
    const old = sections(phase)
    const future = sections(next)
    const edited = chunks
      .map((part) => {
        const title = part.split('\n', 1)[0]?.trim()
        if (title === heading(phase)) return heading(next) + part.slice(title.length)
        for (const [key, value] of Object.entries(future)) {
          if (title === '## ' + key && old[key as keyof typeof old] !== value)
            return '## ' + key + '\n\n' + value + '\n\n'
        }
        return part
      })
      .join('')
    const result =
      (source.startsWith('\uFEFF') ? '\uFEFF' : '') +
      '---\n' +
      doc.toString({ lineWidth: 0 }) +
      '---\n' +
      edited
    return source.includes('\r\n') ? result.replaceAll('\n', '\r\n') : result
  }
  return { phase, replace }
}

export function parsePhase(source: string, file: string) {
  try {
    return parse(source, file)
  } catch (error) {
    throw new RoadmapError(
      file +
        ' — ' +
        (error instanceof RoadmapError ? error.message : 'Invalid Markdown or YAML metadata.'),
    )
  }
}
