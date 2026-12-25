import { useEffect, useRef, useState } from 'react'
import type { TeamAction, TeamMutation, TeamSnapshot } from '../../../../shared/team'

// Both route owners are keyed by game. Ignore responses that outlive the route.
export function useTeam(id?: string) {
  const [team, setTeam] = useState<TeamSnapshot>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const request = useRef(0)
  const saving = useRef(false)

  async function send(target: string, action: TeamAction) {
    if (saving.current) return false
    const current = ++request.current
    saving.current = action.type !== 'read'
    setBusy(true)
    setError(null)
    try {
      const reply = await window.studio.team(target, action)
      if (request.current !== current) return false
      if (!reply.ok) {
        setError(reply.error)
        return false
      }
      setTeam(reply.team)
      return true
    } catch {
      if (request.current === current)
        setError('Cannot reach the employee directory. Refresh to retry.')
      return false
    } finally {
      if (request.current === current) {
        saving.current = false
        setBusy(false)
      }
    }
  }

  useEffect(() => {
    const sequence = request
    if (id) void send(id, { type: 'read' })
    return () => {
      sequence.current++
    }
  }, [id])

  const run = async (action: TeamMutation) =>
    !!id && !!team && send(id, { ...action, revision: team.revision })

  const refresh = () => {
    if (id) void send(id, { type: 'read' })
  }
  return { team, busy, error, run, refresh, clearError: () => setError(null) }
}
