import type { DatabaseSync } from 'node:sqlite'

// Migration 14. The feature owns its tasks. Team references constrain only
// current assignments, so unassigning never rewrites earlier history.
export const taskSchema = `
  CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    number INTEGER NOT NULL CHECK(number>0),
    feature_id TEXT NOT NULL,
    title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 120),
    description TEXT NOT NULL CHECK(length(description)<=4000),
    category TEXT NOT NULL,
    priority TEXT NOT NULL CHECK(priority IN ('Low','Medium','High','Critical')),
    due_date TEXT CHECK(due_date IS NULL OR (length(due_date)=10 AND date(due_date) IS due_date)),
    effort_minutes INTEGER CHECK(effort_minutes BETWEEN 1 AND 600000),
    token_estimate INTEGER CHECK(token_estimate BETWEEN 1 AND 1000000000),
    status TEXT NOT NULL CHECK(length(status) BETWEEN 1 AND 32),
    owner_id TEXT,
    owner_name TEXT,
    reviewer_id TEXT,
    reviewer_name TEXT,
    department_id TEXT,
    department_name TEXT,
    instructions TEXT NOT NULL DEFAULT '' CHECK(length(instructions)<=4000),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(project_id,id),
    UNIQUE(project_id,number),
    CHECK(owner_id <> reviewer_id),
    CHECK((owner_id IS NULL)=(owner_name IS NULL)
      AND (owner_id IS NULL)=(reviewer_id IS NULL)
      AND (owner_id IS NULL)=(reviewer_name IS NULL)
      AND (owner_id IS NULL)=(department_id IS NULL)
      AND (owner_id IS NULL)=(department_name IS NULL)),
    CHECK(status<>'Assigned' OR owner_id IS NOT NULL),
    CHECK(status NOT IN ('Backlog','Planning') OR owner_id IS NULL),
    FOREIGN KEY(project_id,feature_id) REFERENCES build_features(project_id,id) ON DELETE CASCADE,
    FOREIGN KEY(project_id,owner_id,department_id)
      REFERENCES memberships(project_id,employee_id,department_id) DEFERRABLE INITIALLY DEFERRED,
    FOREIGN KEY(project_id,reviewer_id)
      REFERENCES memberships(project_id,employee_id) DEFERRABLE INITIALLY DEFERRED
  ) STRICT;
  CREATE INDEX IF NOT EXISTS tasks_feature ON tasks(project_id,feature_id);
  CREATE INDEX IF NOT EXISTS tasks_owner ON tasks(project_id,owner_id);
  CREATE INDEX IF NOT EXISTS tasks_reviewer ON tasks(project_id,reviewer_id);

  CREATE TABLE IF NOT EXISTS task_checks (
    project_id TEXT NOT NULL,
    task_id TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('subtasks','criteria')),
    position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 49),
    text TEXT NOT NULL CHECK(length(trim(text)) BETWEEN 1 AND 240),
    done INTEGER NOT NULL CHECK(done IN (0,1)),
    PRIMARY KEY(project_id,task_id,kind,position),
    FOREIGN KEY(project_id,task_id) REFERENCES tasks(project_id,id) ON DELETE CASCADE
  ) STRICT;

  CREATE TABLE IF NOT EXISTS task_skills (
    project_id TEXT NOT NULL,
    task_id TEXT NOT NULL,
    position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 19),
    skill_id TEXT NOT NULL,
    name TEXT NOT NULL,
    version INTEGER NOT NULL CHECK(version>0),
    PRIMARY KEY(project_id,task_id,position),
    UNIQUE(project_id,task_id,skill_id),
    FOREIGN KEY(project_id,task_id) REFERENCES tasks(project_id,id) ON DELETE CASCADE,
    FOREIGN KEY(skill_id,version) REFERENCES skill_versions(skill_id,version) DEFERRABLE INITIALLY DEFERRED
  ) STRICT;
  CREATE INDEX IF NOT EXISTS task_skills_version ON task_skills(skill_id,version);

  CREATE TABLE IF NOT EXISTS task_history (
    id INTEGER PRIMARY KEY,
    project_id TEXT NOT NULL,
    task_id TEXT NOT NULL,
    at TEXT NOT NULL,
    actor TEXT NOT NULL,
    message TEXT NOT NULL,
    reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 500),
    feature_title TEXT NOT NULL,
    milestone_title TEXT,
    FOREIGN KEY(project_id,task_id) REFERENCES tasks(project_id,id) ON DELETE CASCADE
  ) STRICT;
  CREATE INDEX IF NOT EXISTS task_events ON task_history(project_id,id);
  CREATE INDEX IF NOT EXISTS task_events_by_task ON task_history(project_id,task_id);
`

