import type { ProjectDatabase } from '../../src/main/projects/database'
import type { LiveAction, LivePreview, LiveReply } from '../../src/shared/live-review'
import { isModelId } from '../../src/shared/orchestration'
import type {
  LiveConfirm,
  LiveDriver,
  LiveEvent,
  LiveOutcome,
  LiveInput,
  StartIssue,
} from './live-types'
import { validResult } from '../../src/main/orchestration/live-store'
import type { ProviderController } from './provider'
import { requireRun } from '../../src/main/orchestration/ledger'
import { reviewedScope } from './rehearsal'
import { studioLimit } from './schedule'

const startMessages: Record<StartIssue, string> = {
  parameters: 'Codex reported invalid start parameters.',
  request: 'Codex reported an invalid start request.',
  method: 'Codex did not recognise the start method.',
  provider: 'Codex returned an error before acknowledging the turn.',
  protocol: 'Studio received an event before it could match the turn.',
  transport: 'The connection closed before Codex acknowledged the turn.',
}
const unavailable = 'Review the current brief and request a new preview.'
const idPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const remoteId = /^[a-zA-Z0-9_-]{1,128}$/
function parse(value: unknown): LiveAction {
  requireRun(
    value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype,
    'Invalid live request.',
  )
  const a = value as LiveAction
  const exact = (...props: string[]) =>
    Reflect.ownKeys(value).length === props.length &&
    props.every((key) => Object.hasOwn(value, key))
  if (a.type === 'read' && exact('type')) return a
  if (
    (a.type === 'stop' || a.type === 'resolve') &&
    exact('type', 'id') &&
    typeof a.id === 'string' &&
    idPattern.test(a.id)
  )
    return a
  if (
    (a.type === 'prepare' || a.type === 'start') &&
    exact('type', 'taskId', 'revision') &&
    typeof a.taskId === 'string' &&
    idPattern.test(a.taskId) &&
    typeof a.revision === 'string' &&
    /^[a-f0-9]{64}$/.test(a.revision)
  )
    return a
  requireRun(false, 'Invalid live request.')
}

type Session = {
  game: string
  id: string
  controller: AbortController
  done?: Promise<void>
  expired: boolean
}

