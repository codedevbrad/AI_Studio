import { useLayoutEffect, useRef, useState, type DragEvent } from 'react'
import { Check, Ellipsis, GripVertical, Link2, MessageSquare, Plus } from 'lucide-react'
import { Link } from 'react-router'
import type { Idea, IdeasCommand, IdeasSnapshot, IdeaStatus } from '../../../../shared/ideas'
import { lanes } from './IdeaDialog'

interface Props {
  data: IdeasSnapshot
  category: string
  list: boolean
  busy: boolean
  edit: (idea: Idea) => void
  add: (status: IdeaStatus) => void
  save: (command: IdeasCommand) => void
}

const colours = ['#cab7ff', '#9eceff', '#ffc594', '#a1e2ce', '#ffadcd']

export function IdeaBoard({ data, category, list, busy, add, edit, save }: Props) {
  const [dragged, setDragged] = useState<Idea>()
  const [hover, setHover] = useState<{ id: string; edge: 'before' | 'after' | 'lane' }>()
  const { revision } = data
  const moved = useRef<HTMLButtonElement | null>(null)
  useLayoutEffect(() => {
    if (!busy && moved.current) {
      moved.current.focus()
      moved.current.scrollIntoView({ block: 'nearest' })
      moved.current = null
    }
  }, [busy, revision])
  const visible = data.ideas.filter(item => !category || item.category === category)
  const ranks = new Map<string, number>()
  const totals = new Map<string, number>()
  for (const item of visible) {
    const rank = (totals.get(item.category) ?? 0) + 1
    totals.set(item.category, rank)
    ranks.set(item.id, rank)
  }
  function resetDrag() {
    setDragged(undefined)
    setHover(undefined)
  }
  function card(idea: Idea, items: Idea[]) {
    const { id, title, category, status, phase } = idea
    const rank = ranks.get(id)!
    const grip = 'Rank ' + title + ' in ' + category + '. Use up and down arrows or drag.'
    const canRank = dragged && dragged.category === category && dragged.id !== id
    function edge(event: DragEvent) {
      const rect = event.currentTarget.getBoundingClientRect()
      return event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
    }
    return (
      <article className="idea-card" key={id} data-edge={hover?.id === id ? hover.edge : undefined}
        draggable={!busy}
        onDragStart={event => {
          event.dataTransfer.effectAllowed = 'move'
          event.dataTransfer.setData('application/x-studio-idea', id)
          setDragged(idea)
        }}
        onDragEnd={resetDrag}
        onDragOver={event => {
          if (!canRank) return
          event.preventDefault()
          event.stopPropagation()
          setHover({ id, edge: edge(event) })
        }}
        onDrop={event => {
          if (!canRank) return
          event.preventDefault()
          event.stopPropagation()
          save({ type: 'rank', id: dragged.id, targetId: id, position: edge(event), revision,
            ...(!list ? { status } : {}) })
          resetDrag()
        }}>
        <button className="idea-grip" title={grip} aria-label={grip} aria-keyshortcuts="ArrowUp ArrowDown"
          onKeyDown={event => {
            if (!['ArrowUp','ArrowDown'].includes(event.key)) return
            event.preventDefault()
            const peers = items.filter(item => item.category === category)
            const up = event.key === 'ArrowUp'
            const target = peers[peers.indexOf(idea) + (up ? -1 : 1)]
            if (target && !busy) {
              moved.current = event.currentTarget
              save({ type: 'rank', id, targetId: target.id, position: up ? 'before' : 'after', revision })
            }
          }}>
          <GripVertical size={18}/>
        </button>
        <button className="idea-title" onClick={() => edit(idea)} disabled={busy}>
          {status === 'done' && <Check className="idea-check" size={18}/>}
          {(list || status === 'next') &&
            <span className="idea-rank" title={'Rank in ' + category}>{String(rank).padStart(2, '0')}</span>}
          <span>{title}</span>
        </button>
        {list && <span className="idea-status" data-status={status}>{lanes[status]}</span>}
        <span className="idea-chip" style={{background: colours[data.categories.indexOf(category) % colours.length]}}>
          {category}
        </span>
        {(idea.source || phase) && <div className="idea-meta">
          {idea.source && <span title={idea.source.title + ' · ' + idea.source.date}><MessageSquare /> Codex</span>}
          {phase && <Link draggable={false} to={'/roadmap?phase=' + encodeURIComponent(phase)}><Link2/> Phase {phase}</Link>}
        </div>}
        <button className="idea-more" aria-label={'Edit ' + title} disabled={busy} onClick={() => edit(idea)}>
          <Ellipsis size={19}/>
        </button>
      </article>
    )
  }
  if (list) return <section className="idea-list flex-1 min-h-0 overflow-auto" aria-label="Ideas list">
    {visible.length ? visible.map(item => card(item, visible)) :
      <button className="idea-empty" onClick={() => add('inbox')}><Plus /> Add an idea</button>}
  </section>

  return (
    <div className="idea-board flex-1 min-h-0 overflow-auto">
      {(Object.keys(lanes) as IdeaStatus[]).map(status => {
        const items = visible.filter(item => item.status === status)
        return (
          <section key={status} className="idea-lane" data-status={status}
            aria-label={lanes[status]} data-over={hover?.id === status}
            onDragOver={event => {
              if (!dragged || dragged.status === status) return
              event.preventDefault()
              setHover({id: status, edge:'lane'})
            }}
            onDrop={event => {
              if (!dragged || dragged.status === status) return
              event.preventDefault()
              save({ type:'edit', id: dragged.id, status, revision })
              resetDrag()
            }}>
            <div className="idea-lane-head">
              <h2 className="idea-status">{lanes[status]}</h2>
              <span className="text-muted-foreground">{items.length}</span>
              <button className="ml-auto" aria-label={'Add idea to ' + lanes[status]} disabled={busy}
                onClick={() => add(status)}><Plus size={19}/></button>
            </div>
            <div className="idea-stack">
              {items.length ? items.map(item => card(item, items)) :
                <button className="idea-empty" disabled={busy} onClick={() => add(status)}><Plus/> Add idea</button>}
            </div>
          </section>
        )
      })}
    </div>
  )
}
