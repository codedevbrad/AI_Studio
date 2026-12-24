import type { ProjectAction, ProjectReply } from './projects'
export const runtimeChannel = 'studio:runtime'

export interface RuntimeInfo {
  app: string
  electron: string
  chromium: string
  node: string
  sqlite: string
}

export interface StudioBridge {
  projects(action: ProjectAction): Promise<ProjectReply>
  onProjectsChanged(listener: () => void): () => void
  getRuntime(): Promise<RuntimeInfo>
}
