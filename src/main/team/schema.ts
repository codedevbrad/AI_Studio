// Migration 4. Employee identity is shared. Composite keys keep every game
// relationship inside its own project, even during cascading deletions.
export const teamSchema = `
  CREATE TABLE team_state (
    singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
    revision INTEGER NOT NULL CHECK(revision >= 0)
  ) STRICT;
  INSERT INTO team_state VALUES(1, 0);

  CREATE TABLE employees (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 80),
    role TEXT NOT NULL CHECK(length(trim(role)) BETWEEN 1 AND 80),
    specialisation TEXT NOT NULL,
    seniority TEXT NOT NULL,
    responsibilities TEXT NOT NULL,
    personality TEXT NOT NULL,
    colour TEXT NOT NULL,
    archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1))
  ) STRICT;

  CREATE TABLE departments (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 80),
    name_key TEXT NOT NULL,
    icon TEXT NOT NULL,
    colour TEXT NOT NULL,
    description TEXT NOT NULL,
    position INTEGER NOT NULL,
    UNIQUE(project_id,name_key),
    UNIQUE(project_id,id)
  ) STRICT;

  CREATE TABLE memberships (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    employee_id TEXT NOT NULL REFERENCES employees(id),
    role TEXT NOT NULL CHECK(length(trim(role)) BETWEEN 1 AND 80),
    department_id TEXT,
    allocation INTEGER NOT NULL DEFAULT 0 CHECK(allocation BETWEEN 0 AND 100),
    UNIQUE(project_id,employee_id),
    UNIQUE(project_id,employee_id,department_id),
    FOREIGN KEY(project_id,department_id) REFERENCES departments(project_id,id)
  ) STRICT;
  CREATE INDEX memberships_employee ON memberships(employee_id);

  CREATE TABLE reporting_lines (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    employee_id TEXT NOT NULL,
    manager_id TEXT NOT NULL CHECK(manager_id <> employee_id),
    UNIQUE(project_id,employee_id),
    FOREIGN KEY(project_id,employee_id) REFERENCES memberships(project_id,employee_id) ON DELETE CASCADE,
    FOREIGN KEY(project_id,manager_id) REFERENCES memberships(project_id,employee_id) ON DELETE CASCADE
  ) STRICT;
  CREATE TABLE project_leads (
    project_id TEXT PRIMARY KEY,
    employee_id TEXT NOT NULL,
    FOREIGN KEY(project_id,employee_id) REFERENCES memberships(project_id,employee_id) ON DELETE CASCADE
  ) STRICT;
  CREATE TABLE department_leads (
    project_id TEXT NOT NULL,
    department_id TEXT NOT NULL,
    employee_id TEXT NOT NULL,
    PRIMARY KEY(project_id,department_id),
    FOREIGN KEY(project_id,employee_id,department_id)
      REFERENCES memberships(project_id,employee_id,department_id) ON DELETE CASCADE
  ) STRICT;
  CREATE TABLE desk_assignments (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    employee_id TEXT NOT NULL,
    desk INTEGER NOT NULL CHECK(desk BETWEEN 0 AND 47),
    UNIQUE(project_id,desk),
    UNIQUE(project_id,employee_id),
    FOREIGN KEY(project_id,employee_id) REFERENCES memberships(project_id,employee_id) ON DELETE CASCADE
  ) STRICT;
  CREATE TABLE team_history (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    employee_id TEXT REFERENCES employees(id),
    at TEXT NOT NULL,
    message TEXT NOT NULL
  ) STRICT;
  CREATE INDEX team_history_game ON team_history(project_id);
`
