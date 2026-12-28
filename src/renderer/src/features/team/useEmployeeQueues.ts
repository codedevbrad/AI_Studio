import { useEffect, useState } from 'react'
import { useWorkChange } from '@/features/activity/useWorkChange'
import { indexQueues } from './task-queues'

type Result = { board: ReturnType<typeof indexQueues> } | { error: string }

// Team and Loft remount per game. A late task response must not cross that boundary.
export function useEmployeeQueues(projectId?: string) {
  const [result, setResult] = useState<Result>()
  const [attempt, setAttempt] = useState(0)
  // Keep the displayed queue and keyboard focus during background reads.
  useWorkChange(projectId, 'tasks', () => setAttempt((value) => value + 1))
  useEffect(() => {
    if (!projectId) return
    let active = true
    void window.studio
      .tasks(projectId, { type: 'read' })
      .then((reply) => {
        if (!active) return
        setResult(
          reply.ok ? { board: indexQueues(projectId, reply.snapshot) } : { error: reply.error },
        )
      })
      .catch(() => {
        if (active) setResult({ error: 'Could not load the task queues for this game.' })
      })
    return () => {
      active = false
    }
  }, [projectId, attempt])
  return {
    board:
      result && 'board' in result && result.board.projectId === projectId ? result.board : null,
    error: result && 'error' in result ? result.error : null,
    refresh: () => {
      setResult(undefined)
      setAttempt((value) => value + 1)
    },
  }
}

export type Queues = ReturnType<typeof useEmployeeQueues>
