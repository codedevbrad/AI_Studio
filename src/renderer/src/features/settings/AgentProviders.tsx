import { useCallback, useEffect, useState } from 'react'
import { Cable, LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type {
  ProviderCheck,
  ProviderMode,
  ProviderState,
  ProviderAction,
} from '../../../../shared/orchestration'

const result: Record<ProviderCheck['status'], string> = {
  ready: 'Connected',
  'signed-out': 'Sign in through Codex, then check again.',
  unavailable: 'Supported Codex desktop installation or account unavailable.',
  timeout: 'Connection timed out. Try again.',
  failed: 'Could not verify the connection. Try again.',
  cancelled: 'Check cancelled.',
}
export function AgentProviders() {
  const [state, setState] = useState<ProviderState>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const request = useCallback(async (action: ProviderAction) => {
    if (action.type === 'check') setState((s) => s && { ...s, checking: true })
    else if (action.type === 'set') setBusy(true)
    try {
      const reply = await window.studio.provider(action)
      if (reply.ok) {
        setState(reply.state)
        setError('')
      } else {
        setError(reply.error)
        setState((s) => s && { ...s, checking: false })
      }
    } catch {
      setError('Could not read provider settings.')
      setState((s) => s && { ...s, checking: false })
    } finally {
      setBusy(false)
    }
  }, [])
  useEffect(() => {
    void request({ type: 'read' })
  }, [request])
  useEffect(() => {
    if (!state?.checking) return
    const timer = setTimeout(() => void request({ type: 'read' }), 500)
    return () => clearTimeout(timer)
  }, [state, request])
  const last = state?.last
  const checking = !!state?.checking
  return (
    <section className="panel grid gap-4 p-6 text-sm" data-agent-provider={state?.mode}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Cable className="size-5 text-primary" /> Agent handoff
        </h2>
        <span className="rounded border px-2 py-1 text-xs text-muted-foreground">
          Automatic runs off
        </span>
      </div>
      {error && <p role="alert">{error}</p>}
      {state && (
        <>
          <label className="grid gap-2 font-medium">
            Studio mode
            <select
              id="studio-provider"
              className="rounded-md border bg-background p-2"
              value={state.mode}
              disabled={busy || checking}
              onChange={(e) => void request({ type: 'set', mode: e.target.value as ProviderMode })}
            >
              <option value="disabled">Disabled</option>
              <option value="manual">Manual handoff</option>
              <option value="codex" disabled={last?.status !== 'ready'}>
                Codex · text review trial
              </option>
            </select>
          </label>
          <p className="text-muted-foreground">
            {state.mode === 'disabled'
              ? 'Inspect task briefs only. Choose Manual handoff to copy a reviewed brief.'
              : state.mode === 'manual'
                ? 'Copy reviewed briefs yourself. No provider connection required.'
                : 'Prepare a text-only review from an assigned task. Each request requires separate desktop approval.'}
          </p>
          {state.mode === 'codex' && (
            <div className="grid gap-1 rounded-md border bg-background/50 p-3 text-xs leading-5">
              <strong>Live trial · one review at a time · five minutes maximum</strong>
              <p>
                Use a disposable project. Select a read-only employee with pinned skills, no tools
                and no file paths. Review the exact brief before sending it.
              </p>
              <p className="text-amber-200">
                Reviews may use your Codex allowance. Available balance and cost are unknown.
              </p>
              {!checking && (last?.status !== 'ready' || last.auth !== 'chatgpt' || !last.models.length) && (
                <p role="status">
                  Sign in with ChatGPT in Codex and check for supported models. Check again after restart.
                </p>
              )}
            </div>
          )}
          <div className="grid gap-2 border-t pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">Codex App Server</h3>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void request({ type: checking ? 'cancel' : 'check' })}
              >
                {checking && <LoaderCircle className="animate-spin" />}
                {checking ? 'Cancel check' : 'Check connection'}
              </Button>
            </div>
            <p role="status">
              {checking ? (
                'Checking sign-in and models…'
              ) : last ? (
                <>
                  {result[last.status]}{' '}
                  {last.auth !== 'unknown' &&
                    (last.auth === 'apiKey' ? ' · API key' : ' · ChatGPT')}{' '}
                  · {new Date(last.checkedAt).toLocaleTimeString()}
                </>
              ) : (
                'Not checked this session'
              )}
            </p>
            {!checking && last?.status === 'ready' && (
              <p className="wrap-anywhere text-xs">
                {last.models.length ? last.models.join(' · ') : 'No supported models listed.'}
                {last.truncated ? ' · Partial list' : ''}
              </p>
            )}
            <p className="text-xs leading-5 text-muted-foreground">
              Checking lists the account type and models. It never starts a review or verifies
              execution, cancellation or billing. Live trials require ChatGPT sign-in and a fresh
              connection check after restart.
            </p>
          </div>
        </>
      )}
    </section>
  )
}
