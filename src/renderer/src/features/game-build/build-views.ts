import {
  categories,
  type BuildSnapshot,
  type BuildStatus,
  type Category,
  type Feature,
} from '../../../../shared/game-build'

export interface FeatureFilters {
  category: Category | 'all'
  status: BuildStatus | 'all'
  milestone: string
}

export const allFeatures: FeatureFilters = { category: 'all', status: 'all', milestone: 'all' }

export function filterFeatures(features: Feature[], filters: FeatureFilters) {
  return features.filter(
    (feature) =>
      (filters.category === 'all' || filters.category === feature.category) &&
      (filters.status === 'all' || filters.status === feature.status) &&
      (filters.milestone === 'all' || filters.milestone === (feature.milestoneId ?? 'independent')),
  )
}

export function categoryGroups(features: Feature[]) {
  return categories.map((category) => {
    const members = features.filter((feature) => feature.category === category)
    return {
      category,
      members,
      done: members.filter((feature) => feature.status === 'Done').length,
    }
  })
}

export function lockedFeature(build: BuildSnapshot, feature: Feature) {
  return build.milestones.some((m) => m.id === feature.milestoneId && !!m.approvedAt)
}

export function milestoneProgress({ features, milestones }: BuildSnapshot) {
  const counts = new Map<string, { total: number; done: number; started: boolean }>()
  for (const feature of features) {
    if (!feature.milestoneId) continue
    const tally = counts.get(feature.milestoneId) ?? { total: 0, done: 0, started: false }
    tally.total++
    if (feature.status !== 'Planned') tally.started = true
    if (feature.status === 'Done') tally.done++
    counts.set(feature.milestoneId, tally)
  }
  return milestones.map((milestone) => {
    const { total, done, started } = counts.get(milestone.id) ?? {
      total: 0,
      done: 0,
      started: false,
    }
    const state = milestone.approvedAt
      ? 'approved'
      : total && total === done
        ? 'ready'
        : started
          ? 'active'
          : 'planned'
    return { milestone, total, done, state } as const
  })
}

export function buildSummary({ features, milestones, revisions }: BuildSnapshot) {
  const progress = features.filter((feature) => feature.status === 'In progress')
  const review = features.filter((feature) => feature.status === 'In review')
  const active = new Set([...progress, ...review].map((feature) => feature.milestoneId))
  const open = milestones.filter((m) => !m.approvedAt)
  const focus = open.find(({ id }) => active.has(id)) ?? open[0]
  return {
    progress,
    review,
    complete: milestones.length - open.length,
    focusId: focus?.id ?? null,
    independent: features.filter((f) => f.milestoneId === null).length,
    // A revision can be independent even when its feature belongs to a milestone.
    outside: revisions.filter((r) => r.milestoneTitle === null).length,
    recent: revisions.toSorted((a, b) => b.number - a.number).slice(0, 6),
  }
}
