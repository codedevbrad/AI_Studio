import type { Item } from '../../../../shared/inspiration'

export const facets = ['categories', 'styles', 'themes', 'tags', 'collections', 'kind'] as const
export type Facet = typeof facets[number]
export type Filters = Partial<Record<Facet, string>>

const normal = (value: string) => value.trim().normalize('NFC').toLowerCase()

export function uniqueNames(values: string[]) {
  const result = new Map<string, string>()
  for (const raw of values) {
    const name = raw.trim().normalize('NFC')
    const key = normal(name)
    if (key && !result.has(key)) result.set(key, name)
  }
  return [...result.values()]
}

export function references(items: Item[], filters: Filters, query: string, favourites: boolean) {
  const words = normal(query).split(/\s+/).filter(Boolean)
  return items.filter(item => {
    if (favourites && !item.favourite) return false
    for (const facet of facets) {
      const value = filters[facet]
      if (!value) continue
      if (facet === 'kind') {
        if (item.kind !== value) return false
      } else if (facet === 'tags') {
        if (!item.tags.some(tag => normal(tag) === normal(value))) return false
      } else if (!item[facet].includes(value)) return false
    }
    if (!words.length) return true
    const text = normal([
      item.title, item.source, item.prompt, item.notes, item.kind, ...item.tags,
      ...item.categories, ...item.styles, ...item.themes, ...item.collections,
    ].join(' '))
    return words.every(word => text.includes(word))
  })
}
