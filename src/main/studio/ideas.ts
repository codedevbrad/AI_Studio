import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { Idea, IdeasReply, IdeasSnapshot, IdeaSourceReply } from '../../shared/ideas'
import { phaseParts } from '../../shared/phase-groups.ts'
import { safeText, SkillError } from '../../shared/skill-validation.ts'

const key = 'studio:ideas:v1'
const maxIdeas = 1000
const maxCategories = 100
const byteLimit = 4 * 1024 * 1024
const editable = ['title', 'summary', 'rationale', 'category', 'status', 'phase']
type Fields = Record<string, unknown>
type Deleted = { idea: Idea; index: number }

class IdeaError extends Error {}

function check(condition: unknown, message = 'Check the Dev idea fields.'): asserts condition {
  if (!condition) throw new IdeaError(message)
}

function record(value: unknown): asserts value is Fields {
  check(value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype)
}

function only(value: Fields, ...keys: string[]) {
  check(Object.keys(value).every(k => keys.includes(k)))
}

function uuid(value: unknown): asserts value is string {
  check(typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value))
}

function text(value: unknown, limit: number, required = true) {
  safeText(value, limit, required)
  if (required) check(!/[\r\n\t]/.test(value), 'Use one line for titles and categories.')
  check(!/(?:password|secret|token|api[_-]?key|authorization|credentials?)["']?\s*[:=]\s*\S/i.test(value),
    'Remove possible credentials before saving.')
  return value.trim()
}

function source(value: unknown): NonNullable<Idea['source']> {
  record(value)
  only(value, 'title', 'date', 'threadId')
  const { date, threadId } = value
  check(typeof date === 'string' && /^\d{4}-\d\d-\d\d$/.test(date) &&
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date)
  if (threadId !== undefined) uuid(threadId)
  return { title: text(value.title, 160), date, ...(threadId && { threadId }) }
}

function lane(value: unknown) {
  check(value === 'inbox' || value === 'next' || value === 'progress' || value === 'done')
  return value
}

function parseIdea(value: unknown, categories: string[]): Idea {
  record(value)
  only(value, ...editable, 'id', 'createdAt', 'source')
  const { id, category, phase, createdAt } = value
  uuid(id)
  check(typeof category === 'string' && categories.includes(category), 'Select an existing category.')
  check(phase === null || (typeof phase === 'string' && phaseParts(phase)))
  check(typeof createdAt === 'string' && createdAt.length === 24 && new Date(createdAt).toISOString() === createdAt)
  return {
    id, category, phase, createdAt,
    title: text(value.title, 160),
    summary: text(value.summary, 1000, false),
    rationale: text(value.rationale, 1000, false),
    source: value.source === null ? null : source(value.source),
    status: lane(value.status),
  }
}

const folded = (name: string) => name.normalize('NFC').toLowerCase()

export function readIdeas(db: DatabaseSync): IdeasSnapshot {
  const row = db.prepare(
    'SELECT CASE WHEN length(CAST(value AS BLOB)) <= ? THEN value END AS data FROM settings WHERE key=?',
  ).get(byteLimit, key)
  if (!row) return { revision: 0, ideas: [], categories: ['General'] }
  try {
    check(typeof row.data === 'string')
    const data: unknown = JSON.parse(row.data)
    record(data)
    only(data, 'revision', 'ideas', 'categories')
    const { revision } = data
    check(typeof revision === 'number' && Number.isSafeInteger(revision) && revision >= 0)
    check(Array.isArray(data.categories) && data.categories.length <= maxCategories)
    const categories = data.categories.map(name => text(name, 40))
    check(categories.includes('General') && new Set(categories.map(folded)).size === categories.length)
    check(Array.isArray(data.ideas) && data.ideas.length <= maxIdeas)
    const ideas = data.ideas.map(item => parseIdea(item, categories))
    check(new Set(ideas.map(item => item.id)).size === ideas.length)
    return { revision, categories, ideas }
  } catch {
    throw new IdeaError('Cannot read saved Dev ideas. Check the library backup before retrying.')
  }
}

// Desktop and CLI take the writer lock before reading so a capture cannot
// overwrite another capture or be lost under an older desktop snapshot.
function write<T>(db: DatabaseSync, apply: (state: IdeasSnapshot) => T) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const state = readIdeas(db)
    const result = apply(state)
    state.revision++
    check(Number.isSafeInteger(state.revision))
    check(state.ideas.length <= maxIdeas, 'The studio already has 1,000 ideas.')
    const json = JSON.stringify(state)
    check(Buffer.byteLength(json) <= byteLimit, 'Dev Ideas is full. Shorten or remove an idea first.')
    db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
      .run(key, json)
    db.exec('COMMIT')
    return { state, result }
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

function append(state: IdeasSnapshot, fields: Fields) {
  const idea = parseIdea({
    summary: '', rationale: '', status: 'inbox', phase: null, category: 'General', source: null,
    ...fields, id: randomUUID(), createdAt: new Date().toISOString(),
  }, state.categories)
  state.ideas.push(idea)
  return idea
}

export function captureIdea(db: DatabaseSync, input: unknown): Idea {
  record(input)
  only(input, 'title', 'summary', 'rationale', 'source')
  const reference = source(input.source)
  return write(db, state => append(state, { ...input, source: reference })).result
}

function update(state: IdeasSnapshot, command: Fields, deleted?: Deleted): Deleted | undefined {
  const { ideas, categories } = state
  const { type, revision, id, targetId, position } = command
  check(revision === state.revision, 'Dev Ideas changed. Refresh and try again.')
  const base = ['type', 'revision']
  if (type === 'category') {
    only(command, ...base, 'name')
    const name = text(command.name, 40)
    check(categories.length < maxCategories, 'The studio already has 100 categories.')
    check(!categories.some(item => folded(item) === folded(name)), 'That category already exists.')
    categories.push(name)
  } else if (type === 'add' || type === 'edit') {
    only(command, ...base, ...editable, ...(type === 'edit' ? ['id'] : []))
    const fields = Object.fromEntries(Object.entries(command).filter(([key]) => editable.includes(key)))
    if (type === 'add') append(state, fields)
    else {
      const existing = ideas.find(item => item.id === id)
      check(existing && Object.keys(fields).length)
      Object.assign(existing, parseIdea({ ...existing, ...fields }, categories))
    }
  } else if (type === 'undo') {
    only(command, ...base, 'id')
    check(deleted && deleted.idea.id === id && !ideas.some(item => item.id === id), 'Undo is no longer available.')
    ideas.splice(deleted.index, 0, deleted.idea)
    return undefined
  } else {
    const index = ideas.findIndex(item => item.id === id)
    check(index >= 0)
    const [idea] = ideas.splice(index, 1)
    check(idea)
    if (type === 'delete') {
      only(command, ...base, 'id')
      return { index, idea }
    }
    check(type === 'rank' && (position === 'before' || position === 'after'))
    only(command, ...base, 'id', 'position', 'targetId', 'status')
    const target = ideas.findIndex(item => item.id === targetId && item.category === idea.category)
    check(target >= 0, 'Rank ideas within the same category.')
    if ('status' in command) idea.status = lane(command.status)
    ideas.splice(target + Number(position === 'after'), 0, idea)
  }
  return deleted
}

export class IdeaStore {
  private readonly db: DatabaseSync
  // Only the last deletion can be undone. Deleted text never enters the saved snapshot.
  private deleted: Deleted | undefined

  constructor(db: DatabaseSync) {
    this.db = db
  }

  async request(input: unknown, plans: () => Promise<{ number: string }[]>): Promise<IdeasReply> {
    try {
      record(input)
      if (input.type === 'list') {
        only(input, 'type')
        return { ok: true, snapshot: readIdeas(this.db) }
      }
      if (input.phase != null) {
        check((input.type === 'add' || input.type === 'edit') && typeof input.phase === 'string' && phaseParts(input.phase))
        check((await plans()).some(plan => plan.number === input.phase), 'Choose a phase from the current roadmap.')
      }
      const { state, result } = write(this.db, snapshot => update(snapshot, input, this.deleted))
      this.deleted = result
      return { ok: true, snapshot: state }
    } catch (error) {
      return { ok: false, error: error instanceof IdeaError || error instanceof SkillError
        ? error.message : 'Cannot access Dev Ideas. Check the local library and try again.' }
    }
  }

  async openSource(id: unknown, open: (url: string) => Promise<void>): Promise<IdeaSourceReply> {
    try {
      uuid(id)
      const thread = readIdeas(this.db).ideas.find(idea => idea.id === id)?.source?.threadId
      check(thread)
      await open('codex://threads/' + thread)
      return { ok: true }
    } catch {
      return { ok: false, error: 'Could not open Codex. Find the chat by its title and date.' }
    }
  }
}
