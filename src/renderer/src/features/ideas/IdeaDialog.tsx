import { useEffect, useRef, useState } from 'react'
import { MessageSquare, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Idea, IdeasCommand, IdeasSnapshot, IdeaStatus } from '../../../../shared/ideas'
import type { PhasePlan } from '../../../../shared/roadmap'

export const lanes: Record<IdeaStatus, string> = {
  inbox: 'Inbox', next: 'Next up', progress: 'In progress', done: 'Done',
}

export type Editor =
  | { kind: 'category' | 'capture' }
  | { kind: 'idea'; status: IdeaStatus; category: string; idea?: Idea }

interface Props {
  editor: Editor
  data: IdeasSnapshot
  busy: boolean
  error: string
  close: () => void
  save: (command: IdeasCommand) => void
}

function IdeaFields({ editor, data, save }: Props & { editor: Extract<Editor, {kind: 'idea'}> }) {
  const { idea, category, status } = editor
  const [chatError, setChatError] = useState('')
  const [opening, setOpening] = useState(false)
  async function openChat(id: string) {
    setChatError('')
    setOpening(true)
    try {
      const result = await window.studio.openIdeaSource(id)
      if (!result.ok) setChatError(result.error)
    } catch {
      setChatError('Could not open Codex. Search for the chat by title and date.')
    } finally {
      setOpening(false)
    }
  }
  const [plans, setPlans] = useState<PhasePlan[]>()
  useEffect(() => {
    let active = true
    void window.studio.getRoadmap().then(reply => {
      if (active) setPlans(reply.ok ? reply.plans : [])
    }).catch(() => { if (active) setPlans([]) })
    return () => { active = false }
  }, [])
  const [phase, setPhase] = useState(idea?.phase ?? '')
  const { revision } = data
  return (
    <form onSubmit={event => {
      event.preventDefault()
      const values = new FormData(event.currentTarget)
      const fields = {
        title: String(values.get('title')).trim(),
        summary: String(values.get('summary')).trim(),
        rationale: String(values.get('rationale')).trim(),
        status: values.get('status') as IdeaStatus,
        category: String(values.get('category')),
        ...(phase !== (idea?.phase ?? '') ? { phase: phase || null } : {}),
        revision,
      }
      save(idea ? { type: 'edit', id: idea.id, ...fields } : { type: 'add', ...fields })
    }}>
      <label>Title
        <input name="title" defaultValue={idea?.title} required maxLength={160} pattern=".*\S.*" />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label>Category
          <select name="category" defaultValue={category}>
            {data.categories.map(name => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label>Status
          <select name="status" defaultValue={status}>
            {Object.entries(lanes).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select>
        </label>
      </div>
      <label>Summary
        <textarea name="summary" rows={3} maxLength={1000} defaultValue={idea?.summary} />
      </label>
      <label>Rationale
        <textarea name="rationale" rows={2} maxLength={1000} defaultValue={idea?.rationale} />
      </label>
      <label>Roadmap phase
        <select name="phase" value={phase} onChange={e => setPhase(e.target.value)}>
          <option value="">No linked phase</option>
          {phase && !plans?.some(p => p.number === phase) && <option value={phase}>Phase {phase}</option>}
          {plans?.map(plan => <option key={plan.number} value={plan.number}>Phase {plan.number} · {plan.title}</option>)}
        </select>
      </label>
      {!plans?.length && <p role="status">{plans ? 'Roadmap unavailable.' : 'Reading roadmap…'}</p>}
      {idea?.source && (
        <div className="rounded-lg border p-3 text-sm wrap-anywhere">
          <strong className="flex items-center gap-2"><MessageSquare size={15}/> Codex · {idea.source.date}</strong>
          <p>{idea.source.title}</p>
          {idea.source.threadId && <Button className="mt-2" type="button" variant="outline" size="sm"
            disabled={opening} onClick={() => void openChat(idea.id)}>
            {opening ? 'Opening…' : 'Open chat'}
          </Button>}
          {chatError && <p role="alert" className="text-destructive">{chatError}</p>}
        </div>
      )}
      <div className="flex justify-end items-center gap-2">
        {idea && <Button variant="outline" type="button" className="mr-auto text-destructive"
          onClick={() => save({ type: 'delete', id: idea.id, revision })}>
          <Trash2 /> Delete idea
        </Button>}
        <Button type="submit">{idea ? 'Save changes' : 'Add idea'}</Button>
      </div>
    </form>
  )
}

export function IdeaDialog(props: Props) {
  const { editor, busy, close, save, data, error } = props
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    dialog.querySelector('input')?.focus()
    return () => dialog.close()
  }, [])
  const heading = editor.kind === 'category' ? 'New category'
    : editor.kind === 'capture' ? 'Capture from Codex'
    : editor.kind === 'idea' && editor.idea ? 'Edit idea' : 'New idea'
  return (
    <dialog ref={ref} className="idea-dialog panel" aria-labelledby="idea-heading"
      onCancel={event => { event.preventDefault(); if (!busy) close() }}>
      <div className="flex items-center justify-between mb-4">
        <h2 id="idea-heading" className="text-xl font-semibold">{heading}</h2>
        <Button size="sm" variant="outline" aria-label="Close" disabled={busy} onClick={close}><X/></Button>
      </div>
      <fieldset disabled={busy}>
        {editor.kind === 'category' && <form onSubmit={event => {
          event.preventDefault()
          const name = String(new FormData(event.currentTarget).get('name')).trim()
          save({ type: 'category', name, revision: data.revision })
        }}>
          <label>Category name<input name="name" required maxLength={40} pattern=".*\S.*" /></label>
          <Button type="submit">Create category</Button>
        </form>}
        {editor.kind === 'idea' && <IdeaFields {...props} editor={editor} />}
        {editor.kind === 'capture' && (
          <div className="grid gap-3">
            <p>In Codex, open the AI Studio workspace and describe your idea. Then say or type</p>
            <blockquote className="text-primary font-semibold">“Add that to Dev Ideas.”</blockquote>
            <p>Wait for Codex to confirm the save, then look in Inbox under General. Open the idea to find the source chat and date.</p>
            <p className="text-muted-foreground">Only request a short summary and rationale. Leave out secrets and private chat history.</p>
          </div>
        )}
      </fieldset>
      {error && <p className="mt-3 text-destructive" role="alert">{error}</p>}
    </dialog>
  )
}
