import { resolve } from 'node:path'
import { shell, type BrowserWindow } from 'electron'
import { roadmapChannel, roadmapLinkChannel } from '../../shared/roadmap'
import { checkRequest } from '../policy'
import { getRoadmap, openRoadmapLink } from './service'

export function registerRoadmap(window: BrowserWindow, page: string) {
  // Anchor to the compiled main bundle in out/main, even when launched from another cwd.
  const root = resolve(__dirname, '../..')
  const contents = window.webContents
  contents.ipc.handle(roadmapChannel, (event, ...args: unknown[]) => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args)
    return getRoadmap(root)
  })
  contents.ipc.handle(roadmapLinkChannel, (event, ...args: unknown[]) => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args, 1)
    return openRoadmapLink(root, args[0], (url) => shell.openExternal(url))
  })
}
