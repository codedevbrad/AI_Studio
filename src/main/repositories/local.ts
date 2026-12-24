import { lstat, realpath } from 'node:fs/promises'
import { isAbsolute, join, relative } from 'node:path'
import type { Project } from '../../shared/projects'
import type { RepositoryInfo } from '../../shared/repositories'
import { checkManifest } from '../projects/unreal'
import { cli, git } from './runner'
import { parseRepo, RepositoryError, safeText, validBranch } from './policy'

export function blank(warning: string | null = null): RepositoryInfo {
  return {
    git: false,
    branch: null,
    head: null,
    origin: null,
    hasOrigin: false,
    localBranches: [],
    trackedBranches: [],
    branches: [],
    changes: [],
    commits: [],
    lfs: false,
    lfsConfigured: false,
    warning,
    cli: null,
    account: null,
    accountError: null,
  }
}

async function present(path: string) {
  try {
    await lstat(path)
    return true
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw e
  }
}

// Avoid loading executable filters, include paths, custom transports and URL rewrites from imported games.
export async function gameRoot(project: Project) {
  const root = project.root
  if (!root || project.archived || !isAbsolute(root) || relative(root, await realpath(root))) {
    throw new RepositoryError('Select a linked, active game workspace first.')
  }
  if (project.kind === 'workspace') await checkManifest(root, project.id)
  const dir = join(root, '.git')
  if (!(await present(dir)))
    throw new RepositoryError('No repository at the game root. Set up Git in Project Settings.')
  if (
    !(await lstat(dir)).isDirectory() ||
    (await present(join(dir, 'commondir'))) ||
    (await present(join(dir, 'config.worktree'))) ||
    (await present(join(dir, 'objects/info/alternates')))
  ) {
    throw new RepositoryError(
      'Linked worktrees and shared Git object stores are not supported here.',
    )
  }
  const config = join(dir, 'config')
  const stat = await lstat(config)
  if (!stat.isFile() || stat.size > 128 * 1024)
    throw new RepositoryError('Check the game repository configuration.')
  const keys = await cli('git', [
    'config',
    '--file',
    config,
    '--no-includes',
    '--name-only',
    '--null',
    '--list',
  ])
  const safe =
    /^(?:core\.(?:repositoryformatversion|filemode|bare|logallrefupdates|symlinks|ignorecase|precomposeunicode|autocrlf|eol|longpaths|protectntfs)|user\.(?:name|email|signingkey)|remote\.[\w.-]+\.(?:url|fetch|tagopt)|branch\.[\w./-]+\.(?:remote|merge|rebase|vscode-merge-base)|filter\.lfs\.(?:smudge|process|clean|required)|lfs\.repositoryformatversion|commit\.gpgsign)$/
  if (keys.split('\0').some((key) => key && !safe.test(key))) {
    throw new RepositoryError(
      'Custom Git configuration detected. Review filters, URL rewrites or alternate push settings in Git.',
    )
  }
  const top = await git(root, ['rev-parse', '--show-toplevel'])
  if (relative(root, top))
    throw new RepositoryError('This Git repository belongs to a different folder.')
  return root
}

export async function destination(root: string) {
  const remotes = (await git(root, ['remote'])).split(/\r?\n/)
  const hasOrigin = remotes.includes('origin')
  const url = hasOrigin ? await git(root, ['remote', 'get-url', '--all', 'origin']) : ''
  return { hasOrigin, origin: parseRepo(url, false), url }
}

type Branch = RepositoryInfo['branches'][number]
async function comparison(
  root: string,
  name: string,
  local?: string,
  tracked?: string,
): Promise<Branch> {
  const base = { name, ahead: null, behind: null }
  if (!local) return { ...base, state: 'published' }
  if (!tracked) return { ...base, state: 'local' }
  if (local === tracked) return { name, state: 'published', ahead: 0, behind: 0 }
  try {
    const raw = await git(root, ['rev-list', '--left-right', '--count', local + '...' + tracked])
    const [ahead = 0, behind = 0] = raw.split(/\s+/).map(Number)
    return { name, ahead, behind, state: ahead && behind ? 'diverged' : ahead ? 'ahead' : 'behind' }
  } catch {
    return { ...base, state: 'unavailable' }
  }
}

export async function inspect(root: string): Promise<RepositoryInfo> {
  const view = blank()
  const [remote, refs, branch, head, changes, lfs, attrs] = await Promise.all([
    destination(root),
    git(root, [
      'for-each-ref',
      '--format=%(refname) %(objectname)',
      'refs/heads',
      'refs/remotes/origin',
    ]),
    git(root, ['symbolic-ref', '--quiet', '--short', 'HEAD']).catch(() => null),
    git(root, ['rev-parse', '--verify', 'HEAD']).catch(() => null),
    git(root, [
      'status',
      '--porcelain=v1',
      '-z',
      '--untracked-files=normal',
      '--ignore-submodules=all',
      '--no-renames',
    ]),
    cli('git-lfs', ['version']).then(
      () => true,
      () => false,
    ),
    git(root, [
      'check-attr',
      'filter',
      '--',
      'example.uasset',
      'example.umap',
      'example.fbx',
      'example.psd',
    ]).catch(() => ''),
  ])
  const local = new Map<string, string>()
  const tracking = new Map<string, string>()
  for (const row of refs.split(/\r?\n/)) {
    const match = /^refs\/(heads|remotes\/origin)\/(.+) ([a-f\d]{40,64})$/.exec(row)
    if (!match?.[2] || !match[3] || !validBranch(match[2])) continue
    if (match[1] === 'heads') local.set(match[2], match[3])
    else if (remote.hasOrigin) tracking.set(match[2], match[3])
  }
  const names = [...new Set([...local.keys(), ...tracking.keys()])]
  if (names.length > 128) view.warning = 'Showing the first 128 branches.'
  for (let i = 0; i < Math.min(names.length, 128); i += 4) {
    view.branches.push(
      ...(await Promise.all(
        names
          .slice(i, i + 4)
          .map((name) => comparison(root, name, local.get(name), tracking.get(name))),
      )),
    )
  }
  if (head) {
    const history = await git(root, [
      'log',
      '-10',
      '--no-show-signature',
      '--format=%H%x00%cs%x00%s',
    ])
    view.commits = history.split(/\r?\n/).map((row) => {
      const [hash = '', date = '', subject = ''] = row.split('\0')
      return { hash, date, subject: safeText(subject) }
    })
  }
  const entries = changes.split('\0').filter(Boolean)
  view.changes = entries
    .slice(0, 200)
    .map((row) => ({ status: row.slice(0, 2), path: safeText(row.slice(3)) }))
  if (entries.length > 200) view.warning = 'Showing the first 200 changed paths.'
  return {
    ...view,
    git: true,
    origin: remote.origin,
    hasOrigin: remote.hasOrigin,
    branch: branch && validBranch(branch) ? branch : null,
    head,
    lfs,
    lfsConfigured: /: filter: lfs\b/.test(attrs),
    localBranches: [...local.keys()],
    trackedBranches: [...tracking.keys()],
  }
}
