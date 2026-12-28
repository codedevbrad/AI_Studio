import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useWorkChange } from '@/features/activity/useWorkChange'
import { Button } from '@/components/ui/button'
import type { BuildAction, BuildChange, BuildSnapshot } from '../../../../shared/game-build'

export interface BuildSession {
  build: BuildSnapshot
  refresh: () => Promise<void>
  save: (action: BuildChange) => Promise<boolean>
  error: string
}

export function BuildProvider({
  id,
  children,
}: {
  id: string
  children: (session: BuildSession) => ReactNode
}) {
  const [build, setBuild] = useState<BuildSnapshot>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const running = useRef(false)
  const pendingRead = useRef(false)
  const [refreshes, setRefreshes] = useState(0)
  useWorkChange(id, 'tasks', () => {
    if (running.current) pendingRead.current = true
    else setRefreshes(n => n + 1)
  })
  const generation = useRef<symbol | null>(null)
  const request = useCallback(
    async (action: BuildAction, background = false) => {
      if (running.current) return false
      const key = Symbol()
      generation.current = key
      running.current = true
      setBusy(true)
      if (!background) setError('')
      try {
        const response = await window.studio.gameBuild(id, action)
        if (key !== generation.current) return false
        if (!response.ok) {
          setError(response.error)
          return false
        }
        if (response.build.projectId !== id) throw new Error()
        setBuild(previous => background && previous?.projectId === id && previous.version === response.build.version
          ? previous : response.build)
        return true
      } catch {
        if (key === generation.current) setError('Unable to load this game. Refresh and try again.')
        return false
      } finally {
        if (key === generation.current) {
          running.current = false
          setBusy(false)
          if (pendingRead.current) {
            pendingRead.current = false
            setRefreshes(n => n + 1)
          }
        }
      }
    },
    [id],
  )

  useEffect(() => {
    void request({ type: 'read' })
    return () => {
      generation.current = null
      running.current = false
    }
  }, [request])

  useEffect(() => {
    if (refreshes > 0) void request({ type: 'read' }, true)
  }, [refreshes, request])

  return (
    <>
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-3 p-3 text-amber-200">
          {error}
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void request({ type: 'read' })}
          >
            Refresh
          </Button>
        </div>
      )}
      {build?.projectId === id
        ? children({
            build,
            error,
            refresh: async () => {
              await request({ type: 'read' })
            },
            save: (change) => request({ ...change, version: build.version }),
          })
        : !error && (
            <p role="status" className="p-6">
              Loading game records…
            </p>
          )}
    </>
  )
}
