const assert = require('node:assert/strict')
module.exports = async ({
  click,
  window,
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
  other,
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
  await count(16)
  await fits('Staffed project')
  await snapshot('default-roster')
  let seeded = await team({ type: 'read' })
  const engineering = seeded.departments.find((dept) => dept.name === 'Engineering')
  assert.equal(seeded.members.filter((m) => m.departmentId === engineering.id).length, 2)
  assert.equal(seeded.leadId, seeded.departments[0].leadId)
  assert.equal(seeded.employees.find((e) => e.id === engineering.leadId).name, 'Ethan Brooks')
  assert.equal(seeded.departments.filter((d) => !!d.leadId).length, 8)
  const vfx = seeded.employees.find(e=>e.name==='Felix Park')
  const fx = seeded.members.find(m=>m.employeeId===vfx.id)
  assert.equal(seeded.departments.find(d=>d.id===fx.departmentId).name,'Technical Art & VFX')
  assert.notEqual(fx.desk,null)
  await require('./smoke-skills.cjs').profession({
    game,
    employeeId: seeded.employees.find((person) => person.name === 'Theo Kim').id,
    evaluate,
    click,
    rendered,
    until,
    fill,
    select,
    snapshot,
    fits,
  })
  await require('./smoke-seating.cjs')({ team, click, select, until, snapshot, evaluate, page, rendered, fits, reload, switchGame, window })
  seeded = await team({ type: 'read' })
  // Recreate a pre-staffing project in this isolated smoke library for the manual workflow.
  for (const m of seeded.members) {
    seeded = await team({ type: 'remove', employeeId: m.employeeId, revision: seeded.revision })
  }
  for (const d of seeded.departments) {
    seeded = await team({ type: 'retireDepartment', departmentId: d.id, revision: seeded.revision })
  }
  await reload()
  await rendered('[data-new-employee]')
  await page('studio')
  await rendered('.loft-frame[data-capacity="12"][data-row="0"]')
  await until('document.querySelector(".loft-status")?.textContent==="0 seated"')
  assert.equal(await evaluate('document.querySelectorAll("[data-occupant]").length'), 0)
  await page('team')
  await rendered('[data-new-employee]')
  await fits('Empty team')
  await click('[data-open-recruitment]')
  await count(16)
  await fits('Starter workforce')
  await snapshot('workforce')
  await view('team')
  await click('[data-new-employee]')
  await fill('employee-name', 'Maya')
  await fill('employee-role', 'Environment artist')
  await click('[data-employee-next]')
  await require('./smoke-appearance.cjs')({ click, evaluate, until, snapshot, team, window })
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
  await require('./smoke-skills.cjs').seed(game,evaluate,maya)
  const saved = await team({ type: 'read' })
  const look = saved.employees.find((e) => e.id === maya).appearance
  assert.equal(look.clothing, 'jacket')
  assert.equal(look.hair, 'bun')
  assert.equal(look.headwear, 'cap')
  assert.ok(look.headphones && look.glasses)
  assert.equal(saved.members.find((m) => m.employeeId === maya).desk, 0)
  await rendered('[data-employee-id="' + maya + '"] svg [fill="#ff89ab"]')
  await page('studio')
  await rendered('[data-seat="0"][data-occupant="' + maya + '"]')
  await click('[data-seat="0"]')
  await until('document.querySelector(".loft-status").textContent.includes("Maya Ross")')
  await until(`(() => {
    const c = document.querySelector('.office canvas')?.getContext('2d')
    if (!c) return false
    const px = c.getImageData(95,505,100,145).data
    return px.some((v,i) => i%4===0 && v===255 && px[i+1]===137 && px[i+2]===171)
  })()`)
  await rendered('[data-profile="' + maya + '"]')
  await click('[data-close-profile]')
  await snapshot('saved-appearance')
  await click('[aria-label="Reset view"]')
  await page('team')
  await count(8)
  const editMaya = '[data-employee-id="' + maya + '"] [data-edit-employee]'
  await click(editMaya)
  await rendered('[data-worker-preview]')
  await click('[data-headwear="none"]')
  await click('.emp-dialog [aria-label=Close]')
  assert.deepEqual(await team({ type: 'read' }), saved)
  await click('nav a[href="/settings"]')
  await rendered('[data-runtime=ready]')
  await click('[data-pref=motion]')
  await until('document.querySelector(".shell").dataset.reduced === "true"')
  await click('nav a[href="/studio"]')
  await rendered('.game-pages')
  await page('team')
  await rendered(editMaya)
  await click(editMaya)
  await rendered('[data-worker-preview][data-reduced="true"][data-paused="true"]')
  await click('.emp-dialog [aria-label=Close]')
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
  await count(16)
  await view('directory')
  await count(24)
  await click(card + '[data-recruit-employee]')
  await view('team')
  await count(17)
  await page('game-build')
  await switchGame('Hollow Keep')
  await count(8)
  await require('./smoke-departments.cjs')({
    view,
    evaluate,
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
  await require('./smoke-capacity.cjs')({
    team, other, evaluate, maya, click, select, page, until, rendered, reload, switchGame, snapshot,
  })
  await require('./smoke-team-integration.cjs')({
    team, evaluate, maya, click, page, until, rendered, reload, switchGame, snapshot, fill,
  })
  console.log(
    'Team smoke passed including creation, filtering, archive, recruitment and project isolation',
  )
}
