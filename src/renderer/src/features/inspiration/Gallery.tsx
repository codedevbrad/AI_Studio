import { useState } from 'react'
import { Columns3, Film, Heart, LayoutGrid, Pencil, Play } from 'lucide-react'
import type { Edit, Item, Library } from '../../../../shared/inspiration'
import { Poster, Viewer } from './Viewer'
import './gallery.css'

export interface GalleryProps {
  items: Item[]
  library: Library
  edit: (command: Edit) => Promise<boolean>
  onEdit?: (item: Item) => void
}

export function Gallery({ items, library, edit, onEdit }: GalleryProps) {
  const [layout, setLayout] = useState<'grid' | 'masonry'>('masonry')
  const [size, setSize] = useState(236)
  const [selected, select] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const index = items.findIndex(item => item.id === selected)
  const current = items[index]
  if (selected && !current) select('')

  async function toggle(item: Item) {
    if (busy) return
    setBusy(true)
    setError('')
    const { title, categories, styles, themes, tags, collections, source, prompt, notes, favourite } = item
    try {
      const saved = await edit({ type: 'edit', id: item.id, metadata: {
        title, categories, styles, themes, tags, collections, source, prompt, notes, favourite: !favourite,
      } })
      if (!saved) throw Error()
    } catch {
      setError('Could not update favourites. Refresh and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="ins-gallery" aria-label="Reference gallery">
      <div className="ins-gallery-toolbar">
        <span aria-live="polite">{items.length} {items.length === 1 ? 'reference' : 'references'}</span>
        <input type="range" data-ins-size aria-label="Thumbnail size" min={150} max={390} step={2}
          value={size} onChange={e => setSize(e.target.valueAsNumber)} />
        <div role="group" aria-label="Gallery layout">
          <button type="button" data-ins-layout="grid" aria-label="Grid" title="Grid" aria-pressed={layout === 'grid'}
            onClick={() => setLayout('grid')}><LayoutGrid /></button>
          <button type="button" data-ins-layout="masonry" aria-label="Masonry" title="Masonry"
            aria-pressed={layout === 'masonry'} onClick={() => setLayout('masonry')}><Columns3 /></button>
        </div>
      </div>
      {error && !current && <p role="alert">{error}</p>}
      {!items.length ? (
        <div className="ins-gallery-empty" data-new={!library.items.length}>
          <LayoutGrid size={28} aria-hidden="true" />
          <strong>{library.items.length ? 'No matching references' : 'Your reference library is empty'}</strong>
          <p>{library.items.length
            ? 'Check your filters or add references to this view.'
            : 'Import images, GIFs or videos to start building a visual library.'}</p>
        </div>
      ) : (
        <ul className={'ins-wall ins-' + layout} style={layout === 'grid'
          ? { gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, ' + size + 'px), 1fr))' }
          : { columnWidth: size }}>
          {items.map(item => (
            <li key={item.id} data-ins-card={item.id}>
              <button type="button" className="ins-open" data-ins-open={item.id}
                aria-label={'Open ' + item.title} onClick={() => { setError(''); select(item.id) }}>
                <Poster key={library.root + item.hash} item={item} />
                {item.kind !== 'Image' && <span className="ins-motion">
                  {item.kind === 'GIF' ? <Play /> : <Film />}{item.kind}
                </span>}
                <span className="ins-card-caption">
                  <strong>{item.title}</strong>
                  <small>{item.categories[0] ?? item.styles[0] ?? item.kind}</small>
                </span>
              </button>
              <button type="button" className="ins-heart" data-ins-favourite={item.id}
                aria-label={'Favourite ' + item.title} aria-pressed={item.favourite} disabled={busy}
                onClick={() => void toggle(item)}><Heart /></button>
              {onEdit && <button type="button" className="ins-edit" data-ins-edit={item.id}
                disabled={busy} aria-label={'Edit ' + item.title} onClick={() => onEdit(item)}><Pencil /></button>}
            </li>
          ))}
        </ul>
      )}
      {current && <Viewer item={current} count={items.length} index={index} error={error}
        close={() => { setError(''); select('') }}
        move={by => { setError(''); select(items[(index + by + items.length) % items.length]!.id) }}
        favourite={() => void toggle(current)} busy={busy}
        edit={onEdit ? () => onEdit(current) : undefined} />}
    </section>
  )
}
