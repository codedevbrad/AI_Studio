import type { Project } from '../../shared/projects'
import type { RepositoryAction, RepositoryInfo, RepositoryReply } from '../../shared/repositories'
import {
  account,
  createRemote,
  desktop,
  remoteInfo,
  remoteRefs,
  remoteUrl,
  type RepositoryHost,
} from './github'
import { blank, destination, gameRoot, inspect } from './local'
import { parseAction, RepositoryError, safeText } from './policy'
import { git } from './runner'

function ok(info: RepositoryInfo, message = '', cancelled = false): RepositoryReply {
  return { ok: true, info, message, cancelled }
}

async function link(root: string, target: string, replace: boolean) {
  // Renaming preserves the previous URL and tracking refs without attributing them to the new origin.
  const backup = 'studio-previous-' + Date.now()
  if (replace) await git(root, ['remote', 'rename', 'origin', backup])
  try {
    await git(root, ['remote', 'add', 'origin', remoteUrl(target)])
  } catch {
    if (replace) await git(root, ['remote', 'rename', backup, 'origin']).catch(() => {})
    throw new RepositoryError(
      'GitHub repository exists. Check local remotes and retry with Connect.',
    )
  }
  return replace ? ' Previous origin retained as ' + backup + '.' : ''
}

async function verifyAccess(host: RepositoryHost, user: string, target: string) {
  const auth = await account(host)
  if (auth.account !== user)
    throw new RepositoryError('The active GitHub account changed. Check access and retry.')
  const remote = await remoteInfo(host, target)
  if (!remote)
    throw new RepositoryError(
      'Repository not found or inaccessible. Check the owner, name and GitHub permissions.',
    )
  return remote
}

async function publish(
  project: Project,
  root: string,
  action: Extract<RepositoryAction, { type: 'push' }>,
  info: RepositoryInfo,
  user: string,
  host: RepositoryHost,
) {
  const { origin, branch, head } = info
  if (!origin || !branch || !head || project.kind !== 'workspace') {
    throw new RepositoryError(
      'Initial publication requires a managed workspace, GitHub origin and checked-out branch with an initial commit.',
    )
  }
  if (
    (action.repo && action.repo.toLowerCase() !== origin.toLowerCase()) ||
    (action.branch && action.branch !== branch) ||
    (action.hash && action.hash !== head)
  ) {
    throw new RepositoryError(
      'The destination or local revision changed. Refresh before publishing.',
    )
  }
  async function verifySnapshot() {
    const fresh = await inspect(await gameRoot(project))
    if (
      fresh.head !== head ||
      fresh.branch !== branch ||
      fresh.origin !== origin ||
      fresh.changes.length ||
      !(await host.scaffold(project)) ||
      (await git(root, ['rev-parse', 'HEAD'])) !== head
    ) {
      throw new RepositoryError(
        'Only the unchanged initial scaffold can be published. Review pending work and use Git for later commits.',
      )
    }
  }
  await verifySnapshot()
  const remote = await verifyAccess(host, user, origin)
  if (!remote.write)
    throw new RepositoryError('This GitHub account has no push permission for the repository.')
  const targetRef = 'refs/heads/' + branch
  const refs = await remoteRefs(host, root, origin)
  if (refs.get(targetRef) === head) return ok(info, 'This exact commit is already published.')
  if (refs.size)
    throw new RepositoryError(
      'GitHub contains history. Review it in Git before integrating. Nothing was pushed.',
    )
  const accepted = await host.confirm(
    'Publish initial commit',
    'Game: ' +
      safeText(project.name) +
      '\nGitHub account: ' +
      user +
      '\nDestination: ' +
      origin +
      ' (' +
      remote.visibility +
      ')\nBranch: ' +
      branch +
      '\nCommit: ' +
      head +
      '\n\nPublish the initial instructions, game metadata, roadmap and empty folders. Commit author details will be visible to repository readers.',
  )
  if (!accepted) return ok(info, 'Publication cancelled.', true)
  const refreshed = await verifyAccess(host, user, origin)
  if (
    refreshed.visibility !== remote.visibility ||
    !refreshed.write ||
    (await remoteRefs(host, root, origin)).size
  ) {
    throw new RepositoryError('The GitHub destination changed. Refresh and review it again.')
  }
  await verifySnapshot()
  try {
    await host.network(root, [
      'push',
      '--no-follow-tags',
      '--recurse-submodules=no',
      remoteUrl(origin),
      head + ':' + targetRef,
    ])
  } catch {
    throw new RepositoryError(
      'Push was not confirmed. Check GitHub and retry. No history was replaced.',
    )
  }
  if ((await remoteRefs(host, root, origin)).get(targetRef) !== head) {
    throw new RepositoryError(
      'The published commit could not be verified. Check the branch on GitHub.',
    )
  }
  if ((await destination(root)).origin === origin) {
    await git(root, ['update-ref', 'refs/remotes/origin/' + branch, head])
    await git(root, ['branch', '--set-upstream-to=origin/' + branch, branch])
  }
  return ok(
    { ...(await inspect(root)), account: user, cli: true },
    'Published and verified ' + branch + ' on ' + origin + '.',
  )
}

