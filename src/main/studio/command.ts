import type { DatabaseSync } from 'node:sqlite'
import { readProject } from '../projects/database.ts'
import { fields, fingerprint, identifier, requireStudio } from './input.ts'
import { query } from './queries.ts'
import { updateWork, writes, type Action } from './work.ts'

export { StudioError } from './input.ts'
export const commands = ['project', 'tasks', 'context', 'employees', 'skills', 'session', ...writes]

export function studioCommand(db: DatabaseSync, name: string, body: unknown) {
  requireStudio(commands.includes(name), 'Unknown Studio command.')
  requireStudio(body && typeof body === 'object' && !Array.isArray(body))
  fields(body, Object.keys(body))
  const write = writes.includes(name)
  db.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN')
  try {
    const selected = db.prepare('SELECT project_id AS id FROM selection WHERE singleton=1').get()?.id
    requireStudio(typeof selected === 'string' && (name === 'project' || body.projectId === selected),
      'Select this game in AI Studio first.')
    const project = readProject(db, selected)
    requireStudio(!project.archived && (!project.setupStep || project.setupStep === 'done'), 'Choose an active game with setup complete.')
    const run = () => {
      if (!write) return query(db, project, name, body)
      const key = identifier(body.requestId)
      const digest = fingerprint([name, Object.keys(body).sort().map(k => [k,body[k]])])
      const prior = db.prepare('SELECT fingerprint, receipt FROM studio_receipts WHERE project_id=? AND request_id=?')
        .get(selected, key)
      if (prior) {
        requireStudio(digest === prior.fingerprint, 'This request ID belongs to another change.')
        return JSON.parse(String(prior.receipt)) as Record<string, unknown>
      }
      const result = updateWork(db, selected, name as Action, body)
      db.prepare('INSERT INTO studio_receipts(project_id,request_id,task_id,fingerprint,receipt) VALUES(?,?,?,?,?)')
        .run(selected, key, result.taskId, digest, JSON.stringify(result))
      return result
    }
    const result = run()
    requireStudio(Buffer.byteLength(JSON.stringify(result)) <= 1024 * 1024, 'Narrow the request.')
    db.exec('COMMIT')
    return result
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw error
  }
}
