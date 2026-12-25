// Use only against disposable databases when reconstructing pre-v8 fixtures.
export const dropSkillSchema = `
  DROP TABLE skill_receipts;
  DROP TABLE skill_overrides;
  DROP TABLE employee_skills;
  DROP TABLE skill_versions;
  DROP TABLE skills;
  DROP TABLE agent_identities;
  DROP TABLE skill_state;`
