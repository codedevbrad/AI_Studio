export const providerChannel = 'studio:provider'
export type ProviderMode = 'disabled' | 'manual' | 'codex'
export type ProviderCheck = {
  status: 'ready' | 'signed-out' | 'unavailable' | 'timeout' | 'failed' | 'cancelled'
  auth: 'chatgpt' | 'apiKey' | 'unknown'
  models: string[]
  truncated: boolean
}

export function isModelId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 80 &&
    /^(?:gpt-\d{1,3}o?|codex|o\d{1,3})(?:\.\d{1,3})*(?:-(?:codex|sol|spark|mini|nano|max|pro|latest|preview|chat|fast|high|medium|low|turbo|lite|\d{1,4}))*$/.test(
      value,
    )
  )
}

export type ProviderState = {
  mode: ProviderMode
  checking: boolean
  last: (ProviderCheck & { checkedAt: string }) | null
  dispatch: false
}
export type ProviderAction =
  { type: 'read' | 'check' | 'cancel' } | { type: 'set'; mode: ProviderMode }
export type ProviderReply = { ok: true; state: ProviderState } | { ok: false; error: string }
