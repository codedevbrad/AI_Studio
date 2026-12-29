import { expect, it } from 'vitest'
import { aesthetics, families, metadata, styles, themes, type Item } from '../src/shared/inspiration'
import {
  categoryCounts, filterStyles, selectedStyles, themeGroups,
} from '../src/renderer/src/features/inspiration/styleFilters'

function reference(id: string, styles: string[], themes: string[], categories: string[] = []): Item {
  return {
    ...metadata(id), id, styles, themes, categories, kind: 'Image', mime: 'image/png',
    path: id + '.png', bytes: 1, hash: id, created: '2026-01-01',
  }
}

const all = { style: '', theme: '' }
const cabin = reference('Cabin', ['Low Poly', 'Hand-Painted'], ['Noir', 'Cozy'], ['Lighting', 'Architecture'])
const village = reference('Village', ['Voxel'], ['Cozy'], ['Architecture'])
const street = reference('Street', ['Cinematic Realism'], ['Noir'], ['Lighting'])
const untagged = reference('Unsorted', [], [])
const items = [street, cabin, village, untagged]

it('preserves order and untagged items without filters, including an empty gallery', () => {
  expect(filterStyles(items, all)).toEqual(items)
  expect(filterStyles([], all)).toEqual([])
  expect(categoryCounts([]).size).toBe(0)
  expect(selectedStyles(all)).toEqual([])
  expect(selectedStyles({ style: 'Unknown', theme: 'Cozy' })).toEqual([])
})

it.each(families)('matches every individual style in $name without adding the whole family to imports', family => {
  const gallery = styles.map(style => reference(style, [style], []))
  const selection = { ...all, style: family.name }
  expect(filterStyles(gallery, selection).map(item => item.id)).toEqual(family.entries.map(entry => entry.name))
  expect(selectedStyles(selection)).toEqual([])
  for (const { name: style } of family.entries) {
    const exact = { ...all, style }
    expect(filterStyles(gallery, exact).map(item => item.id)).toEqual([style])
    expect(selectedStyles(exact)).toEqual([style])
  }
})

it('uses the six approved groups, each shared theme and its examples exactly once', () => {
  expect(themeGroups.map(group => [group.name, group.entries.length])).toEqual([
    ['Fantasy & folklore', 7], ['Cozy & whimsical', 3], ['Speculative worlds', 8],
    ['Science fiction', 5], ['Places & eras', 6], ['Horror & dreams', 5],
  ])
  const grouped = themeGroups.flatMap(group => group.entries)
  expect(grouped).toEqual([...aesthetics.slice(0, 22), aesthetics[33], ...aesthetics.slice(22, 33)])
  const gallery = themes.map(theme => reference(theme, [], [theme]))
  for (const { name: theme } of grouped) {
    expect(filterStyles(gallery, { ...all, theme }).map(item => item.id)).toEqual([theme])
  }
})

it('intersects themes with families or exact styles and counts each reference once per category', () => {
  const selection = { style: 'Stylised 3D', theme: 'Cozy' }
  const matches = filterStyles(items, selection)
  expect(matches).toEqual([cabin, village])
  expect(categoryCounts(matches)).toEqual(new Map([['Lighting', 1], ['Architecture', 2]]))
  expect(filterStyles(items, { ...selection, theme: 'Noir' })).toEqual([cabin])
  expect(filterStyles(items, { style: 'Voxel', theme: 'Noir' })).toEqual([])
  expect(filterStyles(items, { ...all, theme: 'Noir' })).toEqual([street, cabin])
  expect(selectedStyles({ style: 'Hand-Painted', theme: 'Noir' })).toEqual(['Hand-Painted'])
})
