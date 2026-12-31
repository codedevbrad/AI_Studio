import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ArrowRight, LayoutGrid, List, MessageSquare, Plus, Tag, X } from 'lucide-react'
import { useDraft } from '@/app/drafts'
import { useSelection } from '@/app/selection'
import { Button } from '@/components/ui/button'
import { DevHeader, DevLayout } from '@/features/DevHeader'
import type { IdeasCommand, IdeasSnapshot, IdeaStatus } from '../../../../shared/ideas'
import { IdeaBoard } from './IdeaBoard'
import { IdeaDialog, type Editor } from './IdeaDialog'
import './ideas.css'

const filterValue = (name: string) => /^_*create$/.test(name) ? '_' + name : name

export function Ideas() {
  const [params, setParams] = useSearchParams()
  const [data, setData] = useState<IdeasSnapshot>()
  const [error, setError] = useState('')
  const [list, setList] = useState(false)
  const [category, setCategory] = useState('')
  const [title, setTitle] = useState('')
  const [modal, setModal] = useState<Editor>()
  const [busy, setBusy] = useState(false)
  const [deleted, setDeleted] = useState<string>()
  const [notice, setNotice] = useState('')
  const pending = useRef(false)
  const sequence = useRef(0)
  const selected = params.get('idea')
  const idea = data?.ideas.find(item => item.id === selected)
  const editor: Editor | undefined = idea
    ? { kind: 'idea', category: idea.category, status: idea.status, idea }
    : modal
  const editing = !!editor && editor.kind !== 'capture'
  useSelection(idea?.title)
  useDraft(!!title.trim())

  const refresh = useCallback(async () => {
    if (pending.current) return
    const id = ++sequence.current
    try {
      const reply = await window.studio.ideas({ type: 'list' })
      if (id !== sequence.current) return
      if (reply.ok) {
        setData(reply.snapshot)
        setError('')
      } else setError(reply.error)
    } catch {
      if (id === sequence.current) setError('Could not read Dev Ideas. Retry or restart AI Studio.')
    }
  }, [])

  useEffect(() => {
    const invalidate = () => { sequence.current++ }
    void refresh()
    return invalidate
  }, [refresh])
  useEffect(() => {
    if (editing) return
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [refresh, editing])

  function close() {
    setModal(undefined)
    setError('')
    if (selected) setParams({}, { replace: true })
  }
  async function save(command: IdeasCommand) {
    if (pending.current) return
    pending.current = true
    const id = ++sequence.current
    setBusy(true)
    setError('')
    try {
      const reply = await window.studio.ideas(command)
      if (id !== sequence.current) return
      if (!reply.ok) {
        setError(reply.error)
        // A Codex capture can advance the revision while the editor is open.
        const latest = await window.studio.ideas({ type: 'list' })
        if (latest.ok && id === sequence.current) setData(latest.snapshot)
        return
      }
      setData(reply.snapshot)
      if (command.type === 'category') setCategory(reply.snapshot.categories.at(-1) ?? '')
      if (command.type === 'delete') setDeleted(command.id)
      if (command.type === 'undo') setDeleted(undefined)
      if (command.type === 'add' && !editor) setTitle('')
      if ((command.type === 'add' || command.type === 'edit') && category && command.category)
        setCategory(command.category)
      if (command.type === 'rank') {
        const item = reply.snapshot.ideas.find(i => i.id === command.id)
        if (item) {
          const peers = reply.snapshot.ideas.filter(i => i.category === item.category)
          setNotice(item.title + ' ranked ' + (peers.indexOf(item) + 1) + ' in ' + item.category)
        }
      }
      if (editor) close()
    } catch {
      setError('Could not confirm the save. Refresh Ideas to check.')
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  function add(status: IdeaStatus) {
    setModal({ kind: 'idea', category: category || 'General', status })
  }
  return (
    <DevLayout sidebar={data && <>
      <h3>Categories</h3>
      <div className="game-pages" role="group" aria-label="Idea categories">
        {['', ...data.categories].map(name => (
          <button key={name} disabled={busy} aria-pressed={name === category}
            className={name === category ? 'active' : ''} title={name || 'All categories'}
            onClick={() => setCategory(name)}>
            <Tag /><span className="truncate">{name || 'All categories'}</span>
          </button>
        ))}
      </div>
    </>}>
      <DevHeader>
        <Button onClick={() => add('inbox')} disabled={!data || busy}><Plus /> New idea</Button>
      </DevHeader>
      {!editor && error && (
        <div className="flex gap-3 items-center text-destructive" role="alert">
          {error}<Button variant="outline" onClick={refresh}>Refresh Ideas</Button>
        </div>
      )}
      {!data && !error && <p role="status">Reading Dev Ideas…</p>}
      {data && <>
        <div className="idea-tools">
          <div role="group" aria-label="Idea view">
            <button aria-pressed={!list} onClick={() => setList(false)}><LayoutGrid/> Board</button>
            <button aria-pressed={list} onClick={() => setList(true)}><List/> List</button>
          </div>
          <select aria-label="Filter by category" value={filterValue(category)} disabled={busy}
            onChange={event => {
              const value = event.target.value
              if (value === 'create') setModal({ kind: 'category' })
              else setCategory(data.categories.find(name => filterValue(name) === value) ?? '')
            }}>
            <option value="">All categories</option>
            {data.categories.map(name => <option key={name} value={filterValue(name)}>{name}</option>)}
            <option value="create">＋ New category</option>
          </select>
          <form onSubmit={event => {
            event.preventDefault()
            if (title.trim()) void save({ type: 'add', title: title.trim(), category: category || 'General', revision: data.revision })
          }}>
            <input aria-label="Quick idea title" placeholder="Type an idea for Inbox…" required maxLength={160}
              readOnly={busy} value={title} onChange={event => setTitle(event.target.value)} />
            <button type="button" aria-label="Capture from Codex" title="How to add an idea from Codex"
              onClick={() => setModal({kind: 'capture'})}><MessageSquare/></button>
            <button type="submit" aria-label="Add to Inbox" disabled={busy || !title.trim()}><ArrowRight/></button>
          </form>
        </div>
        {selected && !idea && <p role="alert">This idea is unavailable. <button className="underline" onClick={close}>Dismiss</button></p>}
        {deleted && <div className="panel flex items-center gap-3 px-3 py-2" role="status">
          Idea deleted
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void save({ type: 'undo', id: deleted, revision: data.revision })}>Undo</Button>
          <button className="ml-auto" aria-label="Dismiss" onClick={() => setDeleted(undefined)}><X size={16}/></button>
        </div>}
        <IdeaBoard data={data} category={category} list={list} busy={busy} save={save} add={add}
          edit={item => setModal({kind:'idea', idea:item, category:item.category, status:item.status})} />
        <p role="status" className="sr-only">{notice}</p>
        {editor && <IdeaDialog data={data} editor={editor} busy={busy} error={error} close={close} save={save}/>}
      </>}
    </DevLayout>
  )
}
