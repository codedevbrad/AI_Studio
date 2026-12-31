import { useWorkChange } from '@/features/activity/useWorkChange'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Folders, Network, Scan, FileText, Folder, Link2, RefreshCw } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { featureURL, fileURL, folderURL } from './file-links'
import { FileWorkspace } from './FileWorkspace'
export { featureURL, fileURL } from './file-links'
import type { Project } from '../../../../shared/projects'
import { sameGameFile, type GameCatalog, type GameFile } from '../../../../shared/game-files'
import type { Feature } from '../../../../shared/game-build'
import { BuildProvider, type BuildSession } from './BuildProvider'
import { lockedFeature } from './build-views'
import { AssetGallery, PreviewPanel } from './AssetGallery'
import { Decisions, Explanation, logicFiles, recordURL } from './Knowledge'
import { FileTree } from './FileTree'
import './build-pages.css'
import './game-files.css'

const sections = [
  ['guide', 'Project guide'],
  ['assets', 'Assets'],
  ['logic', 'Game logic'],
  ['decisions', 'Decisions'],
  ['tree', 'File tree'],
] as const

export function GameFiles({ project }: { project: Project }) {
  return (
    <BuildProvider key={project.id} id={project.id}>
      {(session) => <FilesPage {...session} project={project} />}
    </BuildProvider>
  )
}

type Props = BuildSession & { project: Project }
type Open = (path: string) => void

function FilesPage(props: Props) {
  const { project, build } = props
  const go = useNavigate()
  const [params, navigate] = useSearchParams()
  const [inventory, setInventory] = useState<{ root: Project['root']; catalog: GameCatalog }>()
  const catalog = inventory?.root === project.root ? inventory?.catalog : undefined
  const [problem, setProblem] = useState('')
  const [refresh, setRefresh] = useState(0)
  const tab = params.get('tab') ?? 'explorer'
  const tool = sections.find(([name]) => name === tab)
  const workspace = !tool && !params.has('file')
  const path = params.get('file')
  const files = catalog?.files ?? []
  const selected = path && files.find((f) => sameGameFile(f.path, path))
  const needsFiles = tab !== 'decisions' || !!path
  const from = build.features.find((f) => f.id === params.get('for'))
  const heading = useRef<HTMLHeadingElement>(null)
  useWorkChange(project.id, 'files', () => {
    if (needsFiles && project.root) setRefresh(n => n + 1)
  })

  useEffect(() => {
    if (!needsFiles) return
    let current = true
    setProblem('')
    const failed = () => {
      if (current) setProblem('Game Files is unavailable. Refresh to retry.')
    }
    const scan = window.setTimeout(() => {
      void window.studio
        .gameFiles(project.id, { type: 'catalog' })
        .then((reply) => {
          if (!current) return
          if (!reply.ok) setProblem(reply.error)
          else if (reply.type === 'catalog') setInventory({ root: project.root, catalog: reply.catalog })
          else failed()
        })
        .catch(failed)
    }, 0)
    return () => {
      current = false
      window.clearTimeout(scan)
    }
  }, [project.id, project.root, refresh, needsFiles])
  useEffect(() => {
    if (params.has('scope') || params.has('locate')) return
    heading.current?.closest('.game-content')?.scrollTo(0, 0)
  }, [params])

  const switchView = (tab: string) => {
    const next = new URLSearchParams({ tab })
    // A file opened from Project tools, a revision or a task also has
    // a useful selection when switching into any of the three views.
    const folder = params.get('folder') ?? from?.id
    const pick = selected ? selected.path : params.get('pick') ?? params.get('locate')
    if (folder) next.set('folder', folder)
    if (pick) next.set('pick', pick)
    navigate(next)
  }
  const open = (path: string) => {
    const next = new URLSearchParams(params)
    if (path) next.set('file', path)
    else next.delete('file')
    navigate(next)
  }
  return (
    <section className="project-page game-build game-files" data-game-files>
      <div className="gb-between">
        <h1 ref={heading}>Game Files</h1>
        <div className="fw-actions">
          <select id="file-tools" className="gb-select" aria-label="Project tools"
            value={tool?.[0] ?? ''} onChange={event => navigate({ tab: event.target.value })}>
            <option value="" disabled>Project tools</option>
            {sections.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
          {needsFiles && (
            <Button
              variant="outline"
              size="sm"
              data-refresh-files
              disabled={!catalog && !problem}
              onClick={() => { void props.refresh(); setRefresh(n => n + 1) }}
            >
              <RefreshCw /> Refresh
            </Button>
          )}
        </div>
      </div>
      <nav className="gb-tabs" aria-label="Game Files views">
        <button data-file-tab="explorer" aria-pressed={workspace && tab === 'explorer'} onClick={() => switchView('explorer')}>
          <Folders size={16} /> Folder explorer
        </button>
        <button data-file-tab="scene" aria-pressed={workspace && tab === 'scene'} onClick={() => switchView('scene')}>
          <Scan size={16} /> Scene inspector
        </button>
        <button data-file-tab="map" aria-pressed={workspace && tab === 'map'} onClick={() => switchView('map')}>
          <Network size={16} /> Connection map
        </button>
      </nav>
      {from && (
        <Link className="gf-link" to={featureURL(project.id, from.id)}>
          <ArrowLeft size={16} /> {from.title}
        </Link>
      )}
      {needsFiles && problem && (
        <p className="gb-text" role="alert">
          {problem}
        </p>
      )}
      {needsFiles && !catalog && !problem && (
        <p className="gb-text" role="status">
          Reading project folders…
        </p>
      )}
      {needsFiles && !project.root && (
        <p className="gb-text">
          Link or create the game folder in Project Settings to browse files.
        </p>
      )}
      {needsFiles && catalog?.truncated && (
        <p role="status" className="text-sm text-amber-200">
          Partial inventory. Some folders were unreadable or exceeded scan limits. A maximum of
          5,000 files is shown.
        </p>
      )}
      {workspace ? (
        (catalog || problem || !project.root) && <FileWorkspace {...props} files={files} refreshKey={refresh} />
      ) : path ? (
        <div className="gb-stack">
          <div className="gb-between">
            <Button size="sm" variant="outline" data-close-file onClick={() => open('')}>
              <ArrowLeft /> {params.has('pick') ? 'Back to workspace' : 'Back to list'}
            </Button>
            {selected && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate({ tab: 'tree', locate: selected.path })}
              >
                Locate in tree
              </Button>
            )}
          </div>
          {selected ? (
            <FileDetail
              {...props}
              key={path}
              file={selected}
              files={files}
              defaultFeature={from?.id ?? ''}
            />
          ) : (
            catalog && (
              <div className="gb-panel gb-stack" data-missing-file>
                <h2>File missing or outside the current inventory</h2>
                <code>{path}</code>
                <p className="gb-text">
                  Check the original location, refresh the list or unlink it from the feature.
                </p>
              </div>
            )
          )}
        </div>
      ) : tab === 'assets' ? (
        catalog && <AssetGallery files={files} open={open} />
      ) : tab === 'decisions' ? (
        <Decisions build={build} open={(n) => go(recordURL(project.id, n))} />
      ) : tab === 'logic' ? (
        <div className="gb-stack">
          <h2>Game logic</h2>
          <p className="gb-text">
            Code and likely Blueprint or AI packages, identified by filename. Recorded decisions
            explain intent. Test behaviour in Unreal.
          </p>
          {catalog && <FileRows files={logicFiles(files)} open={open} />}
        </div>
      ) : tab === 'tree' ? (
        catalog && <FileTree files={files} open={open} locate={params.get('locate') ?? ''} />
      ) : (
        <Guide {...props} catalog={catalog} open={open} show={(tab) => navigate({ tab })} />
      )}
    </section>
  )
}

