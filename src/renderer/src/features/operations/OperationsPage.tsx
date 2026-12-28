import { Link, useSearchParams } from 'react-router'
import { Activity, History } from 'lucide-react'
import { OperationsHistory } from './OperationsHistory'
import { Sessions } from './Sessions'
import './operations.css'
import './sessions.css'

export function OperationsPage({ id }: { id: string }) {
  const [params] = useSearchParams()
  const history = params.get('tab') === 'history' || params.has('run') || params.has('live')
  return (
    <section className="operations" data-operations>
      <header className="op-controls justify-between">
        <h1>Operations</h1>
        <nav className="ops-tabs" aria-label="Operations">
          <Link to="?" data-work-current aria-current={!history ? 'page' : undefined}>
            <Activity aria-hidden="true" size={16} /> Sessions
          </Link>
          <Link to="?tab=history" data-work-history aria-current={history ? 'page' : undefined}>
            <History aria-hidden="true" size={16} /> History
          </Link>
        </nav>
      </header>
      {history ? <OperationsHistory id={id} /> : <Sessions game={id} />}
    </section>
  )
}
