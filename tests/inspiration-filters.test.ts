import { describe, expect, it } from 'vitest'
import { metadata, type Item } from '../src/shared/inspiration'
import { references, uniqueNames } from '../src/renderer/src/features/inspiration/filters'

const cabin: Item = {
  ...metadata('Birch cabin'), id: '1', kind: 'Image', mime: 'image/png', hash: 'a',
  bytes: 100, path: 'cabin.png', created: '2026-01-02', categories: ['Architecture', 'Lighting'],
  styles: ['Stylised Realism'], themes: ['Cozy'], collections: ['Structures', 'Wood'],
  source: 'Studio sketches', prompt: 'snowfall', notes: 'Use warm lighting', tags: ['Café'],
}
const fire: Item = {
  ...cabin, id: '2', kind: 'GIF', title: 'Fireplace', path: 'fire.gif', hash: 'b',
  mime: 'image/gif', collections: ['Wood'], favourite: true, tags: ['Flames'],
}
const items = [fire, cabin]

describe('inspiration gallery', () => {
  it('matches every search term across title, prompt, notes, source and vocabulary', () => {
    expect(references(items, {}, '  BIRCH warm   Studio snowfall cozy ', false)).toEqual([cabin])
    expect(references(items, {}, 'fireplace moon', false)).toEqual([])
  })

  it('combines filters and favourites without losing original order', () => {
    const filters = { categories: 'Lighting', styles: 'Stylised Realism', themes: 'Cozy', collections: 'Wood' }
    expect(references(items, filters, '', false)).toEqual(items)
    expect(references(items, filters, '', true)).toEqual([fire])
    expect(references(items, { ...filters, kind: 'Image' }, '', true)).toEqual([])
    expect(references(items, { ...filters, tags: 'CAFE\u0301' }, '', false)).toEqual([cabin])
    expect(references(items, { ...filters, themes: 'Noir' }, '', false)).toEqual([])
  })

  it('retains one original shared by multiple boards', () => {
    for (const collections of cabin.collections) {
      const found = references(items, { collections }, 'cabin', false)
      expect(found).toHaveLength(1)
      expect(found[0]).toBe(cabin)
    }
    expect(cabin.collections).toEqual(['Structures', 'Wood'])
  })

  it('normalises tags while preserving the first spelling', () => {
    expect(uniqueNames(['  Café', 'cafe\u0301', '', '  ', 'Night', 'night'])).toEqual(['Café', 'Night'])
  })
})
