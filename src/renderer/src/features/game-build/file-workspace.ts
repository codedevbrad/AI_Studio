import type { BuildSnapshot, Feature, FileNote } from '../../../../shared/game-build'
import { sameGameFile, type GameFile } from '../../../../shared/game-files'
import type { BuildChange } from '../../../../shared/game-build'

export interface FileFolder {
  id: string
  title: string
  group: 'Reusable packs' | 'Features' | 'Project files'
  feature?: Feature
  entries: FileEntry[]
}

export interface FileEntry {
  path: string
  file?: GameFile
  note?: FileNote
  folders: FileFolder[]
  usedBy: FileEntry[]
}

export interface WorkspaceView {
  build: BuildSnapshot
  save: (change: BuildChange) => Promise<boolean>
  folder: FileFolder
  entry: FileEntry | undefined
  select: (path: string) => void
}

export function fileIndex(build: BuildSnapshot, files: GameFile[]) {
  // One path can be visible in many folders. Keep missing references without
  // ever treating an annotation as evidence of a readable file.
  const entries = new Map<string, FileEntry>()
  function resolve(path: string): FileEntry {
    const key = path.toLowerCase()
    let entry = entries.get(key)
    if (!entry) {
      entry = { path, folders: [], usedBy: [] }
      entries.set(key, entry)
    }
    return entry
  }
  const packs = new Set(build.packIds)
  const folders = build.features.map<FileFolder>(feature => ({
    id: feature.id, title: feature.title, feature, entries: [],
    group: packs.has(feature.id) ? 'Reusable packs' : 'Features',
  }))
  const byId = new Map(folders.map(folder => [folder.id, folder]))
  const starter: FileFolder = {
    id: 'starter', title: 'Unreal starter content', group: 'Project files', entries: [],
  }
  const unassigned: FileFolder = {
    id: 'unassigned', title: 'Unassigned', group: 'Project files', entries: [],
  }
  function attach(folder: FileFolder, entry: FileEntry) {
    entry.folders.push(folder)
    folder.entries.push(entry)
  }
  for (const file of files) resolve(file.path).file = file
  for (const link of build.links) {
    const folder = byId.get(link.featureId)
    if (folder) attach(folder, resolve(link.path))
  }
  for (const note of build.fileNotes ?? []) {
    const entry = resolve(note.path)
    entry.note = note
    if (note.origin !== 'unknown') attach(starter, entry)
    for (const input of note.inputs) resolve(input).usedBy.push(entry)
  }
  for (const entry of entries.values()) {
    if (!entry.folders.length) attach(unassigned, entry)
  }
  const groups = [
    { title: 'Reusable packs', folders: folders.filter(f => packs.has(f.id)) },
    { title: 'Features', folders: folders.filter(f => !packs.has(f.id)) },
    { title: 'Project files', folders: [starter, unassigned] },
  ]
  return { groups, entries, folders: groups.flatMap(g => g.folders), unassigned }
}

export type FileIndex = ReturnType<typeof fileIndex>

export function resolveSelection(index: FileIndex, id: string | null, path: string | null) {
  const requested = id && index.folders.find(f => f.id === id)
  const found = path ? index.entries.get(path.toLowerCase()) : undefined
  // A path wins if a saved link or starter classification just changed.
  const folder = requested && (!found || found.folders.includes(requested)) ? requested
    : found?.folders[0] ?? index.folders.find(f => f.entries.length) ?? index.unassigned
  return { folder, entry: found ?? (path ? undefined : folder.entries[0]) }
}

export const basename = (path: string) => path.split('/').at(-1) ?? path

export function fileLabel(entry: FileEntry) {
  if (!entry.file) return 'Outside inventory'
  if (entry.file.kind === 'asset') {
    if (/^(BP|WBP|BT|BPI|BB|ABP)_/i.test(basename(entry.path))) return 'Likely logic'
    return 'Unreal asset'
  }
  const kind = entry.file.kind
  return kind[0]!.toUpperCase() + kind.slice(1)
}

export const isShared = (entry: FileEntry) => entry.folders.filter(f => f.feature).length > 1

export function folderPath(folder: FileFolder, entry: FileEntry | undefined) {
  return entry && folder.entries.some(e => sameGameFile(e.path, entry.path))
    ? entry.path : folder.entries[0]?.path ?? ''
}
