import { Fragment, useEffect, useMemo, useState } from 'react'
import {
  Archive, ArrowLeft, Folder, FolderTree,
  Inbox, Layers, Link2, Package, Plus,
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import type { GameFile } from '../../../../shared/game-files'
import type { BuildSession } from './BuildProvider'
import { lockedFeature } from './build-views'
import { fileIndex, fileLabel, folderFiles, folderPath, isShared, isUnreal, resolveSelection,
  type FileFolder, type FileIndex, type WorkspaceView } from './file-workspace'
import { ConnectionMap } from './ConnectionMap'
import { FileGlyph } from './FileGlyph'
import { FileTree } from './FileTree'
import { SceneInspector, SceneThumbnail } from './SceneInspector'
import { FileInspector } from './FileInspector'
import { featureURL, fileURL } from './file-links'
import './file-workspace.css'

export function FileWorkspace({ build, save, files, refreshKey }: BuildSession & { files: GameFile[]; refreshKey: number }) {
  const [params, navigate] = useSearchParams()
  const index = useMemo(() => fileIndex(build, files), [build, files])
  const { folder, entry } = resolveSelection(index, params.get('folder'), params.get('pick'))
  const lists = folderFiles(folder, entry)
  const sourceOnly = lists.sources.length > 0 && lists.linked.length === 0 && !params.has('pick')
  const mode = params.get('tab') ?? 'explorer'
  const tree = params.get('scope')
  const reference = sourceOnly && mode === 'explorer' && !tree
    ? build.scenes?.find(scene => scene.featureId === folder.id)?.image : undefined
  // Preserve the initial selection across refreshes and reclassification.
  // Replace the implicit visit so Back still returns to the previous page.
  useEffect(() => {
    if (!entry || params.has('pick')) return
    const next = new URLSearchParams(params)
    next.set('folder', folder.id)
    next.set('pick', entry.path)
    navigate(next, { replace: true })
  }, [entry, folder.id, params, navigate])
  function show(next: FileFolder, path: string, scope = tree) {
    const query = new URLSearchParams({ tab: mode, folder: next.id })
    if (path) query.set('pick', path)
    if (scope) query.set('scope', scope)
    navigate(query)
  }
  const select = (path: string) => {
    const next = resolveSelection(index, folder.id, path)
    show(next.folder, path)
  }
  const choose = (next: FileFolder) => show(next, folderPath(next, entry), null)
  const view = { build, save, folder, entry, select }
  return (
    <div className="fw-layout" data-workspace-view={mode}>
      {tree ? (
        <div className="fw-panel fw-tree">
          <div className="gb-between">
            <button className="gf-link" data-return-view onClick={() => show(folder, entry?.path ?? '', null)}>
              <ArrowLeft size={15} /> Return to view
            </button>
            <Button variant="outline" size="sm" data-tree-scope
              onClick={() => show(folder, entry?.path ?? '', tree === 'full' ? 'folder' : 'full')}>
              {tree === 'full' ? 'Only linked files' : 'Show full tree'}
            </Button>
          </div>
          <h3>{tree === 'full' ? 'Full project' : folder.title}</h3>
          <FileTree files={tree === 'full' ? files : folder.entries.flatMap(e => e.file ?? [])}
            open={select} locate={entry?.path ?? ''} />
        </div>
      ) : mode === 'scene' || mode === 'map' ? (
        <div className="fw-visual">
          <ViewPicker {...view} index={index} choose={choose} />
          {mode === 'scene' ? (
            <SceneInspector key={refreshKey} {...view} />
          ) : (
            <ConnectionMap {...view} index={index} choose={choose} />
          )}
        </div>
      ) : (
        <Explorer {...view} index={index} choose={choose} lists={lists} />
      )}
      {entry ? (
        <FileInspector {...view} index={index} refreshKey={refreshKey}
          artwork={mode === 'explorer' && !tree} map={mode === 'map' && !tree}
          key={entry.path + ':' + mode + ':' + folder.id} entry={entry} choose={choose} tree={!!tree}
          locate={() => show(folder, entry.path, 'folder')}
          detail={() => {
            const query = new URLSearchParams(params)
            query.set('folder', folder.id)
            query.set('pick', entry.path)
            query.set('file', entry.path)
            navigate(query)
          }} />
      ) : (
        <div className="fw-panel fw-empty">
          {reference
            ? <SceneThumbnail key={refreshKey} id={build.projectId} path={reference} />
            : <FolderTree />}
          {sourceOnly ? (
            <>
              <h3 data-source-only>No Unreal files linked yet</h3>
              <p>This folder only has source files in Assets/. Choose View source files to inspect them.</p>
            </>
          ) : (
            <>
              <h3>{params.has('pick') ? 'File outside inventory' : 'No files in this folder'}</h3>
              {params.has('pick') && <code>{params.get('pick')}</code>}
              <p>Choose a file in the explorer or link one from the project tree.</p>
            </>
          )}
          <Link className="gf-link" to={fileURL(build.projectId, '', folder.feature?.id)}>Browse project tree</Link>
        </div>
      )}
    </div>
  )
}

interface FolderNav {
  index: FileIndex
  choose: (folder: FileFolder) => void
}

function FolderPicker({ index, folder, choose }: FolderNav & { folder: FileFolder }) {
  return (
    <select aria-label="Feature or pack" className="gb-select" data-folder-picker value={folder.id}
      onChange={e => choose(index.folders.find(f => f.id === e.target.value)!)}>
      {index.groups.map(g => !!g.folders.length && (
        <optgroup key={g.title} label={g.title}>
          {g.folders.map(f => <option key={f.id} value={f.id}>{f.title} ({f.entries.length})</option>)}
        </optgroup>
      ))}
    </select>
  )
}

function ViewPicker({ index, folder, choose, entry, select }: WorkspaceView & FolderNav) {
  return (
    <div className="fw-picker">
      <FolderPicker folder={folder} index={index} choose={choose} />
      <select className="gb-select" aria-label="Selected file" data-file-picker
        value={entry?.path ?? ''} disabled={!folder.entries.length}
        onChange={e => select(e.target.value)}>
        {!entry && <option value="" disabled>Choose a file</option>}
        {folder.entries.map(item => (
          <option key={item.path} value={item.path}>
            {item.path}{!item.file && ' · Outside inventory'}
          </option>
        ))}
      </select>
    </div>
  )
}

function Explorer({ build, save, index, folder, entry, select, choose, lists }: WorkspaceView & FolderNav & {
  lists: ReturnType<typeof folderFiles>
}) {
  const { sources, linked, viewingSources, visible } = lists
  const feature = folder.feature
  const pack = folder.group === 'Reusable packs'
  const locked = feature && lockedFeature(build, feature)
  return (
    <div className="fw-explorer">
      <div className="fw-panel fw-folders">
        {index.groups.map(group => (
          <section key={group.title}>
            <h3 className="fw-label">{group.title}</h3>
            {!group.folders.length && <p className="fw-hint">Mark a feature as a pack to group its reusable files here.</p>}
            {group.folders.map(item => {
              const Icon = item.id === 'starter' ? Archive : item.id === 'unassigned' ? Inbox
                : item.group === 'Reusable packs' ? Folder : Layers
              return (
                <button key={item.id} className="fw-row" data-folder={item.id}
                  aria-pressed={item === folder} onClick={() => choose(item)}>
                  <Icon size={16} /><span>{item.title}</span><small>{item.entries.length}</small>
                </button>
              )
            })}
          </section>
        ))}
      </div>
      <div className="fw-panel fw-files">
        <FolderPicker folder={folder} index={index} choose={choose} />
        <div className="fw-heading">
          <h3>{feature ? <Link to={featureURL(build.projectId, feature.id)}>{folder.title}</Link> : folder.title}</h3>
          <small>{folder.entries.length} {folder.entries.length === 1 ? 'file' : 'files'} · {folder.group}</small>
          {feature && (locked ? <p>Approved · read only</p> : (
            <div className="fw-actions">
              <Link data-add-file to={fileURL(build.projectId, '', feature.id)}><Plus size={14} /> Link file</Link>
              <button data-toggle-pack aria-pressed={pack}
                onClick={() => void save({ type: 'pack', featureId: feature.id, enabled: !pack })}>
                <Package size={14} /> {pack ? 'Move to features' : 'Mark as pack'}
              </button>
            </div>
          ))}
        </div>
        {sources.length > 0 && (
          <button className="fw-sources"
            data-view-sources={!viewingSources || undefined}
            data-return-linked={viewingSources || undefined}
            onClick={() => select(viewingSources ? linked[0]?.path ?? '' : sources[0]!.path)}>
            {viewingSources ? <ArrowLeft size={16} /> : <Folder size={16} />}
            {viewingSources ? 'Back to linked files' : 'View source files'}
            <small>{viewingSources ? linked.length : sources.length}</small>
          </button>
        )}
        <FolderFiles key={folder.id + ':' + viewingSources} folder={folder} entry={entry}
          entries={visible} sources={viewingSources} select={select} />
      </div>
    </div>
  )
}

function FolderFiles({ folder, entry, select, entries, sources }: Pick<WorkspaceView,'folder'|'entry'|'select'> & {
  entries: FileFolder['entries']
  sources: boolean
}) {
  const [limit, setLimit] = useState(60)
  const [filter, setFilter] = useState('')
  const query = filter.trim().toLowerCase()
  const files = entries.filter(e => e.path.toLowerCase().includes(query))
  const visible = files.slice(0, limit)
  if (entry && !visible.includes(entry) && files.includes(entry)) visible.unshift(entry)
  return (
    <>
      {(entries.length > 12 || filter) && (
        <input type="search" className="gb-select" aria-label="Search in folder" placeholder="Search in folder"
          value={filter} onChange={e => { setFilter(e.target.value); setLimit(60) }} />
      )}
      {!files.length && (filter || !folder.entries.length) && (
        <p className="fw-hint">
          {filter ? 'No matches.' : folder.id === 'starter' ? 'Confirm the origin in Edit details to group template files here.' : 'No files yet.'}
        </p>
      )}
      <div className="fw-list">
        {visible.map((item, i) => (
          <Fragment key={item.path}>
            {folder.feature && (!i || isUnreal(item) !== isUnreal(visible[i - 1]!)) && (
              <h4 className="fw-label">{sources ? 'Source files · Assets/' : isUnreal(item) ? 'Unreal files' : 'Other linked files'}</h4>
            )}
            <button className="fw-row" data-pick={item.path} title={item.path}
              aria-pressed={item === entry} onClick={() => select(item.path)}>
              <FileGlyph entry={item} />
              <span><strong>{item.path.split('/').at(-1)}</strong>
                <small>{fileLabel(item)}{item.note?.origin === 'modified' && ' · Modified'}</small>
              </span>
              {isShared(item) && <Link2 size={15} aria-label="Shared" />}
            </button>
          </Fragment>
        ))}
        {files.length > limit && <Button variant="outline" size="sm" onClick={() => setLimit(limit + 60)}>Show more</Button>}
      </div>
    </>
  )
}
