const assert = require('node:assert/strict')
module.exports = async ({
  click,
  until,
  snapshot,
  evaluate,
  fill,
  page,
  rendered,
  fits,
  switchGame,
  reload,
  game,
}) => {
  const view = (name) => click('[data-team-view="' + name + '"]')
  const count = (n) => until('document.querySelectorAll("[data-employee-id]").length === ' + n)
  const team = async (action) => {
    const reply = await evaluate(
      'window.studio.team(' + JSON.stringify(game.id) + ',' + JSON.stringify(action) + ')',
    )
    assert.ok(reply.ok, reply.error)
    return reply.team
  }
  const select = async (selector, value) =>
    evaluate(`(()=>{
    const el=document.querySelector(${JSON.stringify(selector)})
    el.value=${JSON.stringify(value)}
    if(el.value!==${JSON.stringify(value)}) throw Error('Missing option in '+el.id)
    el.dispatchEvent(new Event('change',{bubbles:true}))
  })()`)

  await page('team')
  await rendered('[data-new-employee]')
  await fits('Empty team')
  await click('[data-open-recruitment]')
  await count(24)
  await fits('Starter workforce')
  await snapshot('workforce')
  await view('team')
  await click('[data-new-employee]')
  await fill('employee-name', 'Maya')
  await fill('employee-role', 'Environment artist')
  await click('[data-employee-next]')
  await click('[data-colour]')
  await snapshot('employee-appearance')
  await click('[data-employee-next]')
  await fill('employee-specialisation', 'Landscape')
  await fill('employee-responsibilities', 'Review forest lighting')
  await click('[data-employee-next]')
  assert.equal(await evaluate('document.querySelector("#employee-join").checked'), true)
  await click('[data-employee-next]')
  await click('[data-employee-save]')
  await count(1)
  await click('[data-edit-employee]')
  await fill('employee-name', 'Maya Ross')
  await click('[data-employee-save]')
  await until('document.querySelector(".emp-card h3").innerText==="Maya Ross"')
  let roster = await team({ type: 'read' })
  const maya = roster.employees.find((employee) => employee.name === 'Maya Ross').id
  for (const [name, role, colour] of [
    ['Luca', 'Game designer', '#fb995c'],
    ['Ari', 'Engineer', '#d5a6fb'],
    ['Nora', 'Animator', '#82d1ed'],
    ['James', 'Audio designer', '#ef8bc6'],
    ['Oliver', 'Engineer', '#e5b864'],
    ['Sam', 'Producer', '#97bee9'],
    ['Jo', 'QA tester', '#65d8a7'],
  ]) {
    roster = await team({
      type: 'create',
      revision: roster.revision,
      join: true,
      profile: {
        name,
        role,
        colour,
        specialisation: '',
        seniority: '',
        responsibilities: '',
        personality: '',
      },
    })
  }
  await reload()
  await count(8)
  await fits('Team directory')
  await snapshot('employees')
  await fill('employee-search', 'Maya')
  await count(1)
  await fill('employee-search', '')
  await click('[data-toggle-filters]')
  await select('#employee-filter-role', 'Engineer')
  await count(2)
  await click('[data-reset-filters]')
  await count(8)
  await click('[data-employee-layout=list]')
  await fits('Employee list')
  await snapshot('employees-list')
  const card = '[data-employee-id="' + maya + '"] '
  await click(card + '[data-remove-employee]')
  await click('[data-employee-confirm]')
  await count(7)
  await view('directory')
  await click(card + '[data-recruit-employee]')
  await rendered(card + '[data-remove-employee]')
  await click(card + '[data-archive-employee]')
  await click('[data-employee-confirm]')
  await view('archived')
  await rendered(card + '[data-restore-employee]')
  await click(card + '[data-restore-employee]')
  await count(0)
  await view('directory')
  await click(card + '[data-recruit-employee]')
  await view('team')
  await count(8)
  await switchGame('Moon')
  await page('team')
  await rendered('[data-new-employee]')
  await count(0)
  await view('directory')
  await count(32)
  await click(card + '[data-recruit-employee]')
  await view('team')
  await count(1)
  await page('inspiration')
  await switchGame('Hollow Keep')
  await count(8)
  await require('./smoke-departments.cjs')({
    view,
    team,
    select,
    maya,
    click,
    rendered,
    until,
    fill,
    snapshot,
    fits,
    reload,
  })
  console.log(
    'Team smoke passed including creation, filtering, archive, recruitment and project isolation',
  )
}
