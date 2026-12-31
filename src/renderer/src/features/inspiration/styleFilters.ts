import { aesthetics, families, styles, type Item } from '../../../../shared/inspiration'

export type StyleSelection = { style: string; theme: string }

function group(name: string, entries: string[]) {
  return { name, entries: aesthetics.filter(entry => entries.includes(entry.name)) }
}

export const themeGroups = [
  group('Fantasy & folklore', [
    'High Fantasy', 'Dark Fantasy', 'Gothic', 'Grimdark', 'Medieval', 'Mythological', 'Fairy Tale',
  ]),
  group('Cozy & whimsical', ['Whimsical', 'Cozy', 'Cottagecore']),
  group('Speculative worlds', [
    'Cyberpunk', 'Steampunk', 'Dieselpunk', 'Solarpunk', 'Atompunk', 'Biopunk', 'Retrofuturism', 'Synthwave',
  ]),
  group('Science fiction', ['Cassette Futurism', 'Space Opera', 'Hard Sci-Fi', 'Post-Apocalyptic', 'Biomechanical']),
  group('Places & eras', ['Industrial', 'Brutalist', 'Art Deco', 'Art Nouveau', 'Noir', 'Western']),
  group('Horror & dreams', ['Cosmic Horror', 'Psychological Horror', 'Liminal', 'Psychedelic', 'Dreamlike']),
]

const familyStyles = new Map(families.map(family => [
  family.name, new Set(family.entries.map(entry => entry.name)),
]))

export function filterStyles(items: Item[], { style, theme }: StyleSelection): Item[] {
  const family = familyStyles.get(style)
  return items.filter(item =>
    (!theme || item.themes.includes(theme)) &&
    (!style || (family ? item.styles.some(name => family.has(name)) : item.styles.includes(style))),
  )
}

// A family broadens browsing, but it never implies a particular import tag.
export function selectedStyles({ style }: StyleSelection): string[] {
  return styles.includes(style) ? [style] : []
}

export function categoryCounts(items: Item[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const item of items) {
    for (const name of new Set(item.categories)) counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return counts
}
