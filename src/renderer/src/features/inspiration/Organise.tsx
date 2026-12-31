import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { FolderPlus, Pencil, Search, SlidersHorizontal, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useDraft } from '@/app/drafts'
import { categories, styles, themes, type Item } from '../../../../shared/inspiration'
import { Gallery, type GalleryProps } from './Gallery'
import { facets, references, uniqueNames, type Facet, type Filters } from './filters'
import './organise.css'

type Context = Pick<GalleryProps, 'library' | 'edit'>
type BoardAction = { action: 'Create' | 'Rename' | 'Delete'; name: string }
const labels: Record<Facet, string> = {
  categories: 'Categories', styles: 'Styles', themes: 'Themes', tags: 'Tags',
  collections: 'Collections', kind: 'Media types',
}

function FormDialog({ title, submit, dismiss, save, children, board = false }: {
  title: string
  submit: string
  dismiss: () => void
  save: (data: FormData) => Promise<boolean>
  children: ReactNode
  board?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const clear = useDraft(dirty)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  function cancel() {
    if (!busy && (!dirty || window.confirm('Discard these edits?'))) dismiss()
  }
  async function commit(data: FormData) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (await save(data)) {
        clear()
        dismiss()
      } else setError('Could not save. Check your changes and try again.')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <dialog ref={ref} className="ins-edit-dialog" aria-label={title} data-ins-editor={board ? undefined : ''}
      data-ins-collection-dialog={board ? '' : undefined} onCancel={e => { e.preventDefault(); cancel() }}>
      <form onChange={() => setDirty(true)} onSubmit={e => {
        e.preventDefault()
        void commit(new FormData(e.currentTarget))
      }}>
        <h2>{title}</h2>
        <fieldset disabled={busy}>{children}</fieldset>
        {error && <p role="alert">{error}</p>}
        <div className="ins-actions">
          <Button size="sm" variant="outline" type="button" disabled={busy} onClick={cancel}>Cancel</Button>
          <Button size="sm" type="submit" data-ins-save disabled={busy}>{busy ? 'Saving…' : submit}</Button>
        </div>
      </form>
    </dialog>
  )
}

function Editor({ item, library, edit, dismiss }: Context & { item: Item; dismiss: () => void }) {
  const fields = { collections: library.collections, categories, styles, themes }
  async function save(data: FormData) {
    const latest = library.items.find(row => row.id === item.id)
    if (latest !== item && JSON.stringify(latest) !== JSON.stringify(item)) {
      throw Error('This reference changed. Reopen the editor to see its latest version.')
    }
    const text = (name: string) => String(data.get(name) ?? '').trim()
    const all = (name: string) => data.getAll(name).map(String)
    const tags = text('tags') === item.tags.join(', ') ? item.tags : uniqueNames(text('tags').split(','))
    if (!text('title')) throw Error('Enter a title.')
    if (tags.length > 40 || tags.some(tag => tag.length > 64)) {
      throw Error('Use up to 40 tags of 64 characters each.')
    }
    return edit({ type: 'edit', id: item.id, metadata: {
      title: text('title'), source: text('source'), notes: text('notes'), prompt: text('prompt'),
      favourite: data.has('favourite'), categories: all('categories'), styles: all('styles'),
      themes: all('themes'), collections: all('collections'), tags,
    } })
  }
  return (
    <FormDialog title="Edit reference" submit="Save changes" dismiss={dismiss} save={save}>
      <label>Title<input name="title" defaultValue={item.title} required maxLength={160} /></label>
      <label className="ins-option"><input type="checkbox" name="favourite"
        defaultChecked={item.favourite} /> Favourite</label>
      {Object.entries(fields).map(([name, values]) => {
        const key = name as keyof typeof fields
        return <details key={key} name={key} open={key === 'collections'}>
          <summary>{labels[key]}</summary>
          <div>{values.length ? values.map(value => (
            <label key={value} className="ins-option">
              <input name={key} type="checkbox" value={value} defaultChecked={item[key].includes(value)} />
              {value}
            </label>
          )) : <p>Create a moodboard in Collections to group references.</p>}</div>
        </details>
      })}
      <label>Tags<input name="tags" defaultValue={item.tags.join(', ')} placeholder="Separate tags with commas" /></label>
      <label>Source or credit<textarea rows={2} name="source" defaultValue={item.source} maxLength={1000} /></label>
      <label>Notes<textarea name="notes" rows={3} defaultValue={item.notes} maxLength={4000} /></label>
      <label>Generation prompt<textarea rows={3} name="prompt" defaultValue={item.prompt} maxLength={8000} /></label>
    </FormDialog>
  )
}

export function EditableGallery({ library, edit, items }: GalleryProps) {
  const [editing, setEditing] = useState<Item>()
  return <>
    <Gallery items={items} edit={edit} library={library} onEdit={setEditing} />
    {editing && <Editor item={editing} library={library} edit={edit} dismiss={() => setEditing(undefined)} />}
  </>
}

