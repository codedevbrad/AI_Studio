import { defaultTheme, type Theme } from '../../../shared/integration'

// App chrome only. Artwork, employee colours and report states are independent.
export const palettes = {
  Mineral:  { frame: '#39444b', background: '#23313a', card: '#43515b', muted: '#51606b' },
  Midnight: { frame: '#192943', background: '#0e192c', card: '#263956', muted: '#384d6d' },
  Graphite: { frame: '#303134', background: '#1e1f22', card: '#3d3e42', muted: '#535458' },
  Dusk:     { frame: '#413747', background: '#2b2433', card: '#504556', muted: '#625567' },
} satisfies Record<Theme['base'], Record<string, string>>

export const accents = {
  Cyan: defaultTheme.accent, Sky: '#69c9ff', Blue: '#568aff', Iris: '#bdaaff',
  Violet: '#c17afb', Pink: '#ff88cc', Rose: '#ff7896', Coral: '#ff9479',
  Amber: '#ffc651', Lime: '#bcf87d', Mint: '#69f6ce', Teal: '#35d6c4',
}

function channels(hex: string) {
  return [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16))
}

function luminance(hex: string) {
  const [r = 0, g = 0, b = 0] = channels(hex).map(c => {
    const v = c / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return r * 0.2126 + g * 0.7152 + b * 0.0722
}

export function contrast(a: string, b: string) {
  const x = luminance(a) + 0.05
  const y = luminance(b) + 0.05
  return Math.max(x, y) / Math.min(x, y)
}

// Keep the exact swatch in preferences. Lift only its UI tint until even
// small accent text is readable against the lightest control surface.
export function themeColours({ base, accent }: Theme) {
  const palette = palettes[base]
  let primary = accent
  for (let i = 1; i <= 100 && contrast(primary, palette.muted) < 4.5; i++) {
    primary = '#' + channels(accent).map(c =>
      Math.round(c + (255 - c) * i / 100).toString(16).padStart(2, '0'),
    ).join('')
  }
  return { ...palette, primary }
}
