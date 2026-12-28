import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ArrowUpRight, CircleAlert, CircleCheck, Database, RefreshCw, Stethoscope } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useWorkChange } from '@/features/activity/useWorkChange'
import { projectURL } from '@/features/projects/common'
import { useLibrary } from '@/features/projects/store'
import type { IntegrationStatus } from '../../../../shared/integration'

const counts = [
  ['open', 'Open'],
  ['stale', 'Stale'],
  ['blocked', 'Blocked or interrupted'],
  ['pendingStops', 'Stop pending'],
] as const

function GameStatus({ status }: { status: IntegrationStatus }) {
  const { projectId, projectName, lastReportAt } = status
  const attention = status.status === 'Attention' || status.status === 'Disconnected'
  if (!projectId)
    return (
      <p className="border-t py-4 text-sm text-muted-foreground" data-integration-status="None">
        No game open. Open a project to see its connection and work sessions.
      </p>
    )

  return (
    <div className="grid gap-3 border-t py-4" data-integration-game={projectId}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="min-w-0 font-semibold wrap-anywhere">{projectName}</h3>
        <span
          data-integration-status={status.status}
          className={attention ? 'text-sm text-amber-200' : 'text-sm text-muted-foreground'}
        >
          Project · {status.status}
        </span>
      </div>
      {attention && (
        <Link className="text-sm text-primary hover:underline" to={projectURL(projectId) + '/settings'}>
          Check folder links in Project Settings
        </Link>
      )}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-4">
        {counts.map(([key, label]) => (
          <div key={key} className="grid content-between gap-0.5 bg-background px-3 py-2">
            <span className="text-xs text-muted-foreground">{label}</span>
            <strong
              data-integration-count={key}
              className={'text-xl tabular-nums' + (key !== 'open' && status[key] ? ' text-amber-200' : '')}
            >
              {status[key]}
            </strong>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="text-muted-foreground">
          Last report · {lastReportAt ?
            <time data-integration-report dateTime={lastReportAt}>{new Date(lastReportAt).toLocaleString()}</time> :
            'None yet'}
        </p>
        <Link
          to={projectURL(projectId) + '/operations'}
          className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
        >
          Operations <ArrowUpRight size={15} />
        </Link>
      </div>
      {status.stale > 0 && (
        <p className="text-sm text-amber-200">
          Stale sessions have no recent report. Confirm the worker has stopped before releasing a session.
        </p>
      )}
    </div>
  )
}

type Props = { projectId: string | null }

async function read(type: 'status' | 'diagnose', projectId: string | null) {
  try {
    const response = await window.studio.integration({ type, projectId })
    if (response.ok && response.type === 'status' && response.status.projectId === projectId)
      return response.status
  } catch {
    // Only display a local, generic failure when the bridge is unavailable.
  }
  return null
}

function Diagnostics({ projectId, onChecked }: Props & { onChecked: (value: IntegrationStatus) => void }) {
  const [checking, setChecking] = useState(false)
  const [result, setResult] = useState<IntegrationStatus | null>()

  // Keep the explicit check and its timestamp separate from session refreshes.
  useEffect(() => {
    if (!checking) return
    let active = true
    void read('diagnose', projectId).then((status) => {
      if (!active) return
      if (status) onChecked(status)
      setResult(status?.diagnostics.length ? status : null)
      setChecking(false)
    })
    return () => { active = false }
  }, [checking, projectId, onChecked])

  const state = checking ? 'checking' : result ? 'ready' : result === null ? 'error' : 'idle'
  return (
    <div className="border-t pt-4 text-sm" data-diagnostics={state}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold">Local diagnostics</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">Checks local data without starting Codex work.</p>
        </div>
        <Button size="sm" variant="outline" data-diagnose disabled={checking} onClick={() => setChecking(true)}>
          <Stethoscope /> {checking ? 'Checking…' : 'Run diagnostics'}
        </Button>
      </div>
      {!checking && result && (
        <>
          <p className="mt-3 text-xs text-muted-foreground" role="status">
            Checked <time dateTime={result.checkedAt}>{new Date(result.checkedAt).toLocaleString()}</time>
          </p>
          <ul className="mt-2 grid gap-2">
            {result.diagnostics.map(({ label, detail, ok }) => (
              <li key={label} className="flex items-start gap-2" data-diagnostic={ok ? 'pass' : 'fail'}>
                {ok ? <CircleCheck className="mt-0.5 shrink-0 text-primary" size={16} /> :
                  <CircleAlert className="mt-0.5 shrink-0 text-amber-200" size={16} />}
                <div className="min-w-0 wrap-anywhere">
                  <strong className="font-semibold">{label}</strong> · {ok ? 'Passed' : 'Check needed'}
                  <p className="text-muted-foreground">{detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {state === 'error' && <p role="alert" className="mt-2 text-destructive">Diagnostics unavailable. Try again.</p>}
    </div>
  )
}

export function Integration({ projectId }: Props) {
  const [version, setVersion] = useState(0)
  const [status, setStatus] = useState<IntegrationStatus | null>()
  const gameStatus = useLibrary((state) => state.projects.find((game) => game.id === projectId)?.status)
  const refresh = () => setVersion((n) => n + 1)
  useWorkChange(projectId, 'sessions', refresh)
  // An explicit diagnosis can discover a folder change before the watcher does.
  // Never replace a newer status with an older check that arrived late.
  const accept = useCallback((value: IntegrationStatus | null) => {
    setStatus((latest) => value && latest && latest.checkedAt > value.checkedAt ? latest : value)
  }, [])
  useEffect(() => {
    let active = true
    void read('status', projectId).then((value) => {
      if (active) accept(value)
    })
    return () => { active = false }
  }, [projectId, gameStatus, version, accept])

  return (
    <section className="panel px-5 py-4" data-integration={status ? 'ready' : status === null ? 'error' : 'loading'}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Database className="text-primary" size={18} /> Local interface
        </h2>
        <Button variant="outline" size="sm" aria-label="Refresh local status" onClick={refresh} data-integration-refresh>
          <RefreshCw /> Refresh
        </Button>
      </div>
      <div className="mt-2 mb-4 flex flex-wrap items-center gap-x-2 text-sm" role="status">
        {status ? (
          <>
            <span className="flex items-center gap-1.5 text-primary">
              <CircleCheck size={16} /> Local library available
            </span>
            <span className="text-muted-foreground">SQLite schema {status.schemaVersion}</span>
          </>
        ) : status === null ? (
          <p className="text-destructive">Local status unavailable. Refresh or reopen the library.</p>
        ) : 'Checking the local library…'}
      </div>
      {status && <GameStatus status={status} />}
      <p className="mb-4 text-sm text-muted-foreground">
        New work requires an active Codex chat. Operations keeps earlier rehearsals and failed
        provider attempts in History.
      </p>
      <Diagnostics projectId={projectId} onChecked={accept} />
    </section>
  )
}
