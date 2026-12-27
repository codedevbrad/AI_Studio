const assert = require('node:assert/strict')
module.exports = async ({ evaluate, click, until, snapshot, window, fill, action }) => {
  const select = async (selector, value) =>
    evaluate(
      `(()=>{const el=document.querySelector(${JSON.stringify(selector)});el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('change',{bubbles:true}))})()`,
    )
  const show = (selector) => until('!!document.querySelector(' + JSON.stringify(selector) + ')')
  await click('nav a[href="/settings"]')
  await show('[data-agent-provider="disabled"]')
  assert.equal(await evaluate("window.studio.provider({type:'run'}).then(r=>r.ok)"), false)
  assert.equal(
    await evaluate("window.studio.provider({type:'set',mode:'codex'}).then(r=>r.ok)"),
    false,
  )
  await select('#studio-provider', 'manual')
  await show('[data-agent-provider="manual"]')
  await click('nav a[href="/projects"]')
  await show('[data-projects]')
  await click('nav a[href="/settings"]')
  await show('[data-agent-provider="manual"]')
  const state = await evaluate("window.studio.provider({type:'read'}).then(r=>r.state)")
  assert.deepEqual(state, { mode: 'manual', dispatch: false, checking: false, last: null })
  await snapshot('agent-provider')
  console.log('Handoff settings passed without contacting a provider.')

  await click('nav a[href="/projects"]')
  await show('a[href="/projects/new"]')
  await click('a[href="/projects/new"]')
  await show('#project-name')
  await fill('project-name', 'Lantern')
  await click('input[value="plan"]')
  await click('[data-next-step]')
  await fill('project-description', 'An isolated game for handoffs')
  await click('[data-next-step]')
  await show('[data-staff-count]')
  await click('[data-next-step]')
  await click('[data-next-step]')
  await click('[data-create-project]')
  await show('[data-project-details]')
  const game = (await action('refresh')).activeId
  assert.ok(game)
  const call = async (method, query = { type: 'read' }, id = game) =>
    evaluate(
      'window.studio.' + method + '(' + JSON.stringify(id) + ',' + JSON.stringify(query) + ')',
    )
  const page = async (name) => {
    const path = '.game-pages a[href$="/' + name + '"]'
    await show(path)
    await click(path)
  }
  await click('[data-select-project]')
  await page('team')
  const { team } = await call('team')
  const [owner, reviewer] = team.members
  const employeeId = owner.employeeId
  const opener = '[data-open-profile="' + employeeId + '"]'
  await show(opener)
  const open = async (revision) => {
    await click(opener)
    await show('[data-profile-skills]')
    await click('[data-profile-skills]')
    await show('[data-employee-runtime="' + revision + '"]')
    await click('[data-employee-runtime] > summary')
  }
  await open(0)
  await select('#employee-provider', 'codex')
  await show('[data-effective-mode="manual"]')
  await fill('employee-minutes', '35')
  await click('[data-tool="Blender"]')
  await click('[data-runtime-save]')
  await show('[data-employee-runtime="1"]')
  window.setContentSize(1140, 920)
  await evaluate(
    'document.querySelector("[data-employee-runtime]").scrollIntoView({block:"start"})',
  )
  await snapshot('agent-runtime')
  const readProfile = { type: 'read', employeeId }
  assert.equal((await call('employeeRuntime', readProfile, 'other')).ok, false)
  assert.equal(
    (await call('employeeRuntime', { ...readProfile, employeeId: reviewer.employeeId })).profile
      .custom,
    false,
  )
  await click('[aria-label="Close profile"]')
  await open(1)
  assert.equal(await evaluate('document.querySelector("#employee-minutes").value'), '35')
  assert.deepEqual((await call('employeeRuntime', readProfile)).profile.preferences.tools, [
    'Blender',
  ])
  await click('[data-runtime-reset]')
  await show('[data-employee-runtime="2"]')
  assert.equal((await call('employeeRuntime', readProfile)).profile.custom, false)
  await click('[aria-label="Close profile"]')
  console.log('Employee runtime preferences passed with isolated SQLite storage.')
}
