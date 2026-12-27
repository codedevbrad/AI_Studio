import { expect, it } from 'vitest'
import { parentPhase, phaseGroups, phaseParts } from '../src/shared/phase-groups'

const rows = (...numbers: string[]) => numbers.map((number) => ({ number }))

it('groups .1 through .99 even before the parent, preserving manual child order', () => {
  const plans = rows('4.9', '04', '05', '04.1', '6.2', '04.0', '04.10')
  const groups = phaseGroups(plans)
  expect(groups.map((g) => g.parent.number)).toEqual(['04', '05', '6.2', '04.0'])
  expect(groups[0]?.children).toEqual(rows('4.9', '04.1', '04.10'))
  expect(groups.flatMap((g) => [g.parent, ...g.children])).toHaveLength(plans.length)
})

it('matches a Dev Roadmap subphase to its whole phase regardless of padding', () => {
  const plans = rows('4.5', '04', '05')
  expect(parentPhase(plans, '4.5')).toBe(plans[1])
  expect(parentPhase(plans, '05.9')).toBe(plans[2])
  expect(parentPhase(plans, '5.10')).toBe(plans[2])
  expect(parentPhase(plans, '05.99')).toBe(plans[2])
})

it('leaves unmatched and invalid subphases independent', () => {
  const plans = rows('04', '04.1')
  for (const number of ['04', '04.0', '04.01', '04.100', '04.1.2', '05.1', '05.10']) {
    expect(parentPhase(plans, number)).toBeUndefined()
  }
})

it('distinguishes the tenth child from the first and rejects ambiguous index and link IDs', () => {
  expect(phaseParts('09')).toEqual({ phase: 9, child: 0 })
  expect(phaseParts('09.1')).toEqual({ phase: 9, child: 1 })
  expect(phaseParts('09.10')).toEqual({ phase: 9, child: 10 })
  for (const value of ['00', '9', '9.10', '09.', '09.0', '09.01', '09.100', '09.1.0', '09.10/x'])
    expect(phaseParts(value)).toBeUndefined()
})
