import type { LoftView } from './loft'
import type { RoadmapLinkReply, RoadmapReply, RoadmapTarget } from './roadmap'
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
  loft(id: string, view: LoftView | null): Promise<LoftView | null>
  getRoadmap(): Promise<RoadmapReply>
  openRoadmapLink(target: RoadmapTarget): Promise<RoadmapLinkReply>
  getRuntime(): Promise<RuntimeInfo>
}
