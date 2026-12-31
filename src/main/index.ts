import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, net, protocol, session } from 'electron'
import { runtimeChannel } from '../shared/studio'
import { builtPage, checkRequest, developmentPage, rendererFile } from './policy'
import { registerInspiration } from './inspiration/desktop'
import { registerRoadmap } from './roadmap/desktop'
import { registerProjects } from './projects/desktop'
import { getRuntime } from './runtime'

protocol.registerSchemesAsPrivileged([
  { scheme: 'inspiration', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } },
  { scheme: 'studio', privileges: { standard: true, secure: true, supportFetchAPI: true } },
])

function configureSession(): void {
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, answer) => answer(false))
  session.defaultSession.setPermissionCheckHandler(() => false)
  protocol.handle('studio', (request) => {
    const file = rendererFile(request.url)
    if (request.method !== 'GET' || !file) return new Response(null, { status: 404 })
    return net.fetch(pathToFileURL(join(__dirname, '../renderer', file)).href)
  })
}

async function openStudio(): Promise<void> {
  const page =
    import.meta.env.DEV && process.env.ELECTRON_RENDERER_URL
      ? developmentPage(process.env.ELECTRON_RENDERER_URL)
      : builtPage
  const window = new BrowserWindow({
    title: 'AI Studio',
    width: 1120,
    height: 760,
    minWidth: 640,
    minHeight: 560,
    backgroundColor: '#39444b',
    ...(process.platform === 'win32' && {
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: '#00000000', symbolColor: '#f6f9fc', height: 46 },
    }),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
    },
  })
  const contents = window.webContents
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-navigate', (event) => event.preventDefault())
  contents.on('will-redirect', (event) => event.preventDefault())
  contents.ipc.handle(runtimeChannel, (event, ...args: unknown[]) => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args)
    return getRuntime()
  })

  registerProjects(window, page)
  registerRoadmap(window, page)
  registerInspiration(window, page)
  await window.loadURL(page)
  if (app.isPackaged || !app.commandLine.hasSwitch('studio-smoke')) window.show()
}

app.on('window-all-closed', () => app.quit())

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const current = BrowserWindow.getAllWindows()[0]
    if (current?.isMinimized()) current.restore()
    current?.focus()
  })
  app
    .whenReady()
    .then(async () => {
      configureSession()
      await openStudio()
    })
    .catch((error: unknown) => {
      console.error('AI Studio failed to start', error)
      app.exit(1)
    })
}
