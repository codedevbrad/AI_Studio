import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { expect, it, vi } from 'vitest'
import { extensionOverrides, readExtensionOverrides } from '../src/main/orchestration/live-config'
import { trusted } from '../src/main/orchestration/live-policy'
import { reviewArgs } from '../src/main/orchestration/live-protocol'

const profileId = 'ai_studio_review'
const filesystem = { ':workspace_roots': 'read' }
const network = { enabled: false }
const profile = { filesystem, network }
const standard = {
  chatgpt_base_url: 'https://chatgpt.com/backend-api/',
  notify: [],
  default_permissions: profileId,
  permissions: { [profileId]: profile },
}
const local = {
  ...standard,
  mcp_servers: { local: { command: 'private' } },
  plugins: { 'review@local': { enabled: true }, off: { enabled: false } },
}
it('explicitly disables host skills and inherited extensions without trusting their commands', () => {
  const args = reviewArgs()
  expect(args.join(' ')).toContain('--disable host_skills_read')
  expect(args).not.toContain('features.host_skills_read=false')
  expect(args).toContain('notify=[]')
  const overrides = args.filter((_, index) => args[index - 1] === '-c')
  expect(overrides).toEqual(expect.arrayContaining([
    'default_permissions="ai_studio_review"',
    'permissions.ai_studio_review={filesystem={":workspace_roots"="read"},network={enabled=false}}',
    'approval_policy="never"',
    'web_search="disabled"',
    'project_doc_max_bytes=0',
    'mcp_servers={}',
    'plugins={}',
    'agents.enabled=false',
    'features.shell_tool=false',
    'features.unified_exec=false',
    'features.hooks=false',
    'features.apps=false',
    'features.plugins=false',
    'features.multi_agent=false',
    'features.skip_host_skill_discovery=true',
  ]))
  expect(args.some((arg) => arg.startsWith('sandbox_mode='))).toBe(false)
  expect(trusted(standard)).toBe(true)
  expect(trusted(local)).toBe(false)
  expect(extensionOverrides(local)).toEqual([
    '-c',
    'mcp_servers.local.enabled=false',
    '-c',
    'plugins.review@local.enabled=false',
  ])
  expect(
    trusted({
      ...standard,
      mcp_servers: { local: { enabled: false } },
      plugins: { 'review@local': { enabled: false } },
    }),
  ).toBe(true)
  for (const invalid of [
    { chatgpt_base_url: 'https://chatgpt.com/backend-api/?extra' },
    { chatgpt_base_url: 'https://chatgpt.com.invalid/backend-api/' },
    { features: { host_skills_read: true } },
    { notify: ['private'] },
    { hooks: { startup: true } },
  ])
    expect(extensionOverrides({ ...standard, ...invalid })).toBeUndefined()
  for (const name of ['foo.bar', 'x=true', 'abc def', 'x\n-y', 'x'.repeat(129)])
    expect(extensionOverrides({ ...standard, plugins: { [name]: {} } })).toBeUndefined()
  expect(
    extensionOverrides({
      ...standard,
      plugins: Object.fromEntries(Array.from({ length: 97 }, (_, i) => ['x' + i, {}])),
    }),
  ).toBeUndefined()
})

it('accepts the packaged server’s expanded null defaults for the restricted profile', () => {
  const expanded = {
    description: 'Read the review workspace only',
    extends: null,
    credentials: null,
    workspace_roots: null,
    filesystem: { ...filesystem, glob_scan_max_depth: null },
    network: {
      ...network,
      proxy_url: null,
      enable_socks5: null,
      transparent_tcp: null,
      socks_url: null,
      enable_socks5_udp: null,
      allow_upstream_proxy: null,
      dangerously_allow_non_loopback_proxy: null,
      dangerously_allow_all_unix_sockets: null,
      mode: null,
      domains: null,
      unix_sockets: null,
      allow_local_binding: null,
      mitm: null,
    },
  }
  for (const description of [null, expanded.description]) {
    const permissions = { [profileId]: { ...expanded, description } }
    const effective = { ...standard, permissions }
    expect(trusted(effective)).toBe(true)
    expect(extensionOverrides(effective)).toEqual([])
  }
})

it('rejects missing, inherited or expanded permissions during discovery and review', () => {
  const invalidProfiles = [
    null,
    { filesystem },
    { network },
    { ...profile, extends: ':read-only' },
    { ...profile, credentials: { files: ['outside'] } },
    { ...profile, workspace_roots: ['outside'] },
    { ...profile, filesystem: { ':workspace_roots': 'write' } },
    { ...profile, filesystem: { ...filesystem, ':root': 'read' } },
    { ...profile, filesystem: { ...filesystem, glob_scan_max_depth: 1 } },
    { ...profile, network: {} },
    { ...profile, network: { enabled: true } },
    { ...profile, network: { ...network, proxy_url: 'outside' } },
    { ...profile, network: { ...network, allow_local_binding: true } },
    { ...profile, network: { ...network, domains: ['outside'] } },
  ]
  for (const extra of [
    { default_permissions: undefined },
    { default_permissions: ':read-only' },
    { permissions: undefined },
    { permissions: { other: profile } },
    ...invalidProfiles.map((value) => ({ permissions: { [profileId]: value } })),
  ]) {
    const effective = { ...standard, ...extra }
    expect(trusted(effective)).toBe(false)
    expect(extensionOverrides(effective)).toBeUndefined()
  }
})

function inspect() {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    exitCode: null,
    signalCode: null,
    kill: vi.fn(() => true),
  })
  const calls: string[] = []
  child.stdin.on('data', (b) => calls.push(JSON.parse(String(b)).method))
  const controller = new AbortController()
  const result = readExtensionOverrides(
    child as unknown as import('node:child_process').ChildProcessWithoutNullStreams,
    'C:\\Temp',
    controller.signal,
  )
  child.stdout.write(JSON.stringify({ id: 0, result: { userAgent: 'test' } }) + '\n')
  return { child, controller, calls, result }
}
it('only reads configuration in discovery and closes before the live process', async () => {
  const { child, calls, result } = inspect()
  child.stdout.write(JSON.stringify({ id: 1, result: { config: local } }) + '\n')
  expect(await result).toEqual(extensionOverrides(local))
  expect(calls).toEqual(['initialize', 'initialized', 'config/read'])
  expect(child.kill).toHaveBeenCalledOnce()
})
it('terminates discovery on a merged profile even if extensions could be disabled', async () => {
  const { child, calls, result } = inspect()
  const permissions = { [profileId]: { ...profile, network: { enabled: true } } }
  child.stdout.write(JSON.stringify({ id: 1, result: { config: { ...local, permissions } } }) + '\n')
  expect(await result).toBeUndefined()
  expect(calls).toEqual(['initialize', 'initialized', 'config/read'])
  expect(child.kill).toHaveBeenCalledOnce()
})

it('refuses cancellation, unsolicited requests, malformed data and excess output', async () => {
  for (const input of [
    undefined,
    'bad\n',
    '{"id":1,"method":"approve"}\n',
    'x'.repeat(512 * 1024),
  ]) {
    const { child, controller, result } = inspect()
    if (input) child.stdout.write(input)
    else controller.abort()
    expect(await result).toBeUndefined()
    expect(child.kill).toHaveBeenCalledOnce()
  }
})
