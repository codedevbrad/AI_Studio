import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished } from 'vitest'
import { ProjectDatabase } from '../src/main/projects/database'
import { readIdeas } from '../src/main/studio/ideas'

it('captures a local idea without a game and returns only committed IDs', () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-idea-'))
  onTestFinished(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }))
  const file = join(root, 'AI Studio', 'studio.sqlite')
  const source = { title: 'Asset library discussion', date: '2026-12-29' }
  const idea = {
    title: 'Automatic Blender → Unreal asset library sync',
    summary: 'Keep the Unreal asset library in sync with Blender exports.',
    rationale: 'Avoid manually reimporting each change.',
    source: { ...source, threadId: randomUUID() },
  }
  function capture(body: object, ok: boolean) {
    const child = spawnSync(process.execPath, [resolve('scripts/studio.mjs'), 'idea'], {
      input: JSON.stringify(body), encoding: 'utf8', timeout: 10000, windowsHide: true,
      env: {
        SystemRoot: process.env.SystemRoot, APPDATA: root, LOCALAPPDATA: root, USERPROFILE: root,
        TEMP: root, TMP: root, HOME: root, XDG_CONFIG_HOME: root,
      },
    })
    if (child.error) throw child.error
    expect(child.status, child.stderr || child.stdout).toBe(ok ? 0 : 1)
    expect(child.stdout + child.stderr).not.toContain('private-fixture')
    const reply = JSON.parse(child.stdout)
    expect(reply).toEqual(ok ? { ok, ideaId: expect.any(String) } : { ok, error: expect.any(String) })
    return reply.ideaId
  }
  capture(idea, false)
  expect(existsSync(file)).toBe(false)
  new ProjectDatabase(file).close()
  const id = capture(idea, true)
  const fallback = capture({ title: 'Another idea', source }, true)
  capture({ ...idea, transcript: 'private-fixture' }, false)
  capture({ ...idea, rationale: 'password=private-fixture' }, false)
  capture({ ...idea, source: { ...source, threadId: 'https://example.invalid' } }, false)
  capture({ ...idea, projectId: randomUUID() }, false)
  const db = new DatabaseSync(file)
  try {
    const { ideas } = readIdeas(db)
    expect(ideas).toHaveLength(2)
    expect(ideas.find(row => row.id === id)).toMatchObject({
      ...idea, category: 'General', status: 'inbox', phase: null,
    })
    expect(ideas.find(row => row.id === fallback)?.source).toEqual(source)
    db.exec('PRAGMA user_version = 0')
    capture(idea, false)
    expect(readIdeas(db).ideas).toEqual(ideas)
  } finally {
    db.close()
  }
}, 30000)
