export interface Appearance {
  skin: string
  hair: 'crop' | 'waves' | 'bun' | 'long'
  hairColour: string
  clothing: 'hoodie' | 'sweater' | 'jacket'
  headwear: 'none' | 'beanie' | 'cap'
  glasses: boolean
  headphones: boolean
}

const hair = ['crop', 'waves', 'bun', 'long'] as const
const clothing = ['hoodie', 'sweater', 'jacket'] as const
const hats = ['none', 'beanie', 'cap'] as const
const complexions = ['#fac399', '#ad6845', '#81462e', '#683b33', '#df9165', '#ffcdab']
const shades = ['#4b2937', '#82402d', '#302335', '#c57339', '#ad5265', '#363955', '#624341']

// Use immutable employee IDs so legacy portraits stay consistent across renames and games.
export function defaultAppearance(id: string): Appearance {
  let hash = 2166136261
  for (const c of id) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619)
  hash >>>= 0
  return {
    skin: complexions[hash % complexions.length]!,
    hair: hair[(hash >>> 4) % hair.length]!,
    hairColour: shades[(hash >>> 7) % shades.length]!,
    clothing: clothing[(hash >>> 12) % clothing.length]!,
    headwear: (hash & 256) ? 'none' : hats[(hash >>> 15) % hats.length]!,
    glasses: (hash >>> 18) % 3 === 0,
    headphones: Boolean(hash & 8),
  }
}

export function parseAppearance(value: unknown): Appearance {
  const hex = (s: unknown) => typeof s === 'string' && /^#[0-9a-f]{6}$/i.test(s)
  if (value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 7) {
    const a = value as Appearance
    if (hex(a.skin) && hex(a.hairColour) && hair.includes(a.hair) &&
        clothing.includes(a.clothing) && hats.includes(a.headwear) &&
        typeof a.glasses === 'boolean' && typeof a.headphones === 'boolean') {
      return { skin: a.skin, hair: a.hair, hairColour: a.hairColour, clothing: a.clothing,
        headwear: a.headwear, glasses: a.glasses, headphones: a.headphones }
    }
  }
  throw new Error('Invalid employee appearance.')
}
