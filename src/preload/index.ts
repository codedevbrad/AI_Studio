import { contextBridge, ipcRenderer } from 'electron'
import { runtimeChannel, type StudioBridge } from '../shared/studio'

const bridge: StudioBridge = {
  getRuntime: () => ipcRenderer.invoke(runtimeChannel),
}

contextBridge.exposeInMainWorld('studio', bridge)
