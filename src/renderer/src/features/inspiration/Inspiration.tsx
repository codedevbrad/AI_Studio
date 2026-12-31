import { useEffect, useEffectEvent, useState } from 'react'
import { useSearchParams } from 'react-router'
import type { Filters } from './filters'
import { useSelection } from '@/app/selection'
import { Frame } from '@/app/Frame'
import { ImagePlus, Images, Sparkles, Compass, LayoutGrid, FolderHeart, Folder, Heart } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { metadata } from '../../../../shared/inspiration'
import { useInspiration } from './useInspiration'
import { LibraryFeedback } from './LibraryStorage'
import { AddMedia } from './AddMedia'
import { selectedStyles, type StyleSelection } from './styleFilters'
import { Generate } from './Generate'
import { Organise } from './Organise'
import { CategoryBrowser } from './CategoryBrowser'
import './inspiration.css'

const tabs = { Discover: Compass, Categories: LayoutGrid, Collections: FolderHeart, Favourites: Heart }

export function Inspiration() {
  const state = useInspiration()
  const { library, busy } = state
  const [files, setFiles] = useState<File[] | null>(null)
  const [generate, setGenerate] = useState(false)
  const [choice, setChoice] = useState<StyleSelection>({ style: '', theme: '' })
  const [params, setParams] = useSearchParams()
  const tab = (Object.keys(tabs) as Array<keyof typeof tabs>).find(name => name === params.get('view')) ?? 'Discover'
  const [filters, setFilters] = useState<Filters>({})
  useSelection(tab)
  function openView(view: keyof typeof tabs, collection = '') {
    setFiles(null)
    setCategory('')
    setFilters(collection ? { collections: collection } : {})
    setParams(view === 'Discover' ? {} : { view })
  }
  const [category, setCategory] = useState('')
  const selected = metadata('')
  if (tab === 'Categories') {
    if (category) selected.categories = [category]
    selected.styles = selectedStyles(choice)
    if (choice.theme) selected.themes = [choice.theme]
  }
  const [over, setOver] = useState(false)

  const paste = useEffectEvent((event: ClipboardEvent) => {
    if (busy || files || generate || document.querySelector('dialog[open]') ||
        event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
    if (Array.from(event.clipboardData?.items ?? []).some(item => item.type.startsWith('image/'))) {
      event.preventDefault()
      void state.run({ type: 'paste', metadata: { ...selected, source: 'Clipboard' } })
    }
  })
  useEffect(() => {
    const listen = (event: ClipboardEvent) => paste(event)
    document.addEventListener('paste', listen)
    return () => document.removeEventListener('paste', listen)
  }, [])

  return (
    <Frame sidebar={<>
      <h2>Library</h2>
      <div className="game-pages" role="group" aria-label="Library view">
        {(Object.keys(tabs) as Array<keyof typeof tabs>).map(name => {
          const Icon = tabs[name]
          return <button key={name} data-ins-tab={name} aria-pressed={name === tab}
            className={name === tab ? 'active' : ''}
            onClick={() => openView(name)}><Icon /> {name}</button>
        })}
      </div>
      {!!library?.collections.length && <>
        <h3>Moodboards</h3>
        <div className="game-pages">
          {library.collections.map(name => {
            const active = tab === 'Collections' && filters.collections === name
            return <button key={name} title={name} aria-pressed={active} className={active ? 'active' : ''}
              onClick={() => openView('Collections', name)}>
              <Folder /><span className="truncate">{name}</span>
            </button>
          })}
        </div>
      </>}
    </>}>
    <div className="ins-page" data-ins-ready={library ? true : undefined} data-over={over}
      onDragOver={e => {
        e.preventDefault()
        if (e.dataTransfer.types.includes('Files')) setOver(true)
      }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false) }}
      onDrop={e => {
        e.preventDefault()
        setOver(false)
        if (!busy && e.dataTransfer.files.length) setFiles(Array.from(e.dataTransfer.files))
      }}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h1 className="text-3xl font-semibold tracking-tight">Inspiration</h1>
          <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground"><Images size={15} /> Studio library · Drop files or paste an image</p>
        </div>
        <Button data-ins-generate variant="outline" disabled={!library || busy} onClick={() => setGenerate(true)}><Sparkles /> Generate with Codex</Button>
        <Button disabled={!library || busy} onClick={() => setFiles([])}><ImagePlus /> Add media</Button>
      </div>
      {generate && <Generate state={state} initial={selected} close={() => setGenerate(false)} />}
      {files && <AddMedia initial={selected} state={state} close={() => setFiles(null)} files={files} />}
      <LibraryFeedback state={state} />
      {library && (tab === 'Categories'
        ? <CategoryBrowser library={library} edit={state.edit} category={category}
            choice={choice} change={setChoice} choose={name => { setFiles(null); setCategory(name) }} />
        : <Organise key={tab} library={library} edit={state.edit} tab={tab}
            selection={tab === 'Collections' ? [filters, setFilters] : undefined} />)}
    </div>
    </Frame>
  )
}
