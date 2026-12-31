import { useState } from 'react'
import { ArrowDown, Folder, Layers, Link2, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { basename, fileLabel, type FileEntry, type FileFolder, type FileIndex, type WorkspaceView } from './file-workspace'
import { FileGlyph } from './FileGlyph'
import './connection-map.css'

type PathButton = (path: string) => void

function Node({ entry }: { entry: FileEntry }) {
  return (
    <>
      <FileGlyph entry={entry} />
      <span><strong>{basename(entry.path)}</strong><small>{fileLabel(entry)}</small></span>
    </>
  )
}

function Neighbours({ files, select, label }: { files: FileEntry[]; select: PathButton; label: string }) {
  const [limit, more] = useState(12)
  return (
    <div className="fw-neighbours" role="group" aria-label={label}>
      {files.slice(0, limit).map(file => (
        <button className="fw-node" data-connection={file.path} key={file.path}
          onClick={() => select(file.path)} title={file.path} aria-label={file.path}>
          <Node entry={file} />
        </button>
      ))}
      {files.length > limit && (
        <Button size="sm" variant="outline" onClick={() => more(limit + 12)}>Show more</Button>
      )}
    </div>
  )
}

function Connector() {
  return <div className="fw-connector"><ArrowDown size={14} /> Used by</div>
}

export function ConnectionMap({ entry, folder, index, select, choose }: WorkspaceView & {
  index: FileIndex
  choose: (folder: FileFolder) => void
}) {
  if (!entry) return <p className="fw-panel fw-empty">Select a file to view its connections.</p>
  const inputs = entry.note?.inputs.map(path => index.entries.get(path.toLowerCase())!) ?? []
  const outputs = entry.usedBy
  return (
    <section className="fw-panel fw-map" aria-label="Recorded connections">
      <div className="fw-map-board" key={entry.path}>
        {!!inputs.length && (
          <>
            <h3 className="fw-label">Inputs · {inputs.length}</h3>
            <Neighbours files={inputs} label="Inputs" select={select} />
            <Connector />
          </>
        )}
        <div className="fw-node fw-focus" data-map-focus={entry.path} title={entry.path}>
          <Node entry={entry} />
        </div>
        {!!outputs.length && (
          <>
            <Connector />
            <Neighbours files={outputs} label="Used by" select={select} />
          </>
        )}
        {!inputs.length && !outputs.length && (
          <p className="fw-hint">No file connections recorded. Add known inputs in the file details.</p>
        )}
      </div>
      <div className="fw-body">
        <div>
          <h3 className="fw-label">Folder membership</h3>
          <div className="fw-actions">
            {entry.folders.map(f => (
              <button key={f.id} data-map-folder={f.id} aria-pressed={folder === f} onClick={() => choose(f)}>
                {f.group === 'Features' ? <Layers size={15} /> : <Folder size={15} />}
                {f.title}
              </button>
            ))}
          </div>
        </div>
        <small>Only recorded connections are shown. Check Unreal for other dependencies.</small>
      </div>
    </section>
  )
}

export function FileConnections({ entry, select }: { entry: FileEntry; select: PathButton }) {
  const inputs = entry.note?.inputs ?? []
  const outputs = entry.usedBy.map(e => e.path)
  function links(label: string, paths: string[]) {
    if (!paths.length) return null
    return (
      <div>
        <h3 className="fw-label">{label}</h3>
        <div className="fw-actions">
          {paths.slice(0, 4).map(path => (
            <button key={path} title={path} onClick={() => select(path)}>
              <Link2 size={14} /> {basename(path)}
            </button>
          ))}
          {paths.length > 4 && <small>+{paths.length - 4} in Connection map</small>}
        </div>
      </div>
    )
  }
  return <>{links('Uses', inputs)}{links('Used by', outputs)}</>
}

export function InputPicker({ index, entry, value, update }: {
  index: FileIndex
  entry: FileEntry
  value: string[]
  update: (paths: string[]) => void
}) {
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(6)
  const linked = new Set([entry.path, ...value].map(path => path.toLowerCase()))
  const needle = query.trim().toLowerCase()
  const available = Array.from(index.entries.values()).filter(item =>
    item.file && !linked.has(item.path.toLowerCase()) && item.path.toLowerCase().includes(needle))
  return (
    <fieldset className="fw-inputs">
      <legend>Uses · {value.length} of 100 inputs</legend>
      {value.map(path => (
        <button key={path} type="button" data-remove-input={path} aria-label={'Remove input ' + path}
          onClick={() => update(value.filter(p => p !== path))}>
          <X size={14} /> <span>{path}</span>
        </button>
      ))}
      {value.length < 100 && (
        <>
          <input type="search" aria-label="Find an input" id="file-input-search" value={query}
            placeholder="Find a file this uses" onChange={e => { setQuery(e.target.value); setLimit(6) }} />
          {!available.length && <small>No matching inputs.</small>}
          {available.slice(0, limit).map(file => (
            <button key={file.path} type="button" data-add-input={file.path} aria-label={'Add input ' + file.path}
              onClick={() => { update([...value, file.path]); setQuery(''); setLimit(6) }}>
              <Plus size={14} /> <span>{file.path}</span>
            </button>
          ))}
          {available.length > limit && <button type="button" onClick={() => setLimit(limit + 12)}>Show more</button>}
        </>
      )}
    </fieldset>
  )
}
