const assert = require('node:assert/strict')
const { join } = require('node:path')
const { writeFileSync } = require('node:fs')
const { once } = require('node:events')
const { nativeImage } = require('electron')

module.exports = async ({ game, window, evaluate, click, until, snapshot, report }) => {
  const show = (selector) => until('!!document.querySelector(' + JSON.stringify(selector) + ')')
  const page = (name) => click('.game-pages a[href$="/' + name + '"]')
  const call = async (method, query = { type: 'read' }) => {
    const reply = await evaluate(
      'window.studio.' + method + '(' + JSON.stringify(game.id) + ',' + JSON.stringify(query) + ')',
    )
    assert.equal(reply.ok, true, reply.error)
    return reply
  }
  const read = async () => (await call('tasks')).snapshot
  const { build } = await call('gameBuild')
  const feature = build.features.find((f) => f.milestoneId)
  const { team } = await call('team')
  const { snapshot: library } = await call('skills')
  const [owner, reviewer] = team.members
  const employeeId = owner.employeeId
  const skill = library.skills.find((s) => !s.archived && s.coreEmployees?.includes(employeeId))
  assert.ok(skill)
  const change = async (data) =>
    (await call('tasks', { reason: '', version: (await read()).version, ...data })).snapshot
  const task = (
    await change({
      type: 'save',
      id: null,
      featureId: feature.id,
      value: {
        title: 'Check cabin entry',
        description: 'Verify clearance and light placement',
        priority: 'Medium',
        category: feature.category,
        dueDate: null,
        tokenEstimate: null,
        effortMinutes: 20,
        criteria: [],
        subtasks: [],
      },
    })
  ).tasks[0]
  const id = task.id
  await change({
    type: 'assign',
    id,
    teamRevision: team.revision,
    skillRevision: library.revision,
    value: {
      ownerId: employeeId,
      reviewerId: reviewer.employeeId,
      departmentId: owner.departmentId,
      skillIds: [skill.id],
      instructions: '',
    },
  })
  const inProgress = await change({ type: 'transition', id, to: 'In progress' })
  require('./smoke-previews.cjs').prepare(game)
  const root = join(game.root, 'Assets', 'Preview')
  const jpg = nativeImage.createFromPath(join(root, 'Leaf.png')).toJPEG(90)
  writeFileSync(join(root, 'Lamp.jpg'), jpg, { flag: 'wx' })
  const previews = [
    'Leaf.png',
    'Lamp.jpg',
    'Silence.wav',
    'Cabin.glb',
    'Missing.png',
    'Invalid.glb',
  ].map((file) => 'Assets/Preview/' + file)
  const receipt = report({
    type: 'delivery.reported',
    taskId: id,
    employeeId,
    payload: {
      summary: 'Entry kit ready for review',
      skills: [{ id: skill.id, version: skill.versions[0].version }],
      previews,
    },
  })
  const event = receipt.eventId
  const details = '[data-activity-details="' + event + '"]'
  await until(
    'window.studio.activitySearch(' +
      JSON.stringify(game.id) +
      ',{eventId:"' +
      event +
      '"}).then(r=>r.ok && r.result.records.length===1)',
  )
  assert.deepEqual(await read(), inProgress)
  const exact = (await call('activitySearch', { eventId: event })).result.references
  assert.equal(exact.task, task.title)
  assert.equal(exact.feature, feature.title)
  assert.ok(exact.milestone)
  assert.equal(exact.skills[0].name, skill.versions[0].name)

  await page('team')
  const opener = '[data-open-profile="' + employeeId + '"]'
  await show(opener)
  await click(opener)
  await show('[data-profile] [data-employee-state="report"][data-mode="waiting"]')
  await click('[data-profile-activity]')
  const linked = '[data-linked-report="' + event + '"]'
  await show(linked)
  await snapshot('activity-employee')
  await click(linked)
  await show(details + ' [data-report-task]')
  await until(
    'document.querySelector("[data-reported-skills]").textContent.includes(' +
      JSON.stringify(exact.skills[0].name) +
      ')',
  )
  await show('[data-report-milestone]')
  await show('[data-report-feature]')
  assert.equal(await evaluate('!!document.querySelector("[data-activity-preview-view]")'), false)
  for (const [index, kind] of ['img', 'img', 'audio', 'canvas', 'error', 'error'].entries()) {
    await click('[data-activity-preview="' + previews[index] + '"]')
    const view = '[data-activity-preview-view="' + previews[index] + '"]'
    await show(view + ' ' + (kind === 'error' ? '[data-activity-preview-error]' : kind))
    if (kind === 'img')
      await until('document.querySelector(' + JSON.stringify(view + ' img') + ').naturalWidth>0')
    if (index === 3) {
      await evaluate(
        'document.querySelector("[data-activity-preview-view]").scrollIntoView({block:"center"})',
      )
      await snapshot('activity-preview')
    }
  }
  await click('[data-report-task]')
  const row = '[data-task-row="' + id + '"]'
  await show(row + ' [data-task-status="In progress"]')
  await click('[data-task-activity="' + id + '"] summary')
  await show(linked)
  await click(row + ' [data-workflow]')
  const checkbox = '[data-attach-report="' + event + '"]'
  await show(checkbox)
  assert.equal(
    await evaluate('document.querySelector(' + JSON.stringify(checkbox) + ').checked'),
    false,
  )
  await click(checkbox)
  await show('[data-workflow-editor] ' + checkbox + ':checked')
  await click('[data-inspect-report="' + event + '"]')
  await show(details)
  assert.equal(await evaluate('document.querySelectorAll("dialog[open]").length'), 2)
  for (const type of ['keyDown', 'keyUp'])
    window.webContents.sendInputEvent({ type, keyCode: 'Escape' })
  await until('!document.querySelector("[data-activity-details]")')
  await show('[data-workflow-editor] ' + checkbox + ':checked')
  await evaluate(
    '(()=>{const t=document.querySelector("#workflow-reason");Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value").set.call(t,"Entry kit revision A checked against the door measurements.");t.dispatchEvent(new Event("input",{bubbles:true}))})()',
  )
  await show('[data-save-workflow]:enabled')
  await snapshot('activity-attach')
  await click('[data-save-workflow]')
  await show(row + ' [data-task-status="Internal review"]')
  const submitted = (await read()).history.find(
    (e) => e.taskId === id && e.review?.kind === 'Submitted',
  )
  assert.deepEqual(submitted.review.reportIds, [event])
  const delivered = (await call('gameBuild')).build.links.filter(l => l.featureId === feature.id)
  for (const path of previews)
    assert.equal(delivered.some(l => l.path === path), !path.endsWith('Missing.png'))
  const attached = '[data-review-kind="Submitted"] [data-delivery-report="' + event + '"]'
  await show(attached)
  await click(attached)
  await show(details + ' [data-report-feature]')
  await click('[data-report-feature]')
  await show('[data-feature-details]')
  assert.ok(
    (await evaluate('document.querySelector("[data-feature-details]").innerText')).includes(
      feature.title,
    ),
  )
  await page('activity')
  const item = '[data-timeline-event="' + event + '"]'
  await show(item)
  await click(item)
  await show(details + ' [data-report-milestone]')
  await click('[data-report-milestone]')
  await show('[data-milestone="' + feature.milestoneId + '"]')
  const loaded = once(window.webContents, 'did-finish-load')
  window.webContents.reload()
  await loaded
  await show('.game-pages a[href$="/activity"]')
  assert.deepEqual(
    (await read()).history.find((e) => e.taskId === id && e.review?.kind === 'Submitted'),
    submitted,
  )
  await change({ type: 'transition', id, to: 'Awaiting approval', reason: 'Checked the previews.' })
  await page('tasks')
  await show('[data-tasks-view="list"]')
  await click('[data-tasks-view="list"]')
  const openTask = '[data-open-task="' + id + '"]'
  await show(openTask)
  await click(openTask)
  await show(row + ' [data-task-status="Awaiting approval"]')
  await click(row + ' [data-workflow]')
  await show('[data-delivery-warning] li a')
  assert.deepEqual(await evaluate(
    'Array.from(document.querySelectorAll("[data-delivery-warning] li a"), link => link.textContent)',
  ), ['Assets/Preview/Missing.png'])
  for (const type of ['keyDown', 'keyUp'])
    window.webContents.sendInputEvent({ type, keyCode: 'Escape' })
  await until('!document.querySelector("[data-workflow-editor]")')
  assert.equal((await read()).tasks.find(item => item.id === id).status, 'Awaiting approval')
  console.log('Approval warning passed: verified previews linked, missing preview flagged, no approval')
  console.log(
    'Activity evidence passed: employee and task history, exact skill version, four media formats, invalid previews, explicit submission, feature and milestone',
  )
}
