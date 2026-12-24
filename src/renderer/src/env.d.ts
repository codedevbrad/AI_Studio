import type { StudioBridge } from '../../shared/studio'

declare global {
  interface Window {
    readonly studio: StudioBridge
  }
}
