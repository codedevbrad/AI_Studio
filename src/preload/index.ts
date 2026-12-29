import { ideaSourceChannel, ideasChannel } from '../shared/ideas'
import { liveReviewChannel } from '../shared/live-review'
import { integrationChannel } from '../shared/integration'
import { workChangedChannel, type WorkChange } from '../shared/work-change'
import { sessionControlChannel, workSessionsChannel } from '../shared/work-sessions'
import { runTimelineChannel } from '../shared/runs'
import { runsChannel } from '../shared/runs'
import { briefChannel } from '../shared/execution-brief'
import { activitySearchChannel } from '../shared/activity-search'
import { activitySignalsChannel, activityAlertsChannel, activityChannel, activityChangedChannel, activityReadChannel } from '../shared/activity'
import { filesChannel } from '../shared/game-files'
import { taskChannel } from '../shared/tasks'
import { buildChannel } from '../shared/game-build'
import { skillsChannel } from '../shared/skills'
import { teamChannel, workforceChannel } from '../shared/team'
import { loftChannel } from '../shared/loft'
import { roadmapChannel, roadmapLinkChannel } from '../shared/roadmap'
import {
  projectChannel,
  changedChannel,
  workspaceChannel,
  repositoryChannel,
} from '../shared/projects'
import { inspirationChannel } from '../shared/inspiration'
import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { runtimeChannel, type StudioBridge } from '../shared/studio'

const bridge: StudioBridge = {
  inspiration: (command) => {
    if ((command.type as string) === 'drop') throw new Error('Use the file drop target.')
    return ipcRenderer.invoke(inspirationChannel, command)
  },
  importReferences: (files, metadata) => ipcRenderer.invoke(inspirationChannel, {
    type: 'drop', metadata, paths: files.map(file => webUtils.getPathForFile(file)),
  }),
  ideas: (command) => ipcRenderer.invoke(ideasChannel, command),
  openIdeaSource: (id) => ipcRenderer.invoke(ideaSourceChannel, id),
  controlSession: (id, action) => ipcRenderer.invoke(sessionControlChannel, id, action),
  workSessions: (id, query) => ipcRenderer.invoke(workSessionsChannel, id, query),
  executionBrief: (id, action) => ipcRenderer.invoke(briefChannel, id, action),
  runs: (id, action) => ipcRenderer.invoke(runsChannel, id, action),
  runTimeline: (id) => ipcRenderer.invoke(runTimelineChannel, id),
  liveReview: (id, action) => ipcRenderer.invoke(liveReviewChannel, id, action),
  projects: (action) => ipcRenderer.invoke(projectChannel, action),
  onProjectsChanged: (listener) => {
    const update = () => listener()
    ipcRenderer.on(changedChannel, update)
    return () => {
      ipcRenderer.removeListener(changedChannel, update)
    }
  },
  workforce: () => ipcRenderer.invoke(workforceChannel),
  skills: (id, action) => ipcRenderer.invoke(skillsChannel, id, action),
  gameFiles: (id, action) => ipcRenderer.invoke(filesChannel, id, action),
  gameBuild: (id, action) => ipcRenderer.invoke(buildChannel, id, action),
  activity: (id, before) => ipcRenderer.invoke(activityChannel, id, before),
  activitySignals: (id) => ipcRenderer.invoke(activitySignalsChannel, id),
  activitySearch: (id, query) => ipcRenderer.invoke(activitySearchChannel, id, query),
  activityAlerts: (id, enabled) => ipcRenderer.invoke(activityAlertsChannel, id, enabled),
  activityRead: (id, through) => ipcRenderer.invoke(activityReadChannel, id, through),
  onWorkChanged: (listener) => {
    const update = (_: unknown, notice: WorkChange) => listener(notice)
    ipcRenderer.on(workChangedChannel, update)
    return () => { ipcRenderer.removeListener(workChangedChannel, update) }
  },
  onActivityChanged: (listener) => {
    const update = (_: unknown, id: string) => listener(id)
    ipcRenderer.on(activityChangedChannel, update)
    return () => {
      ipcRenderer.removeListener(activityChangedChannel, update)
    }
  },
  tasks: (id, action) => ipcRenderer.invoke(taskChannel, id, action),
  team: (id, action) => ipcRenderer.invoke(teamChannel, id, action),
  loft: (id, view) => ipcRenderer.invoke(loftChannel, id, view),
  workspace: (id, value) => ipcRenderer.invoke(workspaceChannel, id, value),
  repository: (id, action) => ipcRenderer.invoke(repositoryChannel, id, action),
  getRoadmap: () => ipcRenderer.invoke(roadmapChannel),
  openRoadmapLink: (target) => ipcRenderer.invoke(roadmapLinkChannel, target),
  getRuntime: () => ipcRenderer.invoke(runtimeChannel),
  integration: (action) => ipcRenderer.invoke(integrationChannel, action),
}

contextBridge.exposeInMainWorld('studio', bridge)
