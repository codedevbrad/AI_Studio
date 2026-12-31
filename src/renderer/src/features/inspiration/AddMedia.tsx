import { useState } from 'react'
import { ClipboardPaste, FolderOpen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { categories, styles, themes, type Metadata } from '../../../../shared/inspiration'
import type { InspirationState } from './useInspiration'

export function ReferenceFields({ value, change, collections }: {
  value: Metadata
  change: (info: Metadata) => void
  collections: string[]
}) {
  return (
    <div className="ins-fields">
      {([
        ['categories', 'Category', categories],
        ['styles', 'Style', styles],
        ['themes', 'Theme', themes],
        ['collections', 'Collection', collections],
      ] as const).map(([key, label, options]) => <label key={key}>
        {label}
        <select value={value[key][0] ?? ''} disabled={!options.length}
          onChange={event => change({ ...value, [key]: event.target.value ? [event.target.value] : [] })}>
          {key !== 'categories' && <option value="">{options.length ? 'Any' : 'No collections'}</option>}
          {options.map(o => <option key={o}>{o}</option>)}
        </select>
      </label>)}
    </div>
  )
}

export function AddMedia({ state, close, files, initial }: {
  state: InspirationState
  close: () => void
  files: File[]
  initial: Metadata
}) {
  const [info, setInfo] = useState(initial)
  async function add(type: 'pick' | 'paste' | 'drop') {
    const fields = { ...info, source: info.source || (type === 'paste' ? 'Clipboard' : 'Local import') }
    const ok = await (type === 'drop' ? state.drop(files, fields) : state.run({ type, metadata: fields }))
    if (ok) close()
  }
  return (
    <fieldset className="ins-form panel" disabled={state.busy}>
      <legend className="sr-only">Import references</legend>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{files.length ? 'Review dropped files' : 'Add media'}</h2>
        <Button variant="outline" size="sm" onClick={close}>Cancel</Button>
      </div>
      <p className="text-sm text-muted-foreground">PNG, JPG, WebP or GIF up to 64 MiB each · MP4 or WebM up to 2 GiB each. Originals stay in place.</p>
      <ReferenceFields value={info} change={setInfo} collections={state.library?.collections ?? []} />
      <label>Source or artist
        <input value={info.source} maxLength={1000} placeholder="Optional credit or source URL"
          onChange={e => setInfo({ ...info, source: e.target.value })} />
      </label>
      {files.length ? <>
        <p className="text-sm break-all">{files.slice(0, 4).map(f => f.name).join(' · ')}{files.length > 4 && ' …'}</p>
        <Button onClick={() => add('drop')}>Import {files.length} {files.length === 1 ? 'file' : 'files'}</Button>
      </> : <div className="flex flex-wrap gap-2">
        <Button onClick={() => add('pick')}><FolderOpen /> Choose files</Button>
        <Button variant="outline" onClick={() => add('paste')}><ClipboardPaste /> Paste image</Button>
      </div>}
    </fieldset>
  )
}
