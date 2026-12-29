import { useLayoutEffect, useState } from 'react'

// Register only the presence of edits. Draft contents stay with their editors.
const drafts = new Set<symbol>()

export function confirmLeave() {
  return drafts.size === 0 || window.confirm('Discard unsaved changes and leave this page?')
}

export function useDraft(dirty: boolean) {
  const [id] = useState(() => Symbol())
  useLayoutEffect(() => {
    if (!dirty) return
    drafts.add(id)
    return () => {
      drafts.delete(id)
    }
  }, [dirty, id])

  // A successful submit can navigate before React unmounts the editor.
  return () => drafts.delete(id)
}