// Migration 15. A hold is independent of the workflow status. Edges point
// from a task to a prerequisite and both ends must belong to this game.
export const workflowSchema = `
  CREATE TABLE IF NOT EXISTS task_holds (
    project_id TEXT NOT NULL,
    task_id TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('Blocked','Waiting')),
    reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 500),
    PRIMARY KEY(project_id,task_id),
    FOREIGN KEY(project_id,task_id) REFERENCES tasks(project_id,id) ON DELETE CASCADE
  ) STRICT;

  CREATE TABLE IF NOT EXISTS task_dependencies (
    project_id TEXT NOT NULL,
    task_id TEXT NOT NULL,
    prerequisite_id TEXT NOT NULL CHECK(prerequisite_id<>task_id),
    position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 99),
    PRIMARY KEY(project_id,task_id,prerequisite_id),
    UNIQUE(project_id,task_id,position),
    FOREIGN KEY(project_id,task_id) REFERENCES tasks(project_id,id) ON DELETE CASCADE,
    FOREIGN KEY(project_id,prerequisite_id) REFERENCES tasks(project_id,id) ON DELETE CASCADE
  ) STRICT;
  CREATE INDEX IF NOT EXISTS task_dependents ON task_dependencies(project_id,prerequisite_id);

  -- Edges are replaced as a set. Protect the graph even if an edge is
  -- written outside the normal main-process workflow.
  CREATE TRIGGER IF NOT EXISTS task_dependency_cycle BEFORE INSERT ON task_dependencies
  BEGIN
    SELECT RAISE(ABORT, 'Circular task dependency') WHERE EXISTS (
      WITH RECURSIVE upstream(id) AS (
        SELECT NEW.prerequisite_id
        UNION
        SELECT d.prerequisite_id FROM task_dependencies d
          JOIN upstream u ON u.id=d.task_id WHERE d.project_id=NEW.project_id
      )
      SELECT 1 FROM upstream WHERE id=NEW.task_id
    );
  END;
  CREATE TRIGGER IF NOT EXISTS task_dependency_endpoints
    BEFORE UPDATE OF project_id,task_id,prerequisite_id ON task_dependencies
  BEGIN
    SELECT RAISE(ABORT, 'Replace the dependency instead of changing its endpoints');
  END;
`

// Migration 16. Display order is independent of the permanent task number.
// All existing ways of entering a stage (save, assign, transition) append to
// that lane. An explicit board move can then reposition it in the same write.
export function addTaskOrder(db: DatabaseSync) {
  const present = db.prepare("SELECT 1 FROM pragma_table_info('tasks') WHERE name='position'").get()
  if (!present) {
    db.exec(`
      ALTER TABLE tasks ADD COLUMN position INTEGER NOT NULL DEFAULT 0 CHECK(position>=0);
      WITH ranked AS (
        SELECT id,row_number() OVER (PARTITION BY project_id,status ORDER BY number)-1 AS slot FROM tasks
      )
      UPDATE tasks SET position=(SELECT slot FROM ranked WHERE ranked.id=tasks.id);
    `)
  }
  const append = `UPDATE tasks SET position=(
    SELECT count(*)-1 FROM tasks WHERE project_id=NEW.project_id AND status=NEW.status
  ) WHERE id=NEW.id;`
  db.exec(`
    CREATE INDEX IF NOT EXISTS task_lane ON tasks(project_id,status,position);
    CREATE TRIGGER IF NOT EXISTS task_order_insert AFTER INSERT ON tasks BEGIN
      ${append}
    END;
    CREATE TRIGGER IF NOT EXISTS task_order_transfer AFTER UPDATE OF status ON tasks
      WHEN OLD.status<>NEW.status BEGIN
      UPDATE tasks SET position=position-1
        WHERE project_id=OLD.project_id AND status=OLD.status AND position>OLD.position;
      ${append}
    END;
  `)
}

// Migration 17. Existing audit text cannot establish a review decision.
// Keep it intact and leave the structured evidence absent until a new review.
export function addTaskReviews(db: DatabaseSync) {
  const present = db.prepare("SELECT 1 FROM pragma_table_info('task_history') WHERE name='review'").get()
  if (!present) {
    db.exec(`ALTER TABLE task_history ADD COLUMN review TEXT
      CHECK(review IS NULL OR (length(review)<=2048 AND json_valid(review) AND json_type(review)='object'))`)
  }
}
