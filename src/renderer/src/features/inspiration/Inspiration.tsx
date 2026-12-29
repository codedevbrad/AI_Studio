import { families, themes } from '../../../../shared/inspiration'

export function Inspiration() {
  return (
    <div className="mx-auto max-w-6xl space-y-5 p-6">
      <h1 className="text-2xl font-bold">Inspiration</h1>
      <h2>Art direction</h2>
      {families.map(f => <details className="panel p-4" key={f.name}>
        <summary>{f.name}</summary>
        {f.entries.map(e => <p key={e.name}>{e.name} · {e.description} · {e.games}</p>)}
      </details>)}
      <p>{themes.join(' · ')}</p>
    </div>
  )
}
