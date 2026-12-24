import type { Profile, TeamMutation, TeamReply } from '../src/shared/team'
import { ProjectDatabase } from '../src/main/projects/database'
import { ProjectService } from '../src/main/projects/service'

export const profile: Profile = {
  name: 'Maya',
  role: 'Environment artist',
  specialisation: 'Landscapes',
  seniority: 'Senior',
  responsibilities: 'Review lighting',
  personality: 'Curious',
  colour: '#28aabb',
}

export function result(reply: TeamReply) {
  if (!reply.ok) throw new Error(reply.error)
  return reply.team
}

export function fixture(path = ':memory:') {
  const db = new ProjectDatabase(path)
  const cancel = async () => null
  const service = new ProjectService(
    db,
    {
      folder: cancel,
      descriptor: cancel,
      artwork: cancel,
      backup: cancel,
    },
    () => {},
  )
  async function createGame(name: string) {
    const reply = await service.request({ type: 'create', kind: 'plan', name, description: '' })
    if (!reply.ok || !reply.library.activeId) throw new Error('No game')
    return reply.library.activeId
  }
  function read() {
    return result(db.team(db.active()!, { type: 'read' }))
  }
  function tryWrite(action: TeamMutation) {
    return db.team(db.active()!, { ...action, revision: read().revision })
  }
  return {
    db,
    service,
    createGame,
    read,
    tryWrite,
    write: (action: TeamMutation) => result(tryWrite(action)),
  }
}
