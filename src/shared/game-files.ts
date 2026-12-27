import type { GamePreview } from './game-preview'

export interface GameFile {
  /** Forward-slash path relative to the selected game's root. */
  path: string
  size: number
  kind: 'image' | 'audio' | 'model' | 'asset' | 'logic' | 'level' | 'document' | 'config' | 'other'
  text: boolean
}

export interface GameCatalog {
  files: GameFile[]
  /** A safety limit or unreadable entry prevented a full inventory. */
  truncated: boolean
}

// Windows link identity follows the case-folded key stored by SQLite.
export function sameGameFile(left: string, right: string) {
  return left.toLowerCase() === right.toLowerCase()
}

export const filesChannel = 'studio:game-files'
export type FileRequest =
  | { type: 'export'; version: number }
  | { type: 'catalog' }
  | { type: 'text' | 'preview'; path: string }
export type FileReply =
  | { ok: true; type: 'export'; path: string | null }
  | { ok: true; type: 'preview'; preview: GamePreview }
  | { ok: true; type: 'catalog'; catalog: GameCatalog }
  | { ok: true; type: 'text'; text: string }
  | { ok: false; error: string }
