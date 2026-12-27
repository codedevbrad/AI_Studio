import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { parse } from 'yaml'
import { expect, it } from 'vitest'

const read = (path: string) => readFileSync(path, 'utf8')
const roadmap = 'docs/roadmap'
const skills = '.agents/skills'

it('indexes numbered and intermediate phase briefs with a verification section', () => {
  const index = read(join(roadmap, 'README.md'))
  const briefs = readdirSync(roadmap).filter(name => /^\d\d(?:\.\d+)?-.*\.md$/.test(name)).sort()
  const numbered = briefs.filter(name => /^\d\d-/.test(name))
  expect(numbered.length).toBeGreaterThanOrEqual(12)
  expect(briefs).toContain('04.5-workspaces.md')
  for (const [i, name] of numbered.entries()) {
    expect(name.slice(0, 2)).toBe(String(i + 1).padStart(2, '0'))
  }
  for (const name of briefs) {
    expect(index).toContain('(' + name + ')')
    expect(read(join(roadmap, name))).toContain('## Exit checks')
  }
})

it('resolves local guidance links from the document that owns them', () => {
  const files = ['README.md', 'AGENTS.md', 'ARCHITECTURE.md', 'ROADMAP.md', 'CHANGELOG.md']
  for (const root of ['docs', 'src', skills]) {
    for (const file of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
      if (file.endsWith('.md')) files.push(join(root, file))
    }
  }
  for (const file of files) {
    for (const [, target] of read(file).matchAll(/\]\(([^)\s#]+)(?:#[^)]*)?\)/g)) {
      if (!target || /^[a-z]+:/i.test(target)) continue
      expect(existsSync(resolve(dirname(file), target)), file + ' → ' + target).toBe(true)
    }
  }
})

it.each(['studio-phase', 'studio-ipc', 'studio-unreal-review', 'studio-activity', 'studio-task-context', 'studio-delivery', 'studio-verification'])('validates %s metadata', name => {
  const folder = join(skills, name)
  const header = /^---\r?\n([\s\S]*?)\r?\n---/.exec(read(join(folder, 'SKILL.md')))?.[1]
  expect(parse(header ?? '')).toMatchObject({ name, description: expect.stringMatching(/\S/) })
  expect(parse(read(join(folder, 'agents/openai.yaml')))).toMatchObject({
    interface: {
      display_name: expect.stringMatching(/\S/),
      short_description: expect.stringMatching(/\S/),
      default_prompt: expect.stringContaining('$' + name),
    },
  })
})
