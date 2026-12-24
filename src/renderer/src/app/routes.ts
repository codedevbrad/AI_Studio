export const routes = {
  studio: '/studio',
  settings: '/settings',
  projects: '/projects',
  team: '/projects/:projectId/team',
  tasks: '/projects/:projectId/tasks',
  roadmap: '/projects/:projectId/roadmap',
  assets: '/projects/:projectId/assets',
  reviews: '/projects/:projectId/reviews',
  builds: '/projects/:projectId/builds',
  usage: '/usage',
  history: '/projects/:projectId/history',
  projectStudio: '/projects/:projectId/studio',
} as const
