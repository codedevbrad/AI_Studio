import { expect, it } from 'vitest'
import {
  categories,
  type BuildRevision,
  type BuildSnapshot,
  type Feature,
} from '../src/shared/game-build'
import {
  allFeatures,
  buildSummary,
  categoryGroups,
  filterFeatures,
  lockedFeature,
  milestoneProgress,
} from '../src/renderer/src/features/game-build/build-views'

function feature(id: string, partial: Partial<Feature> = {}): Feature {
  return {
    id,
    title: id,
    description: '',
    kind: 'Major feature',
    status: 'Planned',
    milestoneId: 'playable',
    category: 'Gameplay',
    foundation: null,
    ...partial,
  }
}

function example(): BuildSnapshot {
  return {
    projectId: 'test-game',
    version: 1,
    milestones: ['concept', 'future', 'playable'].map((id) => ({
      id,
      title: id,
      description: '',
      foundation: id === 'concept',
    })),
    features: [
      feature('art', {
        milestoneId: 'concept',
        foundation: 'art',
        category: 'Art & Assets',
        status: 'Done',
      }),
      feature('ideas', { milestoneId: 'concept', foundation: 'gameplay', status: 'Done' }),
      feature('hearing', { category: 'Artificial Intelligence', status: 'In progress' }),
      feature('movement', { status: 'In review' }),
      feature('vaulting'),
      feature('clipping', { kind: 'Fix', milestoneId: null, status: 'Done' }),
    ],
    links: [],
    revisions: [],
  }
}

it('leaves finished work ready for approval and highlights work underway over empty slots', () => {
  const build = example()
  const summary = buildSummary(build)
  expect(summary).toMatchObject({ complete: 0, independent: 1, focusId: 'playable', recent: [] })
  expect(milestoneProgress(build)).toMatchObject([
    { total: 2, done: 2, state: 'ready' },
    { total: 0, done: 0, state: 'planned' },
    { total: 3, done: 0, state: 'active' },
  ])
  expect(summary.progress.map((f) => f.id)).toEqual(['hearing'])
  expect(summary.review.map((f) => f.id)).toEqual(['movement'])
  const empty = buildSummary({ ...build, features: [] })
  expect(empty).toMatchObject({ complete: 0, progress: [], review: [], independent: 0, outside: 0 })
})

it('only counts approvals, locks just the approved features and restores access on reopen', () => {
  const build = example()
  build.features = build.features.filter((f) => f.status === 'Done')
  const concept = build.milestones[0]!
  expect(buildSummary(build)).toMatchObject({ complete: 0, focusId: 'concept' })
  concept.approvedAt = '2026-01-02T00:00:00Z'
  expect(milestoneProgress(build)[0]?.state).toBe('approved')
  expect(buildSummary(build)).toMatchObject({ complete: 1, focusId: 'future' })
  expect(build.features.map((f) => lockedFeature(build, f))).toEqual([true, true, false])
  concept.approvedAt = null
  expect(milestoneProgress(build)[0]?.state).toBe('ready')
  expect(buildSummary(build)).toMatchObject({ complete: 0, focusId: 'concept' })
  expect(build.features.some((f) => lockedFeature(build, f))).toBe(false)
})

it('distinguishes queued features from partially completed work and excludes independent changes', () => {
  const build = example()
  build.features = [feature('one'), feature('other', { milestoneId: null, status: 'Done' })]
  expect(milestoneProgress(build)[2]).toMatchObject({ total: 1, done: 0, state: 'planned' })
  build.features.push(feature('two', { status: 'Done' }))
  expect(milestoneProgress(build)[2]).toMatchObject({ total: 2, done: 1, state: 'active' })
})

it('keeps historical independent changes separate from current feature placement', () => {
  const build = example()
  build.revisions = Array.from({ length: 8 }, (_, index): BuildRevision => ({
    featureId: 'movement',
    number: index + 1,
    featureTitle: 'Movement',
    title: 'Adjust speed',
    independent: index === 0,
    milestoneTitle: index === 0 ? null : 'playable',
    kind: 'Minor change',
    createdAt: '2026-01-01T00:00:00Z',
    reason: '',
    verification: '',
    employeeName: null,
    employeeId: null,
    commit: null,
    paths: [],
  }))
  const summary = buildSummary(build)
  expect(summary.recent.map((r) => r.number)).toEqual([8, 7, 6, 5, 4, 3])
  expect(build.revisions[0]?.number).toBe(1)
  expect(summary.outside).toBe(1)
  expect(buildSummary({ ...build, features: [] }).outside).toBe(1)
})

it('shows all ten permanent categories with one reference per feature and no synthetic work', () => {
  const { features } = example()
  const groups = categoryGroups(features)
  expect(groups.map((g) => g.category)).toEqual([...categories])
  expect(groups).toHaveLength(10)
  expect(groups.flatMap((g) => g.members)).toHaveLength(features.length)
  expect(groups.find((g) => g.category === 'Gameplay')?.done).toBe(2)
  expect(groups.find((g) => g.category === 'Art & Assets')?.members[0]).toBe(features[0])
  expect(categoryGroups([]).every((g) => g.done === 0 && !g.members.length)).toBe(true)
})

it('combines all filters and preserves feature identity, scope and ordering', () => {
  const { features } = example()
  expect(filterFeatures(features, allFeatures)).toEqual(features)
  expect(filterFeatures(features, { ...allFeatures, milestone: 'independent' })).toEqual([
    features[5],
  ])
  const independentFix = { category: 'Gameplay', status: 'Done', milestone: 'independent' } as const
  expect(filterFeatures(features, independentFix)[0]).toBe(features[5])
  expect(filterFeatures(features, { ...independentFix, milestone: 'concept' })).toEqual([
    features[1],
  ])
  expect(filterFeatures(features, { ...independentFix, milestone: 'playable' })).toHaveLength(0)
})
