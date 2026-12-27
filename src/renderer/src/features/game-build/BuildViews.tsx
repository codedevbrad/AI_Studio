import { useSearchParams } from 'react-router'
import { ArrowRight, ChevronDown, Flag, GitBranch, History, Zap } from 'lucide-react'
import {
  categories,
  statuses,
  type BuildSnapshot,
  type Category,
  type Feature,
} from '../../../../shared/game-build'
import { MilestoneStrip } from './Milestones'
import { buildSummary, categoryGroups, filterFeatures, type FeatureFilters } from './build-views'
import { DisciplineIcon } from './DisciplineIcon'
import { FeatureProgress, ProgressSummary } from './TaskProgress'
import './views.css'

interface ViewProps {
  build: BuildSnapshot
  openFeature: (id: string) => void
  openMilestone: (id: string | null) => void
  openRevision: (number: number) => void
  show: (tab: 'features' | 'timeline' | 'milestones' | 'categories', category?: Category) => void
  category?: Category | undefined
}

function count(number: number, singular: string) {
  return number + ' ' + singular + (number === 1 ? '' : 's')
}

function FeatureRow({
  feature,
  openFeature,
  group,
}: Pick<ViewProps, 'openFeature'> & { feature: Feature; group?: string }) {
  return (
    <button
      className="bv-row"
      data-overview-feature={group === undefined ? feature.id : undefined}
      data-feature-result={group === undefined ? undefined : feature.id}
      onClick={() => openFeature(feature.id)}
    >
      <DisciplineIcon category={feature.category} />
      <span className="bv-description">
        <b>{feature.title}</b>
        <span>
          {feature.category} · {feature.kind}
          {group && ' · ' + group}
        </span>
        <FeatureProgress feature={feature} />
      </span>
      <span className="build-feature-status" data-status={feature.status}>
        {feature.status}
      </span>
    </button>
  )
}

export function Overview({ build, openFeature, openMilestone, openRevision, show }: ViewProps) {
  const { progress, review, complete, focusId, independent, outside, recent } = buildSummary(build)
  const active = [...progress, ...review]
  const planned = build.features.filter((f) => f.status === 'Planned')
  const current = active.length ? active.slice(0, 6) : planned.slice(0, 3)
  return (
    <div className="bv-view" data-build-overview>
      <section className="bv-hero">
        <h2>Project overview</h2>
        <div className="bv-metrics">
          <span>{count(build.features.length, 'feature')}</span>
          <span>{progress.length} in progress</span>
          <span>{review.length} in review</span>
          <span>{count(build.revisions.length, 'revision')}</span>
        </div>
      </section>
      <section>
        <div className="bv-heading">
          <h3>
            <Flag aria-hidden="true" /> Milestones
          </h3>
          <button onClick={() => show('milestones')}>
            {complete} of {build.milestones.length} approved <ArrowRight aria-hidden="true" />
          </button>
        </div>
        <MilestoneStrip build={build} selectedId={focusId} onSelect={openMilestone} />
      </section>
      <div className="bv-columns">
        <section className="panel">
          <div className="bv-heading">
            <h3>
              <Zap aria-hidden="true" /> {active.length ? 'Current work' : 'Up next'}
            </h3>
            <button onClick={() => show('features')}>
              All features <ArrowRight aria-hidden="true" />
            </button>
          </div>
          {current.map((feature) => (
            <FeatureRow key={feature.id} feature={feature} openFeature={openFeature} />
          ))}
          {!current.length && (
            <p className="bv-empty">No active or planned features. Review your milestones above.</p>
          )}
        </section>
        <section className="panel">
          <div className="bv-heading">
            <h3>
              <History aria-hidden="true" /> Latest revisions
            </h3>
            <button onClick={() => show('timeline')}>
              Timeline <ArrowRight aria-hidden="true" />
            </button>
          </div>
          {recent.map((revision) => (
            <button
              className="bv-row bv-history"
              key={revision.number}
              data-overview-revision={revision.number}
              data-kind={revision.kind}
              onClick={() => openRevision(revision.number)}
            >
              <span className="bv-description">
                <b>{revision.title}</b>
                <span>
                  {revision.kind} · {revision.milestoneTitle ?? 'Independent'}
                  {revision.employeeName && ' · ' + revision.employeeName}
                </span>
              </span>
              <span className="font-mono text-xs text-muted-foreground">
                R{String(revision.number).padStart(3, '0')}
              </span>
            </button>
          ))}
          {!recent.length && (
            <p className="bv-empty">
              No revisions yet. Open a feature to record the first change and why it matters.
            </p>
          )}
        </section>
      </div>
      <button
        className="build-independent"
        data-independent-work
        onClick={() => openMilestone(null)}
      >
        <GitBranch className="text-primary" size={18} aria-hidden="true" />
        Independent work
        <span className="text-xs text-muted-foreground">
          {count(independent, 'feature')} · {count(outside, 'revision')} outside milestones
        </span>
        <ArrowRight aria-hidden="true" size={16} className="ml-auto" />
      </button>
    </div>
  )
}

