import type { DatabaseSync } from 'node:sqlite'

// Keep only a request fingerprint and its bounded receipt. No prompts or credentials.
export const commandSchema = `
CREATE TABLE IF NOT EXISTS studio_receipts (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  fingerprint TEXT NOT NULL CHECK(length(fingerprint) = 64),
  receipt TEXT NOT NULL CHECK(json_valid(receipt) AND length(receipt) <= 4096),
  PRIMARY KEY(project_id,request_id)
) STRICT;`

export function checkCommandSchema(db: DatabaseSync) {
  const invalid = db.prepare(`SELECT 1 FROM studio_receipts
    WHERE length(fingerprint)<>64 OR NOT json_valid(receipt) OR length(receipt)>4096
      OR json_extract(receipt,'$.eventId') IS NOT request_id
      OR json_extract(receipt,'$.taskId') IS NOT task_id
      OR json_extract(receipt,'$.projectId') IS NOT project_id LIMIT 1`).get()
  if (invalid) throw Error('Invalid Studio receipt in the backup.')
}
