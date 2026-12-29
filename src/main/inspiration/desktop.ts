import { app, clipboard, dialog, protocol, shell, type BrowserWindow } from 'electron'
import { lstat, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { inspirationChannel, type InspirationCommand, type InspirationReply, type Metadata } from '../../shared/inspiration'
import { creativeBrief } from '../../shared/inspiration-brief'
import { checkRequest } from '../policy'
import { mediaResponse } from './media'
import { InspirationStore, InspirationError, check } from './store'
import { backupLibrary, importFile, moveLibrary, resolveMedia, restoreLibrary, verifyLibrary } from './storage'

type RequestData = InspirationCommand | { type: 'drop'; paths: string[]; metadata: Metadata }

async function folder(window: BrowserWindow, title: string, create = true) {
  const result = await dialog.showOpenDialog(window, {
    title, properties: create ? ['openDirectory', 'createDirectory'] : ['openDirectory'],
  })
  return result.filePaths[0]
}

async function importMany(store: InspirationStore, paths: string[], meta: Metadata) {
  check(Array.isArray(paths) && paths.length > 0 && paths.length <= 100 && paths.every(p => typeof p === 'string' && p),
    'Choose between 1 and 100 local media files.')
  let imported = 0
  const errors: string[] = []
  for (const path of paths) {
    const name = basename(path)
    try {
      const title = paths.length === 1 && meta.title?.trim() || basename(path, extname(path)).slice(0, 160)
      await importFile(store, path, { ...meta, title })
      imported++
    } catch (error) {
      errors.push(name + ' — ' + (error instanceof InspirationError ? error.message : 'Check format, size and storage access.'))
    }
  }
  return imported + ' imported' + (errors.length ? ' · ' + errors.length + ' skipped. ' + errors.slice(0, 3).join(' / ') : '')
}

async function execute(window: BrowserWindow, db: InspirationStore, cmd: RequestData) {
  check(cmd && typeof cmd === 'object')
  switch (cmd.type) {
    case 'edit':
    case 'collection':
      check(Number.isSafeInteger(cmd.revision))
      db.edit(cmd, cmd.revision)
      return ''
    case 'brief': {
      const { fields } = db.prepareImport(cmd.metadata)
      await clipboard.writeText(creativeBrief(fields, cmd.format))
      return 'Brief copied. Paste it into an active Codex chat to create the reference.'
    }
    case 'pick': {
      const result = await dialog.showOpenDialog(window, {
        title: 'Add studio references',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Images and motion', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'mp4', 'webm'] }],
      })
      return result.canceled ? '' : importMany(db, result.filePaths, cmd.metadata)
    }
    case 'drop': return importMany(db, cmd.paths, cmd.metadata)
    case 'paste': {
      const item = (await clipboard.read()).find(entry => entry.types.includes('image/png'))
      check(item, 'Copy an image before pasting.')
      const image = await item.getType('image/png')
      check(image.size > 0 && image.size <= 64 * 1024 ** 2, 'Choose a smaller image.')
      const temp = await mkdtemp(join(app.getPath('temp'), 'studio-paste-'))
      try {
        const path = join(temp, 'Clipboard.png')
        await writeFile(path, new Uint8Array(await image.arrayBuffer()), { flag: 'wx' })
        return await importMany(db, [path], cmd.metadata)
      } finally {
        await rm(temp, { recursive: true, force: true })
      }
    }
    case 'verify': {
      const problems = await verifyLibrary(db)
      return problems.length ? 'Missing or changed (' + problems.length + ') · ' + problems.join(', ') : 'All originals verified.'
    }
    case 'open': {
      const { root } = db.location()
      const directory = await lstat(root).catch(() => null)
      check(directory?.isDirectory() && !(await shell.openPath(root)), 'The media folder is unavailable. Import a reference or choose a new folder.')
      return ''
    }
    case 'backup':
    case 'move':
    case 'restore': {
      const source = cmd.type === 'restore' ? await folder(window, 'Select an Inspiration backup', false) : undefined
      if (cmd.type === 'restore' && !source) return ''
      const dest = await folder(window, cmd.type === 'backup' ? 'Choose an empty backup folder' : 'Choose an empty media folder')
      if (!dest) return ''
      const current = db.location()
      if (cmd.type === 'backup') {
        await backupLibrary(db, dest)
        return 'Backup complete · ' + dest
      }
      if (source) {
        const answer = await dialog.showMessageBox(window, {
          type: 'warning', buttons: ['Cancel', 'Restore library'], cancelId: 0, defaultId: 0,
          message: 'Replace the active Inspiration catalogue with this backup?',
          detail: 'Back up current edits first. The old media files stay in place. Restored media will use ' + dest,
        })
        if (answer.response !== 1) return ''
        check(db.revision() === current.revision, 'Library changed. Try again.')
        await restoreLibrary(db, source, dest)
        return 'Restored library · ' + dest
      }
      await moveLibrary(db, dest)
      return 'Storage updated. Previous files remain in ' + current.root
    }
    default: throw new InspirationError('Unsupported library action.')
  }
}

export function registerInspiration(window: BrowserWindow, page: string) {
  const profile = app.getPath('userData')
  const root = app.commandLine.hasSwitch('studio-smoke') ? join(profile, 'media') : 'C:\\coding\\codex\\inspiration'
  let store: InspirationStore | undefined
  let busy = false
  protocol.handle('inspiration', async request => {
    const id = /^inspiration:\/\/media\/([a-f0-9-]{36})$/.exec(request.url)?.[1]
    if (store && id) {
      try {
        const item = await resolveMedia(store, id)
        return await mediaResponse(item.path, request, item.mime)
      } catch { /* Unavailable originals must not reveal paths. */ }
    }
    return new Response(null, { status: 404 })
  })
  const contents = window.webContents
  contents.ipc.handle(inspirationChannel, async (event, ...args: unknown[]): Promise<InspirationReply> => {
    checkRequest(event.senderFrame, contents.mainFrame, page, args, 1)
    const cmd = args[0] as RequestData
    try {
      const db = store ??= new InspirationStore(join(profile, 'inspiration.sqlite'), root)
      if (cmd?.type === 'read') {
        return cmd.revision === db.revision() ? { ok: true } : { ok: true, library: db.read() }
      }
      check(!busy, 'Wait for the current library action to finish.')
      busy = true
      try {
        const message = await execute(window, db, cmd)
        return { ok: true, library: db.read(), message }
      } finally { busy = false }
    } catch (error) {
      return { ok: false, error: error instanceof InspirationError ? error.message : 'Library unavailable. Check storage access and available space.' }
    }
  })
  window.once('closed', () => {
    protocol.unhandle('inspiration')
    store?.close()
    store = undefined
  })
}
