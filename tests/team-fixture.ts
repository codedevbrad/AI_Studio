import type { LiveConfirm, LiveDriver } from '../src/main/orchestration/live-types'
import type { ProviderController } from '../src/main/orchestration/provider'
import { randomUUID } from 'node:crypto'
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

export type ReviewFixture={confirm:LiveConfirm;driver:LiveDriver;controller:ProviderController;changed:(game:string)=>void}

export function fixture(path = ':memory:',live?:ReviewFixture) {
  const db = new ProjectDatabase(path)
  const cancel = async () => null
  const service = new ProjectService(
    db,
    {
      ...(live&&{confirmLive:live.confirm}),
      folder: cancel,
      descriptor: cancel,
      artwork: cancel,
      backup: cancel,
    },
    () => {},
    live?.changed,undefined,live?.controller,live?.driver,
  )
  // Empty pre-staffing games exercise manual recruitment and backwards compatibility.
  // New-project tests use service.request to exercise real automatic staffing.
  async function createGame(name: string) {
    const id = randomUUID()
    const now = new Date().toISOString()
    db.insert({
      id, name, description: '', kind: 'plan', root: null, artwork: null,
      descriptor: null, engine: null, paths: {}, archived: false, gitIssue: null,
      createdAt: now, updatedAt: now, lastOpenedAt: null,
    })
    db.select(id)
    return id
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
