import { useState } from 'react'
import { ImagePlus, Images } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { metadata } from '../../../../shared/inspiration'
import { useInspiration } from './useInspiration'
import { LibraryFeedback } from './LibraryStorage'
import { AddMedia } from './AddMedia'
import { Organise } from './Organise'
import './inspiration.css'

export function Inspiration() {
  const state = useInspiration()
  const { library, busy } = state
  const [files, setFiles] = useState<File[] | null>(null)
  const [tab, setTab] = useState<'Discover' | 'Collections' | 'Favourites'>('Discover')
  const [over, setOver] = useState(false)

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
      }}
      onPaste={e => {
        if (busy || files || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
        if (Array.from(e.clipboardData.items).some(item => item.type.startsWith('image/'))) {
          e.preventDefault()
          void state.run({ type: 'paste', metadata: { ...metadata(''), source: 'Clipboard' } })
        }
      }}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h1 className="text-3xl font-semibold tracking-tight">Inspiration</h1>
          <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground"><Images size={15} /> Studio library · Drop files or paste an image</p>
        </div>
        <Button disabled={!library || busy} onClick={() => setFiles([])}><ImagePlus /> Add media</Button>
      </div>
      {files && <AddMedia state={state} close={() => setFiles(null)} files={files} />}
      <LibraryFeedback state={state} />
      <div className="ins-tabs" role="group" aria-label="Library view">
        {(['Discover', 'Collections', 'Favourites'] as const).map(name =>
          <button key={name} data-ins-tab={name} aria-pressed={name === tab} onClick={() => setTab(name)}>{name}</button>)}
      </div>
      {library && <Organise key={tab} library={library} edit={state.edit} tab={tab} />}
    </div>
  )
}