export class LiveController {
  private closed = false
  private session: Session | undefined
  private preview: { fingerprint: string; until: number } | undefined
  constructor(
    private db: ProjectDatabase,
    private providers: ProviderController,
    private confirm: LiveConfirm | undefined,
    private notify: (game: string) => void,
    private run: LiveDriver,
  ) {
    db.live.interrupt()
  }
  private changed(game: string) {
    if (!this.closed && this.db.active() === game) this.notify(game)
  }
  private available(game: string, task: string, employee: string) {
    requireRun(!this.closed && this.db.active() === game, unavailable)
    requireRun(
      !this.session && !this.db.live.active(),
      'Resolve the active live review before starting another.',
    )
    const slots = this.db.runs.active()
    requireRun(
      slots.length < studioLimit && !slots.some((slot) => slot.employeeId === employee),
      'The employee or studio is busy.',
    )
    requireRun(
      this.db.getSetting('runs:pause:' + game) !== '1',
      'Resume dispatch for this game first.',
    )
    requireRun(
      !this.db.runs.openTask(game, task),
      'Finish or decline this task’s rehearsal before live review.',
    )
  }
  private async inspect(game: string, taskId: string, revision: string) {
    const reply = await this.providers.request(this.db, { type: 'read' })
    requireRun(
      reply.ok &&
        reply.state.mode === 'codex' &&
        !reply.state.checking &&
        reply.state.last?.status === 'ready' &&
        reply.state.last.auth === 'chatgpt',
      'In Settings, check the signed-in ChatGPT connection and select Codex.',
    )
    const check = reply.state.last
    const age = Date.now() - Date.parse(check.checkedAt)
    requireRun(age >= 0 && age <= 10 * 60000, 'Check the Codex connection again in Settings.')
    const scope = reviewedScope(this.db, game, {
      type: 'propose',
      taskId,
      inputs: [],
      outputs: [],
      revision,
    })
    const ctx = this.db.briefContext(game, taskId)
    requireRun(ctx, 'Refresh the task and assignment.')
    const prefs = ctx.runtime.preferences
    requireRun(
      prefs.provider === 'inherit' || prefs.provider === 'codex',
      'Choose Codex or inherit the studio provider for this employee.',
    )
    requireRun(
      !prefs.tools.length && prefs.scope === 'read-only',
      'Choose read-only access and remove tool requests for this text review.',
    )
    const owner = ctx.team.members.find((m) => m.employeeId === scope.employeeId)
    const reviewer = ctx.team.members.find((m) => m.employeeId === scope.reviewerId)
    requireRun(
      owner &&
        (!owner.status || owner.status === 'available') &&
        owner.otherAllocation < 100 &&
        owner.allocation + owner.otherAllocation <= 100,
      'Check employee availability and capacity.',
    )
    requireRun(
      reviewer && !['offline', 'blocked', 'error'].includes(reviewer.status ?? ''),
      'The reviewer is unavailable.',
    )
    const model = prefs.model || check.models[0]
    requireRun(
      isModelId(model) && check.models.includes(model),
      'Select a model returned by the current connection check.',
    )
    this.available(game, taskId, scope.employeeId)
    const preview = {
      model,
      minutes: Math.min(5, prefs.minutes),
      owner: scope.owner,
      reviewer: scope.reviewer,
      effort: prefs.effort,
    }
    const fingerprint = JSON.stringify([game, taskId, revision, check.checkedAt, preview])
    return { scope, preview, fingerprint, name: ctx.project.name }
  }
  async request(game: string, input: unknown): Promise<LiveReply> {
    const action = parse(input)
    requireRun(!this.closed && this.db.active() === game, unavailable)
    const store = this.db.live
    let preview: LivePreview | undefined
    if (action.type === 'prepare' || action.type === 'start') {
      const prior = this.preview
      this.preview = undefined
      const review = await this.inspect(game, action.taskId, action.revision)
      if (action.type === 'prepare') {
        preview = review.preview
        this.preview = { fingerprint: review.fingerprint, until: Date.now() + 120000 }
      } else {
        requireRun(
          prior && prior.fingerprint === review.fingerprint && Date.now() < prior.until,
          unavailable,
        )
        const { title, number } = review.scope
        requireRun(
          await this.confirm?.({
            ...review.preview,
            title,
            number,
            game: review.name,
            type: 'start',
          }),
          'No request sent. Prepare again to start a review.',
        )
        const checked = await this.inspect(game, action.taskId, action.revision)
        requireRun(
          prior.fingerprint === checked.fingerprint && Date.now() < prior.until,
          unavailable,
        )
        const { scope } = checked
        const id = this.db.runs.atomic(() => {
          this.available(game, scope.taskId, scope.employeeId)
          return store.begin(scope, checked.preview)
        })
        const session: Session = { game, id, controller: new AbortController(), expired: false }
        this.session = session
        session.done = this.execute(
          session,
          { brief: scope.brief, model: checked.preview.model, effort: checked.preview.effort },
          checked.preview.minutes,
        )
        this.changed(game)
      }
    } else if (action.type === 'stop') {
      const session = this.session
      requireRun(
        session && session.game === game && session.id === action.id,
        'No matching active review.',
      )
      this.stop(session)
    } else if (action.type === 'resolve') {
      const item = store.list(game).find((run) => run.id === action.id)
      requireRun(
        item && item.state === 'interrupted' && !this.session,
        'Only an interrupted review can be released.',
      )
      requireRun(
        await this.confirm?.({
          type: 'resolve',
          game: this.db.get(game).name,
          title: item.title,
          number: item.number,
          owner: item.owner,
          reviewer: item.reviewer,
          model: item.model,
          minutes: item.minutes,
          effort: item.effort,
        }),
        'Slot remains held.',
      )
      requireRun(
        !this.closed && this.db.active() === game && store.active()?.id === item.id,
        unavailable,
      )
      store.finish(
        item.id,
        'failed',
        'Operator confirmed the remote session ended. No verified delivery.',
      )
      this.changed(game)
    }
    const active = store.active()
    return {
      ok: true,
      projectId: game,
      runs: store.list(game),
      otherActive: !!active && active.projectId !== game,
      ...(preview && { preview }),
    }
  }
  private stop(session: Session) {
    if (session.controller.signal.aborted) return
    session.controller.abort()
    try {
      this.db.live.stop(session.id)
    } catch {
      // The abort already reached the driver. Never release the slot on a storage error.
      return
    }
    this.changed(session.game)
  }
  private async execute(session: Session, input: LiveInput, minutes: number) {
    const { game, id, controller } = session
    const store = this.db.live
    const timer = setTimeout(() => {
      session.expired = true
      this.stop(session)
    }, minutes * 60000)
    let started = false,
      progress = 0,
      last = 0
    const emit = (event: LiveEvent) => {
      if (this.session !== session) return
      if (event.type === 'thread') {
        requireRun(remoteId.test(event.threadId))
        store.thread(id, event.threadId)
      } else if (event.type === 'started') {
        requireRun(remoteId.test(event.turnId) && remoteId.test(event.threadId))
        store.started(id, event.threadId, event.turnId)
        started = true
      } else {
        if (!started || controller.signal.aborted) return
        progress++
        if (Date.now() - last < 400) return
        last = Date.now()
        store.progress(id, progress)
      }
      this.changed(game)
    }
    try {
      let outcome: LiveOutcome
      try {
        outcome = await this.run(input, emit, controller.signal)
      } catch {
        outcome = { status: 'unknown' }
      }
      if (progress) store.progress(id, progress)
      if (outcome.status === 'completed' && started) {
        if (!validResult(outcome.text))
          store.finish(id, 'failed', 'The reply was empty, too long or unsafe to display.')
        else
          store.finish(
            id,
            'completed',
            controller.signal.aborted
              ? 'Codex completed before cancellation was confirmed. Review the result.'
              : 'Codex returned a response. Independent review is required.',
            outcome.text,
          )
      } else if (outcome.status === 'cancelled') {
        store.finish(
          id,
          session.expired ? 'timed-out' : 'cancelled',
          started ? 'Provider confirmed interruption.' : 'Stopped before a turn was sent.',
        )
      } else if (outcome.status === 'failed') {
        store.finish(
          id,
          'failed',
          'Review failed. Check account, model and tool restrictions before preparing again.',
        )
      } else
        store.finish(
          id,
          'interrupted',
          [
            outcome.status === 'unknown' && outcome.startIssue
              ? startMessages[outcome.startIssue]
              : started
                ? 'Codex acknowledged the turn but its outcome is unknown.'
                : 'Studio could not verify a turn acknowledgement.',
            'Verify that the session ended before releasing the slot.',
          ].join(' '),
        )
    } catch {
      // A failed database write must never release a slot or retry the provider.
      try {
        store.interrupt()
      } catch {
        /* startup recovery retains unresolved rows */
      }
    } finally {
      clearTimeout(timer)
      if (this.session === session) this.session = undefined
      this.changed(game)
    }
  }
  selectionChanged() {
    this.preview = undefined
    if (this.session && this.session.game !== this.db.active()) this.stop(this.session)
  }
  disable() {
    this.preview = undefined
    if (this.session) this.stop(this.session)
  }
  async close() {
    this.closed = true
    this.disable()
    await this.session?.done
  }
}
