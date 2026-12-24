type Numbered = { number: string }

function parentNumber(number: string) {
  const match = /^(\d+)\.[1-9]$/.exec(number)
  return match ? Number(match[1]) : undefined
}

export function parentPhase<T extends Numbered>(plans: T[], number: string) {
  const parent = parentNumber(number)
  if (parent === undefined) return undefined
  return plans.find((p) => /^\d+$/.test(p.number) && Number(p.number) === parent)
}

export function effectiveBranch<T extends Numbered & { branch: string }>(plans: T[], phase: T) {
  return phase.branch || parentPhase(plans, phase.number)?.branch || ''
}

// Match 4.5 to either 4 or 04. Preserve the project's chosen order within each level.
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

export function siblings<T extends Numbered>(plans: T[], selected: T) {
  const groups = phaseGroups(plans)
  return (
    groups.find((group) => group.children.includes(selected))?.children ??
    groups.map((group) => group.parent)
  )
}

export function nextSubphase(plans: Numbered[], parent: string) {
  if (!/^\d+$/.test(parent)) return
  const used = new Set(plans.map((p) => p.number.split('.').map(Number).join('.')))
  for (let n = 1; n <= 9; n++) {
    if (!used.has(Number(parent) + '.' + n)) return parent + '.' + n
  }
  return undefined
}