export function Categories({ build, show }: ViewProps) {
  return (
    <div className="bv-view" data-build-categories>
      <div className="bv-heading">
        <h2>Development categories</h2>
        <button onClick={() => show('features')}>
          All features <ArrowRight aria-hidden="true" />
        </button>
      </div>
      <div className="bv-columns">
        {categoryGroups(build.features).map(({ category, members, done }) => (
          <button
            className="panel bv-group"
            key={category}
            data-category={category}
            onClick={() => show('features', category)}
          >
            <DisciplineIcon category={category} />
            <span className="bv-description">
              <b>{category}</b>
              <span>
                {members
                  .slice(0, 3)
                  .map((feature) => feature.title)
                  .join(' · ') || 'No features yet'}
                {members.length > 3 && ' · +' + (members.length - 3)}
              </span>
            </span>
            <span className="text-xs text-muted-foreground">
              {done} / {members.length} done
            </span>
            <progress value={done} max={members.length || 1} aria-label={category + ' progress'} />
          </button>
        ))}
      </div>
    </div>
  )
}

export function Features({ build, openFeature, category, show }: ViewProps) {
  const [params, navigate] = useSearchParams()
  const filters: FeatureFilters = {
    category: category ?? 'all',
    status: statuses.find((s) => s === params.get('status')) ?? 'all',
    milestone: params.get('group') ?? 'all',
  }
  const setFilters = (next: FeatureFilters) =>
    navigate(
      {
        tab: 'features',
        status: next.status,
        category: next.category,
        group: next.milestone,
      },
      { replace: true },
    )
  const features = filterFeatures(build.features, filters)
  const milestones = new Map(build.milestones.map((m) => [m.id, m.title]))
  return (
    <div className="bv-view" data-build-features>
      <div className="bv-heading">
        <h2>Features</h2>
        <button onClick={() => show('categories')}>
          Categories <ArrowRight aria-hidden="true" />
        </button>
      </div>
      <div className="bv-filters">
        <label>
          Milestone
          <select
            id="build-filter-milestone"
            value={filters.milestone}
            onChange={(event) => setFilters({ ...filters, milestone: event.target.value })}
          >
            <option value="all">All work</option>
            <option value="independent">Independent work</option>
            {build.milestones.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Category
          <select
            id="build-filter-category"
            value={filters.category}
            onChange={(event) =>
              setFilters({
                ...filters,
                category: categories[event.target.selectedIndex - 1] ?? 'all',
              })
            }
          >
            <option value="all">All categories</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select
            id="build-filter-status"
            value={filters.status}
            onChange={(event) =>
              setFilters({ ...filters, status: statuses[event.target.selectedIndex - 1] ?? 'all' })
            }
          >
            <option value="all">All statuses</option>
            {statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="text-sm text-muted-foreground" role="status">
        Showing {features.length} of {count(build.features.length, 'feature')}
      </p>
      <ProgressSummary features={features} />
      <div className="panel bv-results">
        {(['In progress', 'In review', 'Planned', 'Done'] as const).map((status) => {
          const group = features.filter((f) => f.status === status)
          if (!group.length) return null
          return (
            <details open key={status}>
              <summary>
                {status} · {group.length} <ChevronDown size={16} aria-hidden="true" />
              </summary>
              {group.map((feature) => (
                <FeatureRow
                  key={feature.id}
                  feature={feature}
                  openFeature={openFeature}
                  group={
                    feature.milestoneId
                      ? (milestones.get(feature.milestoneId) ?? 'Unknown milestone')
                      : 'Independent'
                  }
                />
              ))}
            </details>
          )
        })}
        {!features.length && (
          <p className="bv-empty">
            No features match. Try a different milestone, category or status.
          </p>
        )}
      </div>
    </div>
  )
}
