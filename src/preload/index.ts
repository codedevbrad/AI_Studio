import { loftChannel } from '../shared/loft'
import { roadmapChannel, roadmapLinkChannel } from '../shared/roadmap'
import { projectChannel, changedChannel } from '../shared/projects'
import { contextBridge, ipcRenderer } from 'electron'
import { runtimeChannel, type StudioBridge } from '../shared/studio'

const bridge: StudioBridge = {
  projects: (action) => ipcRenderer.invoke(projectChannel, action),
  onProjectsChanged: (listener) => {
    const update = () => listener()
    ipcRenderer.on(changedChannel, update)
    return () => {
      ipcRenderer.removeListener(changedChannel, update)
    }
  },
  loft: (id, view) => ipcRenderer.invoke(loftChannel, id, view),
  getRoadmap: () => ipcRenderer.invoke(roadmapChannel),
  openRoadmapLink: (target) => ipcRenderer.invoke(roadmapLinkChannel, target),
  getRuntime: () => ipcRenderer.invoke(runtimeChannel),
}

contextBridge.exposeInMainWorld('studio', bridge)
