import type { LiveReply } from '../../src/shared/live-review'
import type { LiveConfirm, LiveDriver } from './live-types'
import { LiveController } from './live-control'
import { operations } from './operations'
import { RunError } from '../../src/main/orchestration/ledger'
import type { RunReply } from '../../src/shared/runs'
import type { BriefReply } from '../../src/shared/execution-brief'
import { prepareHandoff } from './brief'
import type { RuntimeReply } from '../../src/shared/agent-runtime'
import { RuntimeError } from '../../src/main/orchestration/runtime'
import { ProviderController } from './provider'

import { ProjectService, type ProjectDialogs } from '../../src/main/projects/service'
import type { ProjectDatabase } from '../../src/main/projects/database'
import type { ActivityAlerts } from '../../src/main/activity/alerts'
import type { SignalsReply } from '../../src/shared/activity'

// Test support for creating authentic pre-retirement data. No executable provider.
export class LegacyService extends ProjectService {
  private readonly live: LiveController

  async provider(action: unknown) {
    const reply = await this.providers.request(this.db, action)
    if (reply.ok && reply.state.mode !== 'codex') this.live.disable()
    return reply
  }


  constructor(
    db: ProjectDatabase,
    dialogs: ProjectDialogs & { confirmLive?: LiveConfirm },
    notify: () => void,
    private readonly onActivity: (id: string) => void = () => {},
    alerts?: ActivityAlerts,
    private readonly providers = new ProviderController(),
    driver: LiveDriver = async () => ({ status: 'failed' }),
  ) {
    super(db, dialogs, notify, onActivity, alerts)
    db.runs.interruptSessions()
    this.live = new LiveController(db, providers, dialogs.confirmLive, onActivity, driver)
  }

  override async request(payload: unknown) {
    // Only this test service can run the legacy adapters. Protect their open
    // attempts here so historical records never lock a production project.
    if (
      payload && typeof payload === 'object' && 'type' in payload && 'id' in payload &&
      (payload.type === 'archive' || payload.type === 'remove') &&
      (this.db.live.active()?.projectId === payload.id ||
        this.db.runs.active().some(slot => slot.projectId === payload.id))
    ) {
      return { ok: false, error: 'Finish or reconcile active runs before archiving or removing this game.' } as const
    }
    const before = this.db.active()
    const result = await super.request(payload)
    if (before !== this.db.active()) this.live.selectionChanged()
    return result
  }

  override async activitySignals(id: unknown): Promise<SignalsReply> {
    try {
      return await this.withActive<SignalsReply>(id, async (game) => {
        const signals = this.db.activitySignals(game.id)
        if (!game.root || game.kind === 'plan') {
          const rehearsals = signals.filter(
            (signal) => signal.source === 'simulation' || signal.source === 'live',
          )
          if (!rehearsals.length) throw Error('No local game.')
          return { ok: true, signals: rehearsals }
        }
        return { ok: true, signals }
      })
    } catch {
      return {
        ok: false,
        error: 'Employee activity is unavailable. Check the selected game folder.',
      }
    }
  }

  override async liveReview(id: unknown, action: unknown): Promise<LiveReply> {
    try {
      return await this.selected(id, false, (game) => this.live.request(game.id, action))
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof RunError
            ? error.message
            : 'Check the selected game and refresh live reviews.',
      }
    }
  }

  override async runs(id: unknown, input: unknown): Promise<RunReply> {
    try {
      return await this.selected<RunReply>(id, false, async (game) => {
        const snapshot = await operations(this.db, game.id, input)
        if (
          input &&
          typeof input === 'object' &&
          'type' in input &&
          input.type !== 'read'
        )
          this.onActivity(game.id)
        return { ok: true, snapshot }
      })
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof RunError
            ? error.message
            : 'Check the selected game and refresh Operations.',
      }
    }
  }

  override async executionBrief(
    id: unknown,
    action: unknown,
    copy: (text: string) => void,
  ): Promise<BriefReply> {
    try {
      return await this.selected<BriefReply>(id, false, async (game) =>
        prepareHandoff(this.db, game.id, action, copy),
      )
    } catch {
      return {
        ok: false,
        error: 'Check the selected game and its current assignment, then refresh the brief.',
      }
    }
  }

  async employeeRuntime(id: unknown, action: unknown): Promise<RuntimeReply> {
    try {
      return await this.selected<RuntimeReply>(id, false, async (game) => ({
        ok: true,
        profile: this.db.employeeRuntime(game.id, action),
      }))
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof RuntimeError
            ? error.message
            : 'Open the selected game and check the employee.',
      }
    }
  }


  override async close() {
    this.providers.close()
    await this.live.close()
    await super.close()
  }
}
