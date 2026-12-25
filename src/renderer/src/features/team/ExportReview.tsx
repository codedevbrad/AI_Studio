import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { FileCode2, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { SkillDiff, SkillPreview } from '../../../../shared/skills'

// Show the changed block with nearby lines. Only trim common outer lines, preserving exact whitespace.
function Changes({ file }: { file: SkillDiff }) {
  const previous = file.before === null ? [] : file.before.split('\n')
  const current = file.after.split('\n')
  let start = 0,
    end = 0
  const length = Math.min(previous.length, current.length)
  while (start < length && previous[start] === current[start]) start++
  while (end < length - start && previous.at(-1 - end) === current.at(-1 - end)) end++
  const lines = (source: string[], prefix: string) =>
    source.map((line) => prefix + line + '\n').join('')
  return (
    <pre className="skill-diff">
      {start > 2 && '…\n'}
      {lines(previous.slice(Math.max(0, start - 2), start), '  ')}
      <del>{lines(previous.slice(start, previous.length - end), '- ')}</del>
      <ins>{lines(current.slice(start, current.length - end), '+ ')}</ins>
      {lines(current.slice(current.length - end, current.length - end + 2), '  ')}
      {end > 2 && '…'}
    </pre>
  )
}

interface ReviewProps {
  preview: SkillPreview
  busy: boolean
  error: string | null
  cancel: () => void
  confirm: () => void
}

export function ExportReview({ preview, busy, error, cancel, confirm }: ReviewProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const blocked = preview.diffs.some((file) => file.conflict)
  const changed = preview.diffs.filter((file) => file.before !== file.after)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  return createPortal(
    <dialog
      ref={dialog}
      className="panel skill-review"
      aria-labelledby="skill-review-heading"
      data-skill-preview
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => {
        event.stopPropagation()
        event.preventDefault()
        if (!busy) cancel()
      }}
    >
      <div>
        <h2 id="skill-review-heading">Review game files</h2>
        <p>
          {changed.length} of {preview.diffs.length} files would change. Review the differences
          before approving the export.
        </p>
      </div>
      <div className="skill-files" tabIndex={0} role="region" aria-label="File differences">
        {preview.missing.length > 0 && (
          <p className="skill-warning">
            <TriangleAlert />
            Missing tools · {preview.missing.join(', ')}
          </p>
        )}
        {blocked && (
          <p className="skill-warning" role="alert">
            Resolve conflicts in the game folder before trying again. No changes written.
          </p>
        )}
        {preview.diffs.map((file) => (
          <details key={file.path} open={file.conflict || file === changed[0]}>
            <summary>
              <FileCode2 size={15} />
              <code>{file.path}</code>
              <span className={file.conflict ? 'text-destructive' : 'text-primary'}>
                {file.conflict
                  ? 'Conflict'
                  : file.before === null
                    ? 'New'
                    : file.before === file.after
                      ? 'Unchanged'
                      : 'Update'}
              </span>
            </summary>
            {file.before === file.after ? <pre>{file.after}</pre> : <Changes file={file} />}
          </details>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className="skill-actions justify-end">
        <Button data-cancel-export variant="outline" disabled={busy} onClick={cancel}>
          Cancel
        </Button>
        <Button data-confirm-export disabled={busy || blocked || !changed.length} onClick={confirm}>
          Continue to approval
        </Button>
      </div>
    </dialog>,
    document.body,
  )
}
