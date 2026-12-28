import { useEffect, useState } from 'react'
import { CircleAlert, CircleCheck, LoaderCircle, RefreshCw } from 'lucide-react'
import type { RuntimeInfo } from '../../../../shared/studio'
import { Button } from '@/components/ui/button'

type Diagnostics = { state: 'checking' | 'failed' } | { state: 'ready'; info: RuntimeInfo }

const versions = [
  ['electron', 'Electron'],
  ['chromium', 'Chromium'],
  ['node', 'Node.js'],
  ['sqlite', 'SQLite'],
] as const

export function Runtime() {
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
    return () => {
      active = false
    }
  }, [checking])

  return (
    <div className="panel" data-runtime={result.state}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
        <div>
          <h2 className="text-lg font-semibold">Desktop runtime</h2>
          <div className="mt-1 flex items-center gap-2 text-sm text-muted-foreground" role="status">
            {checking && (
              <>
                <LoaderCircle className="size-4 motion-safe:animate-spin" />
                Checking local components…
              </>
            )}
            {result.state === 'ready' && (
              <>
                <CircleCheck className="size-4 text-primary" />
                Desktop bridge connected
              </>
            )}
            {result.state === 'failed' && (
              <>
                <CircleAlert className="size-4 text-destructive" />
                Runtime check failed. Retry or restart AI Studio.
              </>
            )}
          </div>
        </div>
        <Button type="button" size="sm" variant="outline" disabled={checking} onClick={() => setResult({ state: 'checking' })}>
          <RefreshCw /> Check again
        </Button>
      </div>
      <dl className="divide-y px-5">
        {versions.map(([key, label]) => (
          <div key={key} className="flex items-center justify-between py-2.5 text-sm">
            <dt>{label}</dt>
            <dd className="font-mono text-muted-foreground">
              {result.state === 'ready' ? result.info[key] : '—'}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
