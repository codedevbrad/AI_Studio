import { expect, test } from 'vitest'
import { defaultTheme, themeBases } from '../src/shared/integration'
import { accents, contrast, themeColours } from '../src/renderer/src/app/theme'

test('the default matches the approved slate palette', () => {
  expect(defaultTheme).toEqual({ base: 'Mineral', accent: accents.Cyan })
  expect(themeColours(defaultTheme)).toMatchObject({ frame: '#39444b', primary: '#64f4fa' })
})

test.each(themeBases)('%s keeps preset and custom accents legible', base => {
  expect(Object.keys(accents)).toHaveLength(12)
  for (const accent of [...Object.values(accents), '#000000', '#ffffff', '#0000ff', '#804020']) {
    const { primary, muted, card, frame, background } = themeColours({ base, accent })
    for (const surface of [muted, card, frame, background]) {
      expect(contrast(primary, surface)).toBeGreaterThanOrEqual(4.5)
      expect(contrast('#e0e7ed', surface)).toBeGreaterThanOrEqual(4.5)
    }
  }
})
