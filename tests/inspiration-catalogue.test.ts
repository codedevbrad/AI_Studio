import { expect, it } from 'vitest'
import { families, styles, themes, categories, aesthetics, metadata } from '../src/shared/inspiration'
import { breadcrumbs } from '../src/renderer/src/app/crumbs'

it('is available independently of any active project', () => {
  expect(breadcrumbs('/inspiration', '', 'Game', '')).toEqual([{ label: 'Inspiration' }])
  expect(metadata('Study').categories).toEqual(['General Inspiration'])
})

it('keeps the supplied visual styles separate from combinable themes', () => {
  expect(families.map(f => f.entries.length)).toEqual([5, 11, 11, 7, 9, 10])
  expect(new Set(styles).size).toBe(53)
  expect(new Set(themes).size).toBe(34)
  expect(categories).toHaveLength(16)
  expect(new Set(categories).size).toBe(16)
  expect(categories).not.toContain('Art Direction')
  expect(families.flatMap(f => f.entries).every(e => e.games && e.description)).toBe(true)
  expect(aesthetics.find(t => t.name === 'Industrial')?.games).toBe('Half-Life 2')
})
