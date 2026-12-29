import { useMemo } from 'react'
import { BookOpen, ImagePlus, Palette } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { families, aesthetics, type Edit, type Library } from '../../../../shared/inspiration'
import { EditableGallery } from './Organise'
import { references } from './filters'
import './direction.css'

export interface DirectionChoice { family: number; style: string; theme: string }
export const initialDirection = { family: 1, style: 'Hand-Painted', theme: '' }

export function Direction({ library, edit, choice, change, add }: {
  library: Library
  edit: (cmd: Edit) => Promise<boolean>
  choice: DirectionChoice
  change: (next: DirectionChoice) => void
  add: () => void
}) {
  const { family, style, theme } = choice
  const group = families[family]!
  const entry = group.entries.find(e => e.name === style)!
  const aesthetic = aesthetics.find(t => t.name === theme)
  const items = useMemo(() => references(library.items, { styles: style, themes: theme }, '', false),
    [library.items, style, theme])
  const counts = useMemo(() => {
    const totals = new Map<string, number>()
    for (const item of library.items) {
      if (theme && !item.themes.includes(theme)) continue
      for (const label of item.styles) totals.set(label, (totals.get(label) ?? 0) + 1)
    }
    return totals
  }, [library.items, theme])

  return (
    <section className="ins-direction" aria-label="Art direction explorer">
      <div className="ins-fields">
        <label>Style family
          <select value={family} data-ins-family onChange={e => {
            const index = Number(e.target.value)
            change({ ...choice, family: index, style: families[index]!.entries[0]!.name })
          }}>
            {families.map((f, i) => <option key={f.name} value={i}>{f.name} · {f.entries.length} styles</option>)}
          </select>
        </label>
        <label>Thematic aesthetic
          <select data-ins-theme value={theme} onChange={e => change({ ...choice, theme: e.target.value })}>
            <option value="">All themes</option>
            {aesthetics.map(a => <option key={a.name}>{a.name}</option>)}
          </select>
        </label>
      </div>
      <div className="ins-explorer">
        <div className="panel ins-style-list" role="group" aria-label={group.name}>
          {group.entries.map(option => <button key={option.name} aria-pressed={style === option.name}
            data-ins-style={option.name} onClick={() => change({ ...choice, style: option.name })}>
            {option.name}<span>{counts.get(option.name) ?? 0}</span>
          </button>)}
        </div>
        <div className="min-w-0">
          <div className="panel ins-style-detail">
            <p className="flex items-center gap-2 text-xs font-semibold text-primary"><Palette size={16} />{group.name}</p>
            <h2 className="mt-2 text-2xl font-semibold">{style}</h2>
            <p className="mt-1 text-sm">{entry.description}</p>
            <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
              <BookOpen size={16} className="shrink-0" />{entry.games}
            </p>
            {aesthetic && <p className="mt-2 text-sm"><strong>{theme}</strong> · {aesthetic.games}</p>}
            <Button className="mt-5" size="sm" variant="outline" onClick={add}><ImagePlus /> Add to this style</Button>
          </div>
          {items.length ? <EditableGallery items={items} library={library} edit={edit} /> :
            <p className="mt-4 rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              No references yet for {style}{theme && ' · ' + theme}. Add media here or edit a reference in Discover.
            </p>}
        </div>
      </div>
    </section>
  )
}
