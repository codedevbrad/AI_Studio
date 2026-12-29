export type Visit = { url: string; state?: unknown }
export type Trail = { past: Visit[]; current: Visit; future: Visit[] }

export function start(current: Visit): Trail {
  return { past: [], current, future: [] }
}

export function visit(trail: Trail, current: Visit, replace = false): Trail {
  const { past, future } = trail
  if (current.url === trail.current.url) return { ...trail, current }
  if (!replace) return { past: [...past, trail.current], current, future: [] }
  // Redirects and stale item fallbacks can land on a neighbouring entry.
  return {
    past: past.at(-1)?.url === current.url ? past.slice(0, -1) : past,
    current,
    future: future[0]?.url === current.url ? future.slice(1) : future,
  }
}

export function move(trail: Trail, delta: number): Trail {
  const index = trail.past.length + delta
  const all = [...trail.past, trail.current, ...trail.future]
  if (!all[index]) return trail
  return { past: all.slice(0, index), current: all[index], future: all.slice(index + 1) }
}