function Guide({
  project,
  build,
  catalog,
  open,
  show,
}: Props & {
  catalog: GameCatalog | undefined
  open: Open
  show: (tab: string) => void
}) {
  const notes = catalog?.files.filter((f) => f.kind === 'document') ?? []
  const folders = new Map<string, number>()
  for (const file of catalog?.files ?? []) {
    const name = file.path.includes('/') ? file.path.split('/')[0]! : 'Project root'
    folders.set(name, (folders.get(name) ?? 0) + 1)
  }
  return (
    <div className="gb-stack">
      <div className="gb-panel gb-stack">
        <small className="gb-tag">Project guide</small>
        <h2>{project.name}</h2>
        <p className="gb-text">{project.description || 'No game description recorded.'}</p>
        <div className="gf-grid">
          {build.features
            .filter((f) => f.foundation)
            .map((f) => (
              <Link className="gf-card" key={f.id} to={featureURL(project.id, f.id)}>
                <span className="gb-between">
                  <strong>{f.title}</strong>
                  <ArrowRight size={16} />
                </span>
                <small>{f.description || 'Open the planning brief'}</small>
              </Link>
            ))}
        </div>
      </div>
      <div className="gb-panel gb-stack">
        <div className="gb-between">
          <h3>Project structure</h3>
          <Button size="sm" data-open-tree variant="outline" onClick={() => show('tree')}>
            File tree <ArrowRight />
          </Button>
        </div>
        <p className="gb-text">
          Source holds gameplay code, Content holds Unreal assets and maps, and Config stores engine
          settings. Source art and specifications can live alongside the Unreal folder.
        </p>
        <div className="gf-grid">
          {Array.from(folders).map(([name, count]) => (
            <div key={name} className="gf-card">
              <span className="gf-link">
                <Folder size={16} /> {name}
              </span>
              <small>
                {count} {count === 1 ? 'file' : 'files'}
              </small>
            </div>
          ))}
        </div>
        <small>
          Showing supported project files under the game root. Generated outputs, external mappings
          and hidden files are excluded.
        </small>
      </div>
      <div className="gf-grid">
        <button className="gf-card" onClick={() => show('logic')}>
          <strong>Game logic</strong>
          <small>Source files, Blueprint names and recorded design intent</small>
        </button>
        <button className="gf-card" onClick={() => show('decisions')}>
          <strong>Decisions</strong>
          <small>{build.revisions.length} recorded reasons and verification notes</small>
        </button>
      </div>
      <h3>Specifications &amp; notes</h3>
      {catalog && <FileRows files={notes} open={open} />}
    </div>
  )
}

