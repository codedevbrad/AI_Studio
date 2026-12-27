export type GamePreview =
  | { kind: 'image'; data: Uint8Array; mime: 'image/png' | 'image/jpeg' }
  | { kind: 'audio'; data: Uint8Array; mime: 'audio/wav' }
  | { kind: 'glb'; data: Uint8Array; mime: 'model/gltf-binary' }
