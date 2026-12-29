const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const { randomUUID } = require('node:crypto')
const { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { basename, dirname, join } = require('node:path')
const { setTimeout: wait } = require('node:timers/promises')

const steps = ['interrupt', 'review', 'reopen']
const read = { type: 'read' }
const design = 'Documentation/Entrance.md'
const specification = '# Entrance\n\nFixed frame. Separate moving leaf. Check clearance in Unreal.\n'

function temporary(path) {
  const home = realpathSync.native(path)
  assert.equal(dirname(home), realpathSync.native(tmpdir()))
  assert.match(basename(home), /^studio-check-[a-zA-Z0-9]{6}$/)
  return home
}

// Each stage has an independent renderer, main process and CLI client. Only
// temporary local files survive from one launch to the next.
if (!process.versions.electron) {
  const profile = temporary(mkdtempSync(join(tmpdir(), 'studio-check-')))
  try {
    for (const step of steps) {
      const child = spawnSync(require('electron'), [process.argv[1], step, profile], {
        windowsHide: true, stdio: 'inherit', timeout: 90000,
        env: { ...process.env, npm_node_execpath: process.execPath, HOME: profile,
          XDG_CONFIG_HOME: join(profile, '.config'), GIT_CONFIG_NOSYSTEM: '1' },
      })
      if (child.error) throw child.error
      assert.equal(child.status, 0, 'Chat workflow failed at ' + step)
      assert.equal(readFileSync(join(profile, step + '.done'), 'utf8'), step)
    }
    console.log('Chat restart passed across three independent Electron launches. Technical approval remains pending.')
  } finally {
    rmSync(temporary(profile), { recursive: true, force: true, maxRetries: 5 })
  }
} else {
  const { app } = require('electron')
  const [step, path] = process.argv.slice(2)
  assert.ok(steps.includes(step))
  const profile = temporary(path)
  app.setName('AI Studio Smoke')
  app.setPath('userData', profile)
  app.disableHardwareAcceleration()
  app.commandLine.appendSwitch('studio-smoke')
  app.once('browser-window-created', (_event, window) => {
    window.webContents.setBackgroundThrottling(false)
    window.webContents.once('did-finish-load', async () => {
      try {
        await exercise(window, profile, step)
        writeFileSync(join(profile, step + '.done'), step, { flag: 'wx' })
        window.close()
      } catch (error) {
        console.error(error)
        app.exit(1)
      }
    })
  })
  require('../out/main/index.js')
}

async function exercise(window, profile, step) {
  const evaluate = source => window.webContents.executeJavaScript(source)
  async function call(method, ...args) {
    const result = await evaluate('window.studio.' + method + '(...' + JSON.stringify(args) + ')')
    assert.equal(result.ok, true, result.error)
    return result
  }
  const projects = async (type, options) => (await call('projects', { type, ...options })).library
  const current = await projects('refresh')
  assert.equal(realpathSync.native(current.databaseFile), join(profile, 'studio.sqlite'))
  const save = (name, data) => writeFileSync(join(profile, name), JSON.stringify(data), { flag: 'wx' })
  const load = name => JSON.parse(readFileSync(join(profile, name), 'utf8'))
  if (step === 'interrupt') {
    assert.equal(current.projects.length, 0)
    await seed(profile, projects, call)
  }
  const library = await projects('refresh')
  const game = library.activeId
  assert.ok(game)
  const root = library.projects.find(p => p.id === game).root
  assert.equal(root, join(profile, 'Games', 'Timber'))
  const tasks = async () => (await call('tasks', game, read)).snapshot
  const before = await tasks()
  const primary = before.tasks.find(task => task.title === 'Entrance design')
  const { ownerId, reviewerId, skills } = primary.assignment
  const scope = { projectId: game, taskId: primary.id }
  const command = require('./smoke-work-sessions.cjs').reporter(profile)
  const views = require('./smoke-chat-views.cjs')({ evaluate, scope, ownerId, reviewerId, design })
  const state = async () => ({
    tasks: await tasks(),
    attempts: (await call('workSessions', game, { type: 'list' })).sessions,
    events: (await call('activity', game)).page.records.filter(r => r.event.taskId === primary.id),
  })

  function send(name, employeeId, summary, fields = {}) {
    const context = command('context', scope)
    const body = {
      ...scope, employeeId, revision: context.revision, requestId: randomUUID(), summary,
      ...(name === 'start' ? {} : { sessionId: context.sessionId }), ...fields,
    }
    const result = command(name, body)
    return { body, result }
  }

  if (step === 'interrupt') {
    const context = command('context', scope)
    assert.equal(context.handoff.owner.name, 'Maya Chen')
    assert.equal(context.handoff.reviewer.name, 'Alex Morgan')
    assert.deepEqual(context.handoff.owner.skills, skills)
    const { result } = send('start', ownerId, 'Check frame and leaf.', {
      mode: 'modelling', execution: 'delegated', outputs: [design],
    })
    const paused = send('interrupt', ownerId, 'Pause to verify panel dimensions.')
    assert.equal(paused.result.sessionId, result.sessionId)
    const recorded = await state()
    assert.equal(recorded.attempts.length, 1)
    assert.equal(recorded.attempts[0].state, 'Interrupted')
    save('paused.json', { recorded, ...paused })
    console.log('Saved one interrupted owner session with a reserved design file.')
    return
  }

  const paused = load('paused.json')
  if (step === 'review') {
    assert.deepEqual(await state(), paused.recorded)
    const replay = command('interrupt', paused.body)
    assert.equal(replay.eventId, paused.result.eventId)
    assert.deepEqual(await state(), paused.recorded)
    const resumed = send('reconcile', ownerId, 'Confirmed the original design.', {
      lastEventId: replay.eventId, decision: 'resume',
    })
    assert.equal(resumed.result.sessionId, replay.sessionId)
    await views.desk(ownerId, resumed.result, 'typing')
    writeFileSync(join(root, design), specification, { flag: 'wx' })
    send('checklist', ownerId, 'Verified separate parts.', { subtasks: [1], criteria: [1] })
    const evidence = send('evidence', ownerId, 'Delivered the design.', { files: [design] })
    send('submit', ownerId, 'Ready for independent review.', { reportIds: [evidence.result.eventId] })
    const reviewer = send('start', reviewerId, 'Checking the handoff.')
    assert.notEqual(reviewer.result.sessionId, replay.sessionId)
    await views.desk(reviewerId, reviewer.result, 'testing')
    const pass = send('review', reviewerId, 'Frame and leaf are distinct.', { decision: 'pass' })
    assert.equal(pass.result.status, 'Awaiting approval')
    save('reviewed.json', { evidence: evidence.result, pass: pass.result, recorded: await state() })
  }

  const { evidence, pass, recorded } = load('reviewed.json')
  assert.equal(readFileSync(join(root, design), 'utf8'), specification)
  assert.equal(recorded.attempts.length, 2)
  assert.equal(recorded.events.length, 8)
  assert.equal(new Set(recorded.events.map(r => r.event.eventId)).size, 8)
  assert.ok(recorded.attempts.every(a => a.ended && a.state === 'Finished'))
  const pending = recorded.tasks.tasks.find(task => task.id === primary.id)
  assert.equal(pending.status, 'Awaiting approval')
  assert.ok([...pending.subtasks, ...pending.criteria].every(c => c.done))
  assert.deepEqual(pending.assignment.skills, skills)
  const dependent = snapshot => snapshot.tasks.find(t => t.id !== primary.id)
  assert.equal(dependent(recorded.tasks).status, 'Assigned')
  assert.deepEqual(dependent(recorded.tasks), dependent(paused.recorded.tasks))
  assert.deepEqual(await state(), recorded)
  window.setContentSize(1440, 900)
  await views.reviewed(evidence, pass)
  // Opening all views must not retry work, approve the task or start its dependent.
  await wait(300)
  assert.deepEqual(await state(), recorded)
  console.log('Four views agree at Awaiting approval during ' + step + '. Eight unique reports, two attempts.')
}

async function seed(profile, projects, call) {
  const { dialog } = require('electron')
  const folder = join(profile, 'Games')
  mkdirSync(folder)
  writeFileSync(join(profile, '.gitconfig'), '[user]\nname = Test\nemail = fixture@example.invalid\n', { flag: 'wx' })
  const open = dialog.showOpenDialog
  try {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
    assert.equal((await projects('pickRoot')).gamesRoot, folder)
  } finally {
    dialog.showOpenDialog = open
  }
  const { activeId: game } = await projects('create', { name: 'Timber', kind: 'workspace', description: '' })
  const { build } = await call('gameBuild', game, read)
  const { team } = await call('team', game, read)
  const { snapshot: skills } = await call('skills', game, read)
  const owner = team.employees.find(e => e.name === 'Maya Chen').id
  const reviewer = team.employees.find(e => e.name === 'Alex Morgan').id
  const skill = skills.skills.find(s => s.coreEmployees?.includes(owner))
  const entries = ['Entrance design', 'Model the doorway'].map(title => ({
    title, description: 'Keep the fixed frame separate from the moving leaf.',
    category: 'Art & Assets', priority: 'Critical', dueDate: null, tokenEstimate: null, effortMinutes: null,
    criteria: [{ text: 'Separate frame and leaf', done: false }],
    subtasks: [{ text: 'Verify part separation.', done: false }],
  }))
  let version = build.version
  const change = async data => {
    const { snapshot } = await call('tasks', game, { ...data, version })
    version = snapshot.version
    return snapshot
  }
  const { tasks } = await change({ type: 'plan', featureId: build.features[0].id, entries })
  const first = tasks.find(t => t.title === entries[0].title)
  const next = tasks.find(t => t.id !== first.id)
  await change({ type: 'dependencies', id: next.id, dependencies: [first.id], reason: 'Approve the design first.' })
  for (const item of tasks) {
    await change({
      type: 'assign', id: item.id, teamRevision: team.revision, skillRevision: skills.revision,
      reason: 'Assign the design team.',
      value: {
        ownerId: owner, reviewerId: reviewer, skillIds: [skill.id],
        departmentId: team.members.find(m => m.employeeId === owner).departmentId,
        instructions: 'Check the doorway against the project brief.',
      },
    })
  }
}
