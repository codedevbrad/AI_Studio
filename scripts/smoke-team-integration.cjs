const assert = require('node:assert/strict')

module.exports = async ({ team, evaluate, maya, click, page, until, rendered, reload, switchGame, snapshot, fill }) => {
  const opener = '[data-employee-id="' + maya + '"] [data-edit-employee]'
  await rendered(opener)
  await click(opener)
  await rendered('[data-employee-save]')
  await fill('employee-name','Unsaved draft')

  let roster = await team({ type: 'read' })
  const change = async action => {
    roster = await team({ ...action, revision: roster.revision })
  }
  await change({type:'status', employeeId:maya, status:'reviewing'})
  await click('[data-employee-save]')
  await until('document.querySelector(".emp-dialog [role=alert]")?.innerText.includes("Refresh")')
  assert.equal(roster.employees.find(e => e.id === maya).name,'Maya Ross')
  await click('.emp-dialog [aria-label=Close]')
  await click('[aria-label="Refresh team"]')
  await rendered(opener+':enabled')
  await click(opener)
  await rendered('[data-employee-save]')
  await fill('employee-name','Unsubmitted edit')
  // Simulate an external change of selection while an editor holds unsaved data.
  await switchGame('Moon')
  await page('team')
  await rendered('[data-new-employee]')
  assert.equal(await evaluate('!!document.querySelector(".emp-dialog")'),false)
  await switchGame('Hollow Keep')
  await page('team')
  await rendered(opener)
  roster = await team({type:'read'})
  assert.equal(roster.employees.find(e => e.id === maya).name,'Maya Ross')

  while (roster.members.length < 49) {
    await change({
      type:'create', join:true,
      profile:{name:'Floor tester '+roster.members.length,role:'QA',colour:'#a3ce45',
        responsibilities:'',specialisation:'',personality:'',seniority:''},
    })
  }
  await change({type:'autoSeat'})
  assert.equal(roster.members.filter(m => m.desk === null).length,1)
  const seated = roster.members.filter(m => m.desk !== null)
  assert.equal(new Set(seated.map(m => m.desk)).size,48)
  await reload()
  await page('studio')
  await rendered('.office canvas')
  await rendered('.loft-frame[data-capacity="48"][data-motion=false]')
  // Previous from the overview jumps to the last group in the preceding row.
  const rows = new Set()
  for (let i = 0; i < 4; i++) {
    await click('[aria-label="Reset view"]')
    await until('document.querySelectorAll("[data-seat]").length===12')
    const row = await evaluate('Number(document.querySelector(".loft-frame").dataset.row)')
    rows.add(row)
    const expected = seated.filter(m => Math.floor(m.desk/12) === row).sort((a,b) => a.desk-b.desk)
    assert.deepEqual(await evaluate('Array.from(document.querySelectorAll("[data-seat][data-occupant]"),e=>e.dataset.occupant)'), expected.map(m=>m.employeeId))
    if (i === 3) break
    await click('[aria-label="Previous team"]')
    await rendered('.loft-frame[data-row="' + (row + 3) % 4 + '"]')
  }
  assert.equal(rows.size, 4)
  await snapshot('full-floor')
  for (const name of ['Moon','Hollow Keep','Moon','Hollow Keep']) {
    await rendered('.office canvas')
    await evaluate('void (window.lastOffice = document.querySelector(".office canvas"))')
    await switchGame(name)
    await until('!window.lastOffice.isConnected && window.lastOffice.dataset.released==="true"')
    await page('studio')
    await rendered('.office canvas')
    await until('document.querySelectorAll(".office canvas").length===1')
  }
  await evaluate('delete window.lastOffice')
  await switchGame('Moon')
  await page('game-build')
  await rendered('.game-content [data-game-build] h1')
  await switchGame('Hollow Keep')
  await page('team')
  await rendered('[data-new-employee]')
  console.log('Team integration passed for stale edits, 49 members, four rows and repeated canvas disposal')
}
