import { projectURL } from '@/features/projects/common'

export function fileURL(id: string, path: string, featureId = '') {
  const params = new URLSearchParams({ tab: 'tree' })
  if (path) params.set('file', path)
  if (featureId) params.set('for', featureId)
  return projectURL(id) + '/game-files?' + params
}

export function featureURL(id: string, featureId: string) {
  return (
    projectURL(id) + '/game-build?' + new URLSearchParams({ tab: 'features', feature: featureId })
  )
}


export function folderURL(id: string, featureId: string) {
  return projectURL(id) + '/game-files?' + new URLSearchParams({ tab: 'explorer', folder: featureId })
}
