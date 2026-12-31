import { routes } from './routes'

export const sections: Record<string, string> = {
  studio: 'Studio', team: 'Team', 'game-build': 'Game Build', tasks: 'Tasks',
  operations: 'Operations', activity: 'Activity', 'game-files': 'Game Files',
  'source-control': 'Source Control', settings: 'Project Settings',
}
const tabs: Record<string, string> = {
  departments: 'Departments', directory: 'Employee directory', skills: 'Skills Library',
  archived: 'Archived', recruit: 'Recruitment', board: 'Board', list: 'List', reviews: 'Reviews',
  milestones: 'Milestones', features: 'Features', timeline: 'Timeline', categories: 'Categories',
  guide: 'Project guide', explorer: 'Folder explorer', scene: 'Scene inspector', map: 'Connection map',
  assets: 'Assets', logic: 'Game logic', decisions: 'Decisions', tree: 'File tree', history: 'History',
}

export function breadcrumbs(path: string, search: string, game: string | undefined, name: string) {
  const query = new URLSearchParams(search)
  const [, , id, section] = path.split('/')
  const crumbs: { label: string; to?: string }[] = []
  function add(label: string, to?: string) {
    crumbs.push(to ? { label, to } : { label })
  }
  if (path === routes.roadmap || path === routes.ideas) {
    add('Dev', routes.ideas)
    add(path === routes.roadmap ? 'Roadmap' : 'Ideas', path)
    if (name) add(name)
  } else if (path === routes.settings) {
    add('Settings', routes.settings)
    add(name || 'Appearance')
  } else if (path === routes.inspiration) {
    add('Inspiration', name ? routes.inspiration : undefined)
    if (name) add(name)
  } else if (!path.startsWith(routes.projects)) add('Studio')
  else {
    add('Projects', routes.projects)
    if (path === routes.projects && query.has('archived')) add('Archived')
    if (path === routes.newProject) add('New project')
    else if (id) add(game ?? 'Unavailable project', routes.projects + '/' + id)
    if (section) {
      const task = query.get('task')
      add(sections[section] ?? 'Projects', task ? path + '?tab=list' : path)
      const tab = query.has('live') || query.has('run') ? 'history' : query.get('tab')
      if (!task && tab && tabs[tab]) add(tabs[tab], path + '?tab=' + tab)
      if (task) add(task === 'new' ? 'New task' : name || 'Task')
      else if (query.has('skill') && name) add(name)
      else if (query.has('session')) add(name || 'Session')
      else if (query.has('live')) add('Review')
      else if (query.has('run')) add('Rehearsal')
      else if (query.has('revision')) add('Revision ' + query.get('revision'))
      else if (query.has('feature')) add(name || 'Feature')
      else if (query.has('milestone')) add(name || 'Outside milestones')
      else if (query.has('file')) add(query.get('file')!.split('/').at(-1) || 'File')
      else if (query.has('eventId')) add('Activity event')
    }
  }
  return crumbs
}
