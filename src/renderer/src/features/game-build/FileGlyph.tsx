import { Box, FileCode2, FileText, ImageIcon, Music, TriangleAlert } from 'lucide-react'
import { fileLabel, type FileEntry } from './file-workspace'

export function FileGlyph({ entry }: { entry: FileEntry }) {
  const kind = entry.file?.kind
  const Glyph = !kind ? TriangleAlert : fileLabel(entry) === 'Likely logic' || kind === 'logic'
    ? FileCode2 : kind === 'image' ? ImageIcon : kind === 'audio' ? Music
    : kind === 'asset' || kind === 'model' ? Box : FileText
  return <span className="fw-icon" data-type={fileLabel(entry)}><Glyph size={17} /></span>
}
