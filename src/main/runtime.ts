import { DatabaseSync } from 'node:sqlite'
import { version } from '../../package.json'
import type { RuntimeInfo } from '../shared/studio'

export function sqliteVersion(): string {
  const db = new DatabaseSync(':memory:')
  try {
    const row = db.prepare('SELECT sqlite_version() AS version').get()
    if (typeof row?.version !== 'string') throw new Error('SQLite diagnostics failed')
    return row.version
  } finally {
    db.close()
  }
}

export function getRuntime(): RuntimeInfo {
  return {
    app: version,
    electron: process.versions.electron,
    chromium: process.versions.chrome,
    node: process.versions.node,
    sqlite: sqliteVersion(),
  }
}
