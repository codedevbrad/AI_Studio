const assert = require('node:assert/strict')

// Exercise the real isolated bridge in the disposable game created by smoke-workspaces.
module.exports = async function boardSmoke({
  window,
  game,
  page,
  click,
  rendered,
  until,
  evaluate,
  fill,
  fits,
  reload,
  snapshot,
  choose,
}) {
  const api = async (method, action = { type: 'read' }) => {
    const reply = await evaluate(
      'window.studio.' +
        method +
        '(' +
        JSON.stringify(game.id) +
        ',' +
        JSON.stringify(action) +
        ')',
    )
    assert.equal(reply.ok, true, reply.error)
    return reply
  }
  const build = (await api('gameBuild')).build
  const team = (await api('team')).team
  const skills = (await api('skills')).snapshot
  let state = (await api('tasks')).snapshot
  const [first, second] = state.tasks
  const member =
    team.members.find((m) => m.departmentId && m.desk === 0) ??
    team.members.find((m) => m.departmentId && m.desk !== null)
  const reviewer = team.members.find(
    (m) => m.employeeId !== member.employeeId && m.departmentId && m.desk !== null,
  )
  const change = async (data) => {
    state = (await api('tasks', { reason: 'Desktop walkthrough', ...data, version: state.version }))
      .snapshot
  }
  const assign = async (id, owner = member, review = reviewer) =>
    change({
      type: 'assign',
      id,
      teamRevision: team.revision,
      skillRevision: skills.revision,
      value: {
        ownerId: owner.employeeId,
        reviewerId: review.employeeId,
        departmentId: owner.departmentId,
        skillIds: [],
        instructions: '',
      },
    })
  const add = async (title, category, priority, effort, featureIndex, brief = true) => {
    await change({
      type: 'save',
      id: null,
      featureId: build.features[featureIndex].id,
      value: {
        title,
        category,
        priority,
        effortMinutes: effort,
        tokenEstimate: null,
        dueDate: null,
        description: brief ? 'Check in the prototype level.' : '',
        subtasks: priority === 'Critical' ? [{ text: 'Check each input prompt', done: true }] : [],
        criteria: ['High', 'Critical'].includes(priority)
          ? [{ text: 'Match the layout brief', done: true }]
          : [],
      },
    })
    return state.tasks.at(-1).id
  }
  const step = (id, to) => change({ type: 'transition', id, to })
  const backlog = await add('Collect cliff silhouettes', 'World Design', 'Low', null, 0, false)
  const assigned = await add('Block out the watchtower', 'Level Design', 'High', 70, 1)
  await assign(assigned)
  const waiting = await add('Check torch exposure', 'Art & Assets', 'Medium', 40, 0)
  await assign(waiting)
  await change({ type: 'dependencies', id: waiting, dependencies: [assigned] })
  const active = await add('Test traversal speed', 'Gameplay', 'High', 50, 1)
  await assign(active, reviewer, member)
  await step(active, 'In progress')
  const review = await add('Validate controller prompts', 'UI & UX', 'Critical', 15, 2)
  await assign(review, reviewer, member)
  await step(review, 'In progress')
  await change({
    type: 'transition',
    id: review,
    to: 'Internal review',
    reason: 'Checked controller prompts across both menu layouts.',
  })
  const held = await add('Check material variations', 'Art & Assets', 'Low', 25, 0)
  await assign(held)
  await change({ type: 'hold', id: held, hold: 'Waiting', reason: 'Reference requested.' })
  const closed = await add('Set the camera height', 'Programming', 'High', 30, 1)
  await assign(closed)
  const { dialog } = require('electron')
  const prompt = dialog.showMessageBox
  try {
    dialog.showMessageBox = async () => ({ response: 1 })
    for (const to of ['In progress', 'Internal review', 'Awaiting approval', 'Completed'])
      await step(closed, to)
  } finally {
    dialog.showMessageBox = prompt
  }
  await page('tasks')
  const view = async (v) => {
    await rendered('[data-tasks-view="' + v + '"]')
    await click('[data-tasks-view="' + v + '"]')
  }
  await rendered('[data-tasks-total]')
  assert.deepEqual(
    await evaluate(
      'Array.from(document.querySelectorAll("[data-task-metric] strong"), m=>m.textContent)',
    ),
    ['8', '1', '1', '1'],
  )
  await until('document.title==="Hollow Keep · Tasks · AI Studio"')
  await fits('Task overview')
  await snapshot('tasks-overview')
  await view('list')
  await fill('tasks-search', 'watchtower')
  for (const [key, value] of Object.entries({
    feature: build.features[1].id,
    milestone: build.features[1].milestoneId,
    department: member.departmentId,
    priority: 'High',
    employee: reviewer.employeeId,
    status: 'Assigned',
  }))
    await choose('tasks-filter-' + key, value)
  await until('document.querySelector("[data-tasks-total]")?.textContent.startsWith("1 of 9 ")')
  await rendered('[data-task-list-row="' + assigned + '"]')
  await fill('tasks-search', 'unknown term')
  await rendered('[data-tasks-empty]')
  await click('[data-tasks-reset]')
  await until('document.querySelectorAll("[data-task-list-row]").length===9')
  await fits('Task list')
  await snapshot('tasks-list')
  await view('board')
  const card = (id) => '[data-task-card="' + id + '"]'
  const lane = (name) => '[data-task-lane="' + name + '"]'
  await rendered(card(backlog))
  await fits('Task board')
  assert.ok(
    await evaluate('document.querySelector("[data-task-lane]").clientWidth >= 210'),
    'Keep Kanban cards readable',
  )
  await snapshot('tasks-board')
  const drag = async (from, target) => {
    await evaluate(`(()=>{
      const node=document.querySelector(${JSON.stringify(card(from))})
      const dest=document.querySelector(${JSON.stringify(target)})
      const dataTransfer=new DataTransfer()
      for(const type of ['dragstart','dragover','drop','dragend']){
        const el=type==='dragstart'||type==='dragend'?node:dest
        el.dispatchEvent(new DragEvent(type,{dataTransfer,bubbles:true,cancelable:true,clientY:dest.getBoundingClientRect().top+1}))
      }
    })()`)
  }
  await drag(waiting, lane('In progress'))
  await rendered('[data-tasks-feedback][role="alert"]')
  assert.match(
    await evaluate('document.querySelector("[data-tasks-feedback]").textContent'),
    /prerequisites/,
  )
  const ordered = (id) =>
    until(
      'document.querySelector(' +
        JSON.stringify(lane('Planning') + ' [data-task-card]') +
        ')?.dataset.taskCard===' +
        JSON.stringify(id),
    )
  await drag(second.id, card(first.id))
  await ordered(second.id)
  await reload()
  await view('board')
  await ordered(second.id)
  const key = async (selector) => {
    await evaluate('document.querySelector(' + JSON.stringify(selector) + ').focus()')
    for (const type of ['keyDown', 'keyUp'])
      window.webContents.sendInputEvent({ type, keyCode: 'Space' })
  }
  await key('[data-tasks-up="' + first.id + '"]')
  await ordered(first.id)
  await key('[data-task-move="' + assigned + '"]')
  await rendered('#tasks-move-status')
  await choose('tasks-move-status', 'In progress')
  await key('[data-tasks-confirm-move]')
  await rendered(lane('In progress') + ' ' + card(assigned))
  await drag(assigned, lane('Internal review'))
  await rendered('[data-tasks-confirm-move]:disabled')
  await fill('tasks-move-reason', 'Blockout ready. Checked ladder and door positions.')
  await click('[data-tasks-confirm-move]')
  await rendered(lane('Internal review') + ' ' + card(assigned))
  await click('[data-open-task="' + assigned + '"]')
  await rendered('[data-task-row="' + assigned + '"]')
  await click('[data-tasks-back]')
  await rendered(card(assigned))
  await click('[data-tasks-new]')
  await rendered('#tasks-feature-picker')
  await choose('tasks-feature-picker', first.featureId)
  await click('[data-tasks-continue]')
  await rendered('#task-title')
  await fill('task-title', 'Test sound through a doorway')
  await click('[data-save-task]')
  await rendered('[data-task-status="Backlog"]')
  await rendered('[data-tasks-back]')
  await click('[data-tasks-back]')
  await until('document.querySelector("[data-tasks-total]")?.textContent.startsWith("10 of 10 ")')
  state = (await api('tasks')).snapshot
  await require('./smoke-queues.cjs')({
    api,
    member,
    reviewer,
    held,
    review,
    assigned,
    waiting,
    page,
    rendered,
    click,
    until,
    evaluate,
    snapshot,
    fits,
    window,
  })
  await require('./smoke-reviews.cjs')({
    api,
    click,
    rendered,
    until,
    fill,
    choose,
    evaluate,
    fits,
    snapshot,
    view,
    assigned,
    featureId: first.featureId,
  })
  state = (await api('tasks')).snapshot
  // Release members and close outstanding M01 work before the scale fixture approves it.
  const planning = new Set(
    build.features.filter((f) => f.milestoneId === build.milestones[0].id).map((f) => f.id),
  )
  for (const task of state.tasks) {
    if (
      task.assignment ||
      (planning.has(task.featureId) && !['Completed', 'Cancelled'].includes(task.status))
    )
      await step(task.id, 'Cancelled')
  }
  console.log(
    'Tasks page passed: overview, filters, list, board, drag events, keyboard, order on reload, detail and creation',
  )
}
