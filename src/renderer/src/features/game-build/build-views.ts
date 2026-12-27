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

export function buildSummary({ features, milestones, revisions }: BuildSnapshot) {
  const progress = features.filter((feature) => feature.status === 'In progress')
  const review = features.filter((feature) => feature.status === 'In review')
  const active = new Set([...progress, ...review].map((feature) => feature.milestoneId))
  const populated = new Set(features.map((feature) => feature.milestoneId))
  const unfinished = new Set(
    features.filter((feature) => feature.status !== 'Done').map((f) => f.milestoneId),
  )
  // An empty milestone has no evidence of completion.
  const complete = milestones.filter(({ id }) => populated.has(id) && !unfinished.has(id))
  const focus =
    milestones.find(({ id }) => active.has(id)) ??
    milestones.find(({ id }) => unfinished.has(id) || !populated.has(id))
  return {
    progress,
    review,
    complete: complete.length,
    focusId: focus?.id ?? null,
    independent: features.filter((f) => f.milestoneId === null).length,
    // A revision can be independent even when its feature belongs to a milestone.
    outside: revisions.filter((r) => r.milestoneTitle === null).length,
    recent: revisions.toSorted((a, b) => b.number - a.number).slice(0, 6),
  }
}
