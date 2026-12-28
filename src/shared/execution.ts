export const executionLabels = {
  coordinated: 'Coordinated',
  delegated: 'Delegated',
  manual: 'Manual',
  external: 'Externally reported',
} as const

export type Execution = keyof typeof executionLabels

export function isExecution(value: unknown): value is Execution {
  return typeof value === 'string' && Object.hasOwn(executionLabels, value)
}