export async function repository(
  project: Project | null,
  raw: unknown,
  host: RepositoryHost = desktop,
): Promise<RepositoryReply> {
  let status = false
  try {
    const action = parseAction(raw)
    if (action.type === 'account' || action.type === 'check') {
      const auth = await account(host)
      const info = { ...blank(), ...auth }
      if (action.type !== 'check')
        return ok(info, auth.accountError ?? 'Signed in as ' + auth.account + '.')
      if (!auth.account)
        throw new RepositoryError(auth.accountError ?? 'Check your GitHub account.')
      const repo = await remoteInfo(host, action.repo)
      if (!repo)
        throw new RepositoryError(
          'Repository not found or inaccessible. Check the GitHub account and address.',
        )
      return ok(
        info,
        repo.name + ' · ' + repo.visibility + ' · ' + (repo.write ? 'Write access' : 'Read access'),
      )
    }
    if (!project || project.archived) throw new RepositoryError('Select an active game project.')
    status = action.type === 'status'
    const root = await gameRoot(project)
    const info = await inspect(root)
    if (action.type === 'status') return ok(info)
    if (action.type === 'open' || action.type === 'branch') {
      if (!info.origin) throw new RepositoryError('Connect a valid GitHub origin first.')
      let url = 'https://github.com/' + info.origin
      if (action.type === 'branch') {
        if (!info.trackedBranches.includes(action.branch))
          throw new RepositoryError('This branch has no matching origin reference.')
        url += '/tree/' + action.branch.split('/').map(encodeURIComponent).join('/')
      }
      await host.open(url)
      return ok(info)
    }
    const auth = await account(host)
    const user = auth.account
    if (!user) throw new RepositoryError(auth.accountError ?? 'Check your GitHub account.')
    if (action.type === 'push') return await publish(project, root, action, info, user, host)
    if (action.type !== 'create' && action.type !== 'connect')
      throw new RepositoryError('Unknown Git request.')
    const target = action.type === 'create' ? action.owner + '/' + action.name : action.repo
    const before = await destination(root)
    const created = action.type === 'create'
    const label =
      'Game: ' + safeText(project.name) + '\nGitHub account: ' + user + '\nRepository: ' + target
    if (action.type === 'create') {
      if (
        !(await host.confirm(
          'Create repository',
          label +
            '\nVisibility: ' +
            action.visibility +
            '\n\nCreate an empty GitHub repository. No commits will be uploaded.',
        ))
      ) {
        return ok(info, 'Creation cancelled.', true)
      }
      if ((await account(host)).account !== user)
        throw new RepositoryError('Account changed. Confirm the destination again.')
      await createRemote(host, target, user, action.visibility)
    }
    const remote = await verifyAccess(host, user, target)
    if (action.type === 'create' && remote.visibility !== action.visibility) {
      throw new RepositoryError(
        'The created repository has unexpected visibility. Review it in GitHub before connecting.',
      )
    }
    if (info.origin?.toLowerCase() === target.toLowerCase())
      return ok(info, 'Already connected to ' + target + '.')
    if (!created && info.head) {
      const refs = await remoteRefs(host, root, target)
      if (refs.size) {
        const candidates = [...refs]
          .filter(([ref]) => ref.startsWith('refs/heads/'))
          .map(([, hash]) => hash)
        let related = candidates.includes(info.head)
        for (const hash of candidates.slice(0, 8)) {
          if (related) break
          related = await git(root, ['merge-base', info.head, hash]).then(Boolean, () => false)
        }
        if (!related)
          throw new RepositoryError(
            'No shared history could be verified. Compare the local and remote histories in Git first. Origin was left unchanged.',
          )
      }
    }
    if (!created || info.hasOrigin) {
      const detail =
        label +
        ' (' +
        remote.visibility +
        ')' +
        (info.hasOrigin
          ? '\nKeep the previous origin (' +
            (info.origin ?? 'custom URL') +
            ') as a separate remote.'
          : '') +
        '\nNo commits will be published.'
      if (!(await host.confirm(info.hasOrigin ? 'Replace origin' : 'Connect repository', detail))) {
        return ok(info, (created ? 'Repository created. ' : '') + 'Connection cancelled.', true)
      }
    }
    if ((await destination(await gameRoot(project))).url !== before.url) {
      throw new RepositoryError('Origin changed during setup. Refresh before retrying.')
    }
    const note = await link(root, target, info.hasOrigin)
    return ok({ ...(await inspect(root)), ...auth }, 'Connected to ' + target + '.' + note)
  } catch (error) {
    const message =
      error instanceof RepositoryError
        ? error.message
        : 'Could not inspect or update this game repository. Check Git, permissions and project links, then refresh.'
    if (status) return ok(blank(message))
    return { ok: false, error: message }
  }
}
