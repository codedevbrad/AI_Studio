type Numbered = { number: string }

// These are two integer identifiers. A decimal conversion would make 09.10
// indistinguishable from 09.1 and place both before 09.9.
export function phaseParts(value: string) {
  const match = /^(\d{2})(?:\.([1-9]\d?))?$/.exec(value)
  if (!match || match[1] === '00') return undefined
  return { phase: Number(match[1]), child: Number(match[2] ?? 0) }
}

function parentNumber(number: string) {
  // Accept unpadded labels in the generic grouping helper only.
  const parts = phaseParts(number.replace(/^(\d)\./, '0$1.'))
  return parts?.child ? parts.phase : undefined
}

export function parentPhase<T extends Numbered>(plans: T[], number: string) {
  const parent = parentNumber(number)
  if (parent === undefined) return undefined
  return plans.find((p) => /^\d+$/.test(p.number) && Number(p.number) === parent)
}

// Match 4.5 to either 4 or 04. Preserve the Dev Roadmap index order within each level.
export function phaseGroups<T extends Numbered>(plans: T[]) {
  const groups = new Map<number, T[]>()
  for (const p of plans) if (/^\d+$/.test(p.number)) groups.set(Number(p.number), [])
  const roots = plans.filter((p) => {
    const parent = parentNumber(p.number)
    const children = parent === undefined ? undefined : groups.get(parent)
    if (!children) return true
    children.push(p)
    return false
  })
  return roots.map((parent) => ({
    parent,
    children: parent.number.includes('.') ? [] : (groups.get(Number(parent.number)) ?? []),
  }))
}
