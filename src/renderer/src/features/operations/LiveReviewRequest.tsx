import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { MessageSquareText } from 'lucide-react'
import { routes } from '@/app/routes'
import { Button } from '@/components/ui/button'
import { projectURL } from '@/features/projects/common'
import type { LivePreview } from '../../../../shared/live-review'
import './live-reviews.css'

interface Props {
  game: string
  taskId: string
  revision: string
  hasPaths: boolean
  blocked: boolean
  onBusy: (busy: boolean) => void
}

export function LiveReviewRequest({ game, taskId, revision, hasPaths, blocked, onBusy }: Props) {
  const navigate = useNavigate()
  const [preview, setPreview] = useState<LivePreview>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState<'prepare' | 'start'>()
  const request = useRef<symbol | null>(null)
  const panel = useRef<HTMLElement>(null)
  const hint = hasPaths
    ? 'Clear selected inputs and proposed outputs, then refresh the brief.'
    : blocked
      ? 'Resolve the brief blockers before preparing a review.'
      : ''

  useEffect(
    () => () => {
      request.current = null
    },
    [],
  )
  useEffect(() => {
    if (preview || error) panel.current?.scrollIntoView({ block: 'nearest' })
  }, [preview, error])

  async function submit(type: 'prepare' | 'start') {
    if (request.current || hint || (type === 'start' && !preview)) return
    const current = Symbol()
    request.current = current
    setError('')
    setPending(type)
    onBusy(true)
    try {
      const reply = await window.studio.liveReview(game, { type, taskId, revision })
      if (request.current !== current) return
      if (!reply.ok) {
        setPreview(undefined)
        setError(reply.error)
        return
      }
      if (reply.projectId !== game) throw Error()
      if (type === 'prepare') {
        if (!reply.preview) throw Error()
        setPreview(reply.preview)
        return
      }
      const run = reply.runs.find((item) => item.projectId === game && item.taskId === taskId)
      if (!run) throw Error()
      navigate(projectURL(game) + '/operations?live=' + encodeURIComponent(run.id))
    } catch {
      if (request.current !== current) return
      setPreview(undefined)
      setError(
        type === 'start'
          ? 'Could not confirm the request. Check Operations before preparing another review.'
          : 'Could not prepare the review. Refresh the brief and check the connection in Settings.',
      )
    } finally {
      if (request.current === current) {
        request.current = null
        setPending(undefined)
        onBusy(false)
      }
    }
  }

  return (
    <section className="live-request" ref={panel} aria-label="Live Codex review">
      <div className="live-line">
        <strong className="live-line">
          <MessageSquareText size={15} /> Live Codex trial
        </strong>
        <span className="live-chip">Text only</span>
      </div>
      {preview ? (
        <div className="grid gap-3" data-live-preview>
          <dl className="live-scope">
            <div>
              <dt>Owner</dt>
              <dd>{preview.owner}</dd>
            </div>
            <div>
              <dt>Reviewer</dt>
              <dd>{preview.reviewer}</dd>
            </div>
            <div>
              <dt>Model</dt>
              <dd>{preview.model}</dd>
            </div>
            <div>
              <dt>Reasoning</dt>
              <dd>{preview.effort}</dd>
            </div>
            <div>
              <dt>Time limit</dt>
              <dd>{preview.minutes} min</dd>
            </div>
          </dl>
          <p>
            Desktop approval sends the brief above, including pinned instructions, to Codex with
            your ChatGPT account for one review. No file access, tools or task approval.
          </p>
          <p className="text-amber-200">
            This can use your Codex allowance. Cost and remaining balance are unknown.
          </p>
          <div className="live-line">
            <Button
              type="button"
              size="sm"
              data-live-start
              disabled={!!pending}
              onClick={() => void submit('start')}
            >
              {pending === 'start' ? 'Awaiting confirmation…' : 'Request live review'}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-live-dismiss
              disabled={!!pending}
              onClick={() => setPreview(undefined)}
            >
              Dismiss
            </Button>
          </div>
        </div>
      ) : (
        <>
          <p>
            Use a disposable game with a read-only employee, pinned skills and no tools. Check
            ChatGPT sign-in and select Codex in <Link to={routes.settings}>Settings</Link>.
          </p>
          {hint && <p className="text-amber-200">{hint}</p>}
          <div className="live-line">
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-live-prepare
              disabled={!!pending || !!hint}
              onClick={() => void submit('prepare')}
            >
              {pending === 'prepare' ? 'Checking scope…' : 'Review with Codex'}
            </Button>
            <span>Preview first. No automatic start.</span>
          </div>
        </>
      )}
      {error && (
        <p data-live-error role="alert" className="text-amber-200">
          {error} <Link to={projectURL(game) + '/operations'}>Open Operations</Link>
        </p>
      )}
    </section>
  )
}
