import { isAbsolute, normalize, win32 } from 'node:path'
import { isModelId } from '../../src/shared/orchestration.ts'
import { safeText } from '../../src/shared/skill-validation.ts'

export type LiveInput = {
  model: string
  effort: 'default' | 'low' | 'medium' | 'high' | 'xhigh'
  brief: string
  cwd: string
}

export function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

export function identifier(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value)
}

export function plain(value: unknown, limit: number): value is string {
  try {
    safeText(value, limit)
    return !/[\p{Cs}\p{Bidi_Control}]/u.test(value)
  } catch {
    return false
  }
}

export function valid(input: LiveInput) {
  return (
    isModelId(input.model) &&
    ['default', 'low', 'medium', 'high', 'xhigh'].includes(input.effort) &&
    plain(input.brief, 65536) &&
    plain(input.cwd, 4096) &&
    (isAbsolute(input.cwd) || win32.isAbsolute(input.cwd))
  )
}

const off = [
  'shell_tool',
  'unified_exec',
  'apps',
  'plugins',
  'plugin_hooks',
  'hooks',
  'multi_agent',
  'multi_agent_v2',
  'js_repl',
  'code_mode',
  'browser_use',
  'computer_use',
  'image_generation',
  'memories',
  'view_image',
  'standalone_web_search',
  'skill_mcp_dependency_install',
  'skill_search',
  'request_permissions_tool',
]

export const reviewFeatures = {
  ...Object.fromEntries(off.map((key) => [key, false])),
  skip_host_skill_discovery: true,
}

export const reviewProfile = 'ai_studio_review'

// Config includes nulls for unset defaults. Reject inherited grants even if
// a pre-existing profile has the same name as our per-process override.
function onlySettings(data: Record<string, unknown>, allowed: string[]) {
  return Object.entries(data).every(([key, value]) => value === null || allowed.includes(key))
}

export function restrictedProfile(config: Record<string, unknown>) {
  if (config.default_permissions !== reviewProfile || !object(config.permissions)) return false
  const profile = config.permissions[reviewProfile]
  if (!object(profile) || !onlySettings(profile, ['description', 'filesystem', 'network'])) return false
  const { filesystem, network } = profile
  return (
    object(filesystem) &&
    filesystem[':workspace_roots'] === 'read' &&
    onlySettings(filesystem, [':workspace_roots']) &&
    object(network) &&
    network.enabled === false &&
    onlySettings(network, ['enabled'])
  )
}

function empty(value: unknown) {
  return (
    value == null ||
    value === false ||
    value === '' ||
    (Array.isArray(value) && !value.length) ||
    (object(value) && !Object.keys(value).length)
  )
}

function disabled(value: unknown) {
  return (
    empty(value) ||
    (object(value) &&
      Object.values(value).every((entry) => object(entry) && entry.enabled === false))
  )
}

// Do not rely on an empty override table erasing entries merged from user,
// project or managed config. Never return any config values to the caller.
export function trusted(config: unknown) {
  if (!object(config) || !restrictedProfile(config)) return false
  for (const [key, value] of Object.entries(config)) {
    // The packaged client reports the canonical route even without a user override.
    if (key === 'chatgpt_base_url' && value === 'https://chatgpt.com/backend-api/') continue
    if (/(_url|_endpoint|_proxy)$/.test(key) && !empty(value)) return false
  }
  const features = config.features
  return (
    (config.model_provider == null || config.model_provider === 'openai') &&
    (config.forced_login_method == null || config.forced_login_method === 'chatgpt') &&
    (config.web_search == null || config.web_search === 'disabled') &&
    [
      'hooks',
      'notify',
      'model_providers',
      'model_catalog_json',
      'developer_instructions',
      'instructions',
      'model_instructions_file',
      'experimental_instructions_file',
      'profile',
    ].every((key) => empty(config[key])) &&
    ['mcp_servers', 'plugins', 'connectors', 'apps'].every((key) => disabled(config[key])) &&
    (features == null ||
      (object(features) &&
        [...off, 'host_skills_read', 'codex_hooks', 'connectors'].every((key) => !features[key])))
  )
}

export function modelFor(data: unknown, input: LiveInput) {
  if (!Array.isArray(data)) return
  const matching = data
    .slice(0, 20)
    .filter((entry) => object(entry) && (entry.id === input.model || entry.model === input.model))
  if (matching.length !== 1) return
  const entry: unknown = matching[0]
  if (!object(entry) || (entry.hidden != null && entry.hidden !== false)) return
  const efforts = entry.supportedReasoningEfforts
  if (
    input.effort !== 'default' &&
    (!Array.isArray(efforts) ||
      !efforts.some((option) => object(option) && option.reasoningEffort === input.effort))
  )
    return
  const model = entry.model ?? entry.id
  if (isModelId(model)) return model
  return
}

function directory(value: unknown) {
  if (typeof value !== 'string') return
  if (value.startsWith('/')) return normalize(value)
  return win32.normalize(value).toLowerCase()
}

export function confirmed(result: Record<string, unknown>, cwd: string, model: string) {
  const { thread, sandbox, instructionSources, activePermissionProfile, runtimeWorkspaceRoots } = result
  return object(thread) &&
    identifier(thread.id) &&
    thread.ephemeral === true &&
    result.modelProvider === 'openai' &&
    thread.modelProvider === 'openai' &&
    result.model === model &&
    (thread.model == null || thread.model === model) &&
    directory(result.cwd) === directory(cwd) &&
    directory(thread.cwd) === directory(cwd) &&
    result.isolatedDynamicTools === true &&
    Array.isArray(runtimeWorkspaceRoots) &&
    runtimeWorkspaceRoots.length === 0 &&
    object(activePermissionProfile) &&
    activePermissionProfile.id === reviewProfile &&
    activePermissionProfile.extends === null &&
    Array.isArray(instructionSources) &&
    instructionSources.length === 0 &&
    result.approvalPolicy === 'never' &&
    object(sandbox) &&
    sandbox.type === 'readOnly' &&
    sandbox.networkAccess === false
    ? thread.id
    : null
}