export function FileRows({ files, open }: { files: GameFile[]; open: Open }) {
  const [limit, setLimit] = useState(50)
  if (!files.length) return <p className="gb-text">No matching files in this game.</p>
  return (
    <div className="gf-grid">
      {files.slice(0, limit).map((f) => (
        <button key={f.path} className="gf-card" data-file={f.path} onClick={() => open(f.path)}>
          <strong className="gf-link">
            <FileText size={16} />
            {f.path.split('/').at(-1)}
          </strong>
          <small>{f.path}</small>
        </button>
      ))}
      {files.length > limit && (
        <Button variant="outline" onClick={() => setLimit(limit + 50)}>
          Show more
        </Button>
      )}
    </div>
  )
}

function FileDetail({
  build,
  file,
  files,
  save,
  defaultFeature,
}: Props & {
  files: GameFile[]
  file: GameFile
  defaultFeature: string
}) {
  const [id, setId] = useState(defaultFeature)
  const [pending, setPending] = useState(false)
  const linked = build.features.filter((f) =>
    build.links.some((l) => l.featureId === f.id && sameGameFile(l.path, file.path)),
  )
  const options = build.features.filter((f) => !linked.includes(f))
  const selected = options.find((f) => f.id === id && !lockedFeature(build, f))
  return (
    <>
      <div className="gb-panel gb-stack">
        <small className="gb-tag">
          {file.kind} · {file.size.toLocaleString()} bytes
        </small>
        <h2>{file.path.split('/').at(-1)}</h2>
        <code>{file.path}</code>
      </div>
      <PreviewPanel id={build.projectId} file={file} files={files} />
      <section className="gb-panel gb-stack">
        <h3>Linked features</h3>
        {linked.map((f) => (
          <Link
            key={f.id}
            data-linked-feature={f.id}
            to={featureURL(build.projectId, f.id)}
            className="gf-link"
          >
            <Link2 size={16} /> {f.title}
          </Link>
        ))}
        {!linked.length && <small>No linked features yet.</small>}
        {!!options.length && (
          <div className="flex flex-wrap gap-2">
            <select
              className="gb-select"
              aria-label="Feature to link"
              id="link-feature"
              value={selected?.id ?? ''}
              onChange={(e) => setId(e.target.value)}
            >
              <option value="">Choose a feature</option>
              {options.map((f) => {
                const disabled = lockedFeature(build, f)
                return (
                  <option key={f.id} value={f.id} disabled={disabled}>
                    {f.title}
                    {disabled && ' · Approved'}
                  </option>
                )
              })}
            </select>
            <Button
              data-link-file
              disabled={pending || !selected}
              onClick={async () => {
                if (!selected) return
                setPending(true)
                if (await save({ type: 'link', path: file.path, featureId: selected.id })) setId('')
                setPending(false)
              }}
            >
              Link file
            </Button>
          </div>
        )}
      </section>
      <Explanation build={build} file={file} />
    </>
  )
}

export function FileLinks({ build, save, feature }: BuildSession & { feature: Feature }) {
  const links = build.links.filter((l) => l.featureId === feature.id)
  const locked = lockedFeature(build, feature)
  return (
    <section className="gb-panel gb-stack">
      <div className="gb-between">
        <Link className="gf-link" data-open-folder to={folderURL(build.projectId, feature.id)}>
          <Folders size={16} /> Game files · {links.length}
        </Link>
        {!locked && (
          <Button asChild size="sm" variant="outline">
            <Link data-find-file to={fileURL(build.projectId, '', feature.id)}>
              Link a file <ArrowRight />
            </Link>
          </Button>
        )}
      </div>
      {links.map((l) => (
        <div className="gb-between" key={l.path}>
          <Link
            className="gf-link"
            data-open-reference={l.path}
            to={fileURL(build.projectId, l.path, feature.id)}
          >
            <FileText size={16} /> {l.path}
          </Link>
          <Button
            size="sm"
            variant="outline"
            data-unlink-file
            disabled={locked}
            aria-label={'Unlink ' + l.path}
            onClick={() => void save({ type: 'unlink', ...l })}
          >
            Unlink
          </Button>
        </div>
      ))}
      {!locked && <small>Unlinking keeps the original file and all recorded revisions.</small>}
    </section>
  )
}
