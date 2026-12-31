import { useCallback, useEffect, useRef, useState } from 'react'
import type { Edit, InspirationCommand, InspirationReply, Library, Metadata } from '../../../../shared/inspiration'

export function useInspiration() {
  const [library, setLibrary] = useState<Library>()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const working = useRef(false)
  const revision = library?.revision
  const accept = useCallback((value: Library) => {
    setLibrary(previous => previous && previous.revision > value.revision ? previous : value)
  }, [])

  useEffect(() => {
    let disposed = false
    let reading = false
    async function refresh() {
      if (document.hidden || working.current || reading) return
      reading = true
      try {
        const result = await window.studio.inspiration(revision === undefined ? { type: 'read' } : { type: 'read', revision })
        if (disposed || working.current) return
        if (!result.ok) setError(result.error)
        else if (result.library) accept(result.library)
      } catch {
        if (!disposed) setError('Cannot reach the Inspiration Library.')
      } finally { reading = false }
    }
    void refresh()
    const timer = window.setInterval(refresh, 2500)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      disposed = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [revision, accept])

  async function execute(request: () => Promise<InspirationReply>) {
    if (working.current) return false
    working.current = true
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const reply = await request()
      if (!reply.ok) {
        setError(reply.error)
        return false
      }
      if (reply.library) accept(reply.library)
      setMessage(reply.message ?? '')
      return true
    } catch {
      setError('Cannot complete this action. Check the library and try again.')
      return false
    } finally {
      working.current = false
      setBusy(false)
    }
  }

  const run = (cmd: InspirationCommand) => execute(() => window.studio.inspiration(cmd))
  const drop = (files: File[], info: Metadata) => execute(() => window.studio.importReferences(files, info))
  const edit = (cmd: Edit) => run({ ...cmd, revision: revision ?? -1 })
  return { library, busy, message, error, run, edit, drop }
}

export type InspirationState = ReturnType<typeof useInspiration>
