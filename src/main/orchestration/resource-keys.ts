import { runtimeTools } from '../../shared/agent-runtime.ts'
import { isBriefPath, maxBriefFiles } from './compose.ts'

export class WorkspaceError extends Error {}

export const unsafe =
  'Check the approved paths, original game and isolated workspace before continuing.'

export const packageSuffix = /\.(?:umap|uasset|uexp|uptnl|upayload|(?:[mo]\.)?ubulk)$/i

export function check(ok: unknown, message = unsafe): asserts ok {
  if (!ok) throw new WorkspaceError(message)
}

export function list<T>(items: T[], limit: number) {
  check(
    Array.isArray(items) &&
      items.length <= limit &&
      Object.getPrototypeOf(items) === Array.prototype &&
      Reflect.ownKeys(items).length === items.length + 1,
  )
  for (let index = 0; index < items.length; index++) {
    const item = Object.getOwnPropertyDescriptor(items, index)
    check(item?.enumerable && 'value' in item)
  }
}

// Fold conservatively even when the test host uses a case-sensitive disk.
export const fold = (value: string) =>
  value.normalize('NFC').toUpperCase().toLowerCase().normalize('NFC')

export function resources(projectId: string, inputs: string[], outputs: string[], tools: string[]) {
  check(typeof projectId === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(projectId))
  list(inputs, maxBriefFiles)
  list(outputs, maxBriefFiles)
  list(tools, runtimeTools.length)
  const keys = new Set<string>()
  for (const path of [...inputs, ...outputs]) {
    check(isBriefPath(path))
    const key = fold(path)
    keys.add('file:' + projectId + ':' + key)
    // The map/asset and its split package data always share one reservation.
    if (packageSuffix.test(key))
      keys.add('package:' + projectId + ':' + key.replace(packageSuffix, ''))
  }
  for (const tool of tools) {
    check(runtimeTools.some((name) => tool === name))
    keys.add('tool:' + fold(tool))
  }
  return [...keys].sort()
}
