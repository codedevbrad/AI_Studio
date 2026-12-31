import { expect, test } from 'vitest'
import type { BuildSnapshot, Feature } from '../src/shared/game-build'
import type { GameFile } from '../src/shared/game-files'
import { fileIndex, fileLabel, folderFiles, folderPath, isShared, resolveSelection } from '../src/renderer/src/features/game-build/file-workspace'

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

test('linked Unreal assets come first while only top-level Assets are external sources', () => {
  const source = 'AsSeTs/Door.blend'
  const unreal = 'uNrEaL/Content/Assets/Door.uasset'
  const other = ['Documentation/Door.md', 'Other/Assets/Panel.png', 'Assets-old/Door.blend', 'Unrealistic/Door.txt']
  const paths = [source, ...other, unreal]
  const index = fileIndex({
    ...build, links: paths.map(path => ({ featureId: 'cabins', path: path.toLowerCase() })),
  }, paths.map(asset))
  const { folder, entry } = resolveSelection(index, null, null)
  expect(entry?.path).toBe(unreal)
  expect(folderFiles(folder, entry).visible.map(item => item.path)).toEqual([unreal, ...other])
  const selected = resolveSelection(index, folder.id, 'ASSETS/door.blend')
  expect(folderFiles(folder, selected.entry).visible.map(item => item.path)).toEqual([source])
  expect(folder.entries).toHaveLength(paths.length)
})

test('prioritises packages in a directly imported Unreal project', () => {
  const paths = ['Documentation/Guide.md', 'Content/Doors/Door.uasset', 'Content/Cabin.umap']
  const index = fileIndex({ ...build, links: paths.map(path => ({ featureId: 'logs', path })) }, paths.map(asset))
  const { folder, entry } = resolveSelection(index, 'logs', null)
  expect(entry?.path).toBe(paths[1])
  expect(folder.entries.map(file => file.path)).toEqual([paths[1], paths[2], paths[0]])
})

test('source-only packs wait for an explicit selection and preserve shared source picks', () => {
  const shared = 'Assets/Door.blend'
  const missing = 'Assets/Missing.png'
  const unreal = 'Unreal/Content/Door.uasset'
  const index = fileIndex({
    ...build, links: [
      { featureId: 'logs', path: shared }, { featureId: 'logs', path: missing },
      { featureId: 'cabins', path: shared }, { featureId: 'cabins', path: unreal },
    ],
  }, [shared, unreal].map(asset))
  const main = resolveSelection(index, null, null)
  expect(main.folder.id).toBe('cabins')
  const pack = resolveSelection(index, 'logs', null)
  expect(pack.entry).toBeUndefined()
  expect(folderPath(pack.folder, main.entry)).toBe('')
  expect(folderFiles(pack.folder).visible).toEqual([])
  const selected = resolveSelection(index, 'logs', shared)
  expect(folderPath(main.folder, selected.entry)).toBe(shared)
  expect(folderFiles(main.folder, selected.entry).viewingSources).toBe(true)
  const absent = resolveSelection(index, 'logs', missing)
  expect(absent.entry?.file).toBeUndefined()
  expect(folderFiles(pack.folder, absent.entry).viewingSources).toBe(true)
})

test('unassigned source files stay discoverable without a virtual folder', () => {
  const source = 'Assets/Raw.png'
  const index = fileIndex({ ...build, links: [], fileNotes: [] }, [asset(source)])
  const { folder, entry } = resolveSelection(index, null, null)
  expect(folder.id).toBe('unassigned')
  expect(entry?.path).toBe(source)
  expect(folderFiles(folder, entry).sources).toEqual([])
  expect(folderFiles(folder, entry).visible).toEqual([entry])
})

test('a large unassigned catalog retains same-name files from different folders', () => {
  const many = Array.from({length: 5000}, (_, i) => asset('Mesh' + i + '/Door.uasset'))
  const index = fileIndex(build, many)
  expect(index.unassigned.entries).toHaveLength(5000)
  expect(resolveSelection(index, 'logs', 'mesh4999/door.uasset').entry?.file).toBe(many.at(-1))
})
