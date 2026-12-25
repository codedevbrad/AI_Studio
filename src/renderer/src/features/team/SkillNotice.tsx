import type { SkillsState } from './useSkills'
import { ExportReview } from './ExportReview'
import './skills.css'

export function SkillNotice({ state }: { state: SkillsState }) {
  const { snapshot, error, busy, notice, request, exportProps } = state
  if (exportProps) return <ExportReview {...exportProps} />
  if (error)
    return (
      <div className="skill-line">
        <p className="text-destructive" role="alert">
          {error}
        </p>
        <button
          className="text-primary cursor-pointer"
          disabled={busy}
          type="button"
          onClick={() => void request({ type: 'read' })}
        >
          Refresh
        </button>
      </div>
    )
  if (!snapshot)
    return (
      <p className="skill-muted" role="status">
        Loading skills…
      </p>
    )
  return notice ? (
    <p className="text-primary text-sm" role="status">
      {notice}
    </p>
  ) : null
}
