import { expect, it } from 'vitest'
import { nextSubphase, phaseGroups, siblings } from '../src/shared/phase-groups'

const rows = (...numbers: string[]) => numbers.map((number) => ({ number }))

it('groups .1 through .9 even before the parent, preserving manual child order', () => {
  const plans = rows('4.9', '04', '05', '04.1', '6.2', '04.0', '04.10')
  const groups = phaseGroups(plans)
  expect(groups.map((g) => g.parent.number)).toEqual(['04', '05', '6.2', '04.0', '04.10'])
  expect(groups[0]?.children).toEqual(rows('4.9', '04.1'))
  expect(groups.flatMap((g) => [g.parent, ...g.children])).toHaveLength(plans.length)
  expect(siblings(plans, plans[0]!)).toEqual(rows('4.9', '04.1'))
  expect(siblings(plans, plans[1]!)).toEqual(groups.map((g) => g.parent))
})

it('uses the next free slot and never creates a tenth or nested subphase', () => {
  expect(nextSubphase(rows('04', '4.1', '04.3'), '04')).toBe('04.2')
  expect(nextSubphase([], '04.1')).toBeUndefined()
  expect(
    nextSubphase(rows(...Array.from({ length: 9 }, (_, i) => '4.' + (i + 1))), '04'),
  ).toBeUndefined()
})
