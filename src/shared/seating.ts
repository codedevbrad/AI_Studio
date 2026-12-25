import type { Membership, TeamSnapshot } from './team'

export const deskLimit = 48
export const rowSize = 12
export const groupSize = 3

export function roundDesks(count: number): number {
  return Math.max(rowSize, Math.min(deskLimit, Math.ceil(count / rowSize) * rowSize))
}

export function requiredDesks(team: TeamSnapshot): number {
  const end = team.members.reduce((max, member) => Math.max(max, (member.desk ?? -1) + 1), 1)
  return roundDesks(end)
}

// A department gets its own three-seat banks while space permits. Spare chairs
// can be shared after all sixteen banks have been claimed, before anyone waits.
export function seatPlan(team: TeamSnapshot, preserve: boolean) {
  const result = new Map<string, number>()
  const occupied = new Map<number, Membership>()
  const groups = new Map<string | null, Membership[]>()
  for (const department of team.departments) groups.set(department.id, [])
  groups.set(null, [])
  for (const member of team.members) {
    if (preserve && member.desk !== null) {
      result.set(member.employeeId, member.desk)
      occupied.set(member.desk, member)
    } else {
      groups.get(member.departmentId)?.push(member)
    }
  }
  for (const [department, people] of groups) {
    const leader = team.departments.find((d) => d.id === department)?.leadId
    const index = people.findIndex((p) => p.employeeId === leader)
    if (index > 0) people.unshift(...people.splice(index, 1))
    for (const person of people) {
      if (occupied.size >= deskLimit) return result
      let best = -1
      let score = -1
      for (let desk = 0; desk < deskLimit; desk++) {
        if (occupied.has(desk)) continue
        const start = desk - desk % groupSize
        const bank = [occupied.get(start), occupied.get(start + 1), occupied.get(start + 2)]
        const rank = bank.some((p) => p && p.departmentId === department) ? 2 :
          bank.every((p) => !p) ? 1 : 0
        if (rank > score) {
          best = desk
          score = rank
        }
        if (rank === 2) break
      }
      occupied.set(best, person)
      result.set(person.employeeId, best)
    }
  }
  return result
}

export function deskLabel(desk: number) {
  return 'Floor ' + (Math.floor(desk / 24) + 1) + ' · Row ' +
    (Math.floor(desk / rowSize) % 2 + 1) + ' · Desk ' + (desk + 1)
}
