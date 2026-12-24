export const runtimeChannel = 'studio:runtime'

export interface RuntimeInfo {
  app: string
  electron: string
  chromium: string
  node: string
  sqlite: string
}

export interface StudioBridge {
  getRuntime(): Promise<RuntimeInfo>
}
