import type { ProjectDatabase } from '../../src/main/projects/database'
import { prepareHandoff as handoff } from '../../src/main/orchestration/brief'
import { providerMode } from './provider'

export function prepareHandoff(
  db: ProjectDatabase,
  game: string,
  action: unknown,
  copy: (text: string) => void,
  context?: ReturnType<ProjectDatabase['briefContext']>,
) {
  return handoff(db, game, action, copy, context, providerMode(db))
}
