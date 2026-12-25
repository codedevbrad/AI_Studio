import { defaultAppearance, type Appearance } from '../../../../shared/appearance'

interface PortraitProps {
  name: string
  colour: string
  id?: string
  appearance?: Appearance | undefined
}

const ink = '#1b1425'
const rim = '#ffde9c'
const fringe = {
  crop: 'M7 9h18v5h-2v-2h-4v1h-4v-1h-4v2H7z',
  waves: 'M6 9h20v5h-2v2h-2v-3h-2v1h-3v-2h-2v2h-3v-1h-2v3H7v-2H6z',
  long: 'M7 9h18v8h-2v-2h-2v-2h-2v-1h-2v-1h-2v2h-3v2h-2v3H7z',
  bun: 'M7 9h18v6h-2v-2h-2v-1h-3v-1h-2v1h-2v1h-3v1H9v2H7z',
}

function Outfit({ clothing, colour }: Pick<Appearance, 'clothing'> & { colour: string }) {
  return (
    <>
      <path fill={ink} d="M3 32v-4h2v-2h3v-2h5v1h6v-1h5v2h3v2h2v4z" />
      <path fill={colour} d="M4 32v-3h2v-2h3v-2h4v1h6v-1h4v2h3v2h2v3z" />
      <path fill={ink} opacity=".35" d="M19 26h4v1h3v2h2v3h-6v-3h-3zM8 30h1v2H8z" />
      <path fill={rim} opacity=".55" d="M4 29h2v1H4zm2-2h3v1H6z" />
      {clothing === 'hoodie' && (
        <>
          <path fill={ink} d="M7 26v-3h6v2h6v-2h6v3h-2v1h-3v1h-8v-1H9v-1z" />
          <path fill={colour} d="M8 24h4v1h2v1h4v-1h2v-1h4v2h-4v1h-8v-1H8z" />
          <path fill="#ffe8c5" d="M12 28h1v4h-1zm7 0h1v3h-1z" />
        </>
      )}
      {clothing === 'sweater' && (
        <path fill="#ffdc9f" d="M9 28h2v2H9zm3 2h2v2h-2zm3-2h2v2h-2zm3 2h2v2h-2zm3-2h2v2h-2z" />
      )}
      {clothing === 'jacket' && (
        <>
          <path fill={ink} d="M10 24h3v2h6v-2h3v3h-2v2h-2v3h-4v-3h-2v-2h-2z" />
          <path fill="#efe0cd" d="M13 26h6v1h-1v1h-1v2h-2v-2h-1v-1h-1zM15 31h1v1h-1z" />
        </>
      )}
    </>
  )
}

export function Portrait({ id, name, colour, appearance }: PortraitProps) {
  const { skin, hair, hairColour, clothing, headwear, glasses, headphones } =
    appearance ?? defaultAppearance(id ?? name)
  return (
    <svg
      className="emp-portrait"
      viewBox="0 0 32 32"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <rect width="32" height="32" fill={colour} opacity=".17" />
      <path d="M0 18h4v-4h6v-4h8V6h8V2h6v30H0z" fill={colour} opacity=".13" />
      {hair === 'bun' && (
        <>
          <path fill={ink} d="M6 9V3h2V1h8v1h2v6z" />
          <path fill={hairColour} d="M7 8V4h2V2h6v1h2v4z" />
          <path fill={rim} opacity=".5" d="M9 2h5v1H9zM8 4h2v1H8z" />
        </>
      )}
      {hair === 'long' && (
        <>
          <path fill={ink} d="M5 26v-4h1V11h20v11h1v4h-4v2H9v-2z" />
          <path fill={hairColour} d="M6 25v-2h1V12h18v11h1v2z" />
          <path fill={ink} opacity=".38" d="M8 19h16v6H8z" />
        </>
      )}
      <Outfit colour={colour} clothing={clothing} />
      <path
        fill={ink}
        d="M5 20v-5h1V9h1V7h2V5h3V4h8v1h3v2h2v2h1v6h1v5h-3v2h-2v2h-3v1h-6v-1h-3v-2H8v-2z"
      />
      <path fill={hairColour} d="M7 17V9h1V8h2V6h3V5h6v1h3v2h2v1h1v8z" />
      <path fill={skin} d="M9 11h14v6h3v2h-3v2h-2v2h-3v1h-4v-1h-3v-2H9v-2H6v-2h3z" />
      <path fill="#62263a" opacity=".3" d="M21 12h2v5h3v2h-3v2h-2v2h-3v1h-4v-1h3v-1h3v-2h1z" />
      <path fill="#c8534e" opacity=".5" d="M10 19h2v1h-2zm10 0h2v1h-2z" />
      <path fill={ink} d="M12 16h1v3h-1zm7 0h1v3h-1zm-5 5h4v1h-4z" />
      <path fill={hairColour} d={fringe[hair]} />
      <path fill="#fff1c1" opacity=".34" d="M10 8h3V7h4v1h-3v1h-4z" />
      {headwear !== 'none' && (
        <>
          <path fill={ink} d="M5 12V9h1V7h1V5h3V3h12v2h3v2h1v2h1v3z" />
          <path fill={colour} d="M7 10V7h1V6h3V4h10v2h3v1h1v3z" />
          <path fill={ink} opacity=".34" d="M19 4h2v2h3v1h1v3h-5V6h-1z" />
          <path fill={rim} opacity=".6" d="M11 4h6v1h-6zM8 6h3v1H8z" />
          {headwear === 'beanie' ? (
            <>
              <path fill={colour} d="M6 9h20v3H6z" />
              <path
                fill={ink}
                opacity=".35"
                d="M7 9h1v3H7zm3 0h1v3h-1zm3 0h1v3h-1zm3 0h1v3h-1zm3 0h1v3h-1zm5 0h1v3h-1z"
              />
              <path fill={rim} d="M20 9h3v2h-3z" />
            </>
          ) : (
            <>
              <path fill={ink} d="M9 10h17v1h3v2H11v-1H9z" />
              <path fill={colour} d="M10 10h15v1h3v1H12v-1h-2z" />
              <path fill={rim} d="M16 6h3v2h-3zM22 11h5v1h-5z" />
            </>
          )}
        </>
      )}
      {glasses && (
        <path
          fill={ink}
          fillRule="evenodd"
          d="M8 15h16v1h-1v4h-7v-3h-1v3H9v-4H8zM10 16v3h4v-3zM17 16v3h5v-3z"
        />
      )}
      {headphones && (
        <>
          <path
            fill={ink}
            d="M4 15V9h1V7h1V5h2V3h3V2h10v1h3v2h2v2h1v2h1v6h1v6h-6v-7h3V9h-1V7h-2V5h-3V4h-8v1H9v2H7v2H6v5h3v7H3v-6z"
          />
          <path fill="#62617a" d="M4 16h3v4H4zm21-1h2v5h-2zM12 2h8v1h-8z" />
          <path fill={colour} d="M4 16h1v3H4zm23 0h1v3h-1z" />
          <path fill={rim} d="M4 15h2v1H4zm22 0h2v1h-2z" />
        </>
      )}
    </svg>
  )
}
