// Small, deterministic directory portraits. The full desk character comes later.
function identity(name: string) {
  let key = 2166136261
  for (const c of name.trim().toLowerCase()) key = Math.imul(key ^ c.charCodeAt(0), 16777619)
  return key >>> 0
}

const skin = ['#f8b98e', '#c37d5b', '#8f563e', '#ffceaa', '#b86c4a']
const hair = ['#45313b', '#714537', '#30334a', '#b66539', '#945039', '#423148']

export function Portrait({ name, colour }: { name: string; colour: string }) {
  const key = identity(name)
  const cut = (key >>> 9) % 4
  const glasses = Boolean(key & 16)
  const dark = '#191927'
  return (
    <svg
      className="emp-portrait"
      viewBox="0 0 24 24"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <rect width="24" height="24" fill={colour} opacity=".17" />
      <path d="M0 12h3V9h4V6h6V3h9V0h2v24H0z" fill={colour} opacity=".15" />
      <path
        d="M3 24v-4h2v-2h4v-1H6v-2H4v-5h1V6h1V4h2V3h2V2h6v1h2v2h1v5h1v5h-2v2h-3v1h4v2h2v4z"
        fill={dark}
      />
      <path d="M4 24v-3h2v-2h3v1h1v1h4v-1h1v-1h3v2h2v3z" fill={colour} />
      <path d="M15 19h3v2h2v3h-5zM5 22h1v2H5z" fill={dark} opacity=".35" />
      <path d="M8 22h1v2H8zM15 22h1v2h-1z" fill="#fff" opacity=".7" />
      <path
        d="M7 8h10v4h2v2h-2v2h-2v1h-1v2h-4v-2H9v-1H7v-2H5v-2h2z"
        fill={skin[key % skin.length]}
      />
      <path d="M15 9h2v3h2v2h-2v2h-2v1h-1v2h-4v-2H9v-1h5v-1h1z" fill="#482339" opacity=".22" />
      <path d="M11 14h2v1h-2z" fill="#8b4948" />
      <path d="M9 11h1v2H9zM14 11h1v2h-1z" fill={dark} />
      {glasses && (
        <path
          d="M7 10h5v1h-1v2H8v-2H7zm5 0h5v1h-1v2h-3v-2h-1z"
          fill="none"
          stroke={dark}
          strokeWidth="1"
        />
      )}
      <g fill={hair[(key >>> 4) % hair.length]}>
        <path d="M6 7h1V5h2V4h2V3h4v1h2v2h1v5h-2V8h-2V7h-3v1H9v1H8v2H6z" />
        {cut === 0 && <path d="M6 8v-3h3V3h3V1h2v3h3v3h-3v2h-4V8z" />}
        {cut === 1 && <path d="M6 7h3v1h-1v9H5v-2h1zm10 0h2v8h1v2h-3zM8 4V2h2V1h4v1h2v2z" />}
        {cut === 2 && <path d="M7 7h10v2h-3V8h-2v2h-2V9H9v1H7z" />}
      </g>
      {cut === 3 && <path d="M6 7V5h2V3h3V2h4v1h2v2h1v2z" fill={colour} />}
      <path d="M8 5h3V4h2v1h-2v1H8z" fill="white" opacity=".24" />
      {cut === 3 ? (
        <path d="M5 6h14v2H5z" fill={colour} />
      ) : (
        <>
          <path
            d="M4 14V8h1V6h1V4h2V3h2V2h4v1h2v1h2v2h1v2h1v6h-3V9h1V7h-1V5h-2V4H9v1H7v2H6v2h1v5z"
            fill={dark}
          />
          <path d="M4 10h2v3H4zm14 0h2v3h-2z" fill={colour} />
        </>
      )}
    </svg>
  )
}
