import type { LiveConfirm, LiveDriver } from './live-types'
import type { ProviderController } from './provider'
import { LegacyService as ProjectService } from './service'
import { ProjectDatabase } from '../../src/main/projects/database'
import { gameFixture } from '../team-fixture'

export { profile, result } from '../team-fixture'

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
  return gameFixture(db, service)
}