function Boards({ library, edit, selected, choose }: Context & { selected: string; choose: (name: string) => void }) {
  const [dialog, setDialog] = useState<BoardAction>()
  const counts = useMemo(() => {
    const result = new Map<string, number>()
    for (const item of library.items) for (const name of item.collections) result.set(name, (result.get(name) ?? 0) + 1)
    return result
  }, [library.items])
  async function save(data: FormData) {
    if (!dialog) return false
    const next = dialog.action === 'Delete' ? null : String(data.get('name')).trim().normalize('NFC')
    if (next !== null) {
      if (!next) throw Error('Enter a collection name.')
      if (library.collections.some(name => name !== dialog.name && name.toLowerCase() === next.toLowerCase())) {
        throw Error('This collection name is already taken.')
      }
    }
    if (!await edit({ type: 'collection', name: dialog.name, next })) return false
    choose(next ?? '')
    return true
  }
  return (
    <section className="ins-boards" aria-label="Moodboards">
      <div className="ins-board-row">
        <strong>Moodboards</strong>
        <Button size="sm" data-ins-new-collection onClick={() => setDialog({ action: 'Create', name: '' })}>
          <FolderPlus /> New collection
        </Button>
        {selected && <>
          <Button size="sm" variant="outline" data-ins-rename onClick={() => setDialog({ action: 'Rename', name: selected })}>
            <Pencil /> Rename
          </Button>
          <Button size="sm" variant="outline" data-ins-delete onClick={() => setDialog({ action: 'Delete', name: selected })}>
            <Trash2 /> Delete
          </Button>
        </>}
      </div>
      <div className="ins-board-list">
        <button type="button" data-ins-collection="" aria-pressed={!selected} onClick={() => choose('')}>
          All references <span>{library.items.length}</span>
        </button>
        {library.collections.map(name =>
          <button type="button" key={name} data-ins-collection={name} aria-pressed={name === selected}
            onClick={() => choose(name)} title={name}><strong>{name}</strong><span>{counts.get(name) ?? 0}</span></button>
        )}
      </div>
      <p>Open All references and use the pencil on a card to add it to one or more collections.</p>
      {dialog && <FormDialog board title={dialog.action + ' collection'} dismiss={() => setDialog(undefined)}
        submit={dialog.action + ' collection'} save={save}>
        {dialog.action === 'Delete'
          ? <p>Delete “{dialog.name}”? All its references stay in the library.</p>
          : <label>Name<input name="name" required maxLength={64} defaultValue={dialog.name} /></label>}
      </FormDialog>}
    </section>
  )
}

export function Organise({ library, edit, tab, category, selection, scope = library.items }: Context & {
  tab: 'Discover' | 'Collections' | 'Favourites' | 'Categories'
  category?: string
  scope?: Item[]
  selection?: [Filters, (filters: Filters) => void] | undefined
}) {
  const local = useState<Filters>({})
  const [filters, filter] = selection ?? local
  const [query, search] = useState('')
  const [expanded, expand] = useState(false)
  const options: Record<Facet, string[]> = {
    categories, themes, styles, kind: ['Image', 'GIF', 'Video'], collections: library.collections,
    tags: useMemo(() => uniqueNames(library.items.flatMap(item => item.tags)).sort(), [library.items]),
  }
  const active = facets.filter(key => filters[key])
  const items = useMemo(() => references(scope,
    category ? { ...filters, categories: category } : filters, query, tab === 'Favourites'),
    [scope, filters, category, query, tab])
  return (
    <div className="ins-organise">
      {tab === 'Collections' && <Boards library={library} edit={edit} selected={filters.collections ?? ''}
        choose={name => { filter({ collections: name }); search('') }} />}
      <div className="ins-search">
        <label><Search size={16} /><input type="search" aria-label="Search references" data-ins-search
          placeholder="Search titles, tags, notes and prompts" value={query} onChange={e => search(e.target.value)} /></label>
        <Button variant="outline" aria-expanded={expanded} data-ins-filters onClick={() => expand(!expanded)}>
          <SlidersHorizontal /> Filters {active.length || ''}
        </Button>
        {(active.length > 0 || query) && <Button variant="outline" data-ins-reset
          onClick={() => { search(''); filter({}) }}>{category ? 'Clear search filters' : 'Clear all'}</Button>}
      </div>
      {expanded && <div className="ins-facets">
        {facets.filter(key => !category || !['categories', 'styles', 'themes'].includes(key)).map(key => (
          <select aria-label={labels[key]} key={key} data-ins-filter={key} value={filters[key] ?? ''}
            onChange={e => filter({ ...filters, [key]: e.target.value })}>
            <option value="">All {labels[key].toLowerCase()}</option>
            {options[key].map(value => <option key={value}>{value}</option>)}
          </select>
        ))}
      </div>}
      <EditableGallery items={items} library={library} edit={edit} />
    </div>
  )
}
