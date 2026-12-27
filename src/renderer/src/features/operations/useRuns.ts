import { useCallback, useEffect, useRef, useState } from 'react'
import type { RunAction, RunSnapshot } from '../../../../shared/runs'

export function useRuns(projectId: string, focusId: string | null) {
  const [data, setData] = useState<RunSnapshot | null>(null)
  const [error, setError] = useState('')
  const [pending, setPending] = useState<RunAction['type'] | null>(null)
  const generation = useRef<symbol | null>(null)
  const busy = useRef(false)
  const snapshot = data?.projectId === projectId ? data : null

  const send = useCallback(
    async (action: RunAction, background = false) => {
      if (busy.current) return false
      const request = Symbol()
      generation.current = request
      if (!background) {
        busy.current = true
        setPending(action.type)
      }
      try {
        const reply = await window.studio.runs(projectId, action)
        if (request !== generation.current) return false
        if (!reply.ok) {
          setError(reply.error)
          return false
        }
        if (reply.snapshot.projectId !== projectId) throw Error()
        setData(reply.snapshot)
        setError('')
        return true
      } catch {
        if (request === generation.current)
          setError('Could not verify rehearsal state. Refresh before trying again.')
        return false
      } finally {
        if (request === generation.current && !background) {
          busy.current = false
          setPending(null)
        }
      }
    },
    [projectId],
  )

  useEffect(() => {
    setData(null)
    setError('')
    void send({ type: 'read', ...(focusId && { focusId }) })
    return () => {
      generation.current = null
      busy.current = false
    }
  }, [send, focusId])

  useEffect(() => {
    if (
      pending ||
      error ||
      !snapshot?.runs.some((run) =>
        ['proposed', 'queued', 'running', 'waiting', 'stopping'].includes(run.state),
      )
    )
      return
    // A read never advances the simulation. Recheck on return to a hidden window.
    const refresh = () => {
      if (!document.hidden) void send({ type: 'read', ...(focusId && { focusId }) }, true)
    }
    const timer = window.setTimeout(refresh, 5000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [snapshot, send, error, pending, focusId])
  return { snapshot, pending, send, error }
}
