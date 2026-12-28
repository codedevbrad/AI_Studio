// Run the installed App Server against one synthetic Responses API stream.
// No sign-in, Studio library, installed user profile or game is used.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, mkdir, realpath, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { clearTimeout } from 'node:timers'
import { executable } from '../src/main/orchestration/provider.ts'
import { restrictedProfile, reviewProfile } from '../src/main/orchestration/live-policy.ts'
import {
  reviewArgs, reviewClient, reviewThread, reviewTurn,
} from '../src/main/orchestration/live-protocol.ts'

const provider = 'studio_offline'
const model = 'gpt-5.4'
const brief = 'Synthetic protocol check. Reply with the fixture value.'
const answer = 'Offline response received.'
const item = {
  id: 'msg_offline', type: 'message', role: 'assistant', phase: 'final_answer',
  status: 'completed', content: [{ type: 'output_text', text: answer, annotations: [] }],
}

function fixture() {
  const requests = []
  let count = 0
  const server = createServer((request, response) => {
    if (++count !== 1 || request.method !== 'POST' || request.url !== '/v1/responses') {
      response.writeHead(404).end()
      return
    }
    request.setEncoding('utf8')
    let body = ''
    request.on('data', chunk => { body += chunk })
    request.on('end', () => {
      requests.push(body)
      response.writeHead(200, { 'Content-Type': 'text/event-stream' })
      function event(type, data) {
        response.write('event: ' + type + '\ndata: ' + JSON.stringify({ type, ...data }) + '\n\n')
      }
      event('response.created', { response: { id: 'resp_offline', status: 'in_progress' } })
      event('response.output_item.added', {
        output_index: 0, item: { ...item, status: 'in_progress', content: [] },
      })
      event('response.output_text.delta', {
        output_index: 0, item_id: item.id, content_index: 0, delta: answer,
      })
      event('response.output_item.done', { output_index: 0, item })
      event('response.completed', {
        response: { id: 'resp_offline', status: 'completed', output: [item] },
      })
      response.end()
    })
  })
  server.on('connect', (_, socket) => {
    count++
    socket.destroy()
  })
  return { requests, server, requestCount: () => count }
}

function launch(file, root, cwd, local) {
  const args = reviewArgs().map(arg => arg === 'model_provider="openai"'
    ? 'model_provider="' + provider + '"' : arg)
  assert.ok(args.includes('model_provider="' + provider + '"'))
  const settings = [
    'model_providers.' + provider + '={name="Local fixture",base_url="' + local +
      '/v1",wire_api="responses",requires_openai_auth=false,request_max_retries=0,stream_max_retries=0}',
    'analytics.enabled=false', 'feedback.enabled=false', 'check_for_update_on_startup=false',
    'chatgpt_base_url="' + local + '"', 'openai_base_url="' + local + '/v1"',
  ]
  return spawn(file, [...args, ...settings.flatMap(s => ['-c', s])], {
    cwd, windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'ignore'],
    env: {
      SystemRoot: process.env.SystemRoot, Path: join(process.env.SystemRoot, 'System32'),
      ProgramFiles: process.env.ProgramFiles, ProgramData: root, TEMP: root, TMP: root,
      HOME: root, USERPROFILE: root, APPDATA: root, LOCALAPPDATA: root, CODEX_HOME: join(root, 'config'),
      OPENAI_BASE_URL: local + '/v1', HTTP_PROXY: local, HTTPS_PROXY: local, ALL_PROXY: local,
      NO_PROXY: 'localhost,127.0.0.1',
    },
  })
}

async function check(child) {
  const send = (id, method, params) =>
    child.stdin.write(JSON.stringify({ id, method, params }) + '\n')
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity })
  let threadId, turnId, result
  let expected = 0
  send(0, 'initialize', reviewClient)
  for await (const line of lines) {
    const packet = JSON.parse(line)
    const { id, method, params } = packet
    if (packet.error) throw Error('Offline request ' + id + ' failed with ' + packet.error.code)
    if (method) {
      assert.equal(id, undefined, 'Unexpected server request')
      if (method === 'item/completed' && params.item.type === 'agentMessage') {
        assert.equal(params.threadId, threadId)
        assert.equal(params.turnId, turnId)
        result = params.item.text
      }
      if (method !== 'turn/completed') continue
      assert.ok(turnId)
      assert.equal(params.threadId, threadId)
      assert.equal(params.turn.id, turnId)
      assert.equal(params.turn.status, 'completed')
      assert.equal(result, answer)
      return
    }
    assert.equal(id, expected++)
    const data = packet.result
    if (id === 0) {
      send(undefined, 'initialized', {})
      send(1, 'config/read', { cwd, includeLayers: false, excludeOrigins: true })
    } else if (id === 1) {
      assert.equal(data.config.model_provider, provider)
      assert.ok(restrictedProfile(data.config))
      send(2, 'thread/start', { ...reviewThread(cwd, model), modelProvider: provider })
    } else if (id === 2) {
      assert.equal(data.modelProvider, provider)
      assert.equal(data.thread.modelProvider, provider)
      assert.equal(data.thread.ephemeral, true)
      assert.equal(data.cwd, cwd)
      assert.equal(data.model, model)
      assert.equal(data.approvalPolicy, 'never')
      assert.equal(data.isolatedDynamicTools, true)
      assert.deepEqual(data.instructionSources, [])
      assert.deepEqual(data.activePermissionProfile, { id: reviewProfile, extends: null })
      assert.deepEqual(data.runtimeWorkspaceRoots, [])
      assert.deepEqual(data.sandbox, { type: 'readOnly', networkAccess: false })
      threadId = data.thread.id
      send(3, 'turn/start', reviewTurn(threadId, brief, 'default'))
    } else {
      assert.equal(id, 3)
      assert.equal(data.turn.status, 'inProgress')
      turnId = data.turn.id
    }
  }
  throw Error('App Server stopped before the offline turn completed.')
}

const file = await executable()
assert.ok(file, 'Install the Windows Codex app to run this optional protocol check.')
const root = await mkdtemp(join(await realpath(tmpdir()), 'studio-codex-offline-'))
const cwd = join(root, 'empty')
const { server, requests, requestCount } = fixture()
try {
  await mkdir(cwd)
  await mkdir(join(root, 'config'))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const child = launch(file, root, cwd, 'http://127.0.0.1:' + server.address().port)
  const closed = once(child, 'close')
  child.stdin.on('error', () => child.kill())
  const timer = setTimeout(() => child.kill(), 20000)
  try {
    await Promise.race([check(child), closed.then(() => { throw Error('Offline server exited') })])
    assert.equal(requestCount(), 1)
    assert.equal(requests.length, 1)
    const payload = JSON.parse(requests[0])
    assert.deepEqual(payload.tools, [])
    assert.ok(JSON.stringify(payload.input).includes(brief))
    console.log('Offline Codex protocol passed. One isolated turn, zero tools, local fixture reply.')
  } finally {
    clearTimeout(timer)
    child.kill()
    await closed
  }
} finally {
  server.close()
  server.closeAllConnections()
  await rm(root, { recursive: true, force: true, maxRetries: 5 })
}
