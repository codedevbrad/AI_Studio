import { useState } from 'react'
import { Link } from 'react-router'
import { ArrowUpRight, FolderTree, Pencil, ScanEye } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { FileConnections, InputPicker } from './ConnectionMap'
import { SceneThumbnail } from './SceneInspector'
import { useDraft } from '@/app/drafts'
import { sameGameFile } from '../../../../shared/game-files'
import type { FileNote } from '../../../../shared/game-build'
import { fileLabel, basename, type FileIndex, type FileEntry, type FileFolder, type WorkspaceView } from './file-workspace'
import { lockedFeature } from './build-views'
import { recordURL } from './Knowledge'

type Props = WorkspaceView & {
  entry: FileEntry
  choose: (folder: FileFolder) => void
  locate: () => void
  detail: () => void
  index: FileIndex
  map: boolean
  tree: boolean
  refreshKey: number
  artwork: boolean
}

export function FileInspector(props: Props) {
  const { entry, folder, choose, build, tree, locate, detail } = props
  const [editing, setEditing] = useState(false)
  const linked = entry.folders.filter(f => f !== folder)
  const locked = entry.folders.some(f => f.feature && lockedFeature(build, f.feature))
  const revision = build.revisions.find(r => r.paths.some(path => sameGameFile(path, entry.path)))
  const note = entry.note
  const scene = props.artwork && build.scenes?.find(s => s.featureId === folder.id)
  const image = scene && folder.entries.find(item => sameGameFile(item.path, scene.image))?.file
  return (
    <aside className="fw-panel fw-info" data-inspected={entry.path}>
      {image && <SceneThumbnail key={props.refreshKey} id={build.projectId} path={image.path} />}
      <div className="fw-body">
        <header aria-live="polite">
          <div className="fw-label">{fileLabel(entry)}{note?.origin === 'modified'
            ? ' · Modified starter' : note?.origin === 'starter' && ' · Unreal starter'}</div>
          <h2>{basename(entry.path)}</h2>
          <small>{folder.title}</small>
        </header>
        {!entry.file && <p data-unavailable>Missing or outside the current inventory. Check its original location and refresh.</p>}
        {editing ? (
          <EditNote {...props} close={() => setEditing(false)} />
        ) : (
          <>
            {note?.purpose ? <p>{note.purpose}</p> : folder.feature?.description ? (
              <div><h3 className="fw-label">Feature brief</h3><p className="fw-brief">{folder.feature.description}</p></div>
            ) : <p>No purpose recorded for this file.</p>}
            {(note?.reason || revision) && (
              <div className="fw-reason">
                <b>{note?.reason ? 'Why it works this way' : 'Latest decision'}</b>
                <p>{note?.reason || revision?.reason}</p>
                {revision && <Link to={recordURL(build.projectId, revision.number)}>Revision {revision.number} · {revision.title}</Link>}
              </div>
            )}
            {locked ? <small>Linked to an approved milestone. Reopen it to edit.</small>
              : (entry.file || note) && <button className="gf-link" data-edit-note onClick={() => setEditing(true)}>
                <Pencil size={14} /> {props.map ? 'Edit details & inputs' : 'Edit details'}
              </button>}
          </>
        )}
        {!editing && !props.map && <FileConnections entry={entry} select={props.select} />}
        {!!linked.length && !props.map && (
          <div className="fw-actions">
            <small>Also in</small>
            {linked.map(f => <button data-also-in={f.id} key={f.id} onClick={() => choose(f)}>{f.title} <ArrowUpRight size={13} /></button>)}
          </div>
        )}
        <div className="fw-path">
          <h3 className="fw-label">Project path</h3>
          <code>{entry.path}</code>
          {entry.file && !tree && (
            <button className="gf-link" data-locate onClick={locate}><FolderTree size={15} /> Show in file tree</button>
          )}
        </div>
        {entry.file && <Button variant="outline" size="sm" data-inspect-file onClick={detail}>
          <ScanEye /> Preview &amp; links
        </Button>}
      </div>
    </aside>
  )
}

function EditNote({ entry, save, build, close, index }: Props & { close: () => void }) {
  const [version] = useState(build.version)
  const [draft, setDraft] = useState<FileNote>(entry.note ?? {
    path: entry.path, purpose: '', reason: '', origin: 'unknown', inputs: [],
  })
  const [pending, setPending] = useState(false)
  useDraft(pending || draft.purpose !== (entry.note?.purpose ?? '') ||
    draft.reason !== (entry.note?.reason ?? '') || draft.origin !== (entry.note?.origin ?? 'unknown') ||
    JSON.stringify(draft.inputs) !== JSON.stringify(entry.note?.inputs ?? []))
  const stale = version !== build.version
  return (
    <form className="gb-form gb-stack" onSubmit={async e => {
      e.preventDefault()
      if (stale || pending) return
      setPending(true)
      if (await save({ type: 'file-note', value: { ...draft, path: entry.path } })) close()
      else setPending(false)
    }}>
      <label>What it does
        <textarea id="file-purpose" rows={3} maxLength={4000} value={draft.purpose}
          onChange={e => setDraft({ ...draft, purpose: e.target.value })} />
      </label>
      <label>Why it works this way
        <textarea id="file-reason" rows={3} maxLength={4000} value={draft.reason}
          onChange={e => setDraft({ ...draft, reason: e.target.value })} />
      </label>
      <label>File origin
        <select id="file-origin" value={draft.origin}
          onChange={e => setDraft({ ...draft, origin: e.target.value as FileNote['origin'] })}>
          <option value="unknown">No starter label</option>
          <option value="starter">Unreal starter content</option>
          <option value="modified">Modified starter content</option>
        </select>
      </label>
      <InputPicker index={index} entry={entry} value={draft.inputs}
        update={inputs => setDraft({ ...draft, inputs })} />
      {stale && <p role="alert">Game records changed. Copy your edits and reopen this form.</p>}
      <div className="gb-between">
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={close}>Cancel</Button>
        <Button type="submit" size="sm" data-save-note disabled={stale || pending}>Save details</Button>
      </div>
    </form>
  )
}
