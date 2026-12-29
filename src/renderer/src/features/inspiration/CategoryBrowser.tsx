import { useMemo, useState } from 'react'
import { ArrowLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { categories } from '../../../../shared/inspiration'
import type { GalleryProps } from './Gallery'
import { Organise } from './Organise'

const cards: Record<string, [string, string]> = {
  'Art Direction': ['🎨', "Define the game's visual identity"],
  Environments: ['🌍', 'Inspire the game world'],
  Architecture: ['🏛️', 'Buildings and constructed spaces'],
  Characters: ['🧑', 'People, costumes and appearances'],
  Creatures: ['🐉', 'Wildlife, enemies and monsters'],
  'Weapons & Equipment': ['⚔️', 'Usable items and gear'],
  'Vehicles & Machinery': ['🚗', 'Transport and mechanical designs'],
  'Props & Objects': ['🪑', 'World-building details'],
  'Materials & Textures': ['🧱', 'Surface appearance and detail'],
  Lighting: ['💡', 'Illumination, colour and shadows'],
  'Mood & Atmosphere': ['🌫️', 'Emotional tone and ambience'],
  'Visual Effects': ['✨', 'Dynamic visual elements'],
  Animation: ['🏃', 'Movement and physical behaviour'],
  'UI & UX': ['🖥️', 'Interfaces and player interaction'],
  'Level Design': ['🗺️', 'Spatial layout and gameplay spaces'],
  Cinematics: ['🎬', 'Camera, framing and storytelling'],
  'General Inspiration': ['📌', "Ideas that don't yet have a home"],
}

type Props = Pick<GalleryProps, 'library' | 'edit'> & {
  category: string
  choose: (name: string) => void
}

export function CategoryBrowser({ library, edit, category, choose }: Props) {
  const [last, setLast] = useState('')
  const counts = useMemo(() => {
    const totals = new Map<string, number>()
    for (const item of library.items) {
      for (const name of item.categories) totals.set(name, (totals.get(name) ?? 0) + 1)
    }
    return totals
  }, [library.items])

  if (category) return (
    <section className="grid gap-4" aria-label={category}>
      <div className="flex flex-wrap items-center gap-4">
        <Button autoFocus variant="outline" size="sm" data-ins-all-categories
          onClick={() => { setLast(category); choose('') }}>
          <ArrowLeft /> All categories
        </Button>
        <h2 className="text-lg font-semibold"><span aria-hidden="true">{cards[category]?.[0]}</span> {category}</h2>
      </div>
      <Organise library={library} edit={edit} tab="Categories" category={category} />
    </section>
  )

  return (
    <section className="ins-categories" aria-label="Browse categories">
      {categories.map(name => {
        const [icon, purpose] = cards[name] ?? ['📌', '']
        const count = counts.get(name) ?? 0
        return (
          <button type="button" key={name} data-ins-category={name} autoFocus={last === name}
            onClick={() => choose(name)}>
            <span className="flex items-center gap-2">
              <span aria-hidden="true" className="mr-auto text-3xl">{icon}</span>
              <span className="text-xs tabular-nums">{count} {count === 1 ? 'reference' : 'references'}</span>
              <ChevronRight aria-hidden="true" size={16} />
            </span>
            <strong className="mt-3 text-base font-semibold text-foreground">{name}</strong>
            <span className="text-sm">{purpose}</span>
          </button>
        )
      })}
    </section>
  )
}
