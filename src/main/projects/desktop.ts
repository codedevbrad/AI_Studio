import { ideaSourceChannel, ideasChannel } from '../../shared/ideas'
import { readPlans } from '../roadmap/plans'
import { liveReviewChannel } from '../../shared/live-review'
import { integrationChannel } from '../../shared/integration'
import { workChangedChannel } from '../../shared/work-change'
import { monitorWork } from '../studio/work-monitor'
import { sessionControlChannel, workSessionsChannel } from '../../shared/work-sessions'
import { runTimelineChannel } from '../../shared/runs'
import { runsChannel } from '../../shared/runs'
import { briefChannel } from '../../shared/execution-brief'
import { ActivityAlerts } from '../activity/alerts'
import { activitySearchChannel } from '../../shared/activity-search'
import { activitySignalsChannel, activityAlertsChannel, activityChannel, activityChangedChannel, activityReadChannel } from '../../shared/activity'
import { filesChannel } from '../../shared/game-files'
import { taskChannel } from '../../shared/tasks'
import { buildChannel } from '../../shared/game-build'
import { skillsChannel } from '../../shared/skills'
import { repository } from '../repositories/service'
import { workspaceChannel, repositoryChannel } from '../../shared/projects'
import { teamChannel, workforceChannel } from '../../shared/team'
import { loftChannel } from '../../shared/loft'
import { join } from 'node:path'
import { app, clipboard, Notification, dialog, nativeImage, shell, type BrowserWindow } from 'electron'
import { changedChannel, projectChannel, type ProjectReply } from '../../shared/projects'
import { checkRequest } from '../policy'
import { ProjectDatabase } from './database'
import { readBounded } from './unreal'
import { ProjectService, type ProjectDialogs } from './service'

function nativeDialogs(window: BrowserWindow): ProjectDialogs {
  async function choose(title: string, extensions?: string[]) {
    const result = await dialog.showOpenDialog(window, {
      title,
      properties: extensions ? ['openFile'] : ['openDirectory', 'createDirectory'],
      filters: extensions ? [{ name: title, extensions }] : [],
    })
    return result.canceled ? null : (result.filePaths[0] ?? null)
  }
  return {
    folder: (title) => choose(title),
    async confirmTask(game, task, submission, review, note) {
      const result = await dialog.showMessageBox(window, {
        title: 'Technical approval',
        type: 'question',
        message: 'Complete task #' + task.number + ' “' + task.title + '” in ' + game + '?',
        detail: [
          review.review!.policy +
            ' review · ' +
            review.review!.ownerName +
            ' → ' +
            review.review!.reviewerName,
          ...(submission.review?.rehearsalRunId?['A local simulation is linked for context only. Verify the delivery independently.']:[]),
          'Evidence\n' + submission.reason,
          'Reviewer findings\n' + review.reason,
          'Your approval note\n' + note,
          'This closes the assignment. Unreal playtesting remains a separate decision.',
        ].join('\n\n'),
        buttons: ['Cancel', 'Approve task'],
        defaultId: 0,
        cancelId: 0,
      })
      return result.response === 1
    },
    async confirmMilestone(game, milestone, action, count, taskCount) {
      const approving = action === 'approve'
      const button = approving ? 'Approve milestone' : 'Reopen milestone'
      const { response } = await dialog.showMessageBox(window, {
        type: 'question',
        title: button,
        message: (approving ? 'Approve' : 'Reopen') + ' “' + milestone + '” for ' + game + '?',
        detail: approving
          ? count +
            (count === 1 ? ' card is' : ' cards are') +
            ' done. ' +
            (taskCount ? 'All required tasks are complete (' + taskCount + '). ' : '') +
            'Approval locks the milestone until you reopen it. Unreal playtesting is separate.'
          : 'This removes the current approval and allows edits. You can approve the milestone again after review.',
        buttons: ['Cancel', button],
        defaultId: 0,
        cancelId: 0,
      })
      return response === 1
    },
    async confirmGameHandoff(name, root) {
      const result = await dialog.showMessageBox(window, {
        type: 'question',
        title: 'Export Game Build',
        message: 'Write a new Markdown handoff for ' + name + '?',
        detail:
          'Includes milestone briefs, feature notes, employee credits, decisions, checks, file references and Git hashes. No existing file will change.\n\n' +
          join(root, 'Documentation'),
        buttons: ['Cancel', 'Write handoff'],
        defaultId: 0,
        cancelId: 0,
      })
      return result.response === 1
    },
    packageFile: () => choose('Import SKILL.md', ['md']),
    async confirmSkillFiles(game, root, files) {
      const { response } = await dialog.showMessageBox(window, {
        type: 'warning',
        buttons: ['Cancel', 'Write reviewed files'],
        defaultId: 0,
        cancelId: 0,
        title: 'Confirm Codex handoff',
        message: 'Write ' + files.length + ' reviewed files to ' + game + '?',
        detail: [
          root,
          ...files,
          '',
          'These instructions can affect future Codex sessions in this game.',
        ].join('\n'),
      })
      return response === 1
    },
    descriptor: () => choose('Select Unreal project', ['uproject']),
    async artwork() {
      const path = await choose('Select project cover', ['png', 'jpg', 'jpeg'])
      if (!path) return null
      const image = nativeImage.createFromBuffer(await readBounded(path, 5 * 1024 * 1024))
      if (image.isEmpty()) throw new Error('Choose a readable PNG or JPEG image.')
      const { width, height } = image.getSize()
      const scale = Math.min(1, 480 / width, 320 / height)
      const thumbnail = image.resize({
        width: Math.max(1, Math.round(width * scale)),
        height: Math.max(1, Math.round(height * scale)),
      })
      return 'data:image/jpeg;base64,' + thumbnail.toJPEG(82).toString('base64')
    },
    async backup() {
      const stamp = new Date().toISOString().replaceAll(':', '-').slice(0, 19)
      const target = await dialog.showSaveDialog(window, {
        title: 'Save a new studio database backup',
        defaultPath: join(app.getPath('documents'), 'AI-Studio-' + stamp + '.sqlite'),
        filters: [{ name: 'SQLite backup', extensions: ['sqlite'] }],
      })
      return target.canceled ? null : (target.filePath ?? null)
    },
  }
}

