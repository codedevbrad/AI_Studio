import type { DatabaseSync } from 'node:sqlite'
import { signalTTL } from '../../shared/activity-state.ts'
import { defaults, themeBases, type IntegrationStatus, type StudioPreferences } from '../../shared/integration.ts'
import type { ProjectView } from '../../shared/projects'
import { fields, requireStudio } from './input.ts'

export const preferencesKey = 'studio:preferences:v1'

export function preferences(input: unknown, stored = false): StudioPreferences {
  fields(input, Object.keys(defaults))
  // Libraries saved before the worker panel have no workers key.
  const workers = stored && !Object.hasOwn(input, 'workers') ? defaults.workers : input.workers
  requireStudio(typeof workers === 'boolean')
  const base = stored && !Object.hasOwn(input, 'base') ? defaults.base : input.base
  const accent = stored && !Object.hasOwn(input, 'accent') ? defaults.accent : input.accent
  const palette = themeBases.find(name => name === base)
  requireStudio(palette && typeof accent === 'string' && /^#[0-9a-f]{6}$/i.test(accent))
  const { feed, checklist, motion, width, height, expandWork, operationsFilter } = input
  requireStudio(typeof feed === 'boolean' && typeof checklist === 'boolean' &&
    typeof motion === 'boolean' && typeof expandWork === 'boolean')
  requireStudio(typeof width === 'number' && Number.isInteger(width) && width >= 28 && width <= 42)
  requireStudio(typeof height === 'number' && Number.isInteger(height) && height >= 23 && height <= 42)
  requireStudio(operationsFilter === 'all' || operationsFilter === 'attention' ||
    operationsFilter === 'closed' || operationsFilter === 'open')
  return { base: palette, accent, workers, feed, checklist, motion, width, height, expandWork, operationsFilter }
}

export function integrationStatus(
  db: DatabaseSync, game: ProjectView | null, schemaVersion: number, diagnose: boolean,
): IntegrationStatus {
  const checkedAt = new Date()
  const id = game?.id ?? null
  // One consistent snapshot. An operator action must never refresh a worker's report.
  const row = db.prepare(`SELECT count(*) AS open, count(*) FILTER (WHERE updated<=?) AS stale,
    count(*) FILTER (WHERE state IN ('Blocked','Interrupted')) AS blocked,
    count(stop_requested_at) AS pendingStops,
    (SELECT received_at FROM activity_events WHERE project_id=? AND event_id=(
      SELECT event_id FROM studio_events WHERE project_id=? AND command NOT IN ('request-stop','release')
      ORDER BY sequence DESC LIMIT 1)) AS lastReportAt
    FROM studio_sessions WHERE project_id=? AND ended IS NULL`)
    .get(new Date(checkedAt.getTime() - signalTTL).toISOString(), id, id, id)!
  const diagnostics: IntegrationStatus['diagnostics'] = []
  if (diagnose) {
    const integrity = db.prepare('PRAGMA quick_check(1)').get()?.quick_check === 'ok'
    diagnostics.push({
      label: 'SQLite integrity', ok: integrity,
      detail: integrity ? 'Quick check passed.' : 'Check the library and backup before continuing.',
    })
    const linked = !db.prepare('PRAGMA foreign_key_check').get()
    diagnostics.push({
      label: 'Record links', ok: linked,
      detail: linked ? 'No broken references.' : 'Broken library references found.',
    })
    if (game) {
      const ok = game.status === 'Planning' || game.status === 'Connected'
      diagnostics.push({
        label: 'Game workspace', ok,
        detail: ok ? (game.descriptor ? 'Unreal descriptor verified.' : 'Planning without an Unreal link.')
          : game.issues[0] ?? 'Review the selected game in Projects.',
      })
    }
  }
  return {
    projectId: id, projectName: game?.name ?? null, status: game?.status ?? 'None',
    checkedAt: checkedAt.toISOString(), schemaVersion, diagnostics,
    open: Number(row.open), stale: Number(row.stale), blocked: Number(row.blocked),
    pendingStops: Number(row.pendingStops), lastReportAt: row.lastReportAt as string | null,
  }
}
