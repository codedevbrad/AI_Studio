import { createHash } from 'node:crypto'
import { shareable } from '../orchestration/compose.ts'

export class StudioError extends Error {}

export function requireStudio(ok: unknown, message = 'Check the command fields.'): asserts ok {
  if (!ok) throw new StudioError(message)
}

export type Fields = Record<string, unknown>
export function fields(value: unknown, keys: string[]): asserts value is Fields {
  requireStudio(value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype)
  requireStudio(Object.keys(value).every(k => keys.includes(k)))
}

export function identifier(value: unknown) {
  requireStudio(typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value),
    'Supply a valid Studio ID.')
  return value
}

export function message(value: unknown) {
  requireStudio(typeof value === 'string' && value.trim() && value.length <= 500 && shareable(value),
    'Supply a short, shareable summary.')
  return value.trim()
}

export function fingerprint(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}
