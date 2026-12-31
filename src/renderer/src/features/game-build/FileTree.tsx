import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronRight, FileText, Folder } from 'lucide-react'
import type { GameFile } from '../../../../shared/game-files'

interface FolderNode {
  children: Map<string, FolderNode>
  files: GameFile[]
}

function organize(files: GameFile[]) {
  const root: FolderNode = { children: new Map(), files: [] }
  for (const file of files) {
    const bits = file.path.split('/')
    let folder = root
    for (const key of bits.slice(0, -1)) {
      let child = folder.children.get(key)
      if (!child) {
        child = { children: new Map(), files: [] }
        folder.children.set(key, child)
      }
      folder = child
    }
    folder.files.push(file)
  }
  return root
}

interface TreeProps {
  node: FolderNode
  parent: string
  locate: string
  open: (path: string) => void
  expand: boolean
}

function Branch({ node, open, parent, locate, expand }: TreeProps) {
  return (
    <>
      {Array.from(node.children).map(([name, child]) => {
        const path = parent + name + '/'
        return (
          <FolderRow
            key={path}
            name={name}
            path={path}
            node={child}
            locate={locate}
            open={open}
            expand={expand}
          />
        )
      })}
      {node.files.map((file) => (
        <button
          key={file.path}
          data-file={file.path}
          className={locate === file.path ? 'gf-selected' : ''}
          onClick={() => open(file.path)}
        >
          <FileText size={15} />
          <span>{file.path.split('/').at(-1)}</span>
        </button>
      ))}
    </>
  )
}

function FolderRow({
  name,
  path,
  ...props
}: Omit<TreeProps, 'parent'> & { name: string; path: string }) {
  const [expanded, setExpanded] = useState(props.expand || props.locate.startsWith(path))
  return (
    <details open={expanded} onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary>
        <ChevronRight size={14} />
        <Folder size={16} /> {name}
      </summary>
      {expanded && <Branch {...props} parent={path} />}
    </details>
  )
}

export function FileTree({
  files,
  open,
  locate,
}: {
  files: GameFile[]
  open: (path: string) => void
  locate: string
}) {
  const container = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!locate) return
    const frame = requestAnimationFrame(() => {
      container.current?.querySelector('.gf-selected')?.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(frame)
  }, [locate])
  const [query, setQuery] = useState('')
  const needle = query.trim().toLowerCase()
  const matching = useMemo(
    () => (needle ? files.filter((f) => f.path.toLowerCase().includes(needle)) : files),
    [files, needle],
  )
  const tree = useMemo(() => organize(matching), [matching])
  return (
    <div className="gb-stack">
      <div className="gb-between">
        <label className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
          Find a file
          <input
            className="gb-select"
            id="file-query"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Name or folder"
          />
        </label>
        <small>
          {matching.length} of {files.length} files
        </small>
      </div>
      <div ref={container} className="gf-tree gb-panel" data-file-tree>
        {matching.length ? (
          <Branch
            key={needle + ':' + locate}
            node={tree}
            parent=""
            open={open}
            locate={locate}
            expand={!!needle}
          />
        ) : (
          <p className="gb-text">No matching project files.</p>
        )}
      </div>
    </div>
  )
}
