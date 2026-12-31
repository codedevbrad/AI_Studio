import { expect, test } from 'vitest'
import type { BuildSnapshot, Feature } from '../src/shared/game-build'
import type { GameFile } from '../src/shared/game-files'
import { fileIndex, fileLabel, folderPath, isShared, resolveSelection } from '../src/renderer/src/features/game-build/file-workspace'

const feature = (id: string): Feature => ({
  id, title: id, status: 'Planned', foundation: null, description: '',
  milestoneId: null, kind: 'Asset creation', category: 'Art & Assets',
})
const build: BuildSnapshot = {
  projectId: 'test', version: 1, milestones: [], revisions: [],
  features: ['empty', 'cabins', 'logs'].map(feature), packIds: ['logs'],
  links: [
    { featureId: 'cabins', path: 'art/Pine.uasset' },
    { featureId: 'logs', path: 'Art/pine.uasset' },
    { featureId: 'logs', path: 'Missing.wav' },
  ],
  fileNotes: [
    { path: 'BP_Door.uasset', origin: 'modified', purpose: 'Open', reason: '', inputs: ['art/pine.uasset'] },
  ],
}
function asset(path: string): GameFile {
  return { path, kind: 'asset', text: false, size: 100 }
}
const files = ['Art/Pine.uasset', 'BP_Door.uasset', 'ThirdPerson/BP_Example.uasset'].map(asset)

test('shared files keep canonical spelling and context across folder changes', () => {
  const index = fileIndex(build, files)
  const { folder, entry } = resolveSelection(index, null, null)
  expect(folder.id).toBe('logs')
  expect(entry?.path).toBe('Art/Pine.uasset')
  expect(isShared(entry!)).toBe(true)
  expect(entry?.usedBy.map(e => e.path)).toEqual(['BP_Door.uasset'])
  expect(resolveSelection(index, 'cabins', 'art/pine.UASSET').entry).toBe(entry)
  expect(folderPath(index.folders.find(f => f.id === 'cabins')!, entry)).toBe(entry?.path)
  expect(resolveSelection(index, 'empty', null).entry).toBeUndefined()
  expect(resolveSelection(index, 'logs', 'Missing.wav').entry?.file).toBeUndefined()
  expect(resolveSelection(index, 'logs', 'not-in-inventory').entry).toBeUndefined()
})

test('starter classification is explicit and updates selection even after a refresh', () => {
  const index = fileIndex(build, files)
  const template = resolveSelection(index, 'unassigned', 'BP_Door.uasset')
  expect(template.folder.id).toBe('starter')
  expect(template.entry?.note?.origin).toBe('modified')
  expect(fileLabel(template.entry!)).toBe('Likely logic')
  expect(index.unassigned.entries.map(e => e.path)).toEqual(['ThirdPerson/BP_Example.uasset'])
  expect(resolveSelection(fileIndex({ ...build, links: [], fileNotes: [] }, []), null, null).folder.id).toBe('unassigned')
})

test('a large unassigned catalog retains same-name files from different folders', () => {
  const many = Array.from({length: 5000}, (_, i) => asset('Mesh' + i + '/Door.uasset'))
  const index = fileIndex(build, many)
  expect(index.unassigned.entries).toHaveLength(5000)
  expect(resolveSelection(index, 'logs', 'mesh4999/door.uasset').entry?.file).toBe(many.at(-1))
})
