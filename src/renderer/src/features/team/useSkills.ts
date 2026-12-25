import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  SkillAction,
  SkillMutation,
  SkillPreview,
  SkillSnapshot,
} from '../../../../shared/skills'

export function useSkills(projectId: string) {
  const [snapshot, setSnapshot] = useState<SkillSnapshot>()
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [review, setReview] = useState<{ employeeId: string; preview: SkillPreview }>()
  const pending = useRef(false)
  const generation = useRef(0)

  const request = useCallback(
    async (action: SkillAction) => {
      if (pending.current) return
      const token = ++generation.current
      pending.current = true
      setBusy(true)
      setError(null)
      setNotice('')
      try {
        const reply = await window.studio.skills(projectId, action)
        if (token !== generation.current) return
        if (!reply.ok) {
          setError(reply.error)
          return
        }
        setSnapshot(reply.snapshot)
        if (action.type === 'preview' && reply.preview)
          setReview({ employeeId: action.employeeId, preview: reply.preview })
        if (action.type === 'export') {
          setReview(undefined)
          setNotice(reply.cancelled ? 'Export cancelled.' : 'Game files updated.')
        }
        return reply
      } catch {
        if (token === generation.current)
          setError('Cannot reach the Skills Library. Refresh to retry.')
        return
      } finally {
        if (token === generation.current) {
          pending.current = false
          setBusy(false)
        }
      }
    },
    [projectId],
  )

  useEffect(() => {
    const sequence = generation
    void request({ type: 'read' })
    return () => {
      sequence.current++
      pending.current = false
    }
  }, [request])

  async function change(action: SkillMutation, message: string) {
    if (!snapshot) return false
    const reply = await request({ ...action, revision: snapshot.revision })
    if (!reply) return false
    setNotice(message)
    return true
  }

  function reset() {
    setReview(undefined)
    setError(null)
    setNotice('')
  }

  const exportProps = review
    ? {
        preview: review.preview,
        error,
        busy,
        cancel: reset,
        confirm: () =>
          void request({
            type: 'export',
            employeeId: review.employeeId,
            token: review.preview.token,
          }),
      }
    : undefined
  return { snapshot, busy, error, notice, change, request, reset, exportProps }
}

export type SkillsState = ReturnType<typeof useSkills>
