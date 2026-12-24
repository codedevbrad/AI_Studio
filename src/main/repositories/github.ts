import { isScaffold } from '../projects/workspace'
import type { Project } from '../../shared/projects'
import { cli, git } from './runner'
import { parseRepo, RepositoryError } from './policy'

export interface RepositoryHost {
  gh(args: string[]): Promise<string>
  network(root: string, args: string[]): Promise<string>
  confirm(title: string, detail: string): Promise<boolean>
  open(url: string): Promise<void>
  scaffold(project: Project): Promise<boolean>
}

export const desktop: RepositoryHost = {
  gh: (args) => cli('gh', args, true),
  network: (root, args) => git(root, args, true),
  async confirm(title, detail) {
    const { dialog } = await import('electron')
    const result = await dialog.showMessageBox({
      type: 'warning',
      title: 'AI Studio',
      message: title,
      detail,
      buttons: ['Cancel', title],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    })
    return result.response === 1
  },
  async open(url) {
    const { shell } = await import('electron')
    await shell.openExternal(url)
  },
  scaffold: isScaffold,
}

export async function account(host: RepositoryHost) {
  const cli = await host.gh(['--version']).then(
    () => true,
    () => false,
  )
  if (!cli) return { cli, account: null, accountError: 'Install GitHub CLI and restart AI Studio.' }
  const user = await host
    .gh(['api', '--hostname', 'github.com', 'user', '--jq', '.login'])
    .catch(() => '')
  if (!user || !parseRepo(user + '/game')) {
    return {
      cli,
      account: null,
      accountError: 'Check your connection and sign in to github.com using gh auth login.',
    }
  }
  return { cli, account: user, accountError: null }
}

export type Remote = { name: string; visibility: 'public' | 'private' | 'internal'; write: boolean }

export async function remoteInfo(host: RepositoryHost, target: string): Promise<Remote | null> {
  try {
    const raw = await host.gh([
      'api',
      '--hostname',
      'github.com',
      'repos/' + target,
      '--jq',
      '{name:.full_name,visibility:.visibility,write:(.permissions.push // false)}',
    ])
    const result = JSON.parse(raw) as Remote
    if (
      typeof result.name !== 'string' ||
      result.name.toLowerCase() !== target.toLowerCase() ||
      !['public', 'private', 'internal'].includes(result.visibility) ||
      typeof result.write !== 'boolean'
    ) {
      throw new RepositoryError(
        'GitHub returned a different repository. Check the exact owner and name.',
      )
    }
    return result
  } catch (e) {
    if (e instanceof RepositoryError) throw e
    if (/\bHTTP 404\b/.test(String((e as { stderr?: string }).stderr))) return null
    throw new RepositoryError(
      'Cannot verify repository access. Check your GitHub account and connection.',
    )
  }
}

export async function createRemote(
  host: RepositoryHost,
  target: string,
  user: string,
  visibility: 'private' | 'public',
) {
  if (await remoteInfo(host, target))
    throw new RepositoryError('That repository already exists. Use Connect to link it.')
  const [owner = '', name = ''] = target.split('/')
  const endpoint =
    owner.toLowerCase() === user.toLowerCase() ? 'user/repos' : 'orgs/' + owner + '/repos'
  try {
    await host.gh([
      'api',
      '--hostname',
      'github.com',
      '--method',
      'POST',
      endpoint,
      '-f',
      'name=' + name,
      '-F',
      'private=' + (visibility === 'private'),
      '-F',
      'auto_init=false',
      '--silent',
    ])
  } catch {
    throw new RepositoryError(
      'Creation was not confirmed. Check the owner, permissions and name. Use Connect if it already exists.',
    )
  }
}

// Only fixed GitHub HTTPS URLs are used for transport, including SSH-configured origins.
// No fetch, merge, checkout or working tree edits occur during a compatibility check.
export function remoteUrl(target: string) {
  return 'https://github.com/' + target + '.git'
}

export async function remoteRefs(host: RepositoryHost, root: string, target: string) {
  try {
    const output = await host.network(root, ['ls-remote', '--refs', remoteUrl(target)])
    const refs = new Map<string, string>()
    if (output)
      for (const row of output.split(/\r?\n/)) {
        const [hash, ref] = row.split('\t')
        if (!hash || !ref || !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(hash)) throw new Error()
        refs.set(ref, hash)
      }
    return refs
  } catch {
    throw new RepositoryError('Cannot verify GitHub branches. Check HTTPS access before retrying.')
  }
}
