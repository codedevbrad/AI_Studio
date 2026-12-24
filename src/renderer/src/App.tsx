import { useEffect, useState } from 'react'
import { CircleAlert, CircleCheck, LoaderCircle, RefreshCw } from 'lucide-react'
import type { RuntimeInfo } from '../../shared/studio'
import { Button } from '@/components/ui/button'

type Diagnostics = { state: 'checking' | 'failed' } | { state: 'ready', info: RuntimeInfo }

const versions = [
  ['electron', 'Electron'], ['chromium', 'Chromium'], ['node', 'Node.js'], ['sqlite', 'SQLite'],
] as const

export function App() {
  const [result, setResult] = useState<Diagnostics>({ state: 'checking' })
  const checking = result.state === 'checking'

  useEffect(() => {
    if (!checking) return
    let active = true
    async function inspect() {
      try {
        const info = await window.studio.getRuntime()
        if (active) setResult({ state: 'ready', info })
      } catch {
        if (active) setResult({ state: 'failed' })
      }
    }
    void inspect()
    return () => { active = false }
  }, [checking])

  return (
    <main className="grid min-h-screen place-items-center px-8 py-10">
      <section className="w-full max-w-xl" data-runtime={result.state}>
        <div className="mb-7 flex items-center gap-3">
          <svg width="36" height="30" viewBox="0 0 12 10" className="fill-primary" aria-hidden="true">
            <path fillRule="evenodd" d="M2 0h1v1H2zM9 0h1v1H9zM3 1h1v1H3zM8 1h1v1H8zM2 2h8v1h1v2h1v4h-2V7H2v2H0V5h1V3h1zM3 4v1h2V4zM7 4v1h2V4zM3 8h2v1H3zM7 8h2v1H7z" />
          </svg>
          <h1 className="text-2xl font-bold tracking-tight">AI STUDIO</h1>
          {result.state === 'ready' && <span className="ml-auto font-mono text-sm text-muted-foreground">v{result.info.app}</span>}
        </div>
        <div className="rounded-xl border bg-card shadow-xl">
          <div className="flex items-center justify-between gap-4 border-b p-6">
            <div>
              <h2 className="text-lg font-semibold">Desktop runtime</h2>
              <div className="mt-1 flex items-center gap-2 text-sm text-muted-foreground" role="status">
                {checking && <><LoaderCircle className="size-4 motion-safe:animate-spin" />Checking local components…</>}
                {result.state === 'ready' && <><CircleCheck className="size-4 text-primary" />Desktop bridge connected</>}
                {result.state === 'failed' && <><CircleAlert className="size-4 text-destructive" />Runtime check failed. Retry or restart AI Studio.</>}
              </div>
            </div>
            <Button type="button" disabled={checking} onClick={() => setResult({ state: 'checking' })}>
              <RefreshCw /> Check again
            </Button>
          </div>
          <dl className="divide-y px-6">
            {versions.map(([key, label]) => (
              <div key={key} className="flex items-center justify-between py-3.5 text-sm">
                <dt>{label}</dt>
                <dd className="font-mono text-muted-foreground">{result.state === 'ready' ? result.info[key] : '—'}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </main>
  )
}
