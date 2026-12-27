import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { GameFile } from '../../../../shared/game-files'
import type { GamePreview } from '../../../../shared/game-preview'
import { AssetPreview } from './AssetPreview'
import { DisciplineIcon } from './DisciplineIcon'

const labels = {
  image: 'Images',
  audio: 'Audio',
  model: 'Models',
  asset: 'Unreal assets',
  level: 'Levels',
}

export function AssetGallery({ files, open }: { files: GameFile[]; open: (file: string) => void }) {
  const [kind, setKind] = useState('')
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(60)
  const assets = files.filter((f) => Object.hasOwn(labels, f.kind))
  const filtered = assets.filter(
    (f) => (!kind || kind === f.kind) && f.path.toLowerCase().includes(query.trim().toLowerCase()),
  )
  return (
    <section className="gb-stack">
      <div className="gb-between">
        <h2>Assets</h2>
        <small>
          {filtered.length} of {assets.length} files
        </small>
      </div>
      <div className="flex flex-wrap gap-2">
        <input
          className="gb-select"
          aria-label="Find assets"
          placeholder="Name or folder"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          className="gb-select"
          aria-label="Asset type"
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        >
          <option value="">All asset types</option>
          {Object.entries(labels).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {!filtered.length && (
        <p className="gb-text">
          No matching assets found. Refresh after adding files to this game.
        </p>
      )}
      <div className="gf-gallery">
        {filtered.slice(0, limit).map((f) => (
          <button className="gf-card" key={f.path} data-asset={f.path} onClick={() => open(f.path)}>
            <div className="gf-icon">
              <DisciplineIcon
                category={
                  f.kind === 'level'
                    ? 'Level Design'
                    : f.kind === 'audio'
                      ? 'Audio'
                      : f.kind === 'image'
                        ? 'UI & UX'
                        : f.kind === 'asset'
                          ? 'World Design'
                          : 'Art & Assets'
                }
              />
            </div>
            <strong>{f.path.split('/').at(-1)}</strong>
            <small>{f.path}</small>
          </button>
        ))}
      </div>
      {limit < filtered.length && (
        <Button variant="outline" onClick={() => setLimit(limit + 60)}>
          Show more
        </Button>
      )}
    </section>
  )
}

export function PreviewPanel({
  id,
  file,
  files,
}: {
  id: string
  file: GameFile
  files: GameFile[]
}) {
  const [data, setData] = useState<GamePreview>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  if (!Object.hasOwn(labels, file.kind)) return null
  const supported = /\.(png|jpe?g|wav|glb)$/i.test(file.path)
  const pair = file.path.replace(/\.[^.]+$/, '.glb').toLowerCase()
  const sidecar =
    file.kind === 'model' && !supported
      ? files.find((f) => f.path.toLowerCase() === pair)
      : undefined
  const target = supported ? file : sidecar
  async function load(path: string) {
    setBusy(true)
    setError('')
    try {
      const reply = await window.studio.gameFiles(id, { type: 'preview', path })
      if (reply.ok && reply.type === 'preview') setData(reply.preview)
      else setError(reply.ok ? 'Preview unavailable.' : reply.error)
    } catch {
      setError('Preview unavailable. Refresh the asset inventory.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="gb-panel gb-stack">
      <h3>Asset preview</h3>
      {sidecar && (
        <small>
          Showing the companion export {sidecar.path}. Refresh the export after editing the
          original.
        </small>
      )}
      {!target ? (
        <p className="gb-text">
          {file.kind === 'model'
            ? 'Export a self-contained static GLB from Blender beside this source using the same base filename, then refresh.'
            : 'Open this format in its authoring tool. Studio previews PNG, JPEG, WAV and static GLB files.'}
        </p>
      ) : data ? (
        <AssetPreview preview={data} />
      ) : (
        <div className="gb-between">
          <small>Local file · 12 MiB preview limit</small>
          <Button
            size="sm"
            disabled={busy}
            data-show-preview
            onClick={() => void load(target.path)}
          >
            {busy ? 'Loading…' : 'Show preview'}
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" data-preview-error className="text-sm text-amber-200">
          {error}
        </p>
      )}
    </section>
  )
}
