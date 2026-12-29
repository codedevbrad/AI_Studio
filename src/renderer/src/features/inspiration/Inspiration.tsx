import { useEffect, useEffectEvent, useState } from 'react'
import { ImagePlus, Images, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { metadata } from '../../../../shared/inspiration'
import { useInspiration } from './useInspiration'
import { LibraryFeedback } from './LibraryStorage'
import { AddMedia } from './AddMedia'
import { Direction, initialDirection } from './Direction'
import { Generate } from './Generate'
import { Organise } from './Organise'
import { CategoryBrowser } from './CategoryBrowser'
import './inspiration.css'

const tabs = ['Discover', 'Categories', 'Art direction', 'Collections', 'Favourites'] as const

export function Inspiration() {
  const state = useInspiration()
  const { library, busy } = state
  const [files, setFiles] = useState<File[] | null>(null)
  const [generate, setGenerate] = useState(false)
  const [choice, setChoice] = useState(initialDirection)
  const [tab, setTab] = useState<typeof tabs[number]>('Discover')
  const [category, setCategory] = useState('')
  const selected = tab === 'Art direction'
    ? { ...metadata(''), categories: ['Art Direction'], styles: [choice.style], themes: choice.theme ? [choice.theme] : [] }
    : category ? { ...metadata(''), categories: [category] } : metadata('')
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
      <div className="ins-tabs" role="group" aria-label="Library view">
        {tabs.map(name =>
          <button key={name} data-ins-tab={name} aria-pressed={name === tab}
            onClick={() => { setFiles(null); setCategory(''); setTab(name) }}>{name}</button>)}
      </div>
      {library && (tab === 'Art direction'
        ? <Direction library={library} edit={state.edit} choice={choice} change={setChoice} add={() => setFiles([])} />
        : tab === 'Categories'
          ? <CategoryBrowser library={library} edit={state.edit} category={category}
              choose={name => { setFiles(null); setCategory(name) }} />
          : <Organise key={tab} library={library} edit={state.edit} tab={tab} />)}
    </div>
  )
}
