import { useId } from 'react'

// A compact pixel skyline for projects that have no cover. No external images or project data.
export function Cover({ artwork, name }: { artwork: string | null; name: string }) {
  const sky = useId()
  const seed = Array.from(name).reduce((sum, letter) => sum + letter.charCodeAt(0), 0)
  const palette = [
    ['#474380', '#f28b67', '#fbd38b', '#704671', '#413155', '#22213b'],
    ['#22405b', '#51b6b4', '#c0f3bf', '#24516b', '#1e344e', '#132036'],
    ['#322a65', '#ad6ca4', '#f6bc9f', '#523f80', '#342655', '#201933'],
  ][seed % 3]!

  if (artwork) return <img className="project-cover" src={artwork} alt="" />
  return (
    <svg
      className="project-cover"
      aria-hidden="true"
      viewBox="0 0 160 56"
      preserveAspectRatio="xMidYMid slice"
      shapeRendering="crispEdges"
    >
      <defs>
        <linearGradient id={sky} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop stopColor={palette[0]} />
          <stop offset=".7" stopColor={palette[1]} />
        </linearGradient>
      </defs>
      <rect width="160" height="56" fill={'url(#' + sky + ')'} />
      <g fill={palette[2]}>
        <path d="M91 11h6v1h2v2h2v2h1v6h-1v2h-2v2h-2v1h-6v-1h-2v-2h-2v-2h-1v-6h1v-2h2v-2h2z" />
        <path
          opacity=".65"
          d="M69 21h26v1H69z M102 15h10v1h-10z M19 9h1v1h-1z M51 16h1v1h-1z M127 8h1v1h-1z M66 7h1v1h-1z M42 11h1v1h-1z M150 12h1v1h-1z"
        />
      </g>
      <path
        fill={palette[3]}
        d="M0 22h13v3h8v-2h5v-4h4v-3h5v3h4v3h6v4h5v2h9v3h16v3h11v-3h5v-2h6v-3h4v-2h5v-4h7v4h4v3h6v-4h11v4h6v2h20v32H0z"
      />
      <path
        fill={palette[4]}
        d="M0 27h6v3h6v2h6v3h3v-9h8v-4h2v4h6v6h7v-5h5v-6h10v3h4v9h8v-4h5v6h4v2h15v-3h9v-6h8v4h4v-8h4v-7h6v-5h1v5h3v15h9v-6h8v-6h13v37H0z"
      />
      <path
        fill={palette[5]}
        d="M0 30h13v10h5v-5h10v9h6v-6h11v-5h2v5h4v4h8v-7h8v7h10v4h8v-6h4v-2h5v6h8v-5h8v-4h8v8h9v-7h6v-7h1v7h4v-6h9v3h7v-7h6v32H0z"
      />
      <path
        fill={palette[2]}
        d="M24 29h2v1h-2z M32 29h2v1h-2z M32 32h2v1h-2z M51 24h5v1h-5z M51 27h3v1h-3z M22 38h2v1h-2z M38 41h2v1h-2z M42 41h2v1h-2z M62 38h2v1h-2z M121 19h3v1h-3z M121 23h3v1h-3z M106 31h3v1h-3z M129 40h2v1h-2z M140 33h5v1h-5z"
      />
    </svg>
  )
}
