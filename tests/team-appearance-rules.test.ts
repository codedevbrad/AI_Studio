import { expect, it } from 'vitest'
import { defaultAppearance, parseAppearance } from '../src/shared/appearance'
import { workforce } from '../src/shared/workforce'

it('assigns repeatable, varied looks to employees without saved customisation', () => {
  const looks = workforce.map(({ id }) => {
    const first = defaultAppearance(id)
    expect(parseAppearance(first)).toEqual(defaultAppearance(id))
    return JSON.stringify(first)
  })
  expect(new Set(looks).size).toBe(24)
})

it('requires a complete appearance with bounded choices and six-digit colours', () => {
  const look = defaultAppearance('employee')
  for (const bad of [null, [], {}, { ...look, extra: 1 }, { ...look, skin: 'red' },
    { ...look, hairColour: '#aaaaaa00' }, { ...look, clothing: 'other' },
    { ...look, hair: 'other' }, { ...look, headwear: 'other' },
    { ...look, glasses: 1 }, { ...look, headphones: 'yes' }]) {
    expect(() => parseAppearance(bad)).toThrow()
  }
})
