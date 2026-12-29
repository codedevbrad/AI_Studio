import { useState } from 'react'
import { useDraft } from '@/app/drafts'
import { Copy, Files, RefreshCw } from 'lucide-react'
import { useParams } from 'react-router'
import { Button } from '@/components/ui/button'
import type { Task } from '../../../../shared/tasks'
import type { BriefAction, ExecutionBrief } from '../../../../shared/execution-brief'

export function TaskBrief({ task, version }: { task: Task; version: number }) {
  const { projectId } = useParams()
  if (!projectId) return null
  return (
    <Review
      key={projectId + '/' + task.id}
      assigned={!!task.assignment}
      version={version}
      game={projectId}
      taskId={task.id}
    />
  )
}

function Review({ game, taskId, version, assigned }: {
  game: string
  taskId: string
  version: number
  assigned: boolean
}) {
  const [inputs, setInputs] = useState<string[]>([])
  const [output, setOutput] = useState('')
  const [brief, setBrief] = useState<ExecutionBrief>()
  const [viewed, setViewed] = useState<number>()
  const [pending, setPending] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [open, setOpen] = useState(false)
  useDraft(!copied && (!!output || inputs.length > 0))
  const stale = viewed !== undefined && viewed !== version
  if (!assigned && !open && !output && !inputs.length) return null
  function changed() {
    setDirty(true)
    setCopied(false)
    setError('')
  }
  async function request(copy = false) {
    if (pending || !assigned || (copy && stale)) return
    const scope = {
      taskId,
      inputs,
      outputs: output
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean),
    }
    const action: BriefAction =
      copy && brief
        ? { ...scope, type: 'copy', revision: brief.revision }
        : { ...scope, type: 'preview' }
    setPending(true)
    setError('')
    setCopied(false)
    try {
      const reply = await window.studio.executionBrief(game, action)
      if (!reply.ok) {
        setError(reply.error)
        setDirty(true)
        return
      }
      setViewed(version)
      setBrief(reply.brief)
      setDirty(false)
      setCopied(reply.copied)
    } catch {
      setError('Could not verify this brief. Refresh and try again.')
      setDirty(true)
    } finally {
      setPending(false)
    }
  }
  const paths = [...new Set([...(brief?.references ?? []), ...inputs])]
  return (
    <section data-task-brief={taskId} className="min-w-0 rounded-lg border bg-background/50">
      <button
        type="button"
        aria-expanded={open}
        data-brief-toggle
        disabled={pending}
        className="flex w-full cursor-pointer items-center gap-2 p-3 text-left font-semibold"
        onClick={() => {
          setOpen(!open)
          if (!open) void request()
        }}
      >
        <Files size={16} className="text-primary" />
        Task brief{' '}
        <span className="ml-auto text-xs font-normal text-muted-foreground">
          {open ? 'Collapse' : 'Preview brief'}
        </span>
      </button>
      {open && (
        <div className="grid min-w-0 gap-3 border-t p-3" aria-busy={pending}>
          <p className="text-sm text-muted-foreground">
            Review the assignment and skill instructions before copying the brief into chat.
            File references include paths only.
          </p>
          <fieldset className="grid min-w-0 gap-3" disabled={pending}>
            {paths.length > 0 ? (
              <fieldset className="grid max-h-32 min-w-0 gap-1 overflow-auto">
                <legend className="mb-1 text-sm font-medium">
                  Feature inputs · {inputs.length} of 32 selected
                </legend>
                {paths.map((path) => (
                  <label key={path} className="flex items-center gap-2 text-xs wrap-anywhere">
                    <input
                      type="checkbox"
                      checked={inputs.includes(path)}
                      disabled={inputs.length >= 32 && !inputs.includes(path)}
                      onChange={(e) => {
                        changed()
                        setInputs(
                          e.target.checked ? [...inputs, path] : inputs.filter((p) => p !== path),
                        )
                      }}
                    />
                    {path}
                    {!brief?.references.includes(path) && ' · Unlinked, deselect to continue'}
                  </label>
                ))}
              </fieldset>
            ) : (
              <small className="text-muted-foreground">
                No eligible inputs linked to this feature.
              </small>
            )}
            <label className="grid gap-1 text-sm font-medium">
              Proposed outputs · optional
              <textarea
                rows={2}
                placeholder="One game-relative path per line"
                maxLength={16416}
                data-brief-output
                className="min-w-0 rounded-md border bg-background p-2 text-sm font-normal"
                value={output}
                onChange={(e) => {
                  changed()
                  setOutput(e.target.value)
                }}
              />
            </label>
          </fieldset>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              type="button"
              variant="outline"
              data-brief-refresh
              disabled={pending || !assigned}
              onClick={() => void request()}
            >
              <RefreshCw />
              Refresh brief
            </Button>
            <Button
              size="sm"
              type="button"
              data-brief-copy
              disabled={pending || stale || !assigned || dirty || !brief?.text || !!brief.blockers.length}
              onClick={() => void request(true)}
            >
              <Copy />
              Copy brief
            </Button>
            <span role="status" className="text-xs text-muted-foreground">
              {pending
                ? 'Checking assignment…'
                : !assigned
                  ? 'This task no longer has an assignment.'
                  : stale
                    ? 'The task board changed. Refresh to review the new brief.'
                    : copied
                  ? 'Copied to clipboard'
                  : dirty && !error
                    ? 'Refresh to review your changes.'
                    : ''}
            </span>
          </div>
          {error && <p role="alert">{error}</p>}
          {assigned && !stale && !dirty && brief && (
            <>
              {brief.blockers.length > 0 && (
                <ul
                  data-brief-blockers
                  role="alert"
                  className="grid gap-1 rounded border border-amber-300/40 p-2 text-sm text-amber-200"
                >
                  {brief.blockers.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              )}
              {brief.warnings.length > 0 && (
                <ul className="list-inside list-disc text-xs leading-5 text-muted-foreground">
                  {brief.warnings.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              )}
              {brief.text && (
                <pre
                  aria-label="Brief text"
                  tabIndex={0}
                  data-brief-text
                  className="max-h-96 min-w-0 overflow-y-auto rounded-md border bg-background p-4 font-mono text-xs leading-5 whitespace-pre-wrap wrap-anywhere"
                >
                  {brief.text}
                </pre>
              )}
            </>
          )}
        </div>
      )}
    </section>
  )
}
