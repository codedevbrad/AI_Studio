const assert = require('node:assert/strict')
const { readFileSync, readdirSync } = require('node:fs')
const { join } = require('node:path')
const { setTimeout: wait } = require('node:timers/promises')
const { shell } = require('electron')

module.exports = async function checkRoadmap(window, { evaluate, click, until, snapshot }) {
  const folder = join(process.cwd(), 'docs/roadmap')
  const files = readdirSync(folder)
    .filter((file) => /^\d\d(?:\.\d+)?-.*\.md$/.test(file))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  const read = (file) => readFileSync(join(folder, file), 'utf8')
  const checked = files.map((file) => {
    const lines = read(file).split('## Exit checks')[1].split(/\r?\n## /)[0]
    return Array.from(lines.matchAll(/^- \[([ xX])\] /gm), match => match[1] !== ' ')
  })
  const [width, height] = window.getContentSize()
  window.setContentSize(1120, 760)
  await click('nav a[href="/roadmap"]')
  await until('!!document.querySelector(".road-detail")')
  assert.equal(await evaluate('document.title'), 'Development roadmap · AI Studio')
  const roadmap = await evaluate('window.studio.getRoadmap()')
  assert.equal(roadmap.ok, true)
  assert.deepEqual(roadmap.plans.map((p) => p.file), files)
  assert.equal(await evaluate('document.querySelectorAll("[data-phase]").length'), files.length)
  const finished = (read('README.md').match(/\| Complete \|/g) ?? []).length
  assert.deepEqual(
    await evaluate('Array.from(document.querySelectorAll(".road-progress strong"), el => el.textContent)'),
    [finished + ' of ' + files.length, String(checked.flat().filter(Boolean).length), String(checked.flat().filter(v => !v).length)],
  )
  const toggle = '[data-toggle-phase="04"]'
  await click(toggle)
  assert.equal(await evaluate('document.querySelector(\'[data-phase="04.5"]\').closest("ol").hidden'), true)
  await click('[data-phase="04"]')
  assert.equal(await evaluate('document.querySelector(".road-detail h2").textContent'), 'Animated studio')
  await click(toggle)
  await click('[data-phase="04.5"]')
  assert.equal(await evaluate('document.querySelector(\'[data-phase="04.5"]\').offsetWidth > 0'), true)
  await snapshot('roadmap')
  const ninth = '[data-toggle-phase="09"]'
  const live = '#children-09 [data-phase="09.10"]'
  assert.deepEqual(
    await evaluate('Array.from(document.querySelectorAll("#children-09 [data-phase]"), el => el.dataset.phase)'),
    roadmap.plans.filter((plan) => plan.number.startsWith('09.')).map((plan) => plan.number),
  )
  await click(live)
  assert.equal(await evaluate('document.querySelector(".road-detail h2").textContent'), 'Live Codex integration')
  await click(ninth)
  assert.equal(await evaluate('document.querySelector("#children-09").hidden'), true)
  assert.equal(await evaluate('document.querySelector("[data-phase][aria-pressed=true]").dataset.phase'), '09.10')
  await click(ninth)
  assert.equal(await evaluate('document.querySelector("#children-09").hidden'), false)
  const open = shell.openExternal
  const opened = []
  try {
    // Capture the exact requested destination without starting the user's browser.
    const capture = async url => { opened.push(url) }
    shell.openExternal = capture
    assert.equal(shell.openExternal, capture)
    const invalid = await evaluate('window.studio.openRoadmapLink("https://example.invalid")')
    assert.equal(invalid.ok, false)
    assert.equal(opened.length, 0)
    // Plan and branch links re-read the roadmap and Git refs asynchronously.
    const checkLink = async (selector, expected) => {
      const index = opened.length
      await click(selector)
      for (let tries = 0; tries < 100 && opened.length === index; tries++) await wait(50)
      assert.deepEqual(opened.slice(index), [expected])
    }
    const repository = 'https://github.com/codedevbrad/AI_Studio'
    await checkLink('.road-head button[aria-label*="GitHub"]', repository)
    const brief = roadmap.plans.find(plan => plan.number === '09.10')
    await checkLink('.road-head button:last-child', repository + '/blob/develop/docs/roadmap/' + brief.file)
    let checkedLink = false
    for (const [i, plan] of roadmap.plans.entries()) {
      await click('[data-phase="' + plan.number + '"]')
      assert.equal(await evaluate('document.querySelector(".road-detail h2").textContent'), plan.title)
      assert.deepEqual(
        await evaluate('Array.from(document.querySelectorAll("[data-done]"), el => el.dataset.done === "true")'),
        checked[i],
      )
      if (/^0[5-9]\./.test(plan.number) || plan.number === '04.5') {
        const parent = roadmap.plans.find((p) => p.number === plan.number.split('.')[0])
        const expected = plan.number === '04.5' ? 'phase-four-five' : parent.branch
        assert.equal(plan.branch, expected)
        assert.ok(await evaluate('document.querySelector(".road-branch").textContent.includes(' + JSON.stringify(expected) + ')'))
      }
      const tracked = roadmap.git.branches[plan.branch].tracked
      assert.equal(await evaluate('!!document.querySelector("button.road-branch")'), tracked)
      if (tracked && (!checkedLink || plan.number === '09.10')) {
        await checkLink('button.road-branch', repository + '/tree/' + plan.branch)
        checkedLink = true
      }
    }
  } finally {
    shell.openExternal = open
  }
  await click('[data-phase="03"]')
  assert.equal(await evaluate('document.documentElement.scrollHeight <= innerHeight'), true, 'Unexpected second scrollbar')
  await snapshot('roadmap-phase-three')
  for (const [filter, done] of [['To do', false], ['Done', true]]) {
    await click('[data-filter="' + filter + '"]')
    assert.equal(await evaluate('document.querySelectorAll("[data-done]").length'), checked[2].filter(v => v === done).length)
  }
  await click('.road-checks summary')
  assert.equal(await evaluate('document.querySelector(".road-checks details").open'), true)
  await click('button[aria-label="Refresh roadmap"]')
  await until('document.querySelector(".road-body")?.getAttribute("aria-busy") === "false"')
  assert.equal(await evaluate('document.querySelector("[data-phase][aria-pressed=true]").dataset.phase'), '03')
  await click(live)
  for (const pixels of [1440, 1024, 840, 680, 640]) {
    window.setContentSize(pixels, 720)
    await wait(100)
    assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth && document.querySelector("main").scrollWidth <= document.querySelector("main").clientWidth'), true, 'Roadmap overflow at ' + pixels)
  }
  await until('document.querySelector(".road-picker select").offsetWidth > 0')
  assert.equal(await evaluate('document.querySelector(\'.road-picker optgroup option[value="04.5"]\') !== null'),true)
  assert.equal(await evaluate('document.querySelector(".road-picker select").value'), '09.10')
  assert.equal(await evaluate('document.querySelector(\'.road-picker optgroup option[value="09.10"]\').previousElementSibling.value'), '09.9')
  await evaluate('document.querySelector(".road-picker select").value="01"; document.querySelector(".road-picker select").dispatchEvent(new Event("change", {bubbles:true}))')
  await until('document.querySelector("[data-phase][aria-pressed=true]").dataset.phase === "01"')
  assert.equal(await evaluate('document.documentElement.scrollHeight <= innerHeight'), true, 'Unexpected compact scrollbar')
  await snapshot('roadmap-compact')
  window.setContentSize(width, height)
  console.log('Roadmap smoke passed', files.length, 'phases,', checked.flat().length, 'checks')
}
