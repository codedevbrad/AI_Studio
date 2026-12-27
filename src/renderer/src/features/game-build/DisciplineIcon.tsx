import type { Category } from '../../../../shared/game-build'

// Small original pixel shapes identify disciplines, independent of the game's artwork.
const sprites: Record<Category, [string, string, string]> = {
  Gameplay: [
    '#a6d08b',
    'M3 4h10v2h1v2h1v6h-3v-2h-2v-2H6v2H4v2H1V8h1V6h1z',
    'M4 5h1v1h1v1H5v1H4V7H3V6h1zM10 7h1v1h-1zM12 6h1v1h-1z',
  ],
  Programming: [
    '#81d3df',
    'M4 4h2v2H4v1H3v2h1v1h2v2H4v-1H2v-1H1V6h1V5h2zM10 4h2v1h2v1h1v4h-1v1h-2v1h-2v-2h2V9h1V7h-1V6h-2z',
    'M8 2h2v4H9v4H8v4H6v-4h1V6h1z',
  ],
  'World Design': [
    '#9dc365',
    'M7 1h2v2h1v2h1v1h-1v1h2v2h-1v1h2v2H3v-2h2V9H4V7h2V6H5V5h1V3h1z',
    'M7 12h2v3H7zM8 5h1v2H8zM6 9h1v1H6z',
  ],
  'Level Design': [
    '#e6ad77',
    'M1 2h6v2h2V2h6v11H9v2H7v-2H1z',
    'M3 4h2v2H3zM9 9h3v1H9zM11 8h1v3h-1zM5 5h1v3H5zM6 7h2v1H6zM8 8h1v2H8z',
  ],
  'Art & Assets': [
    '#e6ae69',
    'M8 1h2v1h2v1h2v2h1v6h-2v1h-2v1H9v1H7v-1H5v-1H3v-1H1V5h1V3h2V2h2V1z',
    'M3 4h2v1H3zM5 5h2v1H5zM7 6h2v6H7zM9 5h2v1H9zM11 4h2v1h-2z',
  ],
  'Artificial Intelligence': [
    '#bb9ce5',
    'M7 1h2v3h4v2h2v5h-2v2H3v-2H1V6h2V4h4z',
    'M4 6h2v3H4zM10 6h2v3h-2zM6 11h4v1H6z',
  ],
  Audio: [
    '#9ab6fd',
    'M1 6h2v4H1zM4 3h2v10H4zM7 5h2v6H7zM10 1h2v14h-2zM13 4h2v8h-2z',
    'M4 7h2v2H4zM10 7h2v2h-2z',
  ],
  'UI & UX': [
    '#f0a4c4',
    'M1 2h14v12H1z',
    'M2 5h12v1H2zM3 3h2v1H3zM3 7h4v5H3zM8 8h5v1H8zM8 10h3v1H8z',
  ],
  Optimisation: [
    '#ffcf67',
    'M8 1h5v2h-2v2H9v1h5v2h-2v2h-2v2H8v2H6v1H4v-2h1v-2h1V9H2V7h2V5h2V3h2z',
    'M7 7h3v1H7z',
  ],
  'Testing & Bugs': [
    '#f48f77',
    'M4 1h2v2h4V1h2v2h-1v2h2v1h2v2h-2v1h2v2h-2v2h-2v1H5v-1H3v-2H1V9h2V8H1V6h2V5h2V3H4z',
    'M7 8h2v5H7zM5 5h2v1H5zM9 5h2v1H9z',
  ],
}

export function DisciplineIcon({ category }: { category: Category }) {
  const [colour, shape, detail] = sprites[category]
  return (
    <svg
      viewBox="0 0 20 20"
      className="bv-icon"
      fill={colour}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <rect width="20" height="20" fillOpacity=".16" />
      <path d={shape} transform="translate(2 3)" fill="#111820" />
      <path d={shape} transform="translate(2 2)" />
      <path d={detail} transform="translate(2 2)" fill="#2c2639" />
    </svg>
  )
}
