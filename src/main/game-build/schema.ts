import type { DatabaseSync } from 'node:sqlite'

// Migration 12. The project owns one version counter. Every reference to a
// milestone, feature or revision is qualified by that project, including in
// writes where a caller supplied an ID from another game.
export const buildSchema = `
  CREATE TABLE IF NOT EXISTS build_state (
    project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
    version INTEGER NOT NULL DEFAULT 0 CHECK(version>=0)
  ) STRICT;

  CREATE TABLE IF NOT EXISTS build_milestones (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES build_state(project_id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 120),
    description TEXT NOT NULL CHECK(length(description)<=4000),
    foundation INTEGER NOT NULL CHECK(foundation IN (0,1)),
    position INTEGER NOT NULL CHECK(position>=0 AND foundation=(position=0)),
    UNIQUE(project_id,id),
    UNIQUE(project_id,position)
  ) STRICT;

  CREATE TABLE IF NOT EXISTS build_features (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES build_state(project_id) ON DELETE CASCADE,
    milestone_id TEXT,
    title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 120),
    description TEXT NOT NULL CHECK(length(description)<=4000),
    category TEXT NOT NULL,
    kind TEXT NOT NULL,
    status TEXT NOT NULL,
    foundation TEXT CHECK(foundation IN ('art','gameplay')),
    position INTEGER NOT NULL CHECK(position>=0),
    CHECK(foundation IS NULL OR (milestone_id IS NOT NULL
      AND position=CASE foundation WHEN 'art' THEN 0 ELSE 1 END)),
    UNIQUE(project_id,id),
    UNIQUE(project_id,foundation),
    FOREIGN KEY(project_id,milestone_id) REFERENCES build_milestones(project_id,id)
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS build_card_order
    ON build_features(project_id,coalesce(milestone_id,''),position);

  CREATE TABLE IF NOT EXISTS build_links (
    project_id TEXT NOT NULL,
    feature_id TEXT NOT NULL,
    path TEXT NOT NULL CHECK(length(path) BETWEEN 1 AND 1024),
    path_key TEXT NOT NULL,
    PRIMARY KEY(project_id,feature_id,path_key),
    FOREIGN KEY(project_id,feature_id) REFERENCES build_features(project_id,id) ON DELETE CASCADE
  ) STRICT;

  -- Employee attribution and titles are facts at the time of the report.
  -- Removing a membership or renaming a feature must not rewrite history.
  CREATE TABLE IF NOT EXISTS build_revisions (
    project_id TEXT NOT NULL,
    number INTEGER NOT NULL CHECK(number>0),
    created_at TEXT NOT NULL,
    feature_id TEXT NOT NULL,
    feature_title TEXT NOT NULL,
    milestone_title TEXT,
    title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 120),
    kind TEXT NOT NULL,
    independent INTEGER NOT NULL CHECK(independent IN (0,1)),
    reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 4000),
    verification TEXT NOT NULL CHECK(length(verification)<=4000),
    employee_id TEXT,
    employee_name TEXT,
    commit_hash TEXT,
    CHECK((employee_id IS NULL)=(employee_name IS NULL)),
    CHECK(independent=0 OR milestone_title IS NULL),
    PRIMARY KEY(project_id,number),
    FOREIGN KEY(project_id,feature_id) REFERENCES build_features(project_id,id) ON DELETE CASCADE
  ) STRICT;

  -- Historical references survive unlinking the current feature's file.
  CREATE TABLE IF NOT EXISTS build_revision_paths (
    project_id TEXT NOT NULL,
    number INTEGER NOT NULL,
    position INTEGER NOT NULL CHECK(position>=0),
    path TEXT NOT NULL CHECK(length(path) BETWEEN 1 AND 1024),
    PRIMARY KEY(project_id,number,position),
    FOREIGN KEY(project_id,number) REFERENCES build_revisions(project_id,number) ON DELETE CASCADE
  ) STRICT;`

// Migration 13. Keys belong to records, independent of their editable labels,
// their position, and the current parent of a suggested card.
export function addPlanColumns(db: DatabaseSync) {
  const additions = [
    ['build_milestones', 'template_key'],
    ['build_milestones', 'approved_at'],
    ['build_features', 'suggestion_key'],
  ] as const
  for (const [table, column] of additions) {
    const exists = db.prepare('SELECT 1 FROM pragma_table_info(?) WHERE name=?').get(table, column)
    if (!exists) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} TEXT`)
  }
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS build_template_key
      ON build_milestones(project_id,template_key) WHERE template_key IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS build_suggestion_key
      ON build_features(project_id,suggestion_key) WHERE suggestion_key IS NOT NULL;
  `)
}

// Migration 27. Notes and input edges belong to files across the whole game.
// A scene and each marker depend on a current link in that specific feature.
export const gameFileSchema = `
  CREATE TABLE IF NOT EXISTS feature_packs (
    project_id TEXT NOT NULL,
    feature_id TEXT NOT NULL,
    PRIMARY KEY(project_id,feature_id),
    FOREIGN KEY(project_id,feature_id) REFERENCES build_features(project_id,id) ON DELETE CASCADE
  ) STRICT;

  CREATE TABLE IF NOT EXISTS file_notes (
    project_id TEXT NOT NULL REFERENCES build_state(project_id) ON DELETE CASCADE,
    path_key TEXT NOT NULL,
    path TEXT NOT NULL CHECK(length(path) BETWEEN 1 AND 512),
    purpose TEXT NOT NULL CHECK(length(purpose)<=4000),
    reason TEXT NOT NULL CHECK(length(reason)<=4000),
    origin TEXT NOT NULL CHECK(origin IN ('unknown','starter','modified')),
    PRIMARY KEY(project_id,path_key)
  ) STRICT;

  CREATE TABLE IF NOT EXISTS file_inputs (
    project_id TEXT NOT NULL,
    owner_key TEXT NOT NULL,
    input_key TEXT NOT NULL CHECK(input_key<>owner_key),
    path TEXT NOT NULL CHECK(length(path) BETWEEN 1 AND 512),
    position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 99),
    PRIMARY KEY(project_id,owner_key,input_key),
    UNIQUE(project_id,owner_key,position),
    FOREIGN KEY(project_id,owner_key) REFERENCES file_notes(project_id,path_key) ON DELETE CASCADE
  ) STRICT;

  CREATE TABLE IF NOT EXISTS feature_scenes (
    project_id TEXT NOT NULL,
    feature_id TEXT NOT NULL,
    image_key TEXT NOT NULL,
    PRIMARY KEY(project_id,feature_id),
    FOREIGN KEY(project_id,feature_id,image_key)
      REFERENCES build_links(project_id,feature_id,path_key) ON DELETE CASCADE
  ) STRICT;

  CREATE TABLE IF NOT EXISTS scene_pins (
    project_id TEXT NOT NULL,
    feature_id TEXT NOT NULL,
    path_key TEXT NOT NULL,
    position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 99),
    x REAL NOT NULL CHECK(x BETWEEN 0 AND 100),
    y REAL NOT NULL CHECK(y BETWEEN 0 AND 100),
    PRIMARY KEY(project_id,feature_id,path_key),
    UNIQUE(project_id,feature_id,position),
    FOREIGN KEY(project_id,feature_id) REFERENCES feature_scenes(project_id,feature_id) ON DELETE CASCADE,
    FOREIGN KEY(project_id,feature_id,path_key)
      REFERENCES build_links(project_id,feature_id,path_key) ON DELETE CASCADE
  ) STRICT;`
