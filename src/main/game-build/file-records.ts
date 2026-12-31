import type { DatabaseSync } from 'node:sqlite'
import type { FileNote, FileScene } from '../../shared/game-build'
import { ensureBuild, parseBuildAction } from './validation.ts'

const sql = {
  packs: 'SELECT feature_id FROM feature_packs WHERE project_id=? ORDER BY rowid',
  notes: 'SELECT path_key,path,purpose,reason,origin FROM file_notes WHERE project_id=? ORDER BY rowid',
  inputs: `SELECT owner_key,input_key,path FROM file_inputs WHERE project_id=?
           ORDER BY owner_key,position`,
  scenes: `SELECT s.feature_id,s.image_key,l.path FROM feature_scenes s
           JOIN build_links l ON l.project_id=s.project_id AND l.feature_id=s.feature_id AND l.path_key=s.image_key
           WHERE s.project_id=? ORDER BY s.rowid`,
  pins: `SELECT p.feature_id,p.path_key,p.x,p.y,l.path FROM scene_pins p
         JOIN build_links l USING(project_id,feature_id,path_key)
         WHERE p.project_id=? ORDER BY p.feature_id,p.position`,
}
const invalid = 'Check your backup. Game Files contains an invalid reference.'

// Keep the saved order of inputs and markers even if an unlink left a gap.
export function readFileRecords(db: DatabaseSync, game: string) {
  const packIds = db.prepare(sql.packs).all(game).map(row => String(row.feature_id))
  const notes = new Map<string, FileNote>()
  for (const row of db.prepare(sql.notes).iterate(game)) {
    const path = String(row.path)
    ensureBuild(row.path_key === path.toLowerCase(), invalid)
    notes.set(row.path_key, {
      path, purpose: String(row.purpose), reason: String(row.reason), origin: row.origin as FileNote['origin'], inputs: [],
    })
  }
  for (const row of db.prepare(sql.inputs).iterate(game)) {
    const note = notes.get(String(row.owner_key))
    const path = String(row.path)
    ensureBuild(note && row.input_key === path.toLowerCase(), invalid)
    note.inputs.push(path)
  }
  const scenes = new Map<string, FileScene>()
  for (const row of db.prepare(sql.scenes).iterate(game)) {
    const featureId = String(row.feature_id)
    const image = String(row.path)
    ensureBuild(image.toLowerCase() === row.image_key, invalid)
    scenes.set(featureId, { featureId, image, pins: [] })
  }
  for (const row of db.prepare(sql.pins).iterate(game)) {
    const scene = scenes.get(String(row.feature_id))
    const path = String(row.path)
    ensureBuild(scene && row.path_key === path.toLowerCase(), invalid)
    scene.pins.push({ path, x: Number(row.x), y: Number(row.y) })
  }
  return { packIds, fileNotes: [...notes.values()], scenes: [...scenes.values()] }
}

// SQLite checks integrity and foreign keys first. Reapply the same input rules
// to stored paths and values without needing any original game files on disk.
export function checkFileRecordSchema(db: DatabaseSync) {
  for (const query of Object.values(sql)) db.prepare(query)
  for (const row of db.prepare('SELECT project_id FROM build_state').iterate()) {
    const { packIds, fileNotes, scenes } = readFileRecords(db, String(row.project_id))
    for (const featureId of packIds)
      parseBuildAction({ type: 'pack', featureId, enabled: true, version: 0 })
    for (const value of fileNotes) parseBuildAction({ type: 'file-note', value, version: 0 })
    for (const value of scenes)
      parseBuildAction({ type: 'scene', featureId: value.featureId, value, version: 0 })
  }
}

export function saveFileNote(db: DatabaseSync, game: string, note: FileNote) {
  const { path, purpose, reason, origin, inputs } = note
  const key = path.toLowerCase()
  if (!purpose && !reason && origin === 'unknown' && !inputs.length) {
    db.prepare('DELETE FROM file_notes WHERE project_id=? AND path_key=?').run(game, key)
    return
  }
  // Preserve the path spelling first verified by the main process.
  db.prepare(`INSERT INTO file_notes(project_id,path_key,path,purpose,reason,origin) VALUES(?,?,?,?,?,?)
    ON CONFLICT(project_id,path_key) DO UPDATE SET
    purpose=excluded.purpose, reason=excluded.reason, origin=excluded.origin`)
    .run(game, key, path, purpose, reason, origin)
  db.prepare('DELETE FROM file_inputs WHERE project_id=? AND owner_key=?').run(game, key)
  const add = db.prepare('INSERT INTO file_inputs(project_id,owner_key,input_key,path,position) VALUES(?,?,?,?,?)')
  inputs.forEach((input, index) => add.run(game, key, input.toLowerCase(), input, index))
}

export function saveScene(db: DatabaseSync, game: string, featureId: string, scene: FileScene | null) {
  db.prepare('DELETE FROM feature_scenes WHERE project_id=? AND feature_id=?').run(game, featureId)
  if (!scene) return
  const message = 'Link the reference image and every marked file to this feature first.'
  const select = ' FROM build_links WHERE project_id=? AND feature_id=? AND path_key=?'
  const image = db.prepare(`INSERT INTO feature_scenes(project_id,feature_id,image_key)
    SELECT project_id,feature_id,path_key` + select)
  ensureBuild(image.run(game, featureId, scene.image.toLowerCase()).changes, message)
  const add = db.prepare(`INSERT INTO scene_pins(project_id,feature_id,path_key,position,x,y)
    SELECT project_id,feature_id,path_key,?,?,?` + select)
  scene.pins.forEach(({ path, x, y }, index) => {
    ensureBuild(add.run(index, x, y, game, featureId, path.toLowerCase()).changes, message)
  })
}
