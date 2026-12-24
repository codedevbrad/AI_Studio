// Small, decorative pixel landscape for the phase heading.
export function Summit() {
  return (
    <svg
      className="road-landscape"
      aria-hidden="true"
      viewBox="0 0 184 70"
      shapeRendering="crispEdges"
      preserveAspectRatio="xMaxYMax slice"
    >
      <defs>
        <linearGradient id="road-sky" x2="0" y2="1">
          <stop stopColor="#282141"/>
          <stop offset=".52" stopColor="#735486"/>
          <stop offset=".87" stopColor="#fa9774"/>
        </linearGradient>
        <path id="road-pine" d="M0 0h1v3h1v2h1v2H2v2h2v2H3v1h2v2H1v3H0v-3h-4v-2h2v-1h-1V9h2V7h-1V5h1V3h1z" />
      </defs>
      <path fill="url(#road-sky)" d="M0 0h184v70H0z"/>
      <g fill="#fce5b0">
        <path d="M66 7h1v1h-1zM93 26h1v1h-1zM111 7h1v1h-1zM158 11h1v1h-1zM178 20h1v1h-1zM128 17h1v1h-1zM78 19h1v1h-1zM164 26h1v1h-1zM98 13h1v1h1v1h-1v1h-1v-1h-1v-1h1z"/>
        <path fill="#ffc583" d="M102 30h8v1h2v2h2v2h1v8h-1v2h-2v2h-2v1h-8v-1h-2v-2h-2v-2h-1v-8h1v-2h2v-2h2z"/>
      </g>
      <path fill="#f9ad99" opacity=".65" d="M65 36h15v-2h6v2h4v1H65zM111 39h12v1h-12zM156 32h9v-1h8v2h11v1h-28zM87 43h15v1H87z" />
      <path fill="#64486a" d="M0 35h42v6h7v2h4v3h9v2h9v3h11v-3h6v-3h4v-1h4v2h4v2h4v2h4v2h13v-7h11v-6h3v-4h9v1h5v5h4v3h7v-3h5v-3h3v-2h4v-3h4v3h4v4h4v30H0z"/>
      <path fill="#382f52" d="M47 40h20v5h7v2h4v2h7v4h4v3h11v-3h6v-3h6v-4h4v-4h4v-2h4v-3h4v-3h3v-2h3v-3h2v-2h9v2h3v2h2v4h4v2h3v2h2v3h5v2h5v3h7v3h8v20H47z"/>
      <path fill="#e6a17e" d="M100 53h6v-3h6v-4h4v-4h4v-2h4v-3h4v-3h3v-2h3v-3h2v-2h8v2h-6v2h-2v4h-4v2h-2v3h-4v2h-4v1h-3v2h-2v3h-4v3h-5v2h-3v2h-5z"/>
      <path fill="#211e38" d="M119 70v-5h6v-5h4v-3h5v-4h5v-3h4v-6h-3v-7h3v-6h3v4h5v7h5v4h7v6h12v6h9v12z"/>
      <path fill="#fff1c8" d="M140 10h1v17h-1z"/>
      <path fill="#bafa34" d="M141 10h6v1h5v5h-6v-1h-5z"/>
      <path fill="#749a35" d="M141 15h5v1h6v1h-6v-1h-5z" />
      <g fill="#191a2e">
        <path d="M0 39h58v11h19v4h10v4h8v4h9v3h12v-2h15v-3h9v-3h14v-4h10v-2h10v-8h10v27H0z"/>
        <use href="#road-pine" x="91" y="47"/>
        <use href="#road-pine" x="80" y="43"/>
        <use href="#road-pine" x="162" y="39"/>
        <use href="#road-pine" x="173" y="36"/>
        <use href="#road-pine" x="181" y="29"/>
      </g>
      <path fill="#141720" d="M40 56h34v4h15v3h10v3h10v2h11v-2h13v-3h15v-4h18v-3h18v14H40z"/>
    </svg>
  )
}
