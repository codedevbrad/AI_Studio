import { randomUUID } from 'node:crypto'
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished, vi } from 'vitest'
import { preview } from '../src/main/game-build/preview'
import {
  loadActivityPreview,
  previewReferences,
} from '../src/renderer/src/features/activity/preview-reference'
import type { ActivityEvent } from '../src/shared/activity'
import type { FileRequest } from '../src/shared/game-files'
import type { ProjectView } from '../src/shared/projects'

const game: ProjectView = {
  id: randomUUID(),
  name: 'Rain',
  kind: 'workspace',
  root: 'C:/games/Rain',
  status: 'Connected',
  git: true,
  issues: [],
  archived: false,
  gitIssue: null,
  paths: {},
  description: '',
  artwork: null,
  descriptor: null,
  engine: null,
  createdAt: '',
  updatedAt: '',
  lastOpenedAt: null,
}
const selected = () => ({ activeId: game.id, projects: [game] })
const paths = ['Art/Frame.png', 'Shot.jpg', 'Scene.JPEG', 'Door.wav', 'Room.glb']
function report(previews = paths): ActivityEvent {
  return {
    schemaVersion: 1,
    type: 'preview.added',
    eventId: randomUUID(),
    projectId: game.id,
    source: 'codex',
    timestamp: new Date().toISOString(),
    payload: { summary: 'Ready to inspect.', files: ['Unrelated.png'], previews },
  }
}

it('exposes only reported preview references and never loads a file while listing them', async () => {
  const event = report()
  const gameFiles = vi.fn(async () => ({ ok: false, error: 'Unavailable.' }) as const)
  expect(previewReferences(event)).toEqual(paths)
  await loadActivityPreview(event, 'Unrelated.png', selected, { gameFiles })
  expect(gameFiles).not.toHaveBeenCalled()
  for (const path of paths) {
    expect(await loadActivityPreview(event, path, selected, { gameFiles })).toBeNull()
    expect(gameFiles).toHaveBeenLastCalledWith(game.id, { type: 'preview', path })
  }
  expect(gameFiles).toHaveBeenCalledTimes(paths.length)
})

it('rejects unsafe references, inactive games and missing roots before reaching the bridge', async () => {
  const gameFiles = vi.fn(async () => ({ ok: false, error: 'Unavailable.' }) as const)
  for (const path of [
    '../Shot.png',
    'https://example.test/a.png',
    'C:/tmp/a.jpg',
    '.git/a.wav',
    'Art/scene.svg',
    'Art/secret.png',
    'Art/shot.png:stream.png',
    'Models/../Door.glb',
  ]) {
    const event = report([path])
    expect(previewReferences(event)).toEqual([])
    expect(await loadActivityPreview(event, path, selected, { gameFiles })).toBeNull()
  }
  for (const selection of [
    { ...selected(), activeId: randomUUID() },
    { ...selected(), projects: [{ ...game, root: null }] },
    { ...selected(), projects: [{ ...game, archived: true }] },
  ]) {
    expect(
      await loadActivityPreview(report(), 'Shot.jpg', () => selection, { gameFiles }),
    ).toBeNull()
  }
  expect(gameFiles).not.toHaveBeenCalled()
})

it('drops a late media reply after a switch or relink', async () => {
  const gameFiles = async () =>
    ({
      ok: true,
      type: 'preview',
      preview: { kind: 'image', data: new Uint8Array(), mime: 'image/jpeg' },
    }) as const
  for (const next of [
    { ...selected(), activeId: randomUUID() },
    { ...selected(), projects: [{ ...game, root: 'C:/games/Other' }] },
  ]) {
    let selection = selected()
    const pending = loadActivityPreview(report(), 'Shot.jpg', () => selection, { gameFiles })
    selection = next
    expect(await pending).toBeNull()
  }
})

it('reads current bytes through Game Files and rejects missing or replaced media on reopen', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'studio-report-view-')))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  const local = { ...game, root }
  const selection = () => ({ activeId: local.id, projects: [local] })
  const event = report(['Pixel.png'])
  const gameFiles = async (id: string, request: FileRequest) => {
    if (id !== local.id || request.type !== 'preview') throw Error('Wrong selection')
    return { ok: true, type: 'preview', preview: await preview(local, request.path) } as const
  }
  const show = () => loadActivityPreview(event, 'Pixel.png', selection, { gameFiles })
  const file = join(root, 'Pixel.png')
  expect(await show()).toBeNull()
  await writeFile(
    file,
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    ),
  )
  expect(await show()).toMatchObject({ kind: 'image', mime: 'image/png' })
  await writeFile(file, '<svg/>')
  expect(await show()).toBeNull()
})
