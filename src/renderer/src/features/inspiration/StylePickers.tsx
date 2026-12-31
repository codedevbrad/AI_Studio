import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, MoonStar, Paintbrush, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { families, styles, themes, type Item } from '../../../../shared/inspiration'
import { filterStyles, themeGroups, type StyleSelection } from './styleFilters'
import './stylePickers.css'

const pickers = {
  style: { label: 'Art style', empty: 'All styles', icon: Paintbrush },
  theme: { label: 'Thematic style', empty: 'All themes', icon: MoonStar },
}
type Kind = keyof StyleSelection
type PickerGroup = { name: string; entries: { name: string; games: string; description?: string }[] }
const styleEntries = families.flatMap(family => family.entries)
interface Props {
  items: Item[]
  category: string
  choice: StyleSelection
  change: (selection: StyleSelection) => void
}

export function StylePickers(props: Props) {
  const [open, setOpen] = useState<Kind>()
  return (
    <section className="ins-pickers" aria-label="Style filters">
      {(['style', 'theme'] as const).map(kind => {
        const { label, icon: Icon, empty } = pickers[kind]
        return (
          <button key={kind} type="button" className="ins-picker" data-ins-picker={kind}
            aria-haspopup="dialog" data-active={!!props.choice[kind]} onClick={() => setOpen(kind)}>
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <Icon className="text-primary" size={16} />{label}
            </span>
            <strong>{props.choice[kind] || empty}</strong>
            <span className="ins-picker-arrow"><ChevronDown size={18} /></span>
          </button>
        )
      })}
      {open && <PickerDialog {...props} kind={open} close={() => setOpen(undefined)} />}
    </section>
  )
}

function PickerDialog({ items, category, choice, change, kind, close }: Props & { kind: Kind; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const art = kind === 'style'
  const groups: PickerGroup[] = art ? families : themeGroups
  const [draft, setDraft] = useState(choice[kind])
  const [index, browse] = useState(() => {
    const active = groups.findIndex(group => (art && group.name === draft) ||
      group.entries.some(option => option.name === draft))
    return active >= 0 ? active : art ? 1 : 0
  })
  const group = groups[index]!
  const selection = styleEntries.find(entry => entry.name === draft)
  const count = useMemo(() => {
    const filtered = filterStyles(items, { ...choice, [kind]: draft })
    return category ? filtered.filter(item => item.categories.includes(category)).length : filtered.length
  }, [items, category, choice, kind, draft])

  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return (
    <dialog className="ins-style-dialog" ref={ref} aria-labelledby="ins-picker-title"
      onCancel={e => { e.preventDefault(); close() }} closedby="any" onClose={e => {
        if (!e.currentTarget.open) close()
      }}>
      <header>
        <div>
          <h2 id="ins-picker-title" className="text-xl font-semibold">
            {art ? 'Choose an art style' : 'Choose a thematic style'}
          </h2>
          <p className="text-sm text-muted-foreground">
            {art ? groups.length + ' families · ' + styles.length + ' styles'
              : themes.length + ' themes · Game examples under each theme'}
          </p>
        </div>
        <Button variant="outline" size="sm" aria-label="Close" onClick={close}><X /></Button>
      </header>
      <div className="ins-style-body">
        <div className="ins-groups" role="group" aria-label={art ? 'Style families' : 'Theme groups'}>
          <h3>{art ? 'Style families' : 'Theme groups'}</h3>
          {groups.map((entry, i) =>
            <button key={entry.name} data-ins-group={entry.name} aria-pressed={index === i}
              onClick={() => browse(i)}>
              {entry.name}<span>{entry.entries.length}</span>
            </button>)}
        </div>
        <section className="ins-choice-area">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">{group.name}</h3>
            {art && <button className="ins-style-link" data-ins-whole-family aria-pressed={draft === group.name}
              onClick={() => setDraft(draft === group.name ? '' : group.name)}>
              {draft === group.name ? <><Check size={15} /> Whole family selected</> : 'Select whole family'}
            </button>}
          </div>
          <div className="ins-options">
            {group.entries.map(entry =>
              <button key={entry.name} data-ins-option={entry.name} aria-pressed={draft === entry.name}
                onClick={() => setDraft(draft === entry.name ? '' : entry.name)}>
                <strong>{entry.name}</strong>
                <span>{entry.description ?? entry.games}</span>
              </button>)}
          </div>
        </section>
      </div>
      <footer>
        <div aria-live="polite" className="ins-selection">
          <strong>{draft || pickers[kind].empty}</strong> · {count} {count === 1 ? 'reference' : 'references'}
          {selection && <> · {selection.games}</>}
        </div>
        <button className="ins-style-link mr-auto" onClick={() => setDraft('')}>{pickers[kind].empty}</button>
        <Button variant="outline" data-ins-cancel onClick={close}>Cancel</Button>
        <Button data-ins-apply onClick={() => { change({ ...choice, [kind]: draft }); close() }}>Apply</Button>
      </footer>
    </dialog>
  )
}
