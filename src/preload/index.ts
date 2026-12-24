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
  getRuntime: () => ipcRenderer.invoke(runtimeChannel),
}

contextBridge.exposeInMainWorld('studio', bridge)
