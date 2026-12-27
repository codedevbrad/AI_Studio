import { liveReviewChannel } from '../shared/live-review'
import { runTimelineChannel } from '../shared/runs'
import { runsChannel } from '../shared/runs'
import { briefChannel } from '../shared/execution-brief'
import { employeeRuntimeChannel } from '../shared/agent-runtime'
import { providerChannel } from '../shared/orchestration'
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
import { contextBridge, ipcRenderer } from 'electron'
import { runtimeChannel, type StudioBridge } from '../shared/studio'

const bridge: StudioBridge = {
  provider: (action) => ipcRenderer.invoke(providerChannel, action),
  employeeRuntime: (id, action) => ipcRenderer.invoke(employeeRuntimeChannel, id, action),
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
}

contextBridge.exposeInMainWorld('studio', bridge)
