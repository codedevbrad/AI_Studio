import { ArrowUpRight, FlaskConical } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { projectURL } from '@/features/projects/common'

export function RehearsalLink({ id }: { id: string }) {
  const { projectId } = useParams()
  if (!projectId) return null
  return (
    <Link
      className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
      data-review-rehearsal={id}
      to={projectURL(projectId) + '/operations?run=' + encodeURIComponent(id)}
    >
      <FlaskConical size={14} />
      Rehearsal {id.slice(0, 8)} · Simulation only
      <ArrowUpRight size={13} />
    </Link>
  )
}