export function registerProjects(window: BrowserWindow, page: string) {
  const contents = window.webContents
  let service: ProjectService | undefined
  let library: ProjectDatabase | undefined
  const work = monitorWork(cursor => library?.workCursor(cursor), change => {
    if (contents.isDestroyed() || contents.getURL() !== page) return
    contents.send(workChangedChannel, change)
    if (change.activity) contents.send(activityChangedChannel, change.projectId)
  })
  window.on('focus', work.recover)
  window.on('restore', work.recover)
  contents.on('did-finish-load', work.recover)
  contents.once('destroyed', work.close)
  const changed = () => {
    if (!contents.isDestroyed() && contents.getURL() === page) contents.send(changedChannel)
  }
  contents.ipc.handle(
    projectChannel,
    (event, ...args: unknown[]): Promise<ProjectReply> | ProjectReply => {
      checkRequest(event.senderFrame, contents.mainFrame, page, args, 1)
      try {
        service ??= new ProjectService(
          library ??= new ProjectDatabase(join(app.getPath('userData'), 'studio.sqlite')),
          nativeDialogs(window),
          changed,
          work.check,
          Notification.isSupported() ? new ActivityAlerts(() => {
            new Notification({
              title: 'AI Studio',
              body: 'New activity needs your attention. Open Activity to review it.',
              silent: true,
            }).show()
          }) : undefined,
        )
      } catch {
        return {
          ok: false,
          error:
            'Cannot open studio.sqlite. Check permissions or recover from a backup before retrying.',
        }
      }
      return service.request(args[0])
    },
  )
  contents.ipc.handle(ideaSourceChannel, (event, ...args: unknown[]) => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args, 1)
    return library?.ideas.openSource(args[0], url => shell.openExternal(url)) ??
      { ok: false, error: 'The local library is unavailable.' }
  })
  contents.ipc.handle(ideasChannel, (event, ...args: unknown[]) => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args, 1)
    return library?.ideas.request(args[0], () => readPlans(join(__dirname, '../..'))) ??
      { ok: false, error: 'The local library is unavailable.' }
  })
  contents.ipc.handle(integrationChannel, (event, ...args: unknown[]) => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args, 1)
    return service?.integration(args[0]) ?? { ok: false, error: 'The local library is unavailable.' }
  })
  contents.ipc.handle(sessionControlChannel, (event, ...args: unknown[]) => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args, 2)
    return service?.controlSession(args[0], args[1]) ?? { ok: false, error: 'Open a game first.' }
  })
  contents.ipc.handle(workSessionsChannel, (event, ...args: unknown[]) => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args, 2)
    return service?.workSessions(args[0], args[1]) ?? { ok: false, error: 'Open a game first.' }
  })
  contents.ipc.handle(briefChannel, (event, ...args: unknown[]) => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args, 2)
    return service?.executionBrief(args[0], args[1], (text) => {
      if (contents.isDestroyed() || contents.getURL() !== page) throw new Error('Studio closed')
      clipboard.writeText(text)
    }) ?? { ok: false, error: 'Open the studio library first.' }
  })
  contents.ipc.handle(runsChannel, (event, ...args: unknown[]) => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args, 2)
    return service?.runs(args[0], args[1]) ?? { ok: false, error: 'Open the studio library first.' }
  })
  contents.ipc.handle(runTimelineChannel, (event, ...args: unknown[]) => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args, 1)
    return service?.runTimeline(args[0]) ?? { ok: false, error: 'Open the studio library first.' }
  })
  contents.ipc.handle(liveReviewChannel, (event, ...args: unknown[]) => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args, 2)
    return service?.liveReview(args[0],args[1]) ?? { ok: false, error: 'Open the studio library first.' }
  })
  contents.ipc.handle(workforceChannel, (event, ...args: unknown[]) => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args, 0)
    return service?.workforce() ?? null
  })
  contents.ipc.handle(skillsChannel, (event, ...args: unknown[]) => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args, 2)
    return service?.skills(args[0], args[1]) ?? { ok: false, error: 'Open a game first.' }
  })
  contents.ipc.handle(filesChannel, (event, ...args: unknown[]) => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args, 2)
    return service?.gameFiles(args[0], args[1]) ?? { ok: false, error: 'Open a game first.' }
  })
  contents.ipc.handle(buildChannel, (event, ...args: unknown[]) => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args, 2)
    return service?.gameBuild(args[0], args[1]) ?? { ok: false, error: 'Open a game first.' }
  })
  contents.ipc.handle(activitySignalsChannel, (event, ...args: unknown[]) => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args, 1)
    return service?.activitySignals(args[0]) ?? { ok: false, error: 'Open a game first.' }
  })
  contents.ipc.handle(activitySearchChannel, (event, ...args: unknown[]) => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args, 2)
    return service?.activitySearch(args[0], args[1]) ?? { ok: false, error: 'Open a game first.' }
  })
  contents.ipc.handle(activityAlertsChannel, (event, ...args: unknown[]) => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args, 2)
    return service?.activityAlerts(args[0], args[1]) ?? null
  })
  contents.ipc.handle(activityReadChannel, (event, ...args: unknown[]) => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args, 2)
    return service?.activityRead(args[0], args[1]) ?? null
  })
  contents.ipc.handle(activityChannel, (event, ...args: unknown[]) => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args, 2)
    return service?.activity(args[0], args[1]) ?? { ok: false, error: 'Open a game first.' }
  })
  contents.ipc.handle(taskChannel, (event, ...args: unknown[]) => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args, 2)
    return service?.tasks(args[0], args[1]) ?? { ok: false, error: 'Open a game first.' }
  })
  contents.ipc.handle(teamChannel, (event, ...args: unknown[]) => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args, 2)
    return service?.team(args[0], args[1]) ?? { ok: false, error: 'Open a game first.' }
  })
  contents.ipc.handle(loftChannel, (event, ...args: unknown[]) => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args, 2)
    return service?.loft(args[0], args[1]) ?? null
  })
  contents.ipc.handle(workspaceChannel, (event, ...args: unknown[]) => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args, 2)
    return service?.preferences(args[0], args[1]) ?? null
  })
  contents.ipc.handle(repositoryChannel, async (event, ...args: unknown[]) => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args, 2)
    const [id, action] = args
    try {
      if (
        id === '' &&
        action &&
        typeof action === 'object' &&
        'type' in action &&
        (action.type === 'account' || action.type === 'check')
      )
        return await repository(null, action)
      if (!service) throw new Error('Library unavailable')
      return await service.withActive(id, (p) => repository(p, action))
    } catch {
      return {
        ok: false,
        error: 'Open the selected game and verify its folder connection before retrying.',
      }
    }
  })
  // Finish any in-flight scaffold before Windows tears down the last window.
  window.once('close', (event) => {
    if (!service) return
    event.preventDefault()
    work.close()
    void service.close().finally(() => {
      if (!window.isDestroyed()) window.destroy()
    })
  })
}
