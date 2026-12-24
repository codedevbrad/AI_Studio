import { useState, useRef, useCallback, useEffect } from 'react'
import type {
  GameRoadmapData,
  GameRoadmapAction,
  GamePhaseDraft,
  GamePhase,
} from '../../../../shared/game-roadmap'
import type { RepositoryInfo } from '../../../../shared/repositories'

export type Draft = {
  id: string | null
  revision: string
  phase: GamePhaseDraft
  original: GamePhaseDraft | null
}

// Session-only drafts survive route switches. They never cross between games or roots.
const drafts = new Map<string, Draft>()

export function fields(p: GamePhase): GamePhaseDraft {
  const {
    number,
    title,
    goal,
    description,
    status,
    checks,
    verification,
    branch,
    dependsOn,
    deliverables,
  } = p
  return {
    number,
    title,
    goal,
    description,
    status,
    checks,
    verification,
    branch,
    dependsOn,
    deliverables,
  }
}

export function blank(phases: GamePhase[]): GamePhaseDraft {
  const number = String(
    Math.max(0, ...phases.map((p) => Math.floor(Number(p.number)))) + 1,
  ).padStart(2, '0')
  return {
    number,
    title: '',
    description: '',
    status: 'Planned',
    branch: '',
    dependsOn: [],
    goal: '',
    verification: '',
    checks: [],
    deliverables: [],
  }
}

export function useGamePlans(id: string, identity: string) {
  const [data, setData] = useState<GameRoadmapData>()
  const [repository, setRepository] = useState<RepositoryInfo>()
  const [error, setError] = useState('')
  const [readError, setReadError] = useState('')
  const [draft, setDraft] = useState(() => drafts.get(identity))
  const [busy, setBusy] = useState(false)
  const [reading, setReading] = useState(false)
  const alive = useRef(false)
  const active = useRef(false)
  const poll = useRef<Promise<void> | null>(null)

  function changeDraft(next?: Draft) {
    if (next) drafts.set(identity, next)
    else drafts.delete(identity)
    setDraft(next)
  }

  const refresh = useCallback(
    async (includeGit = true) => {
      if (active.current || poll.current) return
      if (includeGit) {
        setReading(true)
        window.studio
          .repository(id, { type: 'status' })
          .then((reply) => {
            if (alive.current) setRepository(reply.ok ? reply.info : undefined)
          })
          .catch(() => {
            if (alive.current) setRepository(undefined)
          })
      }
      const task = window.studio
        .gameRoadmap(id, { type: 'read' })
        .then((reply) => {
          if (!alive.current) return
          if (reply.ok) {
            setData((old) => (old?.revision === reply.revision ? old : reply))
            setReadError('')
            if (includeGit) setError('')
          } else setReadError(reply.error)
        })
        .catch(() => {
          if (alive.current) setReadError('Unable to read the roadmap. Try refreshing.')
        })
      poll.current = task
      await task
      poll.current = null
      if (alive.current) setReading(false)
    },
    [id],
  )

  useEffect(() => {
    alive.current = true
    const onFocus = () => void refresh()
    const interval = window.setInterval(() => {
      if (!document.hidden) void refresh(false)
    }, 5000)
    window.addEventListener('focus', onFocus)
    onFocus()
    return () => {
      alive.current = false
      window.clearInterval(interval)
      window.removeEventListener('focus', onFocus)
    }
  }, [refresh])

  async function write(action: GameRoadmapAction) {
    if (active.current) return
    active.current = true
    setBusy(true)
    setError('')
    try {
      if (poll.current) await poll.current
      if (!alive.current) return
      const reply = await window.studio.gameRoadmap(id, action)
      if (!alive.current) return
      if (!reply.ok) {
        setError(reply.error)
        if (reply.conflict) {
          const latest = await window.studio.gameRoadmap(id, { type: 'read' })
          if (latest.ok && alive.current) setData(latest)
        }
        return
      }
      setData(reply)
      setReadError('')
      changeDraft()
      return reply
    } catch {
      if (alive.current) setError('Unable to save this roadmap. Refresh and check the game folder.')
    } finally {
      active.current = false
      if (alive.current) setBusy(false)
    }
    return undefined
  }

  return {
    data,
    repository,
    reading,
    busy,
    draft,
    changeDraft,
    refresh,
    write,
    error: readError || error,
    setError,
  }
}
